import { createHash } from 'node:crypto';
import { HttpError } from '../utils/httpError.js';
import { safeKnowledgeText } from './travelKnowledge.js';
import { literalVietnamese } from './vietnameseNormalizer.js';

export type EmbeddingUsage = { requests: number; inputTokens: number | null };
export type EmbeddingVector = { values: number[]; model: string; version: string; dimension: number; contentHash: string; usage: EmbeddingUsage };
export interface EmbeddingProvider {
  readonly model: string;
  readonly version: string;
  readonly dimension: number;
  embedDocument(text: string, signal?: AbortSignal): Promise<EmbeddingVector>;
  embedQuery(text: string, signal?: AbortSignal): Promise<EmbeddingVector>;
  embedBatch(texts: string[], signal?: AbortSignal): Promise<EmbeddingVector[]>;
}

export const embeddingHash = (text: string) => createHash('sha256').update(text.normalize('NFC')).digest('hex');
export function assertEmbeddingText(text: string): void {
  if (!safeKnowledgeText(text, 1800) || /(?:bearer\s|eyJ[A-Za-z0-9_-]{20}|sk-(?:proj-)?[A-Za-z0-9_-]{20,})/i.test(text))
    throw new HttpError(400, 'Nội dung không đủ điều kiện tạo embedding.', 'EMBEDDING_INPUT_REJECTED');
}
export function assertVector(values: unknown, dimension: number): asserts values is number[] {
  if (!Array.isArray(values) || values.length !== dimension || values.some(v => typeof v !== 'number' || !Number.isFinite(v)) ||
    values.every(v => v === 0)) throw new HttpError(502, 'Vector không hợp lệ.', 'EMBEDDING_VECTOR_INVALID');
}

/** Deterministic test double. The supplied fixture vectors are not semantic quality evidence. */
export class MockEmbeddingProvider implements EmbeddingProvider {
  readonly model = 'mock-embedding';
  readonly version = 'fixture-v1';
  readonly dimension: number;
  calls = 0;
  constructor(private readonly vectors: Record<string, number[]>, dimension = 8) { this.dimension = dimension; }
  private async embed(text: string): Promise<EmbeddingVector> {
    assertEmbeddingText(text);
    const values = this.vectors[text];
    assertVector(values, this.dimension);
    this.calls++;
    return { values: [...values], model: this.model, version: this.version, dimension: this.dimension,
      contentHash: embeddingHash(text), usage: { requests: 1, inputTokens: null } };
  }
  embedDocument(text: string) { return this.embed(text); }
  embedQuery(text: string) { return this.embed(text); }
  async embedBatch(texts: string[]) {
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > 8) throw new HttpError(400, 'Batch embedding quá lớn.', 'EMBEDDING_BATCH_LIMIT');
    return Promise.all(texts.map(t => this.embed(t)));
  }
}

/** CPU-only lexical vector for private/offline retrieval. It is not a semantic model. */
export class LocalLexicalEmbeddingProvider implements EmbeddingProvider {
  readonly model = 'travelgo-local-lexical';
  readonly version = 'hash-v1';
  readonly dimension = 256;
  private embed(text: string): EmbeddingVector {
    assertEmbeddingText(text);
    const tokens=Array.from(literalVietnamese(text).matchAll(/[a-z0-9]+/g),match=>String(match[0]))
      .filter(token=>token.length>=2&&!['toi','minh','muon','tim','cho','nhung','cac','mot','gan','voi','va','la'].includes(token))
      .slice(0,300);
    if (!tokens.length) throw new HttpError(400,'Nội dung không đủ để tìm kiếm.','EMBEDDING_INPUT_REJECTED');
    const values=Array<number>(this.dimension).fill(0);
    const features:Array<readonly [string,number]>=tokens.map(token=>[token,1]);
    for(let i=1;i<tokens.length;i++)features.push([tokens[i-1]+'_'+tokens[i],0.5]);
    for(const [feature,weight] of features){
      const digest=createHash('sha256').update(feature).digest();
      values[digest.readUInt32BE(0)%this.dimension]+=weight;
    }
    const norm=Math.sqrt(values.reduce((sum,value)=>sum+value*value,0));
    const normalized=values.map(value=>value/norm);
    return {values:normalized,model:this.model,version:this.version,dimension:this.dimension,
      contentHash:embeddingHash(text),usage:{requests:0,inputTokens:null}};
  }
  async embedDocument(text: string) { return this.embed(text); }
  async embedQuery(text: string) { return this.embed(text); }
  async embedBatch(texts: string[]) {
    if(!Array.isArray(texts)||texts.length<1||texts.length>8)throw new HttpError(400,'Batch embedding quá lớn.','EMBEDDING_BATCH_LIMIT');
    return texts.map(text=>this.embed(text));
  }
}

/** Explicit opt-in only. No runtime constructs this class until external data and budget approvals are wired. */
export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly model = 'gemini-embedding-001';
  readonly version = 'gemini-embedding-001/768-v1';
  readonly dimension = 768;
  private lastCalls: number[] = [];
  constructor(private readonly key: string, private readonly onUsage: (usage: EmbeddingUsage) => Promise<void>,
    private readonly fetcher: typeof fetch = fetch, private readonly now: () => number = Date.now) {
    if (!key || typeof onUsage !== 'function') throw new Error('EMBEDDING_PROVIDER_NOT_CONFIGURED');
  }
  private async embed(text: string, taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY', signal?: AbortSignal): Promise<EmbeddingVector> {
    assertEmbeddingText(text);
    this.lastCalls = this.lastCalls.filter(t => t > this.now() - 60_000);
    const combined = AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(5000)]);
    let response: Response | undefined;
    let attempts=0;
    for(let attempt=0;attempt<2;attempt++){
      this.lastCalls = this.lastCalls.filter(t => t > this.now() - 60_000);
      if (this.lastCalls.length >= 10) throw new HttpError(429, 'Đã đạt giới hạn embedding.', 'EMBEDDING_RATE_LIMIT');
      this.lastCalls.push(this.now());
      try {
        attempts++;
        response = await this.fetcher('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent', {
          method: 'POST', signal: combined, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.key },
          body: JSON.stringify({ model: 'models/gemini-embedding-001', content: { parts: [{ text }] },
            taskType, outputDimensionality: this.dimension }),
        });
      } catch { if(attempt===1 || combined.aborted)throw new HttpError(503, 'Embedding provider chưa sẵn sàng.', 'EMBEDDING_UNAVAILABLE'); }
      if(response && ![429,502,503,504].includes(response.status))break;
      if(attempt===0 && !combined.aborted)await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(!response)throw new HttpError(503, 'Embedding provider chưa sẵn sàng.', 'EMBEDDING_UNAVAILABLE');
    if (!response.ok) throw new HttpError(response.status === 429 ? 429 : 503, 'Embedding provider chưa sẵn sàng.', 'EMBEDDING_UNAVAILABLE');
    const raw = await response.text();
    if (raw.length > 40_000) throw new HttpError(502, 'Embedding response quá lớn.', 'EMBEDDING_INVALID_RESPONSE');
    let parsed: any;
    try { parsed = JSON.parse(raw); } catch { throw new HttpError(502, 'Embedding response không hợp lệ.', 'EMBEDDING_INVALID_RESPONSE'); }
    const values = parsed?.embedding?.values;
    assertVector(values, this.dimension);
    const usage = { requests: attempts, inputTokens: Number.isSafeInteger(parsed?.usageMetadata?.promptTokenCount) ? parsed.usageMetadata.promptTokenCount : null };
    await this.onUsage(usage);
    return { values, model: this.model, version: this.version, dimension: this.dimension,
      contentHash: embeddingHash(text), usage };
  }
  embedDocument(text: string, signal?: AbortSignal) { return this.embed(text, 'RETRIEVAL_DOCUMENT', signal); }
  embedQuery(text: string, signal?: AbortSignal) { return this.embed(text, 'RETRIEVAL_QUERY', signal); }
  async embedBatch(texts: string[], signal?: AbortSignal) {
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > 5) throw new HttpError(400, 'Batch embedding quá lớn.', 'EMBEDDING_BATCH_LIMIT');
    const result: EmbeddingVector[] = [];
    for (const text of texts) result.push(await this.embedDocument(text, signal));
    return result;
  }
}

// TASK21.58 one-shot disposable test worker. Never uses the website runtime DSN.
require('dotenv').config();
const { Client } = require('pg');
const { KnowledgeGraphIndexer } = require('../dist/services/kgIndexWorker.js');
const { LocalLexicalEmbeddingProvider } = require('../dist/agent/embeddingProvider.js');
const { createHash } = require('node:crypto');

const mockEmbedding = {
  model: 'mock-embedding', version: 'fixture-v1', dimension: 8,
  async embedDocument(text) {
    const digest = createHash('sha256').update(text.normalize('NFC')).digest();
    return { values: Array.from(digest.subarray(0, 8), byte => (byte + 1) / 256),
      model: this.model, version: this.version, dimension: this.dimension,
      contentHash: digest.toString('hex'), usage: { requests: 0, inputTokens: null } };
  },
};

(async () => {
  if (process.env.NODE_ENV !== 'test' || process.env.KG_INDEX_ENABLED !== 'true' ||
      !process.env.KG_INDEX_DATABASE_URL) throw Error('KG_INDEX_TEST_MODE_REQUIRED');
  const url = new URL(process.env.KG_INDEX_DATABASE_URL);
  if (!/^\/travelgo_kg_disposable_[a-z0-9_]+$/.test(url.pathname) || url.username !== 'kg_index_worker')
    throw Error('KG_INDEX_DISPOSABLE_ROLE_REQUIRED');
  const client = new Client({ connectionString: url.toString(), connectionTimeoutMillis: 3000,
    statement_timeout: 5000, query_timeout: 6000, application_name: 'travelgo_kg_indexer' });
  await client.connect();
  try {
    const { rows:[identity] } = await client.query(`SELECT current_database() db,session_user role,
      (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) sentinel,
      (SELECT extversion FROM pg_extension WHERE extname='vector') vector,
      (SELECT extversion FROM pg_extension WHERE extname='postgis') postgis`);
    if (!/^travelgo_kg_disposable_[a-z0-9_]+$/.test(identity.db) ||
        identity.sentinel !== 'travelgo-kg-vector-disposable-v1' || identity.role !== 'kg_index_worker' ||
        !identity.vector || !identity.postgis) throw Error('KG_INDEX_DATABASE_NOT_READY');
    if(process.env.KG_INDEX_MOCK_EMBEDDING === 'true' && process.env.KG_INDEX_LOCAL_EMBEDDING === 'true')
      throw Error('KG_INDEX_EMBEDDING_MODE_CONFLICT');
    const embedding = process.env.KG_INDEX_LOCAL_EMBEDDING === 'true'
      ? new LocalLexicalEmbeddingProvider()
      : process.env.KG_INDEX_MOCK_EMBEDDING === 'true' ? mockEmbedding : undefined;
    const indexer = new KnowledgeGraphIndexer(async (sql,bind) => (await client.query(sql,bind)).rows,embedding);
    const daemon = process.env.KG_INDEX_DAEMON === 'true';
    let stopping = false;
    if (daemon) {
      process.once('SIGINT', () => { stopping = true; });
      process.once('SIGTERM', () => { stopping = true; });
    }
    do {
      const results = [];
      for (let i=0;i<20 && !stopping;i++) {
        const result=await indexer.runOne(); results.push(result); if(result==='EMPTY') break;
      }
      if (!daemon || results.some(x=>x==='DONE'||x==='RETRY'))
        console.log(JSON.stringify({ processed:results.filter(x=>x==='DONE').length,
          retry:results.filter(x=>x==='RETRY').length, empty:results.includes('EMPTY') }));
      if (!daemon || stopping) break;
      if (results.length===20 && results.every(x=>x==='DONE')) continue;
      await new Promise(resolve=>setTimeout(resolve,2000));
    } while (!stopping);
  } finally { await client.end(); }
})().catch(error => { console.error(error.code || error.message); process.exitCode=1; });

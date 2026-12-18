import type { LlmProvider, ProviderRequest } from './provider.js';
import { UnconfiguredLlmProvider } from './provider.js';
import { CORE_OPERATIONS } from './coreInput.js';
import { externalJson } from '../services/externalJson.js';
import { HttpError } from '../utils/httpError.js';
import { assertOllamaReady, localOllamaUrl } from './ollamaReadiness.js';
import { NATURAL_RESPONSE_SCHEMA } from './vietnameseConversation.js';
import { GROUNDED_RESPONSE_SCHEMA } from './naturalGrounding.js';
import {MODEL_ADVISORY_SCHEMA} from './modelAdvisory.js';
import {TRAVEL_PLAN_SCHEMA,isTravelPlanSchema} from './boundedTravelOrchestration.js';
import {assertStructuredOutput} from './structuredOutput.js';
import {assertLocalDemoModelActivation} from '../config/localDemoModelActivation.js';
import {assertGpuStageModelActivation, gpuStageManifest, GPU_STAGE_IDENTITY} from '../config/gpuStageIdentity.js';
import {CORE_MODEL, CORE_DIGEST} from './coreModelIdentity.js';
import {SiwcLocalProvider} from './siwcLocal.js';
import {configuredGeminiCoreProvider} from './geminiCoreProvider.js';
export {CORE_MODEL, CORE_DIGEST} from './coreModelIdentity.js';
export const CORE_MODEL_OPTIONS = { temperature: 0, num_ctx: 16384, num_predict: 2048 };
export const NATIVE_MODEL_OPTIONS = {...CORE_MODEL_OPTIONS, num_predict: 256};
export type CoreModelMetrics = Partial<Record<'total_duration'|'load_duration'|'prompt_eval_count'|'prompt_eval_duration'|'eval_count'|'eval_duration',number>>;
export const CORE_DECISION_SCHEMA = { type: 'object', additionalProperties: false, required: ['kind', 'name'], properties: { kind: { type: 'string', enum: ['core'] }, name: { type: 'string', enum: CORE_OPERATIONS } } };
/** Pure production serializer, also inspected offline without touching Ollama. */
export function serializeCoreRequest(input:ProviderRequest, modelName = CORE_MODEL, numCtx = CORE_MODEL_OPTIONS.num_ctx){
 const schema=input.responseSchema===NATURAL_RESPONSE_SCHEMA||input.responseSchema===GROUNDED_RESPONSE_SCHEMA||input.responseSchema===MODEL_ADVISORY_SCHEMA||isTravelPlanSchema(input.responseSchema)?input.responseSchema:CORE_DECISION_SCHEMA;
 const baseOptions=input.profile==='native_consultation'&&schema!==CORE_DECISION_SCHEMA?NATIVE_MODEL_OPTIONS:CORE_MODEL_OPTIONS;
 const options={...baseOptions, num_ctx: numCtx};
 const body=JSON.stringify({model:modelName,stream:false,format:schema===CORE_DECISION_SCHEMA?'json':schema,options,messages:[{role:'system',content:input.system+(schema===CORE_DECISION_SCHEMA?'\nSelect one operation. Schema: ':'\nReturn JSON for schema: ')+JSON.stringify(schema)},...input.messages]});
 if(Buffer.byteLength(JSON.stringify(input))>12288||Buffer.byteLength(body)>12288)throw new HttpError(400,'Yêu cầu quá dài.','AGENT_INPUT_TOKEN_LIMIT');return body;
}
export class CoreOllamaProvider implements LlmProvider {
    readonly configured = true;
    readonly external = false;
    readonly kind = 'ollama' as const;
    private readonly baseUrl:string;
    constructor(private fetcher: typeof fetch = fetch, endpoint='http://127.0.0.1:11434',
        private observe?: (metrics:CoreModelMetrics)=>void,private allowDockerHostGateway=false,private expectedDigest=CORE_DIGEST,private modelName=CORE_MODEL,private numCtx=CORE_MODEL_OPTIONS.num_ctx) { this.baseUrl=localOllamaUrl(endpoint,allowDockerHostGateway); }
    async generate(input: ProviderRequest, outer: AbortSignal) { const signal = AbortSignal.any([outer, AbortSignal.timeout(15000)]); try {
        signal.throwIfAborted();
        if (Buffer.byteLength(JSON.stringify(input)) > 12288)
            throw new HttpError(400, 'Yêu cầu quá dài.', 'AGENT_INPUT_TOKEN_LIMIT');
        const body=serializeCoreRequest(input, this.modelName, this.numCtx);
        await assertOllamaReady({ baseUrl: this.baseUrl, model: this.modelName, modelDigest: this.expectedDigest,allowDockerHostGateway:this.allowDockerHostGateway }, this.fetcher, signal, this.numCtx, () => { });
        signal.throwIfAborted();
        const schema = input.responseSchema === NATURAL_RESPONSE_SCHEMA || input.responseSchema === GROUNDED_RESPONSE_SCHEMA || input.responseSchema === MODEL_ADVISORY_SCHEMA || isTravelPlanSchema(input.responseSchema) ? input.responseSchema : CORE_DECISION_SCHEMA;
        const e = await externalJson(this.fetcher, this.baseUrl+'/api/chat', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body }, 65536);
        try{
            this.observe?.(Object.fromEntries(['total_duration','load_duration','prompt_eval_count','prompt_eval_duration','eval_count','eval_duration']
                .filter(key=>Number.isSafeInteger(e?.[key])&&e[key]>=0).map(key=>[key,e[key]])));
        }catch{/* A metrics sink cannot change the provider decision. */}
        if (e.done !== true || e.done_reason !== 'stop' || e.model!==undefined&&e.model!==this.modelName ||
            e.message?.role !== 'assistant' || typeof e.message?.content !== 'string' ||
            e.message.tool_calls!=null&&(!Array.isArray(e.message.tool_calls)||e.message.tool_calls.length))
            throw Error('INVALID_ENVELOPE');
        const d = JSON.parse(e.message.content);
        assertStructuredOutput(schema,d);
        if (!d || (schema === CORE_DECISION_SCHEMA ? Object.keys(d).length !== 2 || d.kind !== 'core' || !CORE_OPERATIONS.includes(d.name) : schema === NATURAL_RESPONSE_SCHEMA ? d.kind !== 'natural' : schema===MODEL_ADVISORY_SCHEMA?d.kind!=='advisory':isTravelPlanSchema(schema)?d.kind!=='travel_plan':d.kind !== 'grounded'))
            throw Error('INVALID_DECISION');
        signal.throwIfAborted();
        return d;
    }
    catch (e) {
        if (signal.aborted)
            throw new HttpError(504, 'Model chưa phản hồi kịp.', 'AGENT_TIMEOUT');
        if (e instanceof HttpError && e.code?.startsWith('AGENT_'))
            throw e;
        if (e instanceof HttpError && e.statusCode === 429)
            throw new HttpError(429, 'Model đạt hạn mức.', 'AGENT_PROVIDER_QUOTA');
        if (e instanceof TypeError || e instanceof HttpError && e.code==='EXTERNAL_UNAVAILABLE')
            throw new HttpError(503, 'Ollama local chưa phản hồi.', 'AGENT_OLLAMA_UNAVAILABLE');
        throw new HttpError(502, 'Không nhận được quyết định Core hợp lệ.', 'AGENT_INVALID_PROVIDER_OUTPUT');
    } }
}
export function configuredCoreProvider(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): LlmProvider {
    if(env.LLM_PROVIDER==='gemini') return configuredGeminiCoreProvider(env,fetcher);
    if(env.SIWC_LOCAL_ENABLED==='true'&&env.NODE_ENV==='development'&&!env.TRAVELGO_DEPLOYMENT_MODE&&
       env.PORT==='5000'&&['127.0.0.1','localhost'].includes(env.DB_HOST||'')&&
       env.AGENT_CORE_LLM_ENABLED!=='true'&&env.LLM_LIVE_ENABLED!=='true') return new SiwcLocalProvider();
    if(env.TRAVELGO_DEPLOYMENT_MODE===GPU_STAGE_IDENTITY.mode){
        try{
            gpuStageManifest(env);
            if(!assertGpuStageModelActivation(env))return new UnconfiguredLlmProvider();
            return new CoreOllamaProvider(fetcher,env.OLLAMA_BASE_URL);
        }catch{return new UnconfiguredLlmProvider();}
    }
    const isLocalDev = env.NODE_ENV === 'development' && !env.TRAVELGO_DEPLOYMENT_MODE;
    const localDevModel = isLocalDev && env.OLLAMA_MODEL?.trim() ? env.OLLAMA_MODEL.trim() : CORE_MODEL;
    const localDevDigest = isLocalDev && /^[a-f0-9]{64}$/.test(env.OLLAMA_MODEL_DIGEST || '') ? env.OLLAMA_MODEL_DIGEST! : CORE_DIGEST;
    const localDevCtx = isLocalDev ? 4096 : CORE_MODEL_OPTIONS.num_ctx;
    if(env.AGENT_CORE_LLM_ENABLED==='true'&&env.LLM_LIVE_ENABLED==='true'&&env.LLM_USAGE_APPROVED==='true'&&
        env.LLM_PROVIDER==='ollama'&&env.OLLAMA_LOCAL_ONLY_CONFIRMED==='true'&&env.OLLAMA_MODEL===localDevModel&&env.OLLAMA_MODEL_DIGEST===localDevDigest){
        try{const demo=env.TRAVELGO_DEPLOYMENT_MODE==='local-demo-2142';if(demo)assertLocalDemoModelActivation(env);return new CoreOllamaProvider(fetcher,env.OLLAMA_BASE_URL,undefined,demo,localDevDigest,localDevModel,localDevCtx);}
        catch{/* Invalid endpoint leaves the provider disabled. */}
    }
    return new UnconfiguredLlmProvider();
}

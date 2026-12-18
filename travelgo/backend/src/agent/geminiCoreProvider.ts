import { HttpError } from '../utils/httpError.js';
import { externalJson } from '../services/externalJson.js';
import { assertStructuredOutput } from './structuredOutput.js';
import { CORE_OPERATIONS } from './coreInput.js';
import { NATURAL_RESPONSE_SCHEMA } from './vietnameseConversation.js';
import { GROUNDED_RESPONSE_SCHEMA } from './naturalGrounding.js';
import { MODEL_ADVISORY_SCHEMA } from './modelAdvisory.js';
import { TRAVEL_PLAN_SCHEMA,isTravelPlanSchema } from './boundedTravelOrchestration.js';
import { GEMINI_ADAPTIVE_DECISION_SCHEMA } from './geminiAdaptiveDecision.js';
import { UnconfiguredLlmProvider, type LlmProvider, type ProviderRequest } from './provider.js';
import { GEMINI_USAGE } from './geminiUsage.js';
import { extractGeminiCandidateText, geminiGenerateContentUrl, PUBLIC_GEMINI_MODEL } from './geminiFunctionProvider.js';
import { LIVE_LIMITS } from './liveProvider.js';
import { assertAiCatalogReadonlyConfig } from '../config/aiCatalogDatabase.js';
import { LOCAL_GEMINI_IDENTITY, localGeminiManifest } from '../config/localGeminiIdentity.js';

const coreSchema = { type:'object',additionalProperties:false,required:['kind','name'],properties:{kind:{type:'string',enum:['core']},name:{type:'string',enum:CORE_OPERATIONS}} };
const allowedSchemas:readonly unknown[]=[NATURAL_RESPONSE_SCHEMA,GROUNDED_RESPONSE_SCHEMA,MODEL_ADVISORY_SCHEMA,TRAVEL_PLAN_SCHEMA,GEMINI_ADAPTIVE_DECISION_SCHEMA];
const bad=(code:string,status=502)=>new HttpError(status,'Gemini chưa xử lý được yêu cầu. Vui lòng thử lại.',code);
// Gemini accepts JSON Schema. Convert the existing local-only const keyword to its equivalent enum.
function geminiSchema(value:any):any {
  if(Array.isArray(value))return value.map(geminiSchema);
  if(!value||typeof value!=='object')return value;
  if(Object.hasOwn(value,'const'))return {type:value.const===null?'null':typeof value.const,enum:[value.const]};
  return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,geminiSchema(item)]));
}
function safeText(value:string){
  if(/(?:password|mật khẩu|mat khau|otp|authorization|bearer\s|api[_ -]?key|refresh[_ -]?token|smtp|eyJ[A-Za-z0-9_-]{20}|AIza[A-Za-z0-9_-]{35}|sk-(?:proj-)?[A-Za-z0-9_-]{20,})/iu.test(value))throw bad('AGENT_PRIVATE_INPUT_REJECTED',400);
  return value.replace(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi,'[email đã ẩn]')
    .replace(/(?:\+84|0)\d{9,10}\b/g,'[số điện thoại đã ẩn]');
}
export class GeminiCoreProvider implements LlmProvider {
  readonly configured=true;
  readonly external=true;
  readonly kind='gemini' as const;
  readonly capabilities={boundedReadTools:true,nativeConsultation:true} as const;
  constructor(private readonly key:string,private readonly model:string,private readonly timeoutMs:number,
    private readonly maxOutputTokens:number,private readonly fetcher:typeof fetch=fetch){}
  async generate(input:ProviderRequest,outer:AbortSignal):Promise<unknown>{
    const schema=allowedSchemas.includes(input.responseSchema)||isTravelPlanSchema(input.responseSchema)?input.responseSchema:coreSchema;
    const system=safeText(input.system);
    const messages=input.messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:safeText(m.content)}]}));
    if(Buffer.byteLength(JSON.stringify({system,messages,schema}))>LIVE_LIMITS.inputTokens)throw bad('AGENT_INPUT_TOKEN_LIMIT',400);
    const signal=AbortSignal.any([outer,AbortSignal.timeout(this.timeoutMs)]);
    try{
      signal.throwIfAborted();
      const envelope=await externalJson(this.fetcher,geminiGenerateContentUrl(this.model),{
        method:'POST',signal,headers:{'Content-Type':'application/json','x-goog-api-key':this.key},
        body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:messages,
          generationConfig:{temperature:0,maxOutputTokens:this.maxOutputTokens,...(this.model.includes('3.5-flash-lite')?{thinkingConfig:{thinkingLevel:'MINIMAL'}}:{}),responseMimeType:'application/json',responseJsonSchema:geminiSchema(schema)}})
      },LIVE_LIMITS.responseBytes);
      const extracted=extractGeminiCandidateText(envelope,LIVE_LIMITS.decisionBytes);
      if(extracted.ok===false)throw bad(extracted.code);
      const usage=envelope.usageMetadata;
      const thoughts=usage?.thoughtsTokenCount??0;
      if(!Number.isSafeInteger(usage?.promptTokenCount)||usage.promptTokenCount<0||usage.promptTokenCount>LIVE_LIMITS.inputTokens||
        !Number.isSafeInteger(usage?.candidatesTokenCount)||usage.candidatesTokenCount<0||
        !Number.isSafeInteger(thoughts)||thoughts<0||usage.candidatesTokenCount+thoughts>this.maxOutputTokens||
        !Number.isSafeInteger(usage?.totalTokenCount)||usage.totalTokenCount<usage.promptTokenCount+usage.candidatesTokenCount+thoughts)
        throw bad('AGENT_PROVIDER_USAGE_INVALID');
      const parsed=JSON.parse(extracted.text);
      assertStructuredOutput(schema as object,parsed);
      Object.defineProperty(parsed,GEMINI_USAGE,{value:{input:usage.promptTokenCount,output:usage.candidatesTokenCount+thoughts,total:usage.totalTokenCount}});
      signal.throwIfAborted();
      return parsed;
    }catch(error){
      if(signal.aborted)throw bad('AGENT_TIMEOUT',504);
      if(error instanceof HttpError){
        if(error.statusCode===429||error.code==='EXTERNAL_QUOTA')throw bad('AGENT_PROVIDER_QUOTA',429);
        if(error.code==='EXTERNAL_UNAVAILABLE')throw bad('AGENT_PROVIDER_UNAVAILABLE',503);
        throw error;
      }
      throw bad('AGENT_INVALID_PROVIDER_OUTPUT');
    }
  }
}
class UnconfiguredGeminiCoreProvider extends UnconfiguredLlmProvider { readonly kind='gemini' as const; }
export const DEFAULT_GEMINI_CORE_MODEL = PUBLIC_GEMINI_MODEL;
export function configuredGeminiCoreProvider(env:NodeJS.ProcessEnv=process.env,fetcher:typeof fetch=fetch):LlmProvider{
  const number=(raw:string|undefined,min:number,max:number)=>raw&&/^\d+$/.test(raw)&&+raw>=min&&+raw<=max?+raw:undefined;
  const timeout=number(env.GEMINI_TIMEOUT_MS,1000,LIVE_LIMITS.timeoutMs),tokens=number(env.GEMINI_MAX_OUTPUT_TOKENS,128,LIVE_LIMITS.outputTokens);
  const localDev = env.NODE_ENV === 'development' && !env.TRAVELGO_DEPLOYMENT_MODE;
  if(env.LLM_PROVIDER!=='gemini'||env.GEMINI_CORE_ENABLED!=='true'||env.LLM_LIVE_ENABLED!=='true'||
    env.LLM_USAGE_APPROVED!=='true'||env.LLM_EXTERNAL_PROCESSING_APPROVED!=='true'||
    env.GEMINI_BUDGET_APPROVED!=='true'||(!localDev && env.AGENT_SHARED_STATE_MODE!=='postgres')||
    !env.GEMINI_API_KEY?.trim()||!/^[A-Za-z0-9._-]{1,120}$/.test(env.GEMINI_MODEL||'')||
    !timeout||!tokens)return new UnconfiguredGeminiCoreProvider();
  if(env.TRAVELGO_DEPLOYMENT_MODE===LOCAL_GEMINI_IDENTITY.mode||env.AI_CATALOG_READONLY_REQUIRED==='true'){
    try{
      if(env.TRAVELGO_DEPLOYMENT_MODE===LOCAL_GEMINI_IDENTITY.mode)localGeminiManifest(env);
      assertAiCatalogReadonlyConfig(env);
    }catch{return new UnconfiguredGeminiCoreProvider();}
  }
  return new GeminiCoreProvider(env.GEMINI_API_KEY,env.GEMINI_MODEL!,timeout,tokens,fetcher);
}

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Request, Response } from 'express';
import type { LlmProvider, ProviderRequest } from './provider.js';
import { HttpError } from '../utils/httpError.js';
import { assertStructuredOutput } from './structuredOutput.js';
import { readSiwcVault, writeSiwcVault } from './siwcVault.js';

const issuer = 'https://auth.openai.com';
const resource = 'https://api.openai.com/v1';
const callback = 'http://127.0.0.1:5000/auth/callback';
const schemaDefault = {type:'object',additionalProperties:false,required:['kind','name'],
  properties:{kind:{const:'core'},name:{type:'string',minLength:1,maxLength:80}}};
const enabled = () => process.env.LLM_PROVIDER !== 'gemini' && process.env.SIWC_LOCAL_ENABLED === 'true' && process.env.NODE_ENV === 'development' &&
  !process.env.TRAVELGO_DEPLOYMENT_MODE && process.env.PORT === '5000' &&
  ['127.0.0.1','localhost'].includes(process.env.DB_HOST || '') &&
  process.env.AGENT_CORE_LLM_ENABLED !== 'true' && process.env.LLM_LIVE_ENABLED !== 'true';
type Pending = {owner:string;state:string;nonce:string;verifier:string;expires:number;clientId?:string;subject?:string};
type Registered = {owner:string;subject:string;clientId:string;email?:string};
type Connection = Registered & {accessToken:string;refreshToken:string;expires:number;scopes:Set<string>;model:string};
const pending=new Map<string,Pending>();
const registered=new Map<string,Registered>();
const connections=new Map<string,Connection>();
const loaded=new Set<string>();
const refreshing=new Map<string,Promise<Connection>>();
const b64 = (value:Buffer) => value.toString('base64url');
const same = (a:string,b:string) => {const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const fail = (code:string,status=503) => new HttpError(status,'Kết nối ChatGPT chưa sẵn sàng.',code);
const requireLocal = () => {if(!enabled()) throw fail('AGENT_SIWC_DISABLED',403);};
function validRegistration(value:any):value is Registered {
  return value&&typeof value.owner==='string'&&typeof value.subject==='string'&&
    typeof value.clientId==='string'&&/^oaiapp_[A-Za-z0-9_-]+$/.test(value.clientId)&&
    (value.email===undefined||typeof value.email==='string');
}
function ensureLoaded(owner:string) {
  if(loaded.has(owner)||!enabled()) return;
  const saved=readSiwcVault(owner) as any;
  loaded.add(owner);
  if(!saved) return;
  if(saved.version!==1||!validRegistration(saved.registered)||saved.registered.owner!==owner)
    throw fail('AGENT_SIWC_VAULT_INVALID');
  registered.set(owner,saved.registered);
  const c=saved.connection;
  if(c===null) return;
  if(!validRegistration(c)) throw fail('AGENT_SIWC_VAULT_INVALID');
  const token=c as Connection & {scopes:string[]};
  if(token.owner!==owner||token.subject!==saved.registered.subject||
      token.clientId!==saved.registered.clientId||typeof token.accessToken!=='string'||typeof token.refreshToken!=='string'||
      !Number.isFinite(token.expires)||!Array.isArray(token.scopes)||!token.scopes.includes('chatgpt.tokens.use.direct')||
      typeof token.model!=='string'||!/^[\w.:-]+$/.test(token.model)) throw fail('AGENT_SIWC_VAULT_INVALID');
  connections.set(owner,{...token,scopes:new Set(token.scopes)});
}
function saveState(owner:string,nextRegistered:Registered|undefined=registered.get(owner),nextConnection:Connection|null=connections.get(owner)??null) {
  if(!nextRegistered) return;
  writeSiwcVault(owner,{version:1,registered:nextRegistered,
    connection:nextConnection?{...nextConnection,scopes:[...nextConnection.scopes]}:null});
}
async function fetchJson(url:string,init?:RequestInit,limit=1048576):Promise<any> {
  const r=await fetch(url,{...init,signal:AbortSignal.timeout(10000)});
  const size=Number(r.headers.get('content-length')||0);
  if(size>limit) throw fail('AGENT_INVALID_PROVIDER_OUTPUT',502);
  const raw=await r.text();
  if(raw.length>limit||!r.ok) throw fail(r.status===429?'AGENT_PROVIDER_QUOTA':'AGENT_PROVIDER_UNAVAILABLE',r.status===429?429:503);
  try{return JSON.parse(raw);}catch{throw fail('AGENT_INVALID_PROVIDER_OUTPUT',502);}
}
function hostId() {
  const file=path.resolve(__dirname,'../../../.local/siwc/host-id');
  mkdirSync(path.dirname(file),{recursive:true});
  try{const v=readFileSync(file,'utf8').trim();if(/^urn:uuid:[0-9a-f-]{36}$/i.test(v)) return v;}catch{}
  const v='urn:uuid:'+randomUUID();
  try{writeFileSync(file,v,{flag:'wx',mode:0o600});return v;}
  catch{const existing=readFileSync(file,'utf8').trim();if(/^urn:uuid:[0-9a-f-]{36}$/i.test(existing)) return existing;throw fail('AGENT_SIWC_HOST_INVALID');}
}
export async function siwcStatus(owner:string) {
  if(!enabled()) return {enabled:false,connected:false};
  try{
    const c=await validToken(owner);
    return {enabled:true,connected:true,email:c.email,model:c.model};
  }catch{
    return {enabled:true,connected:false};
  }
}
export function siwcStart(owner:string) {
  requireLocal();
  ensureLoaded(owner);
  const state=b64(randomBytes(32)),nonce=b64(randomBytes(32)),verifier=b64(randomBytes(32));
  const prior=registered.get(owner);
  for(const [key,value] of pending) if(value.owner===owner||value.expires<Date.now()) pending.delete(key);
  pending.set(state,{owner,state,nonce,verifier,expires:Date.now()+300000,clientId:prior?.clientId,subject:prior?.subject});
  const query=new URLSearchParams({client_id:prior?.clientId??'dynamic_agent_client',ext_agent_host_id:hostId(),
    response_type:'code',redirect_uri:callback,scope:'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct',
    resource,state,nonce,code_challenge_method:'S256',code_challenge:b64(createHash('sha256').update(verifier).digest())});
  if(prior?.email) query.set('login_hint',prior.email);
  if(!prior) query.set('agent_name_hint','TravelGo Local');
  return {url:issuer+'/api/accounts/authorize?'+query.toString()};
}
export async function siwcCallback(req:Request,res:Response) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'");
  const state=typeof req.query.state==='string'?req.query.state:'';
  const attempt=pending.get(state);
  pending.delete(state);
  const done=(message:string,status=200)=>res.status(status).type('html').send(
    '<!doctype html><meta charset="utf-8"><title>TravelGo</title><p>'+message+
    '</p><a href="http://127.0.0.1:3000/assistant">Quay lại TravelGo</a>');
  if(!enabled()||!attempt||attempt.expires<Date.now()||!same(state,attempt.state))
    return done('Phiên kết nối không hợp lệ hoặc đã hết hạn.',400);
  if(req.query.error) return done('Bạn đã hủy kết nối ChatGPT.',400);
  const returnedId=req.query.client_id;
  const clientId=attempt.clientId??returnedId;
  if(typeof req.query.code!=='string'||typeof clientId!=='string'||!/^oaiapp_[A-Za-z0-9_-]+$/.test(clientId)||
      (returnedId!==undefined&&returnedId!==clientId)) return done('Thiếu thông tin xác thực hợp lệ.',400);
  try{
    const token=await fetchJson(issuer+'/api/accounts/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'authorization_code',client_id:clientId,code:req.query.code,
        code_verifier:attempt.verifier,redirect_uri:callback,resource})},16384);
    if(typeof token.access_token!=='string'||typeof token.refresh_token!=='string'||typeof token.id_token!=='string'||
      String(token.token_type).toLowerCase()!=='bearer'||typeof token.scope!=='string'||
      !token.scope.split(' ').includes('chatgpt.tokens.use.direct')) throw fail('AGENT_SIWC_PERMISSION_REQUIRED',403);
    const discovery=await fetchJson(issuer+'/.well-known/openid-configuration');
    if(typeof discovery.jwks_uri!=='string'||!discovery.jwks_uri.startsWith(issuer+'/')) throw fail('AGENT_SIWC_IDENTITY_INVALID',403);
    const verified=await jwtVerify(token.id_token,createRemoteJWKSet(new URL(discovery.jwks_uri)),{issuer,audience:clientId});
    if(verified.payload.nonce!==attempt.nonce||typeof verified.payload.sub!=='string'||
       (attempt.subject&&attempt.subject!==verified.payload.sub)) throw fail('AGENT_SIWC_IDENTITY_INVALID',403);
    const models=await fetchJson(resource+'/models',{headers:{Authorization:'Bearer '+token.access_token}});
    const model=Array.isArray(models.models)?models.models.find((m:any)=>m?.visibility==='list'&&
      typeof m.slug==='string'&&/^[\w.:-]+$/.test(m.slug))?.slug:undefined;
    if(!model) throw fail('AGENT_SIWC_MODEL_UNAVAILABLE');
    const nextRegistered:Registered={owner:attempt.owner,subject:verified.payload.sub,clientId,
      email:typeof verified.payload.email==='string'?verified.payload.email:undefined};
    const nextConnection:Connection={...nextRegistered,accessToken:token.access_token,refreshToken:token.refresh_token,
      expires:Date.now()+Math.min(Number(token.expires_in)||3600,3600)*1000,
      scopes:new Set(token.scope.split(' ')),model};
    saveState(attempt.owner,nextRegistered,nextConnection);
    registered.set(attempt.owner,nextRegistered);
    connections.set(attempt.owner,nextConnection);
    return done('Đã kết nối ChatGPT với TravelGo Local. Bạn có thể quay lại trợ lý.');
  }catch{return done('Chưa hoàn tất kết nối ChatGPT. Hãy quay lại TravelGo và thử lại.',502);}
}
async function validToken(owner:string):Promise<Connection> {
  requireLocal();
  ensureLoaded(owner);
  const c=connections.get(owner);
  if(!c||!c.scopes.has('chatgpt.tokens.use.direct')) throw fail('AGENT_SIWC_NOT_CONNECTED',403);
  if(c.expires>Date.now()+60000) return c;
  let task=refreshing.get(owner);
  if(!task){task=refreshConnection(c).finally(()=>{refreshing.delete(owner);});refreshing.set(owner,task);}
  return task;
}
async function refreshConnection(c:Connection):Promise<Connection> {
  let response:globalThis.Response;
  try{
    response=await fetch(issuer+'/api/accounts/oauth/token',{method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'refresh_token',client_id:c.clientId,
        refresh_token:c.refreshToken,resource}),signal:AbortSignal.timeout(10000)});
  }catch{throw fail('AGENT_SIWC_REFRESH_UNAVAILABLE');}
  const raw=await response.text();
  if(raw.length>16384) throw fail('AGENT_SIWC_REFRESH_UNAVAILABLE');
  let token:any;try{token=JSON.parse(raw);}catch{token={};}
  if(!response.ok){
    if(response.status===400&&token.error==='invalid_grant'){
      saveState(c.owner,registered.get(c.owner),null);connections.delete(c.owner);
      throw fail('AGENT_SIWC_REAUTH_REQUIRED',403);
    }
    throw fail('AGENT_SIWC_REFRESH_UNAVAILABLE');
  }
  if(typeof token.access_token!=='string'||typeof token.refresh_token!=='string'||
      String(token.token_type).toLowerCase()!=='bearer'||
      typeof token.scope!=='string'||!token.scope.split(' ').includes('chatgpt.tokens.use.direct'))
    throw fail('AGENT_SIWC_REFRESH_INVALID');
  const renewed:Connection={...c,accessToken:token.access_token,refreshToken:token.refresh_token,
    scopes:new Set(token.scope.split(' ')),expires:Date.now()+Math.min(Number(token.expires_in)||3600,3600)*1000};
  saveState(c.owner,registered.get(c.owner),renewed);
  connections.set(c.owner,renewed);
  return renewed;
}
export async function siwcDisconnect(owner:string) {
  requireLocal();ensureLoaded(owner);
  let remoteRevocationConfirmed=false;
  const c=connections.get(owner);
  if(c){
    try{
      const discovery=await fetchJson(issuer+'/.well-known/openid-configuration');
      if(typeof discovery.revocation_endpoint!=='string'||!discovery.revocation_endpoint.startsWith(issuer+'/'))
        throw fail('AGENT_SIWC_REVOCATION_INVALID');
      const r=await fetch(discovery.revocation_endpoint,{method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({token:c.refreshToken,token_type_hint:'refresh_token',client_id:c.clientId}),
        signal:AbortSignal.timeout(10000)});
      remoteRevocationConfirmed=r.status===200;
    }catch{}
    connections.delete(owner);
    saveState(owner,registered.get(owner),null);
  }
  for(const [key,value] of pending) if(value.owner===owner) pending.delete(key);
  return {disconnected:true,remoteRevocationConfirmed};
}
export class SiwcLocalProvider implements LlmProvider {
  readonly external=true;
  readonly kind='siwc' as const;
  get configured(){return false;}
  configuredFor(owner:string){if(!enabled())return false;ensureLoaded(owner);const c=connections.get(owner);return !!c?.model&&!!c.refreshToken;}
  async generate(input:ProviderRequest,signal:AbortSignal):Promise<unknown>{
    if(!input.ownerId) throw fail('AGENT_SIWC_OWNER_REQUIRED',403);
    const c=await validToken(input.ownerId),schema=input.responseSchema??schemaDefault;
    const request={model:c.model,instructions:input.system+'\nReturn only a JSON object matching this schema: '+JSON.stringify(schema),
      input:input.messages.map(m=>({role:m.role==='assistant'?'assistant':'user',content:m.content})),store:false,stream:true};
    if(Buffer.byteLength(JSON.stringify(request))>12288) throw fail('AGENT_INPUT_TOKEN_LIMIT',400);
    const r=await fetch(resource+'/responses',{method:'POST',headers:{Authorization:'Bearer '+c.accessToken,'Content-Type':'application/json'},
      body:JSON.stringify(request),signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
    if(!r.ok||!r.body) throw fail(r.status===429?'AGENT_PROVIDER_QUOTA':'AGENT_PROVIDER_UNAVAILABLE',r.status===429?429:503);
    const reader=r.body.getReader(),decoder=new TextDecoder();
    let buffer='',output='',complete=false;
    try{
      while(true){
        const next=await reader.read();if(next.done)break;
        buffer+=decoder.decode(next.value,{stream:true}).replace(/\r\n/g,'\n');
        if(buffer.length>65536) throw fail('AGENT_INVALID_PROVIDER_OUTPUT',502);
        let end:number;
        while((end=buffer.indexOf('\n\n'))>=0){
          const event=buffer.slice(0,end);buffer=buffer.slice(end+2);
          const line=event.split('\n').find(x=>x.startsWith('data: '));if(!line)continue;
          let data:any;try{data=JSON.parse(line.slice(6));}catch{continue;}
          if(data.type==='response.output_text.delta'){output+=String(data.delta||'');if(output.length>16000) throw fail('AGENT_INVALID_PROVIDER_OUTPUT',502);}
          if(data.type==='response.completed') complete=true;
          if(['response.failed','response.incomplete','error'].includes(data.type)) throw fail('AGENT_PROVIDER_UNAVAILABLE');
        }
      }
    }finally{reader.releaseLock();}
    if(!complete) throw fail('AGENT_INVALID_PROVIDER_OUTPUT',502);
    let parsed:unknown;try{parsed=JSON.parse(output);}catch{throw fail('AGENT_INVALID_PROVIDER_OUTPUT',502);}
    assertStructuredOutput(schema as object,parsed);
    return parsed;
  }
}

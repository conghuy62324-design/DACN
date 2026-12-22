import { ENV } from '../config/env.js';
import { AgentLimits, type AgentRequestLimits } from './limits.js';
import { agentStateUnavailable, openAgentCoordination } from './postgresAgentLimits.js';

let postgres: ReturnType<typeof openAgentCoordination> | undefined;
const production=ENV.NODE_ENV==='production';
const mode=process.env.AGENT_SHARED_STATE_MODE;
const disabled: AgentRequestLimits={
  consume:()=>{throw agentStateUnavailable();},
  providerCall:async()=>{throw agentStateUnavailable();},
};
if(mode==='postgres'){
  try { postgres=openAgentCoordination(process.env,production); }
  catch { /* Configuration failures surface as protected-route 503s. */ }
}

// Production cannot opt into a fresh per-process allowance during an outage.
// Local limits are available only for existing development/test flows.
export const agentRequestLimits: AgentRequestLimits=postgres?.limits ??
  (!production&&process.env.TRAVELGO_DEPLOYMENT_MODE===undefined&&
    process.env.TRAVELGO_DEPLOYMENT_IDENTITY_FILE===undefined&&
    (mode===undefined||mode==='local')?new AgentLimits(localPerHour(),1):disabled);

/** Chỉ cho máy dev: AGENT_LOCAL_REQUESTS_PER_HOUR nới giới hạn để chạy bộ đánh giá; mặc định 20, tối đa 1000. */
function localPerHour(){const n=Number(process.env.AGENT_LOCAL_REQUESTS_PER_HOUR);return Number.isInteger(n)&&n>0?Math.min(n,1000):20;}

export async function closeAgentSharedState(){await postgres?.close();}

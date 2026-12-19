/** Frozen relevance labels are input data; do not revise after seeing retrieval output. */
export type RetrievalCase = { id:string; relevant:string[]; returned:string[]; latencyMs:number; constraintViolations:number; staleResults:number };
export type RetrievalMetrics = { queries:number; precisionAtK:number; recallAtK:number; mrr:number; ndcgAtK:number;
  meanLatencyMs:number; zeroResultRate:number; constraintViolationRate:number; staleResultRate:number };

export function evaluateRetrieval(cases:RetrievalCase[], k=5):RetrievalMetrics {
  if(!Array.isArray(cases)||!cases.length||!Number.isInteger(k)||k<1||k>20)throw Error('KG_EVALUATION_INPUT_INVALID');
  const total={precision:0,recall:0,mrr:0,ndcg:0,latency:0,zero:0,violations:0,stale:0,returned:0};
  for(const row of cases){
    if(!row.id||!Array.isArray(row.relevant)||!Array.isArray(row.returned)||!Number.isFinite(row.latencyMs)||row.latencyMs<0||
      !Number.isInteger(row.constraintViolations)||row.constraintViolations<0||!Number.isInteger(row.staleResults)||row.staleResults<0)
      throw Error('KG_EVALUATION_INPUT_INVALID');
    const relevant=new Set(row.relevant),result=[...new Set(row.returned)].slice(0,k);
    const hits=result.map(id=>relevant.has(id)?1:0),hitCount=hits.reduce((a,b)=>a+b,0);
    total.precision+=hitCount/k;
    total.recall+=relevant.size?hitCount/relevant.size:1;
    const first=hits.indexOf(1);if(first>=0)total.mrr+=1/(first+1);
    const dcg=hits.reduce((sum,hit,index)=>sum+hit/Math.log2(index+2),0);
    const ideal=Math.min(k,relevant.size);
    const idcg=Array.from({length:ideal},(_,i)=>1/Math.log2(i+2)).reduce((a,b)=>a+b,0);
    total.ndcg+=idcg?dcg/idcg:1;
    total.latency+=row.latencyMs;
    total.zero+=result.length===0?1:0;
    total.violations+=row.constraintViolations;
    total.stale+=row.staleResults;
    total.returned+=result.length;
  }
  const n=cases.length,denominator=Math.max(1,total.returned);
  return {queries:n,precisionAtK:total.precision/n,recallAtK:total.recall/n,mrr:total.mrr/n,
    ndcgAtK:total.ndcg/n,meanLatencyMs:total.latency/n,zeroResultRate:total.zero/n,
    constraintViolationRate:total.violations/denominator,staleResultRate:total.stale/denominator};
}

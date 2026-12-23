import {OPERATIONAL_MAX_AGE} from "./operational-quality.js";

// One bounded, shared cache for the selected train, direct search and onboard
// session. Never refresh the source's obtainedAt, even on a cache hit.
export const operationalKey=(number,date,proxyBase)=>JSON.stringify([proxyBase,String(number??"").trim(),date]);
export function createOperationalCache({lookup,now=()=>Date.now(),ttl=OPERATIONAL_MAX_AGE,maxEntries=50}){
 const cache=new Map(),pending=new Map();
 function peek(number,date,proxyBase){return cache.get(operationalKey(number,date,proxyBase))??null;}
 function get(number,date,proxyBase){
  const key=operationalKey(number,date,proxyBase),old=cache.get(key);
  if(pending.has(key))return pending.get(key);
  if(old&&now()-old.checkedAt<ttl)return Promise.resolve(old);
  const p=Promise.resolve().then(()=>lookup({number,date,proxyBase}))
   .then(data=>({data:data??null,checkedAt:now(),lastGood:data??old?.lastGood??null}),
         ()=>({data:null,checkedAt:now(),lastGood:old?.lastGood??null}))
   .then(result=>{
    cache.delete(key);cache.set(key,result);
    if(cache.size>maxEntries)cache.delete(cache.keys().next().value);
    return result;
   }).finally(()=>pending.delete(key));
  pending.set(key,p);return p;
 }
 return {get,peek};
}

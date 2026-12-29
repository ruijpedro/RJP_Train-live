import {useEffect,useState} from "react";
import {validOperationalLookup} from "./ip-operational.js";
import {lookupOperationalJourney} from "./operational-fallback.js";
import {fetchRemoteJson} from "./native-http.js";
import {isFreshOperational} from "./operational-quality.js";
import {createOperationalCache,operationalKey} from "./operational-cache.js";

// Two-minute refresh for a selected service, aligned with the Worker cache.
const shared=createOperationalCache({
 ttl:120000,
 lookup:options=>lookupOperationalJourney({...options,transport:fetchRemoteJson,preferCp:true})
});
// Poll only journeys deliberately selected by a user, whether the panel is
// expanded or following the train on the map. All consumers share the cache.
export function useOperationalJourney({number,date,proxyBase,enabled=true,refresh=true}){
 const n=String(number??"").trim(),key=operationalKey(n,date,proxyBase);
 const [result,setResult]=useState(null),[tick,setTick]=useState(0);
 let valid=false;
 try{validOperationalLookup(n,date);valid=enabled&&!!proxyBase;}catch{}
 useEffect(()=>{
  if(!valid)return;
  let active=true;
  const debounce=setTimeout(()=>shared.get(n,date,proxyBase).then(x=>{
   if(active)setResult({key,...x});
  }),700);
  const timer=refresh?setInterval(()=>setTick(t=>t+1),60000):null;
  return()=>{active=false;clearTimeout(debounce);if(timer)clearInterval(timer);};
 },[key,valid,refresh,tick]);
 const cached=valid?shared.peek(n,date,proxyBase):null;
 const own=valid&&result?.key===key?result:null;
 const current=cached&&(!own||cached.checkedAt>=own.checkedAt)?cached:own;
 const data=isFreshOperational(current?.data,{number:n,date})?current.data:null;
 return {current,data,pending:valid&&!current};
}

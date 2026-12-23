import React,{useEffect,useState} from "react";
import {ipPageUrl,validOperationalLookup} from "./ip-operational.js";
import {lookupOperationalJourney} from "./operational-fallback.js";
import {currentLisbon} from "./estimated-positions.js";
import {fetchRemoteJson} from "./native-http.js";
import {isFreshOperational,OPERATIONAL_MAX_AGE} from "./operational-quality.js";
import {selectDelay,delayLabel} from "../delay.js";
import JourneyTimeline from "./JourneyTimeline.jsx";
const cache=new Map(),pending=new Map();
const TTL=OPERATIONAL_MAX_AGE;
async function getOperational(number,date,proxyBase){
 const key=JSON.stringify([proxyBase,number,date]),old=cache.get(key);
 if(old&&Date.now()-old.checkedAt<TTL)return old;
 if(pending.has(key))return pending.get(key);
 const p=lookupOperationalJourney({number,date,proxyBase,transport:fetchRemoteJson,preferCp:true})
  .then(data=>({data,checkedAt:Date.now(),lastGood:data}))
  .catch(()=>({data:null,checkedAt:Date.now(),lastGood:old?.lastGood??null}))
  .then(x=>{cache.set(key,x);if(cache.size>50)cache.delete(cache.keys().next().value);return x})
  .finally(()=>pending.delete(key));
 pending.set(key,p);return p;
}
// One journey at a time; no automatic national scanning or GPS claims.
export default function OperationalPanel({number,date,proxyBase,expanded=false,onResult}){
 const day=date||currentLisbon().date;
 const n=String(number??"").trim();
 const key=JSON.stringify([proxyBase,n,day]);
 const [result,setResult]=useState(null),[tick,setTick]=useState(0),[open,setOpen]=useState(expanded);
 useEffect(()=>{let active=true;
  try{validOperationalLookup(n,day)}catch{return;}
  const debounce=setTimeout(()=>getOperational(n,day,proxyBase).then(x=>{if(active)setResult({key,...x})}),700);
  // Check expiration without increasing upstream request cadence.
  const timer=(open||onResult)?setInterval(()=>setTick(t=>t+1),60000):null;
  return()=>{active=false;clearTimeout(debounce);clearInterval(timer)};
 },[key,proxyBase,tick,open,onResult]);
 const current=result?.key===key?result:null;
 const ip=isFreshOperational(current?.data,{number:n,date:day})?current.data:null;
 const delay=selectDelay(null,ip,{number:n,date:day});
 useEffect(()=>{onResult?.(ip)},[ip,onResult]);
 let url;try{url=ipPageUrl(n,day)}catch{return null;}
 return <details className="jpOperationalCompact" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Fontes operacionais e consulta oficial</summary>
  <section className="etaSection" aria-label="Informação operacional">
  {!current?<small>A consultar fontes operacionais…</small>:!ip?<><small>Sem informação operacional recente. Mantêm-se as restantes fontes.</small>{current.lastGood&&<p className="etaNote">Última consulta utilizável: {new Date(current.lastGood.obtainedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"})} · {current.lastGood.source} (histórico, não usado como atual).</p>}</>:<>
   <p>{ip.origin||"—"} → {ip.destination||"—"}</p>
   <p>Fonte do percurso: <b>{ip.source}</b></p>
   <p>Atraso: <b>{delayLabel(delay)}</b>{delay.source&&<> · {delay.source}</>}</p>
   {ip.comparison&&<small>IP consultada às {new Date(ip.comparison.obtainedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"})}: {ip.comparison.delayMinutes==null?"atraso não indicado":ip.comparison.delayMinutes+" min"}{delay.conflict?" · divergência entre fontes":""}. Não são votos independentes.</small>}
   <p>Última estação indicada: {ip.lastReportedStation||"Não indicada"}</p>
   <small>Consultado: {new Date(ip.obtainedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"})} · informação operacional, não GPS.</small>
   {!onResult&&<JourneyTimeline operational={ip} number={n} date={day} now={Date.now()} delay={delay}/>}
  </>}
  <a className="jpOperationalLink" href={url} target="_blank" rel="noreferrer">Consulta oficial IP</a>
  <a className="jpOperationalLink" href={day===currentLisbon().date?"https://trainstatus.pt/train/"+n:"https://trainstatus.pt/"} target="_blank" rel="noreferrer">Consulta Train Status PT{day!==currentLisbon().date?" (selecionar data)":""}</a>
 </section></details>;
}

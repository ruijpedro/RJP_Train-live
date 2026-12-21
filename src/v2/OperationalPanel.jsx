import React,{useEffect,useState} from "react";
import {lookupIpJourney,ipPageUrl,validOperationalLookup} from "./ip-operational.js";
import {currentLisbon} from "./estimated-positions.js";
import {fetchRemoteJson} from "./native-http.js";
const cache=new Map(),pending=new Map();
const TTL=5*60*1000;
async function getIp(number,date,proxyBase){
 const key=number+":"+date,old=cache.get(key);
 if(old&&Date.now()-old.checkedAt<TTL)return old;
 if(pending.has(key))return pending.get(key);
 const p=lookupIpJourney({number,date,proxyBase,transport:fetchRemoteJson})
  .then(data=>({data,checkedAt:Date.now()}))
  .catch(()=>({data:null,checkedAt:Date.now()}))
  .then(x=>{cache.set(key,x);if(cache.size>50)cache.delete(cache.keys().next().value);return x})
  .finally(()=>pending.delete(key));
 pending.set(key,p);return p;
}
// One journey at a time; no automatic national scanning or GPS claims.
export default function OperationalPanel({number,date,proxyBase,expanded=false}){
 const day=date||currentLisbon().date;
 const n=String(number??"").trim();
 const key=n+":"+day;
 const [result,setResult]=useState(null),[tick,setTick]=useState(0),[open,setOpen]=useState(expanded);
 useEffect(()=>{if(!open)return;let active=true;
  try{validOperationalLookup(n,day)}catch{return;}
  const debounce=setTimeout(()=>getIp(n,day,proxyBase).then(x=>{if(active)setResult({key,...x})}),700);
  const timer=setInterval(()=>setTick(t=>t+1),TTL);return()=>{active=false;clearTimeout(debounce);clearInterval(timer)};
 },[key,proxyBase,tick,open]);
 let url;try{url=ipPageUrl(n,day)}catch{return null;}
 const current=result?.key===key?result:null,ip=current?.data;
 return <details className="jpOperationalCompact" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Informação operacional complementar</summary>
  <section className="etaSection" aria-label="Informação operacional IP">
  {!current?<small>A consultar a IP…</small>:!ip?<small>Sem resposta IP utilizável. As restantes fontes continuam ativas.</small>:<>
   <p>{ip.origin||"—"} → {ip.destination||"—"}</p>
   <p>Estado IP: {ip.status||"Não indicado"}{ip.delayMinutes!==null?" · atraso "+ip.delayMinutes+" min":""}</p>
   <p>Última estação assinalada pela IP: {ip.lastReportedStation||"Não indicada"}</p>
   <small>Consultado: {new Date(ip.obtainedAt).toLocaleTimeString("pt-PT")} · não é GPS.</small>
   <details><summary>Percurso IP ({ip.stops.length} estações)</summary><div className="etaStops">{ip.stops.map((s,i)=><div className="etaStop" key={i}><b>{s.station}</b><span>{s.programmed||"—"}</span><small>{s.passed===true?"Passagem assinalada":s.observations||"Sem indicação de passagem"}</small></div>)}</div></details>
  </>}
  <a className="jpOperationalLink" href={url} target="_blank" rel="noreferrer">Consulta oficial IP</a>
  <a className="jpOperationalLink" href={day===currentLisbon().date?"https://trainstatus.pt/train/"+n:"https://trainstatus.pt/"} target="_blank" rel="noreferrer">Consulta Train Status PT{day!==currentLisbon().date?" (selecionar data)":""}</a>
 </section></details>;
}

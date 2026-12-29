import React,{useEffect,useState} from "react";
import {ipPageUrl} from "./ip-operational.js";
import {currentLisbon} from "./estimated-positions.js";
import {selectDelay,delayLabel} from "../delay.js";
import JourneyTimeline from "./JourneyTimeline.jsx";
import {useOperationalJourney} from "./use-operational-journey.js";
// One journey at a time; no automatic national scanning or GPS claims.
export default function OperationalPanel({number,date,proxyBase,expanded=false,onResult}){
 const day=date||currentLisbon().date;
 const n=String(number??"").trim();
 const [open,setOpen]=useState(expanded);
 const {current,data:ip}=useOperationalJourney({number:n,date:day,proxyBase,refresh:open||!!onResult});
 const delay=selectDelay(null,ip,{number:n,date:day});
 useEffect(()=>{onResult?.(ip)},[ip,onResult]);
 let url;try{url=ipPageUrl(n,day)}catch{return null;}
 return <details className="jpOperationalCompact" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Fontes operacionais e consulta oficial</summary>
  <section className="etaSection" aria-label="Informação operacional">
  {!current?<small>A consultar fontes operacionais…</small>:!ip?<><small>Sem informação operacional recente. Mantêm-se as restantes fontes.</small>{current.lastGood&&<p className="etaNote">Última consulta utilizável: {new Date(current.lastGood.obtainedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"})} · {current.lastGood.source} (histórico, não usado como atual).</p>}</>:<>
   <p>{ip.origin||"—"} → {ip.destination||"—"}</p>
   <p>Fonte do percurso: <b>{ip.source}</b></p>
   {ip.status&&<p>Estado: <b>{ip.status}</b></p>}
   <p>Atraso: <b>{delayLabel(delay)}</b>{delay.source&&<> · {delay.source}</>}</p>
   {ip.comparison&&<small>IP consultada às {new Date(ip.comparison.obtainedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"})}: {ip.comparison.delayMinutes==null?"atraso não indicado":ip.comparison.delayMinutes+" min"}{ip.comparison.status?" · "+ip.comparison.status:""}{delay.conflict?" · divergência entre fontes":""}. Não são votos independentes.</small>}
   <p>Última estação indicada: {ip.lastReportedStation||"Não indicada"}</p>
   <small>Consultado: {new Date(ip.obtainedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"})} · informação operacional, não GPS.</small>
   {!onResult&&<JourneyTimeline operational={ip} number={n} date={day} now={Date.now()} delay={delay}/>}
  </>}
  <a className="jpOperationalLink" href={url} target="_blank" rel="noreferrer">Consulta oficial IP</a>
  <a className="jpOperationalLink" href={day===currentLisbon().date?"https://trainstatus.pt/train/"+n:"https://trainstatus.pt/"} target="_blank" rel="noreferrer">Consulta Train Status PT{day!==currentLisbon().date?" (selecionar data)":""}</a>
 </section></details>;
}

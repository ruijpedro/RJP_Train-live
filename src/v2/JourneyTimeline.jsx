import React from "react";
import {buildJourneyView} from "./journey-view.js";
export default function JourneyTimeline({train,operational,number,date,now,receivedAt,delay}){
 const view=buildJourneyView(train,operational,{number,date,now,receivedAt,delay});
 return <section className="etaSection journeyTimeline" aria-label="Percurso e horários">
  <h3>Percurso e horários</h3>
  <p className="etaNote">{view.source} · {date}{view.consultedAt?" · consulta "+new Date(view.consultedAt).toLocaleTimeString("pt-PT",{timeZone:"Europe/Lisbon"}):""}</p>
  {!view.fresh&&<p className="etaNote delayUnknown">Dados sem atualização recente. Apenas horários programados.</p>}
  {view.estimated&&<p className="etaNote">Horário programado — circulação não confirmada.</p>}
  {view.official&&view.status&&<p className="etaNote">Estado: {view.status}</p>}
  {view.statusConflict&&<p className="etaNote delayUnknown">A IP indica supressão; confirmar a divergência com a CP. Contagens suspensas.</p>}
  {["cancelled","partial"].includes(view.statusKind)&&<p className="etaNote delayUnknown">Supressão indicada pela IP. Sem previsões de circulação nesta consulta.</p>}
  {view.lastIndex>=0&&<p className="etaNote">Última estação indicada: <b>{view.stops[view.lastIndex].station}</b>{view.nextIndex>=0?<> · Próxima no percurso: <b>{view.stops[view.nextIndex].station}</b></>:null}</p>}
  {view.stops.length?<ol className="journeyTimelineList">{view.stops.map(s=>
   <li className={"journeyTimelineStop"+(s.next?" next":"")} key={s.key}>
    <div className="journeyTimelineStation"><b>{s.station}</b>
    <small>{s.passed?"Passagem assinalada pela fonte":s.suppressed?"Paragem suprimida pela fonte":s.last?"Última estação indicada":s.next?"Próxima no percurso":""}{s.track?" · Linha indicada: "+s.track:""}</small></div>
    {s.events.length?s.events.map(e=><div key={e.label} className="journeyTimelineEvent">
     <span>{e.label}{e.label==="Horário"?" programado":" programada"}: {e.scheduled??"—"}</span>
     {e.forecast&&<strong>{e.basis==="calculated"?"Estimativa calculada":"Previsão da fonte"}: {e.forecast}</strong>}
     {e.countdown!==null&&<span className="etaCountdown">Dentro de {e.countdown} min (estimado)</span>}{e.basis==="calculated"&&e.delaySource&&<small>Atraso: {e.delaySource}</small>}
    </div>):<small>Horário indisponível</small>}
    {s.note&&<small>{s.note}</small>}
   </li>)}</ol>:<p>Não há horários de paragem disponíveis.</p>}
  <small>As previsões não são horas reais de passagem nem posições GPS.</small>
 </section>;
}

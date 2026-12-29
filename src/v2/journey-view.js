import {clockMinutes,formatMinutes} from "../eta.js";
import {numericDelay} from "../delay.js";
import {currentLisbon} from "./estimated-positions.js";
import {isFreshOperational,freshReceipt,operationalStatusKind,statusBlocksPrediction,ipStopSuppressed,OPERATIONAL_MAX_AGE} from "./operational-quality.js";
const time=v=>{const m=clockMinutes(v);return m===null?null:formatMinutes(m)};
const text=v=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
const normalize=v=>text(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
function uniqueIndex(rows,name){
 const value=normalize(name);
 if(!value)return -1;
 const indices=rows.flatMap((s,i)=>[normalize(s.station),normalize(s.code)].includes(value)?[i]:[]);
 return indices.length===1?indices[0]:-1;
}
function event(label,scheduled,forecast,delay,canCalculate,delaySource){
 const planned=time(scheduled),predicted=time(forecast);
 if(!planned&&!predicted)return null;
 return {label,scheduled:planned,forecast:predicted??(canCalculate&&planned&&delay!==null?formatMinutes(clockMinutes(planned)+delay):null),
  basis:predicted?"source":canCalculate&&planned&&delay!==null?"calculated":null,
  delaySource:predicted?null:delaySource};
}
// View only: no mutation of feeds, timing alarms, GPS or alert rules.
// Use one whole itinerary, not an unsafe merge based on similar station names.
export function buildJourneyView(train,operational,{number,date,now=Date.now(),receivedAt,delay}={}){
 const official=isFreshOperational(operational,{number,date,now});
 const fresh=freshReceipt(receivedAt,now);
 const statusKind=official?operationalStatusKind(operational):"unknown";
 const blocked=official&&statusBlocksPrediction(operational);
 const comparison=official?operational.comparison:null,compStamp=Date.parse(comparison?.obtainedAt??"");
 const statusConflict=!!comparison&&comparison.number===String(number)&&comparison.date===date&&
  Number.isFinite(compStamp)&&compStamp<=now+30000&&now-compStamp<=OPERATIONAL_MAX_AGE&&
  ["cancelled","partial"].includes(operationalStatusKind(comparison));
 const estimated=!!train?.positionKind?.includes("estimated");
 const raw=official?operational.stops:Array.isArray(train?.trainStops)?train.trainStops:[];
 const source=official?operational.source:train?.operationalSource??train?.source??"Horário disponível";
 const rows=raw.map(s=>official?{...s,station:text(s.station),code:text(s.code)}:{
  station:text(s?.station?.designation??s?.station?.name??s?.station?.code)||"Estação",
  code:text(s?.station?.code),arrival:s?.arrival??s?.scheduledArrival??s?.arrivalTime,departure:s?.departure??s?.scheduledDeparture??s?.departureTime,
  ETA:s?.ETA??s?.eta??s?.estimatedArrival??s?.predictedArrival,ETD:s?.ETD??s?.etd??s?.estimatedDeparture??s?.predictedDeparture,
  track:s?.platform,passed:null
 });
 const metadataLast=official?operational.lastReportedStation:fresh&&!estimated?train?.lastStation:null;
 const lastExplicit=official?rows.findLastIndex(s=>s.passed===true):-1;
 const lastIndex=lastExplicit>=0?lastExplicit:uniqueIndex(rows,metadataLast);
 const ip=official&&source==="Infraestruturas de Portugal";
 const suppressed=s=>ip&&ipStopSuppressed(s.observations);
 const nextIndex=!blocked&&lastIndex>=0?rows.findIndex((s,i)=>i>lastIndex&&!suppressed(s)):-1;
 const minutes=numericDelay(delay?.minutes);
 const showForecast=!blocked&&(official||fresh);
 const canEstimate=showForecast&&minutes!==null;
 const local=currentLisbon(now);
 const stops=rows.map((s,i)=>{
  const passed=official&&s.passed===true;
  const cancelled=suppressed(s);
  // A forecast for an already reported station must not become an actual time.
  const allow=canEstimate&&!passed&&!cancelled&&(lastIndex<0||i>lastIndex);
  const allowDirect=showForecast&&!passed&&!cancelled;
  const arrival=event("Chegada",s.arrival,allowDirect?s.ETA:null,minutes,allow,delay?.source);
  const departure=event("Partida",s.departure,allowDirect?s.ETD:null,minutes,allow,delay?.source);
  // IP's HoraProgramada and Train Status's expected do not specify
  // arrival/departure in this adapter. Do not silently interpret them.
  const generic=arrival||departure?
   (allowDirect&&s.expected?event("Horário",null,s.expected,null,false,null):null):
   event("Horário",s.programmed,allowDirect?s.expected:null,minutes,allow,delay?.source);
  const events=[arrival,departure,generic].filter(Boolean).map(e=>{
   const delta=clockMinutes(e.forecast)===null?null:clockMinutes(e.forecast)-local.minutes;
   // Do not infer the service date of a clock-only time across midnight.
   return {...e,countdown:!passed&&!cancelled&&!statusConflict&&(lastIndex<0||i>lastIndex)&&date===local.date&&delta!==null&&delta>=0&&delta<=360?delta:null};
  });
  return {key:text(s.code)+"-"+i,station:s.station,track:text(s.track)||null,
   passed,suppressed:cancelled,last:i===lastIndex,next:i===nextIndex,events,
   note:official?text(s.observations)||null:null};
 });
 return {source,official,fresh:official||fresh,estimated:!official&&estimated,
  consultedAt:official?operational.obtainedAt:fresh?new Date(Number(receivedAt)).toISOString():null,
  date,stops,lastIndex,nextIndex,statusKind,statusConflict,status:official?operational.status:null};
}

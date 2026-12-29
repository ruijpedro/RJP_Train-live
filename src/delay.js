import {isFreshOperational,freshReceipt,statusBlocksPrediction} from "./v2/operational-quality.js";
// Treat missing and ambiguous units as unknown, never as punctuality.
export function numericDelay(value){
 if(!["number","string"].includes(typeof value)||(typeof value==="string"&&!/^[+-]?\d+(?:\.\d+)?$/.test(value.trim())))return null;
 const n=Number(value);return Number.isFinite(n)&&Math.abs(n)<=360?Math.round(n):null;
}
function secondsToMinutes(value){
 if(!["number","string"].includes(typeof value)||(typeof value==="string"&&!/^[+-]?\d+(?:\.\d+)?$/.test(value.trim())))return null;
 const n=Number(value);return Number.isFinite(n)&&Math.abs(n)<=21600?Math.round(n/60):null;
}
function minutes(value){
 const m=String(value??"").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
 return m&&+m[1]<24&&+m[2]<60?+m[1]*60+(+m[2]):null;
}
export function eventDelay(s,event){
 const arrival=event==="arrival";
 const scheduled=minutes(arrival?s?.arrival??s?.scheduledArrival:s?.departure??s?.scheduledDeparture);
 const forecast=minutes(arrival?s?.ETA??s?.eta??s?.estimatedArrival??s?.predictedArrival:s?.ETD??s?.etd??s?.estimatedDeparture??s?.predictedDeparture);
 if(scheduled===null||forecast===null)return null;
 const delta=((forecast-scheduled+2160)%1440)-720;
 return Math.abs(delta)<=360?delta:null;
}
export function normalizeLegacyDelay(live={},fixed={},stops=[],lastIndex=-1){
 const named=numericDelay(live.delayMinutes)??secondsToMinutes(live.delaySeconds)??numericDelay(fixed.delayMinutes)??secondsToMinutes(fixed.delaySeconds);
 // The feed's unqualified delay field has no verified unit. Independently
 // calculate only from the same arrival/arrival or departure/departure pair.
 const next=lastIndex>=0?stops[lastIndex+1]:null;
 const forecast=next?(eventDelay(next,"arrival")??eventDelay(next,"departure")):null;
 // A zero prediction cannot silently erase positive but unit-ambiguous reports.
 const rawPositive=[live.delay,fixed.delay].some(v=>typeof v!=="boolean"&&v!=null&&String(v).trim()!==""&&Number(v)>0);
 if(forecast===0&&named===null&&rawPositive)return {delayMinutes:null,delayKind:"unknown",delayConflict:true};
 if(forecast!==null&&(named===null||Math.abs(named-forecast)>1))
  return {delayMinutes:forecast,delayKind:"next-stop-forecast",delayConflict:named!==null&&named!==forecast};
 if(named!==null)return {delayMinutes:named,delayKind:"reported",delayConflict:false};
 const liveRaw=numericDelay(live.delay),fixedRaw=numericDelay(fixed.delay);
 // Zero is unit-independent, but it is a report, not verified punctuality.
 if((liveRaw===0&&(fixed.delay==null||fixedRaw===0))||(live.delay==null&&fixedRaw===0))
  return {delayMinutes:0,delayKind:"reported",delayConflict:false};
 return {delayMinutes:null,delayKind:"unknown",delayConflict:false};
}
export function selectDelay(train,operational,{number,date,now=Date.now(),receivedAt}={}){
 const delayReceipt=receivedAt===null?null:train?.delayReceivedAt??receivedAt;
 const primary=receivedAt!==undefined&&!freshReceipt(delayReceipt,now)?null:numericDelay(train?.delayMinutes);
 const primarySource=train?.delaySource??train?.operationalSource??train?.source??null;
 const kind=primary===null?"unknown":train?.delayKind??"reported";
 const match=isFreshOperational(operational,{number,date,now});
 // A completed or suppressed IP service is not a running train with zero delay.
 if(match&&statusBlocksPrediction(operational))return {minutes:null,kind:"operational-inactive",source:operational.source,conflict:false,primary};
 const fallback=operational?.delayReport;
 const fallbackStamp=Date.parse(fallback?.obtainedAt??"");
 const useFallback=match&&numericDelay(operational.delayMinutes)===null&&
  fallback&&String(fallback.number)===String(number)&&fallback.date===date&&
  Number.isFinite(fallbackStamp)&&fallbackStamp<=now+30000&&now-fallbackStamp<=300000;
 const report=match?(useFallback?fallback:operational):null;
 const other=numericDelay(report?.delayMinutes);
 if(other!==null){
  const c=useFallback?null:operational.comparison,cs=Date.parse(c?.obtainedAt??"");
  const compared=c&&Number.isFinite(cs)&&cs<=now+30000&&now-cs<=300000?numericDelay(c.delayMinutes):null;
  const compareConflict=compared!==null&&Math.abs(compared-other)>1;
  const primaryConflict=primary!==null&&Math.abs(primary-other)>1;
  return {minutes:other,kind:"operational",basis:report.delayKind,source:report.source,lastReportedStation:report.lastReportedStation??null,conflict:compareConflict||primaryConflict,
   primary:compareConflict?compared:primary,otherSource:compareConflict?c.source:primarySource??"Outra fonte"};
 }
 return {minutes:primary,kind,source:primary===null?null:primarySource,conflict:primary!==null&&!!train?.delayConflict,primary};
}
export function delayLabel(value){
 if(value?.kind==="operational-inactive")return "Não aplicável ao estado indicado";
 if(value?.minutes==null)return "Atraso desconhecido";
 const n=value.minutes,qualifier=(value.kind==="next-stop-forecast"||value.basis==="next-stop-forecast")?" previstos":value.kind==="operational"?"":" reportados";
 return n>0?("+"+n+" min"+qualifier):n<0?(n+" min"+qualifier):("0 min"+qualifier);
}
export function delayClass(value){return value?.minutes==null?"delayUnknown":value.minutes>0?"late":"delayNeutral"}

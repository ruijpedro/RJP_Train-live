import {normalizeCpOperational,validateCpLookup} from "./cp-operational.js";
import {normalizeLegacyDelay} from "../delay.js";
export const OFFICIAL_CP_SOURCE="CP — informação oficial";
export async function lookupOfficialCp({number,date,proxyBase,transport,now=Date.now()}){
 const req=validateCpLookup(number,date);
 if(!proxyBase)return null;
 try{
  // Only our server's authorized route. Never get credentials from public
  // frontend config, and never query the CP directly from the app.
  const path="/cp/trains/"+req.number+"/timetable/"+req.date;
  const raw=await transport(proxyBase.replace(/\/$/,"")+path,{timeoutMs:8000});
  if(!raw||!Array.isArray(raw.trainStops)||!raw.trainStops.length)return null;
  if(raw.trainNumber!=null&&String(raw.trainNumber)!==req.number)return null;
  if(typeof raw.runDate==="string"&&/^20\d\d-\d\d-\d\d$/.test(raw.runDate)&&raw.runDate!==req.date)return null;
  const d=normalizeCpOperational(raw,{...req,now});
  const ix=d.lastStationCode?d.stops.findIndex(s=>s.stationCode===d.lastStationCode):-1;
  const delay=normalizeLegacyDelay(raw,{},raw.trainStops,ix);
  return {...req,schema:"rjp.cp.authorized.operational.v1",source:OFFICIAL_CP_SOURCE,
   status:d.status,delayMinutes:delay.delayMinutes,delayKind:delay.delayKind,lastReportedStation:d.lastReportedStation,
   origin:d.stops[0].station,destination:d.stops.at(-1).station,
   stops:d.stops.map(s=>({station:s.station,code:s.stationCode,arrival:s.scheduledArrival,departure:s.scheduledDeparture,
    ETA:s.eta,ETD:s.etd,programmed:s.scheduledDeparture??s.scheduledArrival,track:s.platform,passed:null,observations:null})),
   obtainedAt:d.obtainedAt,hasRealGps:false};
 }catch{return null}
}

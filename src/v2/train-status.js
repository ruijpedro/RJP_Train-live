import {validOperationalLookup} from "./ip-operational.js";
export const TRAIN_STATUS_SOURCE="Train Status PT";
export const TRAIN_STATUS_SCHEMA="rjp.trainstatus.operational.v1";
export const currentDay = (now=Date.now()) => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
export function trainStatusPage(number,date,now=Date.now()){
 const req=validOperationalLookup(number,date);
 // Only the publicly verified current-day detail route; no guessing historic URLs.
 if(req.date!==currentDay(now))throw Error("Train Status: data não suportada");
 return "https://trainstatus.pt/train/"+req.number;
}
export async function lookupTrainStatus({number,date,proxyBase,transport,now=Date.now()}){
 const req=validOperationalLookup(number,date);
 if(!proxyBase||req.date!==currentDay(now))return null;
 try{
  const result=await transport(proxyBase.replace(/\/$/,"")+"/trainstatus/trains/"+req.number+"/"+req.date,{timeoutMs:8000});
  if(result?.schema!==TRAIN_STATUS_SCHEMA||result.source!==TRAIN_STATUS_SOURCE||
     result.number!==req.number||result.date!==req.date||result.hasRealGps!==false||
     result.independentOfIp!==false||!Array.isArray(result.stops)||!result.stops.length||
     result.stops.some(s=>typeof s?.station!=="string"||!s.station)||
     !Number.isFinite(Date.parse(result.obtainedAt))||Date.parse(result.obtainedAt)>now+60000||now-Date.parse(result.obtainedAt)>6*60*1000)return null;
  return result;
 }catch{return null}
}

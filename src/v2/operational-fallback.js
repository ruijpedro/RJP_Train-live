import {lookupIpJourney} from "./ip-operational.js";
import {lookupTrainStatus} from "./train-status.js";
import {lookupOfficialCp} from "./official-cp-lookup.js";
import {isFreshOperational} from "./operational-quality.js";
import {numericDelay} from "../delay.js";
const delayReport=r=>({source:r.source,delayMinutes:r.delayMinutes,delayKind:r.delayKind,
 obtainedAt:r.obtainedAt,status:r.status,lastReportedStation:r.lastReportedStation,number:r.number,date:r.date});
// Consult only one requested journey, preserve independent provenance of each
// field, and never vote or average between potentially correlated sources.
export async function lookupOperationalJourney(options){
 if(options.preferCp){
  const [rawCp,rawIp]=await Promise.all([
   lookupOfficialCp(options),
   lookupIpJourney({...options,requireFresh:true}).catch(()=>null)
  ]);
  const cp=isFreshOperational(rawCp,options)?rawCp:null;
  const ip=isFreshOperational(rawIp,options)?rawIp:null;
  if(cp){
   if(ip){
    const comparison=delayReport(ip);
    // Keep the official CP itinerary even when only IP has a usable delay.
    // The delay's station and origin remain separate from the CP route.
    return {...cp,comparison,
     ...(numericDelay(cp.delayMinutes)===null&&numericDelay(ip.delayMinutes)!==null?{delayReport:comparison}:{})};
   }
   return cp;
  }
  if(ip)return ip;
 }else{
  try{return await lookupIpJourney(options)}catch{}
 }
 const alternative=await lookupTrainStatus(options);
 if(alternative)return alternative;
 throw Error("Sem informação operacional utilizável");
}

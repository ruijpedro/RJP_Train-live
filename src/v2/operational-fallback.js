import {lookupIpJourney} from "./ip-operational.js";
import {lookupTrainStatus} from "./train-status.js";
import {lookupOfficialCp} from "./official-cp-lookup.js";
// Operational enrichment only, not a vehicle-position source or alert trigger.
// CP is the preferred passenger information source when authorized and usable;
// IP is the alternative. Correlated downstream consumers are not extra votes.
export async function lookupOperationalJourney(options){
 if(options.preferCp){
  const [cp,ip]=await Promise.all([
   lookupOfficialCp(options),
   lookupIpJourney(options).catch(()=>null)
  ]);
  if(cp&&cp.delayMinutes!==null)return ip?{...cp,comparison:{source:ip.source,delayMinutes:ip.delayMinutes,obtainedAt:ip.obtainedAt,lastReportedStation:ip.lastReportedStation}}:cp;
  if(ip)return ip;
  if(cp)return cp;
 }else{
  try{return await lookupIpJourney(options)}catch{}
 }
 const alternative=await lookupTrainStatus(options);
 if(alternative)return alternative;
 throw Error("Sem informação operacional utilizável");
}

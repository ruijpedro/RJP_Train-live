import {lookupIpJourney} from "./ip-operational.js";
import {lookupTrainStatus} from "./train-status.js";
// Operational enrichment only: not a vehicle-position source and not an alert trigger.
// Retain the IP path and consult the optional Train Status adapter only on IP failure.
export async function lookupOperationalJourney(options){
 try{return await lookupIpJourney(options)}catch{}
 const alternative=await lookupTrainStatus(options);
 if(alternative)return alternative;
 throw Error("Sem informação operacional utilizável");
}

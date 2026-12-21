import {ipJourneyUrl,normalizeIpJourney} from "../src/v2/ip-operational.js";
const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const number="16820";
try{
 const response=await fetch(ipJourneyUrl(number,date),{headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
 console.log("IP public journey HTTP",response.status,"content-type",response.headers.get("content-type"));
 if(response.ok){
  const v=normalizeIpJourney(await response.json(),{number,date});
  console.log("IP valid journey:",v.stops.length,"stops; no GPS; service day",date);
 }else console.log("IP unavailable in this probe; other sources unaffected.");
}catch(e){console.log("IP probe unavailable:",String(e?.message??e).slice(0,200));}

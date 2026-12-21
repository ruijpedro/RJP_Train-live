import {REMOTE_CP_GTFS} from "./gtfs-sync.js";
import {isDate,shiftDate} from "./journey-planner.js";
const cache=new Map(),TTL=15*60*1000;
let snapshot=null;
export async function fetchPlannerManifest(transport,now=Date.now()){
 if(snapshot&&now-snapshot.at<TTL)return snapshot.value;
 const m=await transport(REMOTE_CP_GTFS+"manifest.json",{timeoutMs:15000});
 const stamp=Date.parse(m?.generatedAt);
 if(m?.realtime!==false||m?.gps!==false||!Array.isArray(m.days)||!Number.isFinite(stamp)||stamp>now+300000)throw Error("Horários CP não disponíveis.");
 const days=m.days.filter(d=>isDate(d?.date)&&d.file===d.date+".json");
 if(!days.length)throw Error("Sem dias programados publicados.");
 const result={days,generatedAt:m.generatedAt,stale:now-stamp>72*3600000};
 snapshot={value:result,at:now};return result;
}
export async function fetchPlannerDay(manifest,date,transport,now=Date.now()){
 if(!manifest?.days?.some(d=>d.date===date&&d.file===date+".json"))throw Error("Sem horários publicados para este dia.");
 const key=manifest.generatedAt+":"+date,old=cache.get(key);
 if(old)return old;
 const p=await transport(REMOTE_CP_GTFS+date+".json",{timeoutMs:20000});
 if(p?.date!==date||p.realtime!==false||p.gps!==false||!Array.isArray(p.trains))throw Error("Horários CP inválidos.");
 if(cache.size>=4)cache.delete(cache.keys().next().value);
 cache.set(key,p);return p;
}
export async function fetchPlanningWindow(manifest,date,transport,now=Date.now()){
 const main=await fetchPlannerDay(manifest,date,transport,now);
 const adjacent=[shiftDate(date,-1),shiftDate(date,1)];
 const settled=await Promise.allSettled(adjacent.map(d=>fetchPlannerDay(manifest,d,transport,now)));
 return {days:[main,...settled.filter(x=>x.status==="fulfilled").map(x=>x.value)],
  missing:adjacent.filter((_,i)=>settled[i].status!=="fulfilled")};
}

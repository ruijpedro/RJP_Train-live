// Independent failures must not hide a healthy source. GPS is never inferred.
import {railwayCoordinates,parsePositionTime} from "../position-quality.js";
const id=t=>String(t?.trainNumber??t?.number??t?.id??"").trim();
const freshGps=(t,now)=>{
 const stamp=parsePositionTime(t?.positionTimestamp);
 return t?.positionKind==="operator-gps"&&t.isGps===true&&stamp!==null&&stamp<=now+10000&&now-stamp<=120000&&railwayCoordinates(t);
};
export function mergeTrainFeeds(legacy=[],independent=[],{now=Date.now(),preferIndependent=false}={}){
 const byId=new Map();
 for(const t of legacy){
  if(id(t))byId.set(id(t),{...t,feedReceivedAt:t.feedReceivedAt??now,operationalSource:t.source??"Comboios Live",operationalReceivedAt:t.feedReceivedAt??now,delaySource:t.source??"Comboios Live",delayReceivedAt:t.feedReceivedAt??now});
 }
 for(const t of independent){
  const key=id(t);if(!key||!railwayCoordinates(t))continue;
  const prior=byId.get(key);
  const candidate={...t,feedReceivedAt:t.feedReceivedAt??now};
  if(!prior){byId.set(key,candidate);continue;}
  const gps=freshGps(candidate,now);
  // A stale GPS sample is not superior to a currently available legacy position.
  const replace=gps||!railwayCoordinates(prior)||(preferIndependent&&!candidate.isGps);
  if(!replace)continue;
  // Position provenance is independent of timetable/operational metadata.
  byId.set(key,{...prior,...candidate,
   origin:prior.origin??candidate.origin,destination:prior.destination??candidate.destination,
   trainStops:prior.trainStops?.length?prior.trainStops:candidate.trainStops,
   delayMinutes:prior.delayMinutes??candidate.delayMinutes,
   delayKind:prior.delayMinutes!=null?prior.delayKind:candidate.delayKind,
   delaySource:prior.delayMinutes!=null?prior.delaySource:candidate.source,
   delayReceivedAt:prior.delayMinutes!=null?prior.delayReceivedAt:candidate.feedReceivedAt,
   delayConflict:prior.delayMinutes!=null?prior.delayConflict:candidate.delayConflict,
   lastStation:prior.lastStation??candidate.lastStation,
   nextStop:prior.nextStop??candidate.nextStop,
   status:prior.status??candidate.status,
   operationalSource:prior.operationalSource,operationalReceivedAt:prior.operationalReceivedAt,positionSource:candidate.source});
 }
 return [...byId.values()];
}
export async function collectRedundantFeeds({legacy,independent,now=()=>Date.now(),preferIndependent=false,onUpdate=()=>{}}){
 const state={legacy:{state:"pending",trains:[]},independent:{state:"pending",trains:[]}};
 const result=()=>({
  ...state,
  trains:mergeTrainFeeds(state.legacy.trains,state.independent.trains,{now:now(),preferIndependent}),
  available:Object.values(state).some(s=>s.state==="ok"),
  pending:Object.values(state).some(s=>s.state==="pending")
 });
 const run=async(key,fetcher)=>{
  try{
   const data=await fetcher();
   if(!Array.isArray(data?.trains)||!data.trains.length)throw Error("Sem dados utilizáveis");
   const receivedAt=now();
   state[key]={state:"ok",source:data.source,count:data.trains.length,
    trains:data.trains.map(t=>({...t,feedReceivedAt:receivedAt})),
    gpsCount:Number.isFinite(data.gpsCount)?data.gpsCount:undefined,estimateCount:Number.isFinite(data.estimateCount)?data.estimateCount:undefined,
    tmlAvailable:typeof data.tmlAvailable==="boolean"?data.tmlAvailable:undefined};
  }catch(e){state[key]={state:"unavailable",trains:[],message:String(e?.message??e).slice(0,160)}}
  onUpdate(result(),key);
 };
 await Promise.all([run("legacy",legacy),run("independent",independent)]);
 return result();
}

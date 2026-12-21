// Timetable planning only. GTFS service-day clocks may extend past midnight.
export const DAY=86400;
export function isDate(v){if(!/^20\d\d-\d\d-\d\d$/.test(String(v)))return false;const t=Date.parse(v+"T12:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v}
export function shiftDate(date,days){if(!isDate(date))return null;return new Date(Date.parse(date+"T12:00:00Z")+days*DAY*1000).toISOString().slice(0,10)}
export function serviceSeconds(v){
 const m=String(v??"").match(/^(\d{1,2}):(\d\d)(?::(\d\d))?$/);
 if(!m||+m[1]>47||+m[2]>59||+(m[3]??0)>59)return null;
 return +m[1]*3600+ +m[2]*60+ +(m[3]??0);
}
export function civilClock(seconds){if(!Number.isFinite(seconds))return "—";const s=((seconds%DAY)+DAY)%DAY;return String(Math.floor(s/3600)).padStart(2,"0")+":"+String(Math.floor(s%3600/60)).padStart(2,"0")}
export function civilDate(date,seconds){return shiftDate(date,Math.floor(seconds/DAY))}
export function clockLabel(seconds,date){if(!Number.isFinite(seconds))return "—";return civilClock(seconds)+(Math.floor(seconds/DAY)>0?" · "+civilDate(date,seconds).slice(8,10)+"/"+civilDate(date,seconds).slice(5,7):"")}
export function minutesLabel(seconds){let m=Math.ceil(seconds/60);return m<60?m+" min":Math.floor(m/60)+" h "+(m%60?String(m%60).padStart(2,"0")+" min":"")}
const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const str=v=>String(v??"").trim();
export function stationCatalog(days){
 const stations=new Map();
 for(const d of days??[]){
  for(const s of [...(d?.stations??[]),...(d?.trains??[]).flatMap(t=>t.stops??[])]){
   const id=str(s?.id),name=str(s?.name);if(id&&name&&!stations.has(id))stations.set(id,{id,name});
  }
 }
 const list=[...stations.values()].sort((a,b)=>a.name.localeCompare(b.name,"pt-PT")||a.id.localeCompare(b.id));
 const counts=new Map();for(const s of list)counts.set(norm(s.name),(counts.get(norm(s.name))??0)+1);
 return list.map(s=>({...s,label:counts.get(norm(s.name))>1?s.name+" ("+s.id+")":s.name}));
}
export const stationMatches=(s,query)=>norm(s.name).includes(norm(query))||s.id===String(query);
function allowed(v){return v==null||v===""||v===0||v==="0"}
function normalizedTrips(days,date){
 const trips=[],seen=new Set();
 for(const day of days??[]){
  if(!isDate(day?.date)||day.realtime!==false||day.gps!==false||!Array.isArray(day.trains))continue;
  const offset=(Date.parse(day.date+"T12:00:00Z")-Date.parse(date+"T12:00:00Z"))/1000;
  if(Math.abs(offset)>DAY)continue;
  for(const train of day.trains){
   if(!Array.isArray(train.stops)||train.stops.length<2)continue;
   const id=str(train.id),number=str(train.number);if(!id||!number)continue;
   const key=day.date+":"+id;if(seen.has(key))continue;seen.add(key);
   const times=train.stops.map(s=>{
    const a=serviceSeconds(s.arrival),d=serviceSeconds(s.departure);
    return {id:str(s.id),name:str(s.name),arrival:a===null?null:a+offset,departure:d===null?null:d+offset,pickup:allowed(s.pickupType??s.pickup_type),dropoff:allowed(s.dropOffType??s.drop_off_type??s.dropoffType)};
   });
   // Refuse malformed backwards clocks, including unencoded midnight rolls.
   let last=-Infinity,valid=true;
   for(const s of times)for(const t of [s.arrival,s.departure])if(t!==null){if(t<last)valid=false;last=t;}
   if(valid)trips.push({key,id,number,type:str(train.type)||"CP",serviceDate:day.date,stops:times});
  }
 }
 return trips;
}
function leg(trip,start,end){
 const a=trip.stops[start],b=trip.stops[end];
 if(start>=end||!a.pickup||!b.dropoff||a.departure===null||b.arrival===null||b.arrival<=a.departure)return null;
 return {key:trip.key+":"+start+":"+end,tripKey:trip.key,number:trip.number,type:trip.type,serviceDate:trip.serviceDate,from:a.name,to:b.name,fromId:a.id,toId:b.id,departure:a.departure,arrival:b.arrival,stops:trip.stops.slice(start,end+1)};
}
function journey(legs){return {key:legs.map(l=>l.key).join("|"),legs,departure:legs[0].departure,arrival:legs.at(-1).arrival,transfers:legs.length-1,duration:legs.at(-1).arrival-legs[0].departure,wait:legs.length===2?legs[1].departure-legs[0].arrival:0}}
export function planJourneys(days,{date,fromId,toId,after="00:00",minTransfer=10,maxTransfer=180,directOnly=false,limit=60}={}){
 const when=serviceSeconds(after);
 if(!isDate(date)||when===null||when>=DAY||!fromId||!toId||fromId===toId||!Number.isFinite(minTransfer)||minTransfer<0||maxTransfer<minTransfer)return [];
 const trips=normalizedTrips(days,date),secondByStation=new Map(),output=new Map();
 const earliest=when,latest=DAY,maxJourney=12*3600,minWait=minTransfer*60,maxWait=maxTransfer*60;
 if(!directOnly)for(const trip of trips){
  for(let i=0;i<trip.stops.length-1;i++){
   const s=trip.stops[i];if(!s.pickup||s.departure===null||!s.id||s.departure<earliest||s.departure>=DAY+maxJourney)continue;
   for(let j=i+1;j<trip.stops.length;j++)if(trip.stops[j].id===toId){
    const l=leg(trip,i,j);if(l){if(!secondByStation.has(s.id))secondByStation.set(s.id,[]);secondByStation.get(s.id).push(l);break;}
   }
  }
 }
 for(const v of secondByStation.values())v.sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival);
 for(const trip of trips)for(let i=0;i<trip.stops.length-1;i++){
  const start=trip.stops[i];if(start.id!==fromId||!start.pickup||start.departure===null||start.departure<earliest||start.departure>=latest)continue;
  let bestTransfer=null,bestDirect=null;
  for(let j=i+1;j<trip.stops.length;j++){
   const stop=trip.stops[j];if(stop.arrival!==null&&stop.arrival-start.departure>maxJourney)break;
   const first=leg(trip,i,j);if(!first)continue;
   if(stop.id===toId){bestDirect=journey([first]);break;}
   if(directOnly||!stop.id||stop.id===fromId)continue;
   for(const second of secondByStation.get(stop.id)??[]){
    if(second.departure<first.arrival+minWait)continue;
    if(second.departure>first.arrival+maxWait)break;
    if(second.tripKey===first.tripKey||second.arrival-start.departure>maxJourney)continue;
    const candidate=journey([first,second]);
    if(!bestTransfer||candidate.arrival<bestTransfer.arrival||(candidate.arrival===bestTransfer.arrival&&candidate.wait<bestTransfer.wait))bestTransfer=candidate;
   }
  }
  if(bestDirect)output.set(bestDirect.key,bestDirect);
  if(bestTransfer&&(!bestDirect||bestTransfer.arrival<bestDirect.arrival))output.set(bestTransfer.key,bestTransfer);
 }
 return [...output.values()].sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival||a.transfers-b.transfers).slice(0,Math.max(1,Math.min(200,limit)));
}
export function journeyAlertForm(leg,stop,mode,date,lead=10){
 const idx=leg?.stops?.findIndex(s=>s.id===stop?.id&&s.arrival===stop?.arrival&&s.departure===stop?.departure)??-1;
 if(!leg||!stop||idx<0||!/^\d{1,6}$/.test(leg.number))throw Error("Comboio ou estação inválidos para alertas.");
 if(!["planned-departure","passage","reported-departure"].includes(mode))throw Error("Tipo de aviso inválido.");
 const departure=mode!=="passage",time=departure?stop.departure:(stop.arrival??stop.departure);
 if(!Number.isFinite(time)||!isDate(date)||(departure&&(idx===leg.stops.length-1||!stop.pickup)))throw Error("Este serviço não dispõe desse evento na estação.");
 return {scope:"combined",target:leg.number,station:stop.name,event:departure?"departure":"arrival",lead:Number(lead),
  scheduleType:"date",date:civilDate(date,time),days:[],notifyBefore:mode==="planned-departure",notifyOnArrival:mode==="passage",notifyOnDepartureDetected:mode==="reported-departure",enabled:true};
}

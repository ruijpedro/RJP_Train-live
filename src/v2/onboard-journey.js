import {selectDelay} from "../delay.js";
import {onboardTrainId} from "../onboard.js";
import {currentLisbon} from "./estimated-positions.js";
import {validOperationalLookup} from "./ip-operational.js";
import {buildJourneyView} from "./journey-view.js";

function serviceDate(value){
 try{return validOperationalLookup("1",value).date;}catch{return null;}
}
function observedServiceDate(train,now){
 const explicit=serviceDate(train?.serviceDate);
 if(explicit)return explicit;
 const raw=train?.feedReceivedAt??(train?.type==="FT"?train.positionTimestamp:null);
 const stamp=raw==null?NaN:Number(raw);
 return currentLisbon(Number.isFinite(stamp)&&stamp>0&&stamp<=now+10000?stamp:now).date;
}
export function createOnboardSession(train,now=Date.now()){
 const id=onboardTrainId(train);
 if(!id)return null;
 return {id,snapshot:train,date:observedServiceDate(train,now),
  tripId:train?.type==="FT"&&train.tripId!=null?String(train.tripId):null};
}
// Never silently attach a reused train number (or Fertagus trip) to a
// different service day after midnight. An unqualified feed only identifies today.
export function matchesOnboardSession(session,train,now=Date.now()){
 if(!session||!train||onboardTrainId(train)!==session.id)return false;
 const date=observedServiceDate(train,now);
 if(date!==session.date)return false;
 if(session.tripId!==null&&session.tripId!==undefined&&String(train.tripId??"")!==session.tripId)return false;
 return true;
}
export function stationChoiceKey(name){
 return String(name??"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
}
export function buildOnboardJourney(train,operational,{number,date,receivedAt=null,now=Date.now()}){
 const d=selectDelay(train,operational,{number,date,receivedAt,now});
 const view=buildJourneyView(train,operational,{number,date,receivedAt,now,delay:d});
 const names=new Map();
 for(const s of view.stops){
  const key=stationChoiceKey(s.station);
  if(key&&key!=="estacao")names.set(key,(names.get(key)??0)+1);
 }
 const stations=view.stops.flatMap((s,index)=>{
  const key=stationChoiceKey(s.station);
  if(!names.has(key))return [];
  const ambiguous=names.get(key)>1;
  return [{...s,index,choiceKey:key,value:ambiguous?"":key,ambiguous,
   behind:s.passed||(view.lastIndex>=0&&index<=view.lastIndex)}];
 });
 const rawNext=train?.nextStop?.designation??train?.nextStop;
 const nextFromFeed=!view.official&&view.fresh&&view.lastIndex<0&&typeof rawNext==="string"&&rawNext.trim()?rawNext.trim():null;
 const progress={lastIndex:view.lastIndex,total:view.stops.length,
  percent:view.lastIndex>=0&&view.stops.length?Math.round(100*(view.lastIndex+1)/view.stops.length):null,
  next:view.nextIndex>=0?view.stops[view.nextIndex]?.station:nextFromFeed,nextEstimated:!!nextFromFeed&&view.estimated};
 return {...view,delay:d,stations,progress};
}
// A destination is kept by its unique station name across source changes,
// not by an index or assumed equivalence of two different station codes.
export function onboardDestination(journey,choice){
 if(!choice)return {state:"none",station:null,event:null,remaining:null};
 const candidates=journey.stations.filter(s=>s.choiceKey===choice);
 if(candidates.length!==1||candidates[0].ambiguous)return {state:"unmatched",station:null,event:null,remaining:null};
 const station=candidates[0],events=station.events??[];
 const arrival=events.find(e=>e.label==="Chegada");
 const generic=events.find(e=>e.label==="Horário");
 const departure=events.find(e=>e.label==="Partida");
 // When only a generic or departure prediction exists, preserve that
 // distinction in the UI and reminder instead of labelling it an arrival.
 const event=arrival?.forecast?arrival:generic?.forecast?generic:departure?.forecast?departure:arrival??generic??departure??null;
 if(station.behind)return {state:station.passed?"passed":"behind",station,event,remaining:null};
 if(station.suppressed||["cancelled","partial","completed"].includes(journey.statusKind)||journey.statusConflict)return {state:"suspended",station,event,remaining:null};
 return {state:event?.countdown!=null?"forecast":"unavailable",station,event,remaining:event?.countdown??null};
}
export function onboardReminder(target,lead){
 if(target?.state!=="forecast"||!Number.isFinite(lead)||lead<0||!Number.isFinite(target.remaining)||target.remaining<0||target.remaining>lead)return null;
 const timing=target.event.label==="Chegada"?"Chegada prevista":target.event.label==="Partida"?"Partida prevista":"Horário previsto";
 const when=target.remaining===0?"agora":`dentro de ${target.remaining} min`;
 return {message:`${target.station.station} · ${timing.toLowerCase()} ${when}.`,
  timing,when,station:target.station.station};
}

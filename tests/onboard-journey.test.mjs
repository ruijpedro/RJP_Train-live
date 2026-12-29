import test from "node:test";
import assert from "node:assert/strict";
import {createOnboardSession,matchesOnboardSession,stationChoiceKey,buildOnboardJourney,onboardDestination,onboardReminder} from "../src/v2/onboard-journey.js";
const now=Date.parse("2026-12-23T06:26:00Z");
const date="2026-12-23";
const identity={number:"26450",date};
const train={trainNumber:"26450",serviceDate:date,source:"Comboios Live",delayMinutes:0,
 lastStation:"Monte Redondo",nextStop:"Monte Real",
 trainStops:[
  {station:{designation:"Louriçal"},arrival:"06:10",departure:"06:11"},
  {station:{designation:"Guia"},arrival:"06:17",departure:"06:18",ETA:"06:17"},
  {station:{designation:"Monte Redondo"},arrival:"06:23",departure:"06:23"},
  {station:{designation:"Leiria"},arrival:"06:37",departure:"06:38"}]};
const ip={...identity,source:"Infraestruturas de Portugal",hasRealGps:false,delayMinutes:13,
 obtainedAt:new Date(now).toISOString(),lastReportedStation:"Louriçal",
 stops:[{station:"LOURIÇAL",programmed:"06:11",passed:true},
 {station:"GUIA",programmed:"06:18",passed:false},
 {station:"MONTE REDONDO",programmed:"06:23",passed:false},
 {station:"LEIRIA",programmed:"06:38",passed:false}]};
const cp={...ip,source:"CP — informação oficial",delayMinutes:11,
 stops:[{station:"Louriçal",arrival:"06:10",departure:"06:11",passed:true},
 {station:"Guia",arrival:"06:17",departure:"06:18",ETA:"06:28",ETD:"06:29"},
 {station:"Leiria",arrival:"06:37",departure:"06:38",ETA:"06:48",ETD:"06:49"}]};
const make=(report,t=train,opts={})=>buildOnboardJourney(t,report,{...identity,receivedAt:now,now,...opts});
test("onboard displays CP ETA and next station instead of conflicting legacy status",()=>{
 const j=make(cp),t=onboardDestination(j,stationChoiceKey("Guia"));
 assert.equal(j.progress.next,"Guia");assert.equal(j.delay.minutes,11);assert.equal(j.delay.source,cp.source);
 assert.equal(t.event.label,"Chegada");assert.equal(t.event.forecast,"06:28");assert.equal(t.remaining,2);
 assert.match(onboardReminder(t,5).message,/chegada prevista dentro de 2 min/);
});
test("IP fallback gives 13 minute delay and named generic forecast, not invented arrival",()=>{
 const j=make(ip),t=onboardDestination(j,"guia");
 assert.equal(j.progress.next,"GUIA");assert.equal(j.delay.minutes,13);assert.equal(t.event.forecast,"06:31");assert.equal(t.remaining,5);
 assert.equal(onboardReminder(t,5).timing,"Horário previsto");
 assert.equal(onboardReminder(t,3),null);
});
test("same destination persists across case and accent changes",()=>{
 const key=stationChoiceKey("Louriçal");
 assert.equal(key,stationChoiceKey("  LOURICAL  "));
 assert.equal(onboardDestination(make(ip),key).state,"passed");
 assert.equal(onboardDestination(make(cp),"guia").remaining,2);
 assert.equal(onboardDestination(make(ip),"guia").remaining,5);
});
test("duplicate or missing destination cannot send a reminder",()=>{
 const duplicate={...cp,stops:[...cp.stops,{station:"GUIA",arrival:"07:00",ETA:"07:11"}]};
 const target=onboardDestination(make(duplicate),"guia");
 assert.equal(target.state,"unmatched");assert.equal(onboardReminder(target,60),null);
 assert.ok(make(duplicate).stations.filter(s=>s.choiceKey==="guia").every(s=>s.ambiguous&&s.value===""));
 assert.equal(onboardDestination(make(cp),"alfarelos").state,"unmatched");
});
test("no alert from stale operational and stale legacy receipts",()=>{
 const j=make({...cp,obtainedAt:new Date(now-300001).toISOString()},train,{receivedAt:now-120001});
 assert.equal(j.fresh,false);assert.equal(j.progress.next,null);assert.equal(j.delay.minutes,null);
 assert.equal(onboardReminder(onboardDestination(j,"leiria"),60),null);
});
test("stale operational report falls back to fresh matching legacy train",()=>{
 const j=make({...cp,date:"2026-12-22"});
 assert.equal(j.source,"Comboios Live");assert.equal(j.delay.minutes,0);
 assert.equal(j.progress.next,"Leiria");
 assert.equal(onboardDestination(j,"guia").state,"behind");
 assert.equal(onboardReminder(onboardDestination(j,"guia"),60),null);
});
test("scheduled-only source, absent ETA and unknown delay never triggers an alert",()=>{
 const j=make(null,{...train,source:"GTFS",positionKind:"timetable-estimated",delayMinutes:null,trainStops:[{station:{designation:"Guia"},arrival:"06:30"}]});
 const t=onboardDestination(j,"guia");assert.equal(j.progress.lastIndex,-1);assert.equal(j.progress.nextEstimated,true);
 assert.equal(t.event.scheduled,"06:30");assert.equal(t.remaining,null);assert.equal(onboardReminder(t,10),null);
});
test("already passed or prior station no reminder even when feed leaves an ETA behind",()=>{
 const j=make({...cp,stops:cp.stops.map(s=>s.station==="Louriçal"?{...s,ETA:"06:29"}:s)});
 assert.equal(onboardDestination(j,"lourical").state,"passed");assert.equal(onboardReminder(onboardDestination(j,"lourical"),10),null);
});
test("only departure forecast stays departure",()=>{
 const j=make({...cp,stops:[{station:"Guia",departure:"06:18",ETD:"06:29"}],lastReportedStation:null});
 const target=onboardDestination(j,"guia");
 assert.equal(target.event.label,"Partida");assert.equal(onboardReminder(target,5).timing,"Partida prevista");
});
test("a same-number CP train cannot replace the original onboard service on another date",()=>{
 const session=createOnboardSession(train,now);assert.equal(session.date,date);
 assert.equal(matchesOnboardSession(session,train,now),true);
 assert.equal(matchesOnboardSession(session,{...train,serviceDate:"2026-12-24"},now),false);
 assert.equal(matchesOnboardSession(session,{...train,serviceDate:null},now),true);
 assert.equal(matchesOnboardSession(session,{...train,serviceDate:null},now+24*3600000),false);
 assert.equal(matchesOnboardSession(session,train,now+24*3600000),true);
 assert.equal(matchesOnboardSession(session,{...train,trainNumber:"26451"},now),false);
});
test("Fertagus session is separated from CP and another trip on same vehicle",()=>{
 const ft={type:"FT",vehicleId:"7",tripId:"a"},session=createOnboardSession(ft,now);
 assert.equal(session.id,"FT:7");assert.equal(matchesOnboardSession(session,ft,now),true);
 assert.equal(matchesOnboardSession(session,{...ft,tripId:"b"},now),false);
 assert.equal(matchesOnboardSession(session,{trainNumber:"7"},now),false);
});
test("another service day has no clock-only countdown",()=>{
 const j=make(cp,train,{date:"2026-12-22"});
 assert.equal(onboardReminder(onboardDestination(j,"leiria"),60),null);
});
test("absence of last station does not invent progress; fresh reported next remains",()=>{
 const j=make(null,{...train,lastStation:null,nextStop:{designation:"Guia"}});
 assert.equal(j.progress.percent,null);assert.equal(j.progress.next,"Guia");assert.equal(j.progress.nextEstimated,false);
});

test("unqualified observation close to midnight uses receipt day, not the next service day",()=>{
 const later=Date.parse("2026-12-24T00:01:00Z");
 const late={...train,serviceDate:null,feedReceivedAt:later-120000};
 const session=createOnboardSession(late,later);
 assert.equal(session.date,"2026-12-23");
 assert.equal(matchesOnboardSession(session,late,later),true);
 assert.equal(matchesOnboardSession(session,{...late,feedReceivedAt:later},later),false);
});

test("onboard reminder is suspended if IP reports a suppressed train or stop",()=>{
 for(const report of [{...ip,status:"Suprimido"},{...ip,status:"Suprimido parcialmente"},{...ip,stops:ip.stops.map((s,i)=>i===1?{...s,observations:"Paragem suprimida"}:s)}]){
  const j=make(report),target=onboardDestination(j,"guia");
  assert.equal(target.state,"suspended");assert.equal(onboardReminder(target,60),null);
 }
});
test("onboard reminder suppressed on fresh conflict between CP and IP cancellation",()=>{
 const journey=make({...cp,comparison:{...identity,source:ip.source,status:"Suprimido",obtainedAt:new Date(now).toISOString()}});
 assert.equal(journey.statusConflict,true);
 assert.equal(onboardReminder(onboardDestination(journey,"guia"),60),null);
});

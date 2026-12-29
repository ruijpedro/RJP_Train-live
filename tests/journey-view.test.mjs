import test from "node:test";
import assert from "node:assert/strict";
import {buildJourneyView} from "../src/v2/journey-view.js";
import {lookupOperationalJourney} from "../src/v2/operational-fallback.js";
import {selectDelay} from "../src/delay.js";
import {mergeTrainFeeds} from "../src/v2/redundant-feed.js";
const now=Date.parse("2026-12-23T06:26:00Z");
const req={number:"26450",date:"2026-12-23",now};
const stamp=new Date(now).toISOString();
const train={trainNumber:"26450",source:"Comboios Live",delayMinutes:0,lastStation:"Monte Redondo",
 trainStops:[{station:{designation:"Louriçal"},arrival:"06:10",departure:"06:11"},
  {station:{designation:"Guia"},arrival:"06:17",departure:"06:18",ETA:"06:17"},
  {station:{designation:"Monte Redondo"},arrival:"06:23",departure:"06:23"},
  {station:{designation:"Leiria"},arrival:"06:37",departure:"06:38"}]};
const ip={...req,schema:"rjp.ip.operational.v1",source:"Infraestruturas de Portugal",hasRealGps:false,
 delayMinutes:13,obtainedAt:stamp,lastReportedStation:"Louriçal",
 stops:[{station:"Louriçal",programmed:"06:11",passed:true},{station:"Guia",programmed:"06:18",passed:false},
  {station:"Monte Redondo",programmed:"06:23",passed:false},{station:"Leiria",programmed:"06:38",passed:false}]};
delete ip.now;
const cp={trainNumber:"26450",runDate:req.date,lastStationCode:"L",trainStops:[
 {station:{code:"L",designation:"Louriçal"},arrival:"06:10",departure:"06:11"},
 {station:{code:"G",designation:"Guia"},arrival:"06:17",departure:"06:18",ETA:"06:28",ETD:"06:29"},
 {station:{code:"M",designation:"Monte Redondo"},arrival:"06:23",departure:"06:23"},
 {station:{code:"LE",designation:"Leiria"},arrival:"06:37",departure:"06:38",ETA:"06:48",ETD:"06:49"}]};
function view(t,report,options={}){
 const q={...req,receivedAt:now,...options};
 return buildJourneyView(t,report,{...q,delay:selectDelay(t,report,q)});
}
test("26450: IP journey and passage take precedence over conflicting original feed",()=>{
 const v=view(train,ip);
 assert.equal(v.source,ip.source);
 assert.equal(v.stops[v.lastIndex].station,"Louriçal");
 assert.equal(v.stops[v.nextIndex].station,"Guia");
 assert.equal(v.stops[0].passed,true);
 assert.equal(v.stops[0].events[0].forecast,null);
 assert.equal(v.stops[1].events[0].label,"Horário");
 assert.equal(v.stops[1].events[0].forecast,"06:31");
 assert.equal(v.stops[1].events[0].basis,"calculated");
 assert.equal(v.stops[1].events[0].countdown,5);
 assert.equal(v.stops[3].events[0].delaySource,ip.source);
});
test("authorized CP itinerary preserves station-specific arrivals and departures",async()=>{
 const raw=await lookupOperationalJourney({...req,proxyBase:"https://proxy.example/api",preferCp:true,transport:async url=>url.includes("/cp/")?{...cp,delayMinutes:11}:ip});
 const v=view(train,raw);
 assert.equal(v.source,"CP — informação oficial");assert.equal(v.stops[0].passed,false);
 assert.equal(v.stops[1].events[0].forecast,"06:28");assert.equal(v.stops[1].events[1].forecast,"06:29");
 assert.equal(v.stops[3].events[0].forecast,"06:48");assert.equal(v.stops[3].events[1].forecast,"06:49");
 assert.equal(v.stops[1].events[0].basis,"source");
 assert.equal(selectDelay(train,raw,{...req,receivedAt:now}).conflict,true);
});
test("CP route without delay remains preferred; IP delay has its own provenance",async()=>{
 const route={...cp,trainStops:cp.trainStops.map(s=>({...s,ETA:null,ETD:null}))};
 const raw=await lookupOperationalJourney({...req,proxyBase:"https://proxy.example/api",preferCp:true,transport:async url=>url.includes("/cp/")?route:ip});
 assert.equal(raw.source,"CP — informação oficial");assert.equal(raw.delayReport.source,ip.source);
 const d=selectDelay(train,raw,{...req,receivedAt:now});
 assert.equal(d.minutes,13);assert.equal(d.source,ip.source);
 const v=view(train,raw);
 assert.equal(v.stops[1].events[0].forecast,"06:30");
 assert.equal(v.stops[1].events[0].delaySource,ip.source);
});
test("invalid or stale operational data cannot change timetable or delay",()=>{
 for(const bad of [{...ip,number:"26451"},{...ip,date:"2026-12-22"},{...ip,obtainedAt:new Date(now-300001).toISOString()},{...ip,hasRealGps:true}]){
  const v=view(train,bad);
  assert.equal(v.official,false);assert.equal(v.stops[1].events[0].forecast,"06:17");
  assert.equal(selectDelay(train,bad,{...req,receivedAt:now}).minutes,0);
 }
});
test("stale receipt: only scheduled times; no old delay, last-station or countdown",()=>{
 const v=view(train,null,{receivedAt:now-120001});
 assert.equal(v.fresh,false);assert.equal(v.lastIndex,-1);
 assert.ok(v.stops.every(s=>s.events.every(e=>e.forecast===null&&e.countdown===null)));
 assert.equal(selectDelay(train,null,{...req,receivedAt:now-120001}).minutes,null);
});
test("GTFS estimated position does not report a passed station",()=>{
 const v=view({...train,positionKind:"timetable-estimated",delayMinutes:null},null);
 assert.equal(v.estimated,true);assert.equal(v.lastIndex,-1);assert.ok(v.stops.every(s=>!s.passed));
});
test("ambiguous duplicated station name never chooses the first as current",()=>{
 const v=view({...train,lastStation:"Guia",trainStops:[...train.trainStops,train.trainStops[1]]},null);
 assert.equal(v.lastIndex,-1);assert.equal(v.nextIndex,-1);
});
test("explicit Train Status forecast stays a generic event, not an arrival or departure",()=>{
 const raw={...ip,source:"Train Status PT",stops:[{station:"Guia",arrival:"06:17",departure:"06:18",expected:"06:29"}],lastReportedStation:null};
 const v=view(train,raw);
 assert.equal(v.stops[0].events[2].label,"Horário");
 assert.equal(v.stops[0].events[2].forecast,"06:29");
 assert.equal(v.stops[0].events[2].basis,"source");
});
test("forecast from another service date is not a countdown",()=>{
 const old={...ip,date:"2026-12-22"};
 const v=view(train,old,{date:old.date});
 assert.ok(v.stops.every(s=>s.events.every(e=>e.countdown===null)));
});
test("fresh GPS does not refresh the age of operational data",()=>{
 const [v]=mergeTrainFeeds([{...train,latitude:40,longitude:-8,feedReceivedAt:now-150000}],
  [{trainNumber:"26450",latitude:40.1,longitude:-8.1,isGps:true,positionKind:"operator-gps",source:"TML",positionTimestamp:now,feedReceivedAt:now}],{now});
 assert.equal(v.operationalReceivedAt,now-150000);
 assert.equal(selectDelay(v,null,{...req,receivedAt:v.operationalReceivedAt}).minutes,null);
});
test("stale IP proxy retries permitted public endpoint; not promoted as fresh",async()=>{
 const raw=await lookupOperationalJourney({...req,preferCp:true,proxyBase:"https://example.test/api",transport:async url=>{
  if(url.includes("/cp/"))throw Error("unavailable");
  if(url.includes("example.test"))return {...ip,obtainedAt:new Date(now-301000).toISOString()};
  return {response:{SituacaoComboio:"Atrasado 13 min",NodesPassagemComboio:[{NomeEstacao:"Guia",HoraProgramada:"06:18"}]}};
 }});
 assert.equal(raw.source,ip.source);assert.equal(raw.stops[0].station,"Guia");
 assert.equal(raw.obtainedAt,stamp);
});
test("delay fallback from another feed retains its own source and receipt",()=>{
 const [v]=mergeTrainFeeds([{...train,delayMinutes:null,latitude:40,longitude:-8,feedReceivedAt:now-150000}],
  [{trainNumber:"26450",latitude:40.1,longitude:-8.1,isGps:true,positionKind:"operator-gps",source:"TML",delayMinutes:7,positionTimestamp:now,feedReceivedAt:now}],{now});
 const d=selectDelay(v,null,{...req,receivedAt:v.operationalReceivedAt});
 assert.equal(d.minutes,7);assert.equal(d.source,"TML");
 assert.equal(v.operationalReceivedAt,now-150000);
});

test("IP completed service retains explicit passage, not a stale zero delay or ETA",()=>{
 const report={...ip,status:"Realizado",delayMinutes:null,stops:ip.stops.map(s=>({...s,passed:true}))};
 const v=view(train,report);
 assert.equal(v.statusKind,"completed");assert.equal(v.nextIndex,-1);
 assert.ok(v.stops.every(s=>s.passed&&s.events.every(e=>e.forecast===null&&e.countdown===null)));
 assert.equal(selectDelay(train,report,{...req,receivedAt:now}).minutes,null);
});
test("IP explicit full cancellation with verified date can have an empty itinerary",()=>{
 const report={...ip,status:"Suprimido",originDateVerified:true,delayMinutes:null,stops:[]};
 const v=view(train,report);
 assert.equal(v.official,true);assert.equal(v.statusKind,"cancelled");assert.equal(v.nextIndex,-1);
 assert.deepEqual(v.stops,[]);
 assert.equal(selectDelay(train,report,{...req,receivedAt:now}).kind,"operational-inactive");
});
test("IP partial cancellation does not invent forecasts or next station",()=>{
 const report={...ip,status:"Suprimido parcialmente",stops:ip.stops.map((s,i)=>i===1?{...s,observations:"Paragem suprimida"}:s)};
 const v=view(train,report);
 assert.equal(v.nextIndex,-1);assert.equal(v.stops[1].suppressed,true);
 assert.ok(v.stops.every(s=>s.events.every(e=>e.forecast===null&&e.countdown===null)));
});
test("explicit stop suppression skips that station without suppressing the whole train",()=>{
 const report={...ip,stops:ip.stops.map((s,i)=>i===1?{...s,observations:"Paragem suprimida"}:s)};
 const v=view(train,report);
 assert.equal(v.nextIndex,2);assert.equal(v.stops[1].events[0].forecast,null);
 assert.equal(v.stops[2].events[0].forecast,"06:36");
});
test("CP retains itinerary when IP reports cancellation, but countdowns are suspended",async()=>{
 const raw=await lookupOperationalJourney({...req,proxyBase:"https://proxy.example/api",preferCp:true,transport:async url=>url.includes("/cp/")?{...cp,delayMinutes:11}:{...ip,status:"Suprimido",delayMinutes:null}});
 const v=view(train,raw);
 assert.equal(v.source,"CP — informação oficial");assert.equal(v.statusConflict,true);
 assert.equal(v.stops[1].events[0].forecast,"06:28");
 assert.ok(v.stops.every(s=>s.events.every(e=>e.countdown===null)));
});

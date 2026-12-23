import test from "node:test";
import assert from "node:assert/strict";
import {mergeTrainFeeds,collectRedundantFeeds} from "../src/v2/redundant-feed.js";
const now=Date.parse("2026-12-21T12:00:00Z");
const base={trainNumber:"16820",latitude:40.1,longitude:-8.5,source:"Comboios Live",delayMinutes:4,trainStops:[{station:{designation:"Pereira"}}]};
const estimated={trainNumber:"16820",latitude:40.2,longitude:-8.6,positionKind:"timetable-estimated",isGps:false,delayMinutes:null,source:"GTFS"};
const gps={...estimated,positionKind:"operator-gps",isGps:true,positionTimestamp:now-30000,source:"TML"};
test("legacy and independent deduplicate without replacing an available position by a timetable",()=>{
 const r=mergeTrainFeeds([base],[estimated,{...estimated,trainNumber:"16821"}],{now});
 assert.equal(r.length,2);assert.equal(r[0].latitude,40.1);assert.equal(r[1].positionKind,"timetable-estimated");
});
test("fresh validated GPS takes priority and retains operational fields",()=>{
 const [r]=mergeTrainFeeds([base],[gps],{now});
 assert.equal(r.latitude,40.2);assert.equal(r.delayMinutes,4);
 assert.equal(r.source,"TML");assert.equal(r.operationalSource,"Comboios Live");
 assert.equal(r.trainStops.length,1);
});
test("stale GPS does not override available legacy position",()=>{
 const [r]=mergeTrainFeeds([base],[{...gps,positionTimestamp:now-300000}],{now});
 assert.equal(r.latitude,40.1);
});
test("CP/legacy outage leaves timetable fallback usable and never changes its GPS label",async()=>{
 const r=await collectRedundantFeeds({legacy:async()=>{throw Error("503")},independent:async()=>({trains:[estimated]}),now:()=>now});
 assert.equal(r.available,true);assert.equal(r.legacy.state,"unavailable");assert.equal(r.trains[0].isGps,false);
});
test("other source outage preserves the original and receipt time",async()=>{
 const r=await collectRedundantFeeds({legacy:async()=>({trains:[base]}),independent:async()=>{throw Error("unavailable")},now:()=>now});
 assert.equal(r.trains[0].delayMinutes,4);assert.equal(r.trains[0].feedReceivedAt,now);
});
test("both unavailable does not create simulated trains",async()=>{
 const f=async()=>{throw Error("offline")};
 const r=await collectRedundantFeeds({legacy:f,independent:f,now:()=>now});
 assert.equal(r.available,false);assert.equal(r.pending,false);assert.deepEqual(r.trains,[]);
});
test("first good result appears without waiting for the slow source",async()=>{
 let resolve,seen;
 const gate=new Promise(r=>resolve=r);
 const result=collectRedundantFeeds({legacy:async()=>({trains:[base]}),independent:()=>gate,now:()=>now,onUpdate:r=>{seen=r}});
 await new Promise(r=>setImmediate(r));assert.equal(seen.available,true);assert.equal(seen.pending,true);
 resolve({trains:[estimated]});assert.equal((await result).pending,false);
});
test("source diagnostics retain actual GPS and estimate counts",async()=>{
 const r=await collectRedundantFeeds({legacy:async()=>({trains:[base]}),independent:async()=>({trains:[estimated,gps],gpsCount:1,estimateCount:1,tmlAvailable:true}),now:()=>now});
 assert.equal(r.independent.gpsCount,1);assert.equal(r.independent.estimateCount,1);assert.equal(r.independent.tmlAvailable,true);
});

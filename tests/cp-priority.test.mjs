import test from "node:test";
import assert from "node:assert/strict";
import {lookupOperationalJourney} from "../src/v2/operational-fallback.js";
const req={number:"26450",date:"2026-12-23",now:Date.parse("2026-12-23T06:31:00Z"),proxyBase:"https://proxy.example/api",preferCp:true};
const cp={trainNumber:"26450",runDate:req.date,delayMinutes:11,lastStationCode:"L",trainStops:[{station:{code:"L",designation:"Louriçal"},arrival:"06:10"},{station:{code:"G",designation:"Guia"},arrival:"06:17",ETA:"06:28"}]};
const ip={schema:"rjp.ip.operational.v1",number:req.number,date:req.date,source:"Infraestruturas de Portugal",hasRealGps:false,delayMinutes:13,stops:[{station:"Louriçal"}],obtainedAt:new Date(req.now).toISOString()};
test("authorized CP primary, IP comparison retained rather than averaged",async()=>{
 const v=await lookupOperationalJourney({...req,transport:async url=>url.includes("/cp/trains")?cp:ip});
 assert.equal(v.source,"CP — informação oficial");assert.equal(v.delayMinutes,11);assert.equal(v.comparison.delayMinutes,13);
});
test("no CP authorization or wrong train: IP remains usable",async()=>{
 for(const bad of [{ok:false,reason:"not-configured"},{...cp,trainNumber:999}])
  assert.equal((await lookupOperationalJourney({...req,transport:async url=>url.includes("/cp/trains")?bad:ip})).source,ip.source);
});

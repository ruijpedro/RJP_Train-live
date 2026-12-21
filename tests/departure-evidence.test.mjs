import test from "node:test";
import assert from "node:assert/strict";
import {departureObservation,reportedDeparture} from "../worker/departure-evidence.js";
import {normalizePushRule,validPushRule} from "../worker/alert-rules.js";
const previous={station:"A",state:"AT_ORIGIN",day:"2026-12-21",at:1000};
const current={...previous,state:"IN_TRANSIT",at:61000};
test("explicit status transition at same station qualifies as reported departure",()=>assert.equal(reportedDeparture(previous,current),true));
test("unknown status, different station, stale observation, changed day and already moving never notify",()=>{
 for(const old of [{...previous,state:"UNKNOWN"},{...previous,state:"IN_TRANSIT"},{...previous,station:"B"},{...previous,day:"2026-12-20"},{...previous,at:-200000}])assert.equal(reportedDeparture(old,current),false);
 assert.equal(reportedDeparture(null,current),false);
});
test("observations require station and explicit status",()=>{
 const v=departureObservation({data:{status:{lastStation:"A",status:"IN_TRANSIT"}}},current.day,current.at);assert.deepEqual(v,current);
 assert.equal(departureObservation({data:{status:{status:"IN_TRANSIT"}}},current.day,current.at),null);
});
const base={id:"rule1",scope:"combined",target:"123",station:"Leiria",event:"departure",lead:10,enabled:true,days:[],scheduleType:"date",date:"2026-12-21",notifyBefore:false,notifyOnArrival:false,notifyOnDepartureDetected:true};
test("date-specific journey alert with no weekly days is accepted by push server",()=>assert.equal(validPushRule(normalizePushRule(base)),true));
test("date-specific legacy departure reminder is accepted; invalid weekday rule rejected",()=>{
 assert.equal(validPushRule(normalizePushRule({...base,notifyBefore:true,notifyOnDepartureDetected:false})),true);
 assert.equal(validPushRule(normalizePushRule({...base,scheduleType:"weekly"})),false);
});
test("reported departure requires selected train and station, not an arrival event",()=>{
 assert.equal(validPushRule(normalizePushRule({...base,event:"arrival"})),false);
 assert.equal(validPushRule(normalizePushRule({...base,scope:"station"})),false);
 assert.equal(validPushRule(normalizePushRule({...base,notifyOnDepartureDetected:false})),false);
});

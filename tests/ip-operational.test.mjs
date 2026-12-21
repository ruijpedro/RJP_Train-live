import test from "node:test";
import assert from "node:assert/strict";
import {normalizeIpJourney,lookupIpJourney,ipJourneyUrl,validOperationalLookup} from "../src/v2/ip-operational.js";
const req={number:"16820",date:"2026-12-21",now:Date.parse("2026-12-21T12:00:00Z")};
const fixture={response:{Origem:"Coimbra",Destino:"Figueira da Foz",SituacaoComboio:"Circula com atraso de 12 min",NodesPassagemComboio:[{NodeID:123,NomeEstacao:"Pereira",HoraProgramada:"11:30",ComboioPassou:true},{NodeID:124,NomeEstacao:"Lares",HoraProgramada:"12:10",ComboioPassou:false}]}};
test("operational response is explicitly not GPS",()=>{
 const v=normalizeIpJourney(fixture,req);assert.equal(v.hasRealGps,false);assert.equal(v.delayMinutes,12);assert.equal(v.lastReportedStation,"Pereira");assert.equal(v.stops.length,2);
});
test("absent delay or string passage value is not invented",()=>{
 const v=normalizeIpJourney({response:{...fixture.response,SituacaoComboio:"",NodesPassagemComboio:[{NomeEstacao:"A",ComboioPassou:"true"}]}},req);
 assert.equal(v.delayMinutes,null);assert.equal(v.lastReportedStation,null);
});
test("invalid inputs and empty or unknown IP responses rejected",()=>{
 assert.throws(()=>validOperationalLookup("../secret",req.date));assert.throws(()=>validOperationalLookup(req.number,"2026-02-30"));
 assert.throws(()=>normalizeIpJourney({response:[]},req));assert.throws(()=>normalizeIpJourney("<html>",req));
});
test("failed IP proxy falls back to public website journey endpoint",async()=>{
 const urls=[];const v=await lookupIpJourney({...req,proxyBase:"https://example.test/api",transport:async url=>{urls.push(url);if(url.includes("example.test"))throw Error("503");return fixture}});
 assert.equal(v.lastReportedStation,"Pereira");assert.equal(urls[1],ipJourneyUrl(req.number,req.date));
});
test("valid proxy result does not issue duplicate upstream request",async()=>{
 let n=0;const data=normalizeIpJourney(fixture,req);
 const v=await lookupIpJourney({...req,proxyBase:"https://example.test/api",transport:async()=>{n++;return data}});
 assert.equal(v.number,req.number);assert.equal(n,1);
});

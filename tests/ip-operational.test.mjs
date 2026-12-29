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

// Observed public IP JSON, 2026-12-29, Regional 26450 (selected fields and stops).
test("observed IP date format, completed status and explicit passage",()=>{
 const data={response:{DataHoraOrigem:"29/12/2026 05:15:00",DataHoraDestino:"29/12/2026 07:36:00",Origem:"COIMBRA-B",Destino:"CALDAS DA RAINHA",SituacaoComboio:"Realizado",TipoServico:"REGIONAL",Operador:"CP REGIONAL",NodesPassagemComboio:[
  {ComboioPassou:true,HoraProgramada:"05:15",NodeID:9436004,NomeEstacao:"COIMBRA-B",Observacoes:""},
  {ComboioPassou:true,HoraProgramada:"06:10",NodeID:9463875,NomeEstacao:"LOURIÇAL",Observacoes:""},
  {ComboioPassou:true,HoraProgramada:"07:36",NodeID:9463008,NomeEstacao:"CALDAS DA RAINHA",Observacoes:""}
 ]}};
 const params={number:"26450",date:"2026-12-29",now:Date.parse("2026-12-29T19:14:00Z")};
 const v=normalizeIpJourney(data,params);
 assert.equal(v.originDateVerified,true);assert.equal(v.statusKind,"completed");assert.equal(v.delayMinutes,null);
 assert.equal(v.lastReportedStation,"CALDAS DA RAINHA");assert.equal(v.stops[1].programmed,"06:10");
 assert.throws(()=>normalizeIpJourney(data,{...params,date:"2026-12-28"}),/data de origem/);
});
test("explicit reported delay and punctuality; unknown or negated wording is not zero",()=>{
 for(const [status,expected] of [["Atrasado 13 min. em LOURENÇAL",13],["Circula com atraso de 12 min",12],["A horas",0],["Sem atraso",0],["Não está a horas",null],["",null],["Realizado",null],["Suprimido",null],["Atrasado 999 min",null]]){
  assert.equal(normalizeIpJourney({response:{...fixture.response,SituacaoComboio:status}},req).delayMinutes,expected,status);
 }
});
test("simulated explicit cancellation without route requires the verified origin date",()=>{
 const data={response:{DataHoraOrigem:"21/12/2026 11:00:00",SituacaoComboio:"Suprimido",NodesPassagemComboio:[]}};
 const v=normalizeIpJourney(data,req);
 assert.equal(v.statusKind,"cancelled");assert.deepEqual(v.stops,[]);
 assert.throws(()=>normalizeIpJourney({response:{...data.response,DataHoraOrigem:""}},req));
 assert.throws(()=>normalizeIpJourney({response:{...data.response,SituacaoComboio:"Não disponível"}},req));
});
test("simulated partial suppression and explicit station observation stay distinct",()=>{
 const v=normalizeIpJourney({response:{...fixture.response,SituacaoComboio:"Suprimido parcialmente",NodesPassagemComboio:[
  {NomeEstacao:"A",Observacoes:"Paragem suprimida"},{NomeEstacao:"B",Observacoes:"Supressão resolvida"}
 ]}},req);
 assert.equal(v.statusKind,"partial");assert.equal(v.stops[0].suppressed,true);assert.equal(v.stops[1].suppressed,false);
});

test("proxy response without IP provenance is rejected and direct query used",async()=>{
 const urls=[],data=normalizeIpJourney(fixture,req);
 const v=await lookupIpJourney({...req,proxyBase:"https://example.test/api",transport:async url=>{
  urls.push(url);return url.includes("example.test")?{...data,source:"Outra fonte"}:fixture;
 }});
 assert.equal(v.source,"Infraestruturas de Portugal");assert.equal(urls.length,2);
});

import test from "node:test";
import assert from "node:assert/strict";
import {parseTrainStatus,trainStatusResponse} from "../worker/train-status.js";
import {lookupOperationalJourney} from "../src/v2/operational-fallback.js";
import {trainStatusPage} from "../src/v2/train-status.js";
const now=Date.parse("2026-12-21T17:00:00Z");
const req={number:"125",date:"2026-12-21",now};
const table='<table><tr><th>HC</th><th>HP</th><th>DEPENDÊNCIA</th><th>LINHA</th></tr><tr><td class="passed"></td><td class="passed">12:00</td><td class="passed">A</td><td class="passed">1</td></tr><tr><td>12:10</td><td>12:11</td><td>B <span>Hora Prevista:12:19</span></td><td>2</td></tr></table>';
const html='<html><div><h2>train 125</h2><p><span>calendar_month</span>2026-12-21</p><p><b><span>tram</span>4007</b> <span>person</span> NOME PRIVADO</p><div class="alert alert-success"><b><span>info</span></b>Atraso de 8 min</div></div>'+table+table+'</html>';
test("explicit passage, predicted time and no GPS or independent IP claim",()=>{
 const d=parseTrainStatus(html,req);
 assert.equal(d.delayMinutes,8);assert.equal(d.status,"Atraso de 8 min");assert.equal(d.lastReportedStation,"A");assert.equal(d.stops[1].passed,null);assert.equal(d.stops[1].expected,"12:19");assert.equal(d.rollingStock,"4007");
 assert.equal(d.hasRealGps,false);assert.equal(d.independentOfIp,false);assert.ok(!JSON.stringify(d).includes("NOME PRIVADO"));
});
test("reject different dates, train numbers, missing table or ambiguous responsive tables",()=>{
 for(const bad of [html.replace("2026-12-21","2026-12-20"),html.replace("train 125","train 126"),"<html>train 125 calendar_month 2026-12-21</html>",html.replace("12:19","12:20")])assert.throws(()=>parseTrainStatus(bad,req));
});
test("do not infer passage from times or zero delay from absent status",()=>{
 const d=parseTrainStatus(html.replaceAll('class="passed"','').replace('Atraso de 8 min','Programado'),req);
 assert.equal(d.lastReportedStation,null);assert.equal(d.delayMinutes,null);
});
test("only today's verified public route",()=>{
 assert.equal(trainStatusPage(req.number,req.date,now),"https://trainstatus.pt/train/125");
 assert.throws(()=>trainStatusPage("125","2026-12-20",now));
 assert.throws(()=>trainStatusPage("125/abc",req.date,now));
});
const request=new Request("https://proxy.example/api/trainstatus/trains/125/2026-12-21");
test("default disabled; no network/cache/database access",async()=>{
 const r=await trainStatusResponse({request,env:{},cors:{},now,fetcher:()=>{throw Error("unexpected fetch")},cache:{match(){throw Error("unexpected cache")}}});
 assert.equal(r.status,503);assert.equal((await r.json()).reason,"awaiting-source-authorization");
});
test("enabled but unavailable D1 quota: fail closed",async()=>{
 let called=0;
 const r=await trainStatusResponse({request,env:{TRAIN_STATUS_PT_ENABLED:"true"},cors:{},now,fetcher:()=>{called++},cache:null});
 assert.equal(r.status,429);assert.equal(called,0);
});
test("cached authorized response avoids upstream and database",async()=>{
 const payload=parseTrainStatus(html,req);
 const r=await trainStatusResponse({request,env:{TRAIN_STATUS_PT_ENABLED:"true"},cors:{},now,fetcher:()=>{throw Error("unexpected fetch")},cache:{match:async()=>Response.json(payload)}});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),payload);
});
function mockDb(allowed=true){
 const log=[];return {log,prepare(sql){log.push(sql);return {bind(){return this},run:async()=>({}),first:async()=>allowed?{hits:1}:null}}};
}
test("approved request with budget returns normalized and cached data",async()=>{
 const db=mockDb();let put=0;
 const r=await trainStatusResponse({request,env:{TRAIN_STATUS_PT_ENABLED:"true",DB:db},cors:{},now,fetcher:async(url,init)=>{assert.equal(url,"https://trainstatus.pt/train/125");assert.equal(init.redirect,"manual");return new Response(html,{headers:{"Content-Type":"text/html"}})},cache:{match:async()=>null,put:async()=>{put++}}});
 assert.equal(r.status,200);assert.equal((await r.json()).number,"125");assert.equal(put,1);assert.ok(db.log.some(x=>x.includes("RETURNING hits")));
});
test("429 from upstream triggers cooldown and no followup request",async()=>{
 const db=mockDb();let calls=0;
 const r=await trainStatusResponse({request,env:{TRAIN_STATUS_PT_ENABLED:"true",DB:db},cors:{},now,fetcher:async()=>{calls++;return new Response("",{status:429,headers:{"Retry-After":"600"}})},cache:null});
 assert.equal(r.status,502);assert.equal(calls,1);assert.ok(db.log.some(x=>x.includes("SET blocked_until")));
});
test("fallback only after IP routes fail; fail on bad identity",async()=>{
 const paths=[];
 const source=parseTrainStatus(html,req);
 const options={...req,proxyBase:"https://proxy.example/api",transport:async url=>{paths.push(url);if(url.includes("/trainstatus/"))return source;throw Error("IP unavailable")}};
 const result=await lookupOperationalJourney(options);assert.equal(result.source,"Train Status PT");assert.equal(paths.length,3);
 await assert.rejects(()=>lookupOperationalJourney({...options,transport:async url=>{if(url.includes("/trainstatus/"))return {...source,date:"2026-12-20"};throw Error("IP unavailable")}}));
});
test("valid IP responds first, without Train Status query",async()=>{
 const ip={schema:"rjp.ip.operational.v1",number:req.number,date:req.date,source:"Infraestruturas de Portugal",obtainedAt:new Date(now).toISOString(),hasRealGps:false,stops:[{station:"A"}]};
 let calls=0;assert.deepEqual(await lookupOperationalJourney({...req,proxyBase:"https://proxy.example/api",transport:async()=>{calls++;return ip}}),ip);assert.equal(calls,1);
});

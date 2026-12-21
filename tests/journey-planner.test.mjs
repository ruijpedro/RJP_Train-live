import test from "node:test";
import assert from "node:assert/strict";
import {planJourneys,stationCatalog,stationMatches,journeyAlertForm,clockLabel,serviceSeconds} from "../src/v2/journey-planner.js";
import {makeAlertRule} from "../src/alert-editor.js";
const date="2026-12-21",stop=(id,name,a,d=a,extra={})=>({id,name,arrival:a,departure:d,...extra});
const trip=(id,number,stops)=>({id,number,type:"R",stops});
const day=(trains,d=date)=>({date:d,realtime:false,gps:false,trains});
const a="Leiria",b="Alfarelos",c="Coimbra-B";
const A=stop("a",a,"09:00"),B=stop("b",b,"10:00","10:02"),C=stop("c",c,"10:30","10:31");
const direct=trip("1","100",[A,B,C]),first=trip("2","200",[stop("a",a,"08:00"),stop("b",b,"09:00")]),second=trip("3","300",[stop("b",b,"09:12"),stop("c",c,"09:45")]);
const query={date,fromId:"a",toId:"c",after:"07:00"};
test("find direct and one sensible transfer, chronologically",()=>{
 const r=planJourneys([day([first,second,direct])],query);assert.equal(r.length,2);
 assert.equal(r[0].transfers,1);assert.equal(r[0].wait,720);assert.equal(r[0].legs[1].number,"300");
 assert.equal(r[1].transfers,0);assert.equal(r[1].arrival,10*3600+30*60);
});
test("minimum transbordo, departure time, and direct-only are respected",()=>{
 assert.equal(planJourneys([day([first,second])],{...query,minTransfer:15}).length,0);
 assert.equal(planJourneys([day([first,second])],{...query,after:"08:01"}).length,0);
 assert.equal(planJourneys([day([first,second,direct])],{...query,directOnly:true}).length,1);
});
test("same station name different IDs is not automatically a transfer",()=>{
 const different=trip("4","400",[stop("other",b,"09:15"),C]);
 assert.equal(planJourneys([day([first,different])],query).length,0);
});
test("previous service day 24:xx is available on correct civil date",()=>{
 const overnight=trip("10","1000",[stop("a",a,"24:10"),stop("c",c,"25:00")]);
 const r=planJourneys([day([overnight],"2026-12-20")],{...query,after:"00:00"});
 assert.equal(r.length,1);assert.equal(r[0].departure,600);assert.equal(r[0].legs[0].serviceDate,"2026-12-20");
});
test("transfer after midnight can use the next day's service",()=>{
 const f=trip("5","511",[stop("a",a,"23:00"),stop("b",b,"24:02")]);
 const s=trip("6","612",[stop("b",b,"00:15"),stop("c",c,"00:35")]);
 const r=planJourneys([day([f]),day([s],"2026-12-22")],{...query,after:"22:00"});
 assert.equal(r.length,1);assert.equal(r[0].arrival,86400+2100);assert.match(clockLabel(r[0].arrival,date),/22\/12/);
});
test("forbidden boarding/dropoff, malformed clocks and reverse travel rejected",()=>{
 const f=trip("7","700",[stop("a",a,"09:00","09:00",{pickupType:1}),C]);
 const g=trip("8","800",[A,stop("c",c,"10:30","10:30",{dropOffType:1})]);
 const bad=trip("9","900",[C,A]);
 assert.equal(planJourneys([day([f,g,bad])],query).length,0);assert.equal(serviceSeconds("24:61"),null);
 assert.equal(planJourneys([day([direct])],{...query,fromId:"c",toId:"a"}).length,0);
});
test("station search accents and exact ID; distinct place identifiers remain visible",()=>{
 const s=stationCatalog([day([direct,trip("12","1",[stop("c2","Coimbra-B","09:00"),stop("x","São Martinho","10:00")])])]);
 assert.equal(s.filter(x=>x.name===c).length,2);assert.ok(s.find(x=>x.id==="x"&&stationMatches(x,"sao")));
});
test("planner builds a combined, precise date rule and reported passage only",()=>{
 const [j]=planJourneys([day([direct])],query);const l=j.legs[0],x=l.stops[1];
 const form=journeyAlertForm(l,x,"passage",date);
 const rule=makeAlertRule(form,{createId:()=>"test"});
 assert.equal(rule.scope,"combined");assert.equal(rule.target,"100");assert.equal(rule.station,b);assert.equal(rule.date,date);assert.equal(rule.notifyBefore,false);assert.equal(rule.notifyOnArrival,true);
});
test("reported departure uses independent checkbox and calendar day",()=>{
 const f=trip("1","100",[stop("a",a,"23:55"),stop("b",b,"24:20"),stop("c",c,"24:40")]);
 const [j]=planJourneys([day([f])],{...query,after:"23:00"});const l=j.legs[0];
 const r=makeAlertRule(journeyAlertForm(l,l.stops[1],"reported-departure",date),{createId:()=>"test"});
 assert.equal(r.date,"2026-12-22");assert.equal(r.notifyOnDepartureDetected,true);assert.equal(r.notifyBefore,false);assert.equal(r.notifyOnArrival,false);
});

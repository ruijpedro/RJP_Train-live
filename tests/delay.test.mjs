import test from "node:test";
import assert from "node:assert/strict";
import {normalizeLegacyDelay,selectDelay,delayLabel,numericDelay,eventDelay} from "../src/delay.js";
import {stopEta,trainStopsEta} from "../src/eta.js";
import {normalizeIpJourney} from "../src/v2/ip-operational.js";
const fixture=[{station:{code:"LOU",designation:"Louriçal"},arrival:"06:10",departure:"06:11"},{station:{code:"GUI",designation:"Guia"},arrival:"06:17",departure:"06:18",ETA:"06:29",ETD:"06:30"}];
test("missing, blank and invalid values are not punctuality",()=>{
 for(const bad of [null,undefined,""," ",false,"NaN"])assert.equal(numericDelay(bad),null);
 assert.equal(normalizeLegacyDelay({},{}).delayMinutes,null);
 assert.equal(normalizeLegacyDelay({delay:null},{}).delayMinutes,null);
 assert.equal(delayLabel(selectDelay({},null)),"Atraso desconhecido");
});
test("unqualified nonzero delay is ambiguous, not rounded to zero",()=>{
 assert.equal(normalizeLegacyDelay({delay:11},{}).delayMinutes,null);
 assert.equal(normalizeLegacyDelay({delay:660},{}).delayMinutes,null);
 assert.equal(normalizeLegacyDelay({delay:0},{}).delayMinutes,0);
 assert.equal(delayLabel(selectDelay({delayMinutes:0},null)),"0 min reportados");
});
test("explicit seconds and minutes retain their different units",()=>{
 assert.equal(normalizeLegacyDelay({delaySeconds:660},{}).delayMinutes,11);
 assert.equal(normalizeLegacyDelay({delayMinutes:11},{}).delayMinutes,11);
});
test("reported ETA yields station-specific forecast rather than zero",()=>{
 const d=normalizeLegacyDelay({delay:0},{},fixture,0);
 assert.equal(d.delayMinutes,12);assert.equal(d.delayKind,"next-stop-forecast");
 assert.equal(delayLabel(selectDelay(d,null)),"+12 min previstos");
});
test("arrival and departure never cross: 06:17 -> 06:29 is 12, 06:18 -> 06:30 is 12",()=>{
 assert.equal(eventDelay(fixture[1],"arrival"),12);
 assert.equal(eventDelay(fixture[1],"departure"),12);
 assert.equal(eventDelay({departure:"23:55",ETD:"00:06"},"departure"),11);
 assert.equal(eventDelay({arrival:"05:31",ETD:"05:41"},"arrival"),null);
});
test("uppercase actual forecast and origin departure are recognised",()=>{
 assert.deepEqual(stopEta(fixture[1],{delayMinutes:0}),{scheduled:"06:17",eta:"06:29",delay:0,source:"fonte"});
 assert.equal(stopEta({departure:"05:15",ETD:"05:17"},{delayMinutes:0}).eta,"05:17");
 assert.equal(stopEta({ETA:"06:29"},{delayMinutes:0}).scheduled,null);
 assert.equal(trainStopsEta({trainStops:[{arrival:"05:31",departure:"05:41"}]})[0].departure,"05:41");
});
const now=Date.parse("2026-12-23T06:31:00Z");
const req={number:"26450",date:"2026-12-23",now};
const ip=normalizeIpJourney({response:{SituacaoComboio:"Atrasado 13 min. em LOURIÇAL",NodesPassagemComboio:[{NomeEstacao:"Louriçal",ComboioPassou:true},{NomeEstacao:"Guia",ComboioPassou:false}]}},req);
test("correctly parse Portuguese operational delay; fresh matching IP overrides conflicting zero",()=>{
 assert.equal(ip.delayMinutes,13);
 const d=selectDelay({delayMinutes:0,source:"Comboios Live"},ip,req);
 assert.equal(d.minutes,13);assert.equal(d.kind,"operational");assert.equal(d.conflict,true);assert.equal(d.source,"Infraestruturas de Portugal");
});
test("never apply operational report for another train, service date or stale snapshot",()=>{
 for(const wrong of [{...ip,number:"26451"},{...ip,date:"2026-12-22"},{...ip,obtainedAt:new Date(now-301000).toISOString()}])
  assert.equal(selectDelay({},wrong,req).minutes,null);
});
test("known zero forecast cannot erase an ambiguous positive delay",()=>{
 assert.equal(normalizeLegacyDelay({delay:660},{},[{},{arrival:"06:10",ETA:"06:10"}],0).delayMinutes,null);
});

import test from "node:test";
import assert from "node:assert/strict";
import {fetchPlannerManifest,fetchPlannerDay,fetchPlanningWindow} from "../src/v2/planner-data.js";
const now=Date.parse("2026-12-21T11:00:00Z");
const date="2026-12-21";
const manifest={realtime:false,gps:false,generatedAt:new Date(now).toISOString(),days:[{date,file:date+".json"},{date:"2026-12-22",file:"2026-12-22.json"}]};
const transport=async url=>{
 if(url.endsWith("manifest.json"))return manifest;
 const d=url.match(/(20\d\d-\d\d-\d\d)\.json$/)[1];return {date:d,realtime:false,gps:false,trains:[]};
};
test("load published service days and identify unavailable preceding day",async()=>{
 const m=await fetchPlannerManifest(transport,now);assert.equal(m.days.length,2);
 const w=await fetchPlanningWindow(m,date,transport,now);assert.equal(w.days.length,2);assert.deepEqual(w.missing,["2026-12-20"]);
 await assert.rejects(fetchPlannerDay(m,"2026-12-25",transport,now),/Sem horários/);
});

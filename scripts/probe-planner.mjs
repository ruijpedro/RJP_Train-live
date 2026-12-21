import {fetchPlannerManifest,fetchPlanningWindow} from "../src/v2/planner-data.js";
import {stationCatalog,planJourneys} from "../src/v2/journey-planner.js";
import {currentLisbon} from "../src/v2/estimated-positions.js";
const transport=async(url)=>{const r=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{Accept:"application/json"}});if(!r.ok)throw Error("HTTP "+r.status);return r.json()};
try{
 const today=currentLisbon().date,m=await fetchPlannerManifest(transport),date=m.days.find(d=>d.date>=today)?.date;
 if(!date)throw Error("No service day");
 const window=await fetchPlanningWindow(m,date,transport);
 const stations=stationCatalog(window.days);
 const strip=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 const a=stations.find(s=>strip(s.name)==="leiria"),b=stations.find(s=>strip(s.name)==="coimbrab");
 console.log("CP static schedule:",date,"stations",stations.length,"trains",window.days.find(d=>d.date===date)?.trains.length);
 if(a&&b){const results=planJourneys(window.days,{date,fromId:a.id,toId:b.id,after:"00:00"});console.log("Leiria to Coimbra-B:",results.length,"scheduled options; not GPS or confirmed circulation");}
 else console.log("Example station not present");
}catch(e){console.log("Public GTFS diagnostic unavailable:",String(e?.message??e).slice(0,200))}

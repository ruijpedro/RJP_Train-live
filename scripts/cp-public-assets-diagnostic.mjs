// Static inspection only. No credential extraction, API calls or authentication bypass.
import {pathToFileURL} from 'node:url';
import {probe} from './cp-direct-diagnostic.mjs';
const indicators=['positionTimestamp','vehiclePosition','trainPosition','trainLocation','latitude','longitude','coordinates','geolocation','lastStationCode','trainStops','timetable','realtime','realTime','tracking','estimatedPosition','mapbox','leaflet','polyline'];
export function inspectScript(body){
 const signals=indicators.map(term=>({term,count:(body.match(new RegExp(term,'gi'))||[]).length})).filter(x=>x.count);
 // Only relative train route templates with safe path characters; never values, queries or credentials.
 const routeTemplates=[...new Set((body.match(/\/(?:trains|train|vehicles|vehicle|stations|station)\/(?:[A-Za-z][A-Za-z-]{1,35})(?:\/[A-Za-z][A-Za-z-]{1,35})?/g)||[]).filter(p=>/position|location|track|realtime|timetable|journey|route|departures|arrivals/i.test(p)))].slice(0,30);
 const chunks=[...new Set((body.match(/(?:\.\/|\/js\/)[A-Za-z0-9_-]+\.js\b/g)||[]).filter(p=>/train|journey|travel|map|real.?time|track|station/i.test(p)))].slice(0,12);
 return {signals,routeTemplates,chunks};
}
export function allowedAsset(input){
 try{const u=new URL(input,'https://www.cp.pt/js/');return u.protocol==='https:'&&u.hostname==='www.cp.pt'&&!u.search&&!u.hash&&/^\/js\/[A-Za-z0-9_-]+\.js$/.test(u.pathname)?u.href:null;}catch{return null;}
}
async function inspectAsset(url){
 const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Accept:'application/javascript,text/javascript','User-Agent':'RJP-Train-Live-readonly-diagnostic/1.0'}});
 if(!r.ok){await r.body?.cancel();return {http:r.status};}
 const reader=r.body.getReader(),decoder=new TextDecoder();let text='',bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4000000){await reader.cancel();return {http:r.status,bodyLimit:true};}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}
 return {http:r.status,bytes,...inspectScript(text)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const site=await probe('official-site','https://www.cp.pt/pt');
 const queue=(site.scriptAssets||[]).map(allowedAsset).filter(Boolean).filter(u=>/\/index-|\/query-|\/router-/.test(u));
 const seen=new Set();
 while(queue.length&&seen.size<8){
  const u=queue.shift();if(seen.has(u))continue;seen.add(u);
  try{const r=await inspectAsset(u);console.log(JSON.stringify({asset:new URL(u).pathname,...r}));if(r.http===429||r.http===403||r.http===401)break;for(const c of r.chunks||[]){const next=allowedAsset(c);if(next&&!seen.has(next))queue.push(next);}}catch(e){console.log(JSON.stringify({asset:new URL(u).pathname,error:e.name}));}
  await new Promise(r=>setTimeout(r,1500));
 }
 console.log('Static references only. No vehicle position, GPS provenance or access permission demonstrated.');
}

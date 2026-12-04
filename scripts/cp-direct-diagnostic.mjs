// Read-only public endpoint diagnostics; no credentials, no raw response payloads.
// No dependency on production UI or API. No polling, bypass or persistent data collection.
import {pathToFileURL} from 'node:url';
export const targets=[
 ['official-site','https://www.cp.pt/pt'],
 ['official-realtime','https://www.cp.pt/info/w/tempo-real'],
 ['legacy-train','https://www.cp.pt/sites/spring/station/trains/train?trainId=26450'],
 ['travel-timetable','https://api-gateway.cp.pt/cp/services/travel-api/trains/26450/timetable/2026-12-04']
];
const safeName=k=>/^[a-zA-Z][a-zA-Z0-9_-]{0,60}$/.test(k)&&!/token|secret|key|password|credential|authorization|cookie/i.test(k);
export function inspectJson(value){
 const found=[],seen=new Set();let nodes=0;
 function visit(v,path=[],depth=0){
  if(v===null||typeof v!=='object'||depth>10||++nodes>10000)return;
  if(Array.isArray(v)){for(const item of v.slice(0,30))visit(item,[...path,'[]'],depth+1);return;}
  const keys=Object.keys(v).filter(safeName);
  const lookup=Object.fromEntries(keys.map(k=>[k.toLowerCase(),k]));
  const lat=lookup.latitude??lookup.lat,lon=lookup.longitude??lookup.lon??lookup.lng;
  if(lat&&lon&&v[lat]!=null&&v[lon]!=null&&String(v[lat]).trim()!==''&&String(v[lon]).trim()!==''){
   const a=Number(v[lat]),b=Number(v[lon]);
   const p=[...path].join('.')||'(root)';
   if(Number.isFinite(a)&&Number.isFinite(b)&&a>=35&&a<=43&&b>=-11&&b<=-5&&!seen.has(p)){
    seen.add(p);found.push({path:p,coordinateFields:[lat,lon],context:/station|stop/i.test(p)?'station-or-stop':'unverified',timestampFields:keys.filter(k=>/timestamp|observedAt|updatedAt|positionTime/i.test(k))});
   }
  }
  for(const k of keys)visit(v[k],[...path,k],depth+1);
 }
 visit(value);
 return {rootKeys:!Array.isArray(value)&&value&&typeof value==='object'?Object.keys(value).filter(safeName).slice(0,50):[],coordinateCandidates:found.slice(0,30),vehicleGpsConfirmed:false};
}
export function inspectHtml(html){
 const assets=new Set();
 for(const match of html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)){
  try{const u=new URL(match[1],'https://www.cp.pt/');if(u.protocol==='https:'&&(u.hostname==='cp.pt'||u.hostname.endsWith('.cp.pt'))&&/\.js$/i.test(u.pathname))assets.add(u.origin+u.pathname);}catch{}
 }
 return {scriptAssets:[...assets].slice(0,30),vehicleGpsConfirmed:false};
}
export async function probe(name,url,fetcher=fetch){
 try{
  const response=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json,text/html;q=0.8','User-Agent':'RJP-Train-Live-readonly-diagnostic/1.0'}});
  const result={name,http:response.status,contentType:response.headers.get('content-type')||'',vehicleGpsConfirmed:false};
  if(!response.ok){await response.body?.cancel();return result;}
  const reader=response.body?.getReader();
  if(!reader)return result;
  const decoder=new TextDecoder();let body='',bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>1500000){await reader.cancel();return {...result,bodyLimit:true};}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  if(result.contentType.includes('json'))return {...result,...inspectJson(JSON.parse(body))};
  if(result.contentType.includes('html'))return {...result,...inspectHtml(body)};
  return result;
 }catch(error){return {name,error:error.name||'Error',vehicleGpsConfirmed:false};}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 for(const [name,url] of targets){console.log(JSON.stringify(await probe(name,url)));await new Promise(r=>setTimeout(r,1500));}
 console.log('Diagnostic only. Coordinates do not establish vehicle identity, timestamp, GPS provenance or reuse rights.');
}

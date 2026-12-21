import {validOperationalLookup} from "../src/v2/ip-operational.js";
import {TRAIN_STATUS_SCHEMA,TRAIN_STATUS_SOURCE,trainStatusPage} from "../src/v2/train-status.js";

// Only parse the explicitly observed public timetable structure. No raw HTML or
// contributor names are returned. Unexpected layouts or identifiers fail closed.
const MAX_HTML=1024*1024;
const TTL=300;
const HOUR=3600000;
const decode=s=>s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|aacute|eacute|iacute|oacute|uacute|atilde|otilde|ccedil|acirc|ecirc|ocirc);/gi,(all,x)=>{
 const entities={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",aacute:"á",eacute:"é",iacute:"í",oacute:"ó",uacute:"ú",atilde:"ã",otilde:"õ",ccedil:"ç",acirc:"â",ecirc:"ê",ocirc:"ô"};
 if(x[0]==="#"){const i=x[1].toLowerCase()==="x"?parseInt(x.slice(2),16):parseInt(x.slice(1),10);return Number.isInteger(i)&&i>0&&i<=0x10ffff?String.fromCodePoint(i):""}
 const v=entities[x.toLowerCase()];return x[0]===x[0].toUpperCase()?v.toUpperCase():v;
});
const strip=s=>decode(String(s).replace(/<[^>]*>/g," ")).replace(/\s+/g," ").trim();
const clock=s=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?s:null;
const clean=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const validStation=s=>s.length>0&&s.length<=100&&/[\p{L}]/u.test(s)&&!/[<>]/.test(s);
const cls=(attrs,name)=>{const m=attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);return (m?.[1]??m?.[2]??"").split(/\s+/).includes(name)};
const headingMatch=x=>["hc|hp|dependencia|linha","at|dt|station name|track"].includes(x.map(clean).join("|"));
export function parseTrainStatus(html,options){
 const {number,date}=validOperationalLookup(options.number,options.date);
 if(typeof html!=="string"||html.length>MAX_HTML)throw Error("Train Status: página inválida");
 const markup=html.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const contents=strip(markup);
 const identified=contents.match(/\b(?:train|comboio)\s+(\d{1,6})\b/i);
 const dates=[...contents.matchAll(/calendar_month\s*(20\d\d-\d\d-\d\d)\b/g)].map(m=>m[1]);
 if(!identified||identified[1]!==number||!dates.length||dates.some(d=>d!==date))throw Error("Train Status: número ou data não confirmados");
 const tables=[];
 for(const t of markup.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)){
  const rows=[...t[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)];
  if(!rows.length)continue;
  const header=[...rows[0][1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th\s*>/gi)].map(m=>strip(m[1]));
  if(!headingMatch(header))continue;
  if(rows.length<3||rows.length>301)throw Error("Train Status: tabela inválida");
  const stops=rows.slice(1).map(row=>{
   const cells=[...row[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td\s*>/gi)];
   if(cells.length!==4)throw Error("Train Status: estrutura de paragem desconhecida");
   const [a,d,s,tr]=cells.map(m=>strip(m[2]));
   const arrival=clock(a),departure=clock(d);
   // A predicted time can appear alongside a station name. Preserve only when explicit.
   const named=s.match(/^(.+?)\s+(?:Hora Prevista|Expected Time)\s*:\s*((?:[01]\d|2[0-3]):[0-5]\d)$/i);
   const station=named?named[1].trim():s;
   if(!validStation(station)||(!arrival&&!departure)||(a&&!arrival)||(d&&!departure))throw Error("Train Status: paragem inválida");
   return {station,code:"",arrival,departure,programmed:departure||arrival,
    expected:named?.[2]??null,track:/^[\w-]{1,8}$/.test(tr)?tr:null,
    passed:cells.every(c=>cls(c[1],"passed"))?true:null,observations:null};
  });
  tables.push(stops);
 }
 if(!tables.length||tables.some(t=>JSON.stringify(t)!==JSON.stringify(tables[0])))throw Error("Train Status: percurso não inequívoco");
 const stops=tables[0];
 const statusCandidates=[...markup.matchAll(/<div\b([^>]*?)>([\s\S]*?)<\/div\s*>/gi)]
  .filter(m=>cls(m[1],"alert")).map(m=>strip(m[2])).filter(s=>/^info\s*/i.test(s))
  .map(s=>s.replace(/^info\s*/i,"").trim()).filter(s=>s&&s.length<=160);
 // The status banner can be nested in another div; match its explicit class as fallback.
 const banners=[...markup.matchAll(/<div\b(?=[^>]*\bclass\s*=\s*["'][^"']*\balert\b)[^>]*>([\s\S]*?)<\/div\s*>/gi)]
  .map(m=>strip(m[1])).filter(s=>/^info\s*/i.test(s)).map(s=>s.replace(/^info\s*/i,"").trim()).filter(s=>s&&s.length<=160);
 const states=[...new Set([...statusCandidates,...banners])];
 const status=states.length===1?states[0]:null;
 const delay=status?.match(/(?:atraso\s+(?:de\s+)?|atrasado\s+|delayed\s+)(\d{1,3})\s*min/i);
 const unit=contents.match(/\btram\s*(\d{3,5})\b(?=\s+person\b)/i);
 return {schema:TRAIN_STATUS_SCHEMA,source:TRAIN_STATUS_SOURCE,number,date,
  origin:stops[0].station,destination:stops.at(-1).station,status,delayMinutes:delay?Number(delay[1]):null,
  lastReportedStation:stops.findLast(s=>s.passed===true)?.station??null,stops,
  rollingStock:unit?.[1]??null,independentOfIp:false,hasRealGps:false,
  obtainedAt:new Date(options.now??Date.now()).toISOString()};
}

async function budget(db,now,maxHits){
 if(!db)return false;
 await db.prepare("CREATE TABLE IF NOT EXISTS trainstatus_access_budget (id TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL, blocked_until INTEGER NOT NULL)").run();
 const epoch=Math.floor(now/HOUR)*HOUR;
 const result=await db.prepare("INSERT INTO trainstatus_access_budget(id,window_start,hits,blocked_until) VALUES('global',?,1,0) ON CONFLICT(id) DO UPDATE SET hits=CASE WHEN window_start=excluded.window_start THEN hits+1 ELSE 1 END,window_start=excluded.window_start WHERE blocked_until<=? AND (window_start<>excluded.window_start OR hits<?) RETURNING hits").bind(epoch,now,maxHits).first();
 return !!result;
}
async function cooldown(db,now,value){
 const seconds=Number(value);const at=Number.isFinite(seconds)&&seconds>0?now+seconds*1000:Date.parse(value||"");
 const until=Math.max(now+6*HOUR,Number.isFinite(at)?at:0);
 await db.prepare("UPDATE trainstatus_access_budget SET blocked_until=? WHERE id='global'").bind(until).run();
}

export async function trainStatusResponse({request,env,cors,now=Date.now(),fetcher=fetch,cache=typeof caches!=="undefined"?caches.default:null}){
 const reply=(body,status=200,extra={})=>Response.json(body,{status,headers:{...cors,...extra}});
 const unavailable=(reason,status=503)=>reply({ok:false,source:TRAIN_STATUS_SOURCE,reason},status);
 const u=new URL(request.url);
 const parts=u.pathname.split("/").filter(Boolean);
 let req,target;
 try{if(parts.length!==5)throw Error("invalid");req=validOperationalLookup(parts[3],parts[4]);target=trainStatusPage(req.number,req.date,now)}catch{return unavailable("invalid-or-unsupported-date",400)}
 // Authorisation must be explicit, configured on the server, not by the app.
 if(env.TRAIN_STATUS_PT_ENABLED!=="true")return unavailable("awaiting-source-authorization");
 const key=new Request(u.origin+"/api/trainstatus/trains/"+req.number+"/"+req.date);
 try{const hit=await cache?.match(key);if(hit)return hit}catch{}
 const rawLimit=Number(env.TRAIN_STATUS_PT_MAX_REQUESTS_HOUR||12);
 const maxHits=Number.isInteger(rawLimit)&&rawLimit>=1&&rawLimit<=12?rawLimit:12;
 try{if(!await budget(env.DB,now,maxHits))return unavailable("source-budget-exhausted",429)}catch{return unavailable("source-budget-unavailable")}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
 try{
  const r=await fetcher(target,{headers:{Accept:"text/html","Accept-Language":"pt-PT,pt;q=0.9","User-Agent":"RJP-Train-Live/2.12 (+personal project)"},redirect:"manual",signal:controller.signal});
  if(r.status===429||r.status===403){await cooldown(env.DB,now,r.headers.get("Retry-After"));return unavailable("source-access-limited",502)}
  if(!r.ok||!r.headers.get("Content-Type")?.toLowerCase().includes("text/html")||Number(r.headers.get("Content-Length"))>MAX_HTML)return unavailable("source-unavailable",502);
  const reader=r.body?.getReader();
  if(!reader)return unavailable("source-unavailable",502);
  const decoder=new TextDecoder();let size=0,html="";
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_HTML){await reader.cancel();return unavailable("response-too-large",502)}html+=decoder.decode(value,{stream:true})}
  html+=decoder.decode();
  const data=parseTrainStatus(html,{...req,now});
  const response=reply(data,200,{"Cache-Control":"public,max-age="+TTL});
  try{await cache?.put(key,response.clone())}catch{}
  return response;
 }catch{return unavailable("source-unavailable",502)}
 finally{clearTimeout(timer)}
}

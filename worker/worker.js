import {trainStatusResponse} from "./train-status.js";
import {departureObservation,reportedDeparture} from "./departure-evidence.js";
import {normalizePushRule,validPushRule} from "./alert-rules.js";
import {ipJourneyUrl,normalizeIpJourney,validOperationalLookup} from "../src/v2/ip-operational.js";
const FEED='https://comboios.ruicosta.pt/api/cache/trains/active';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Cache-Control':'no-store'};
const json=(x,status=200)=>Response.json(x,{status,headers:cors});
const clean=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const stationKey=s=>clean(s).replace(/[^a-z0-9]+/g," ").trim();
function b64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function fromPem(pem){return Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g,'').replace(/\s/g,'')),c=>c.charCodeAt(0))}
async function firebaseToken(env){
  const raw=env.FIREBASE_SERVICE_ACCOUNT||env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if(!raw)throw Error('Firebase: segredo FIREBASE_SERVICE_ACCOUNT em falta');
  let sa;
  try {
    const value=String(raw).trim();
    if(value.startsWith('{')) sa=JSON.parse(value);
    else {
      // Support base64 service-account JSON as well as plain JSON.
      const decoded=atob(value.replace(/\s/g,''));
      sa=JSON.parse(decoded);
    }
  } catch {
    throw Error('Firebase: segredo inválido. Esperado JSON de conta de serviço ou JSON codificado em Base64. Verificar Settings > Variables and Secrets.');
  }
  if(!sa || typeof sa!=='object' || !sa.project_id || !sa.client_email || !sa.private_key) {
    throw Error('Firebase: conta de serviço sem project_id, client_email ou private_key');
  }
 const now=Math.floor(Date.now()/1000);
 const header=b64url(new TextEncoder().encode(JSON.stringify({alg:'RS256',typ:'JWT'})));
 const payload=b64url(new TextEncoder().encode(JSON.stringify({iss:sa.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3500})));
 const key=await crypto.subtle.importKey('pkcs8',fromPem(sa.private_key),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const signature=b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,new TextEncoder().encode(`${header}.${payload}`))));
 const body=new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${header}.${payload}.${signature}`});
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
 if(!r.ok)throw Error('Firebase OAuth HTTP '+r.status);const tokenData=await r.json();if(!tokenData.access_token)throw Error('Firebase OAuth: resposta sem access_token');return {access:tokenData.access_token,project:sa.project_id};
}
function timeToMs(clock,now){
 if(typeof clock!=='string'||!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(clock))return null;
 const [h,m]=clock.split(':').map(Number);
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 // Lisbon wall time offset derived from current instant; use this only for same-day predictions.
 const localAsUtc=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute);
 const offset=localAsUtc-(Math.floor(now.getTime()/60000)*60000);
 return Date.UTC(+p.year,+p.month-1,+p.day,h,m)-offset;
}
const lisbonDay = now => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const lisbonWeekday = now => {const wd=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Lisbon',weekday:'short'}).format(now);return ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(wd)};
function activeDay(rule,now){
 const date=lisbonDay(now),kind=rule.scheduleType||'weekly';
 if(kind==='date')return rule.date===date;
 if(kind==='monthly'){const [year,,day]=date.split('-').map(Number);return Number(rule.monthDay)===day&&(!rule.year||Number(rule.year)===year)}
 return !Array.isArray(rule.days)||rule.days.includes(lisbonWeekday(now));
}
function trainNumber(raw){return String(raw.data?.status?.trainNumber??raw.fixed?.trainNumber??raw.db?.trainNumber??raw.train_id??'')}
function matches(raw,rule,now){
 const fixed=raw.fixed||{},live=raw.data?.status||{},db=raw.db||{};
 const num=String(live.trainNumber??fixed.trainNumber??db.trainNumber??raw.train_id??'');
 if(['train','combined'].includes(rule.scope)&&clean(rule.target)!==clean(num))return [];
 if(!activeDay(rule,now)||rule.notifyBefore===false)return [];
 const result=[];
 for(const stop of fixed.trainStops||[]){
  const station=stop.station?.designation||'';
  if(rule.scope==='station'&&stationKey(rule.target)!==stationKey(station))continue;
  if(rule.scope==='combined'&&stationKey(rule.station)!==stationKey(station))continue;
  for(const type of ['arrival','departure']){
   if(rule.event!=='both'&&rule.event!==type)continue;
   const clock=type==='arrival'?(stop.ETA||stop.arrival):(stop.ETD||stop.departure);
   const t=timeToMs(clock,now);if(t===null)continue;
   const diff=(t-now.getTime())/60000;
   if(diff<0||diff>Number(rule.lead??10))continue;
   const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
   result.push({key:`${date}|${rule.id}|${num}|${stop.station?.code||station}|${type}|pre`,num,station,type,clock,kind:'pre'});
  }
 }
 return result;
}
async function sendFCM(auth,token,c){
 const title=c.test?'RJP Train Live · Teste remoto':c.kind==='detected'?`Comboio ${c.num} · passagem detetada`:c.kind==='departure-detected'?`Comboio ${c.num} · partida reportada`:`Comboio ${c.num} · ${c.type==='arrival'?'chegada':'partida'} prevista`;
 const body=c.test?'Notificação enviada pelo Cloudflare e Firebase com a APK fechada.':c.kind==='detected'?`${c.station}: atualização da última estação reportada. Não é confirmação de paragem. Fonte: Comboios Live.`:c.kind==='departure-detected'?`${c.station}: a fonte mudou de parado para em circulação. Não é GPS. Fonte: Comboios Live.`:`${c.station} às ${c.clock}. Fonte: WebApp Comboios Live — Rui Costa.`;
 const r=await fetch(`https://fcm.googleapis.com/v1/projects/${auth.project}/messages:send`,{method:'POST',headers:{Authorization:`Bearer ${auth.access}`,'Content-Type':'application/json'},body:JSON.stringify({message:{token,notification:{title,body},android:{priority:'high',notification:{channel_id:'rail_push'}}}})});
 if(!r.ok)console.error('FCM envio falhou',r.status,(await r.text()).slice(0,400));return {ok:r.ok,status:r.status};
}
async function runTests(env){
 const rows=await env.DB.prepare("SELECT q.device_id AS id,s.fcm_token AS token FROM push_test_queue q JOIN push_subscriptions s ON s.device_id=q.device_id WHERE q.due_at <= CURRENT_TIMESTAMP AND s.enabled=1 LIMIT 20").all();
 let auth=null;
 for(const d of rows.results){
  try{if(!auth)auth=await firebaseToken(env);const r=await sendFCM(auth,d.token,{test:true});
   if(r.ok)await env.DB.prepare('DELETE FROM push_test_queue WHERE device_id=?').bind(d.id).run();
   else console.error('Push teste recusado',d.id,r.status);
  }catch(e){console.error('Push teste falhou',d.id,e.message)}
 }
}
async function check(env){
 if(!env.DB||!(env.FIREBASE_SERVICE_ACCOUNT||env.FIREBASE_SERVICE_ACCOUNT_JSON))return;
 await runTests(env);
 const res=await fetch(FEED,{headers:{Accept:'application/json'}});if(!res.ok)throw Error('Fonte '+res.status);
 const trains=await res.json();if(!Array.isArray(trains))throw Error('Formato da fonte inválido');
 const devices=await env.DB.prepare('SELECT device_id AS id, fcm_token AS token, rules FROM push_subscriptions WHERE enabled=1').all();
 let auth=null,sent=0;const now=new Date();
 // Compare the last reported station with the previous cron observation.
 // This is a detected station passage, NOT a confirmed arrival or stop.
 const transitions=new Map();
 for(const raw of trains){
  const num=trainNumber(raw),last=String(raw.data?.status?.lastStation??'').trim();
  if(!num||!last)continue;
  const old=await env.DB.prepare('SELECT last_station, service_day FROM train_observations WHERE train_number=?').bind(num).first();
  const day=lisbonDay(now);
  if(old?.service_day===day && old.last_station!==last)transitions.set(num,last);
  await env.DB.prepare('INSERT INTO train_observations(train_number,last_station,service_day,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(train_number) DO UPDATE SET last_station=excluded.last_station,service_day=excluded.service_day,updated_at=CURRENT_TIMESTAMP').bind(num,last,day).run();
 }
 // Separate table, activated only for requested departure alerts. A failure
 // in the optional feature must not stop existing passage/pre-alert checks.
 const departures=new Map(),requested=new Set();
 for(const device of devices.results){try{for(const r of JSON.parse(device.rules))if(r.enabled&&r.notifyOnDepartureDetected===true&&r.scope==="combined"&&activeDay(r,now))requested.add(clean(r.target))}catch{}}
 if(requested.size)try{
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS train_departure_observations (train_number TEXT PRIMARY KEY, last_station TEXT NOT NULL, state TEXT NOT NULL, service_day TEXT NOT NULL, observed_ms INTEGER NOT NULL)").run();
  for(const raw of trains){
   const num=trainNumber(raw);if(!requested.has(clean(num)))continue;
   const current=departureObservation(raw,lisbonDay(now),now.getTime());if(!current)continue;
   const old=await env.DB.prepare("SELECT last_station,state,service_day,observed_ms FROM train_departure_observations WHERE train_number=?").bind(num).first();
   if(old&&reportedDeparture({station:old.last_station,state:old.state,day:old.service_day,at:Number(old.observed_ms)},current))departures.set(num,current.station);
   await env.DB.prepare("INSERT INTO train_departure_observations(train_number,last_station,state,service_day,observed_ms) VALUES(?,?,?,?,?) ON CONFLICT(train_number) DO UPDATE SET last_station=excluded.last_station,state=excluded.state,service_day=excluded.service_day,observed_ms=excluded.observed_ms").bind(num,current.station,current.state,current.day,current.at).run();
  }
 }catch(e){console.warn("Partida reportada indisponível:",String(e?.message??e));departures.clear()}
 for(const d of devices.results){
  let rules;try{rules=JSON.parse(d.rules)}catch{continue}
  for(const rule of rules){
   if(!rule.enabled||!activeDay(rule,now))continue;
   for(const raw of trains){
    const candidates=matches(raw,rule,now);
    if(rule.notifyOnArrival===true&&rule.event!=='departure'&&activeDay(rule,now)){
     const num=trainNumber(raw),last=transitions.get(num);
     if(last&&(['train','combined'].includes(rule.scope)?clean(rule.target)===clean(num):true)){
      for(const stop of raw.fixed?.trainStops||[]){
       const station=stop.station?.designation||'',code=String(stop.station?.code||'');
       if(clean(code)!==clean(last))continue;
       if(rule.scope==='station'&&stationKey(rule.target)!==stationKey(station))continue;
       if(rule.scope==='combined'&&stationKey(rule.station)!==stationKey(station))continue;
       candidates.push({key:`${lisbonDay(now)}|${rule.id}|${num}|${code}|detected`,num,station,type:'arrival',kind:'detected'});
      }
     }
    }
    if(rule.notifyOnDepartureDetected===true&&rule.scope==="combined"&&rule.event!=="arrival"){
     const num=trainNumber(raw),code=departures.get(num);
     if(code&&clean(num)===clean(rule.target))for(const stop of raw.fixed?.trainStops||[]){
      const station=stop.station?.designation||"";
      if(clean(stop.station?.code)!==clean(code)||stationKey(station)!==stationKey(rule.station))continue;
      candidates.push({key:`${lisbonDay(now)}|${rule.id}|${num}|${code}|departure-detected`,num,station,type:"departure",kind:"departure-detected"});
     }
    }
    for(const c of candidates){
     const prior=await env.DB.prepare('SELECT 1 FROM notification_history WHERE device_id=? AND event_key=?').bind(d.id,c.key).first();if(prior)continue;
     if(!auth)auth=await firebaseToken(env);
     const r=await sendFCM(auth,d.token,c);
     if(r.ok){await env.DB.prepare('INSERT OR IGNORE INTO notification_history(device_id,alert_id,train_number,station_code,event_type,event_key) VALUES(?,?,?,?,?,?)').bind(d.id,Number(rule.dbid)||0,c.num,c.station,c.type,c.key).run();sent++}
     else if(r.status===404||r.status===400){console.warn('FCM rejected token',r.status)}
    }
   }
  }
 }
 await env.DB.prepare("DELETE FROM notification_history WHERE sent_at < datetime('now','-4 days')").run();
 console.log('Rail push notifications sent',sent);
}
export default {
 async fetch(request,env){
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  const u=new URL(request.url);
  if(u.pathname==='/'||u.pathname==='/health')return json({ok:true,service:'RJP Train Live API',version:'2.9.1',source:'Comboios Live — Rui Costa'});
  // Optional Train Status PT operational fallback; disabled pending authorization.
  if(u.pathname.startsWith('/api/trainstatus/trains/')&&request.method==='GET')return trainStatusResponse({request,env,cors});
  // Public IP journey lookup. No credentials; bounded query + cache.
  if(u.pathname.startsWith('/api/ip/trains/')&&request.method==='GET'){
   const parts=u.pathname.split('/').filter(Boolean);
   let req;try{if(parts.length!==5)throw Error('invalid');req=validOperationalLookup(parts[3],parts[4]);}catch{return json({ok:false,error:'Consulta IP inválida'},400)}
   const cacheKey=new Request(u.origin+'/api/ip/trains/'+req.number+'/'+req.date+'?normalization=2');
   const cache=typeof caches!=='undefined'?caches.default:null;
   try{const hit=await cache?.match(cacheKey);if(hit)return hit;}catch{}
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
   try{
    const r=await fetch(ipJourneyUrl(req.number,req.date),{headers:{Accept:'application/json'},signal:controller.signal});
    if(!r.ok)return json({ok:false,source:'IP',upstreamStatus:r.status},502);
    const normalized=normalizeIpJourney(await r.json(),req);
    const response=Response.json(normalized,{headers:{...cors,'Cache-Control':'public,max-age=120'}});
    try{await cache?.put(cacheKey,response.clone())}catch{}
    return response;
   }catch{return json({ok:false,source:'IP',error:'sem-resposta-utilizavel'},502)}
   finally{clearTimeout(timer)}
  }
  // Optional official CP timetable/journey API. Disabled until CP access is authorized
  // and configured; never affects the existing live-position feed.
  if(u.pathname.startsWith('/api/cp/')&&request.method==='GET'){
   const cpKey=env.CP_TRAVEL_API_KEY,cpId=env.CP_CONNECT_ID,cpSecret=env.CP_CONNECT_SECRET;
   if(!cpKey||!cpId||!cpSecret)return json({ok:false,source:'CP Travel API',available:false,reason:'not-configured',note:'Requer acesso autorizado aos servicos da CP'},503);
   const parts=u.pathname.split('/').filter(Boolean);
   const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'');
   const isStations=parts.length===3&&parts[2]==='stations';
   const isTrain=parts.length===6&&parts[2]==='trains'&&/^\d{1,6}$/.test(parts[3])&&parts[4]==='timetable'&&validDate(parts[5]);
   const isBoard=parts.length===6&&parts[2]==='stations'&&/^[a-zA-Z0-9-]{1,40}$/.test(parts[3])&&parts[4]==='timetable'&&validDate(parts[5]);
   if(!(isStations||isTrain||isBoard))return json({ok:false,error:'Consulta CP nao suportada'},400);
   const path=parts.slice(2).join('/');
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
   try{
    const upstream=await fetch('https://api-gateway.cp.pt/cp/services/travel-api/'+path,{
     headers:{Accept:'application/json','x-api-key':cpKey,'x-cp-connect-id':cpId,'x-cp-connect-secret':cpSecret},
     signal:controller.signal
    });
    if(!upstream.ok)return json({ok:false,source:'CP Travel API',upstreamStatus:upstream.status},502);
    return new Response(upstream.body,{status:200,headers:{...cors,'Content-Type':'application/json','Cache-Control':'public,max-age=60','X-RJP-Source':'CP Travel API'}});
   }catch(e){return json({ok:false,source:'CP Travel API',error:e?.name==='AbortError'?'timeout':'upstream-unavailable'},502)}
   finally{clearTimeout(timer)}
  }
  if(u.pathname==='/api/fertagus/positions'&&request.method==='GET'){
   try{
    const upstream='https://go.tmlmobilidade.pt/hub/api/v1/0XJC9/vehicles/positions';
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    let payload;
    try{const response=await fetch(upstream,{headers:{Accept:'application/json'},signal:controller.signal});if(!response.ok)throw Error('TML HTTP '+response.status);payload=await response.json()}finally{clearTimeout(timer)}
    const rows=Array.isArray(payload?.data)?payload.data:Array.isArray(payload)?payload:[];
    const now=Date.now();
    // GO Hub timestamps are Unix milliseconds, not ISO date strings.
    const toMillis=value=>{
     if(value==null||value==='')return NaN;
     if(typeof value==='string'&&!/^\\d+(?:\\.\\d+)?$/.test(value))return Date.parse(value);
     const numeric=Number(value);
     return Number.isFinite(numeric)?numeric*(numeric<1e11?1000:1):NaN;
    };
    const fertagus=rows.filter(p=>String(p?.agency_id)==='7NTB1');
    const positions=fertagus.filter(p=>{
     const stamp=toMillis(p.received_at??p.created_at);
     const lat=Number(p.latitude),lon=Number(p.longitude);
     return Number.isFinite(stamp)&&stamp<=now+10000&&now-stamp<=120000&&
      Number.isFinite(lat)&&lat>=35&&lat<=43&&Number.isFinite(lon)&&lon>=-11&&lon<=-5;
    });
    return json({ok:true,source:'TML GO Hub',checkedAt:new Date().toISOString(),
     diagnostics:{totalPositions:rows.length,fertagusPositions:fertagus.length,freshFertagusPositions:positions.length},
     positions});
   }catch(e){return json({ok:false,error:String(e?.message||e),positions:[]},502)}
  }
  if(u.pathname==='/api/trains/active'&&request.method==='GET'){
   try{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    let r;
    try{r=await fetch(FEED,{headers:{Accept:'application/json','User-Agent':'RJP-Train-Live/2.12'},signal:controller.signal})}finally{clearTimeout(timer)}
    if(!r.ok)return json({ok:false,error:'Fonte CP indisponível',upstreamStatus:r.status,source:'Comboios Live'},502);
    return new Response(r.body,{status:200,headers:{...cors,'Content-Type':'application/json','Cache-Control':'public,max-age=30'}});
   }catch(e){return json({ok:false,error:'Falha na ligação à fonte CP',reason:e?.name==='AbortError'?'timeout':String(e?.message||e).slice(0,160),source:'Comboios Live'},502)}
  }
  if(['/api/push/register','/api/push/rules','/api/push/test'].includes(u.pathname)&&request.method==='POST'){
   if(!env.DB)return json({error:'D1 não configurado'},503);
   let b;try{b=await request.json()}catch{return json({error:'JSON inválido'},400)}
   if(typeof b.id!=='string'||b.id.length>100||typeof b.secret!=='string'||b.secret.length<30||b.secret.length>150||typeof b.token!=='string'||b.token.length<20||b.token.length>4096)return json({error:'Dados inválidos'},400);
   const old=await env.DB.prepare('SELECT device_secret AS secret FROM push_subscriptions WHERE device_id=?').bind(b.id).first();
   if(old&&old.secret!==b.secret)return json({error:'Sem autorização'},403);
   if(u.pathname.endsWith('/register')){
    await env.DB.prepare('INSERT INTO push_subscriptions(device_id,device_secret,fcm_token,rules,updated_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(device_id) DO UPDATE SET fcm_token=excluded.fcm_token,updated_at=CURRENT_TIMESTAMP').bind(b.id,b.secret,b.token,'[]').run();return json({ok:true});
   }
   if(!old)return json({error:'Dispositivo não registado'},404);
   if(u.pathname.endsWith('/test')){await env.DB.prepare("INSERT INTO push_test_queue(device_id,due_at) VALUES(?,datetime('now','+60 seconds')) ON CONFLICT(device_id) DO UPDATE SET due_at=excluded.due_at").bind(b.id).run();return json({ok:true,delay_seconds:60})}
   if(!Array.isArray(b.rules)||b.rules.length>30)return json({error:'Máximo de 30 alertas'},400);
   const rules=b.rules.map(normalizePushRule);
   if(rules.some(r=>!validPushRule(r)))return json({error:'Regra inválida'},400);
   await env.DB.prepare('UPDATE push_subscriptions SET fcm_token=?,rules=?,updated_at=CURRENT_TIMESTAMP WHERE device_id=?').bind(b.token,JSON.stringify(rules),b.id).run();return json({ok:true,count:rules.length});
  }
  return json({error:'Not found'},404);
 },
 async scheduled(event,env,ctx){ctx.waitUntil(check(env).catch(e=>console.error('Rail push cron',e)))}
};

import {eventDelay,normalizeLegacyDelay} from "../src/delay.js";
try{
 const r=await fetch("https://comboios.ruicosta.pt/api/cache/trains/active",{headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("HTTP "+r.status);
 const trains=await r.json();if(!Array.isArray(trains))throw Error("not an array");
 const counts={rows:trains.length,comparable:0,rawMatchesMinutes:0,rawMatchesSeconds:0,neither:0,reported:0,estimated:0,unknown:0};
 for(const raw of trains){
  const live=raw?.data?.status??{},fixed=raw?.fixed??{},stops=Array.isArray(fixed.trainStops)?fixed.trainStops:[];
  const last=live.lastStation??fixed.lastStationCode;
  const ix=last==null?-1:stops.findIndex(s=>String(s.station?.code)===String(last));
  const next=ix>=0?stops[ix+1]:null;
  const pair=next?(eventDelay(next,"arrival")??eventDelay(next,"departure")):null;
  const result=normalizeLegacyDelay(live,fixed,stops,ix);
  if(result.delayMinutes===null)counts.unknown++;else if(result.delayKind==="next-stop-forecast")counts.estimated++;else counts.reported++;
  const rawDelay=live.delay;
  if(pair!==null&&pair!==0&&rawDelay!=null&&Number.isFinite(Number(rawDelay))){
   counts.comparable++;
   const minuteMatch=Math.abs(Number(rawDelay)-pair)<=1;
   const secondMatch=Math.abs(Number(rawDelay)/60-pair)<=1;
   if(minuteMatch)counts.rawMatchesMinutes++;
   if(secondMatch)counts.rawMatchesSeconds++;
   if(!minuteMatch&&!secondMatch)counts.neither++;
  }
  if(String(live.trainNumber??fixed.trainNumber??raw.train_id)==="26450")
   console.log("26450 (current sample, not the screenshot):",JSON.stringify({liveDelay:live.delay??null,fixedDelay:fixed.delay??null,lastStation:last??null,next:next?.station?.designation??null,arrival:next?.arrival??null,ETA:next?.ETA??null,departure:next?.departure??null,ETD:next?.ETD??null,result}));
 }
 console.log("Public source delay field comparison (correlation, not unit documentation):",JSON.stringify(counts));
}catch(e){console.log("Public source probe unavailable:",String(e?.message??e).slice(0,160))}
try{
 const number="26450",date="2026-12-23";
 const r=await fetch("https://www.infraestruturasdeportugal.pt/negocios-e-servicos/horarios-ncombio/"+number+"/"+date,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error("HTTP "+r.status);
 const raw=(await r.json())?.response;
 const rows=raw?.NodesPassagemComboio;
 console.log("IP 26450 benchmark (current/historical response, not 06:31 capture):",JSON.stringify({status:raw?.SituacaoComboio??null,stops:Array.isArray(rows)?rows.length:null,last:Array.isArray(rows)?rows.findLast(s=>s.ComboioPassou===true)?.NomeEstacao??null:null,upcoming:Array.isArray(rows)?rows.filter(s=>s.ComboioPassou===false).slice(0,2).map(s=>({station:s.NomeEstacao,observations:s.Observacoes??null})):[]}));
}catch(e){console.log("IP benchmark unavailable:",String(e?.message??e).slice(0,160))}

import {isFreshOperational,ipStatusKind,ipStopSuppressed} from "./operational-quality.js";
// Public-facing IP journey service. No credentials; status/timetable only, not GPS.
// Endpoint is not a documented integration contract; reject unexpected responses.
export const IP_SOURCE="Infraestruturas de Portugal";
export const IP_BASE="https://www.infraestruturasdeportugal.pt";
export function validOperationalLookup(number,date){
 const id=String(number??"").trim(),d=String(date??"");
 if(!/^\d{1,6}$/.test(id)||!/^20\d{2}-\d{2}-\d{2}$/.test(d))throw Error("Número ou data inválidos");
 const instant=Date.parse(d+"T12:00:00Z");
 if(!Number.isFinite(instant)||new Date(instant).toISOString().slice(0,10)!==d)throw Error("Data inválida");
 return {number:id,date:d};
}
export function ipPageUrl(number,date){
 const v=validOperationalLookup(number,date);
 return "https://servicos.infraestruturasdeportugal.pt/horarios?data="+v.date+"&nComboio="+v.number;
}
export function ipJourneyUrl(number,date){
 const v=validOperationalLookup(number,date);
 return IP_BASE+"/negocios-e-servicos/horarios-ncombio/"+v.number+"/"+v.date;
}
const str=(v,max=160)=>typeof v==="string"?v.trim().slice(0,max):"";
export function normalizeIpJourney(payload,{number,date,now=Date.now()}){
 const req=validOperationalLookup(number,date);
 const raw=payload?.response;
 const originDate=str(raw?.DataHoraOrigem,40);
 // The live IP JSON uses DD/MM/YYYY HH:mm:ss; accept ISO dates too.
 // The destination may be on the next day, so only verify the origin.
 const pt=originDate.match(/^(\d{2})\/(\d{2})\/(20\d{2})(?:[ T]|$)/);
 const iso=originDate.match(/^(20\d{2}-\d{2}-\d{2})(?:[ T]|$)/);
 const actualDate=pt?pt[3]+"-"+pt[2]+"-"+pt[1]:iso?.[1];
 if(originDate&&actualDate!==req.date)throw Error("IP: data de origem divergente ou não reconhecida");
 const originDateVerified=actualDate===req.date;
 const status=str(raw?.SituacaoComboio);
 const statusKind=ipStatusKind(status);
 if(!raw||typeof raw!=="object"||!Array.isArray(raw.NodesPassagemComboio))
  throw Error("IP: sem percurso reconhecível");
 const stops=raw.NodesPassagemComboio.slice(0,300).map(s=>({
  station:str(s?.NomeEstacao),code:String(s?.NodeID??"").slice(0,30),
  programmed:str(s?.HoraProgramada,30)||null,
  passed:s?.ComboioPassou===true?true:s?.ComboioPassou===false?false:null,
  observations:str(s?.Observacoes,180)||null,
  suppressed:ipStopSuppressed(s?.Observacoes)
 })).filter(s=>s.station);
 if(!stops.length&&!(statusKind==="cancelled"&&originDateVerified))throw Error("IP: sem estações reconhecíveis");
 const delayMatch=status.match(/^(?:comboio\s+)?(?:(?:circula\s+)?com\s+atraso\s+(?:de\s+)?|atraso\s+(?:de\s+)?|atrasad[oa]\s+)(\d{1,3})\s*min(?:\b|\.)/i);
 // Do not assume zero minutes simply because there is no delay field.
 const delayMinutes=statusKind==="on-time"?0:delayMatch&&Number(delayMatch[1])<=360?Number(delayMatch[1]):null;
 const last=stops.findLast(s=>s.passed===true);
 return {schema:"rjp.ip.operational.v1",...req,source:IP_SOURCE,
  origin:str(raw.Origem),destination:str(raw.Destino),operator:str(raw.Operador),service:str(raw.TipoServico),
  status:status||null,statusKind,originDateVerified,delayMinutes,delayKind:delayMinutes===null?"unknown":"reported",lastReportedStation:last?.station??null,stops,
  obtainedAt:new Date(now).toISOString(),hasRealGps:false};
}
export async function lookupIpJourney({number,date,transport,proxyBase,now=Date.now(),requireFresh=false}){
 const v=validOperationalLookup(number,date);
 // A deployed proxy can handle browser CORS; direct public query is a fallback.
 // A proxy result must identify IP, not merely carry the expected schema.
 if(proxyBase){
  try{
   const data=await transport(proxyBase.replace(/\/$/,"")+"/ip/trains/"+v.number+"/"+v.date,{timeoutMs:8000});
   if(data?.schema==="rjp.ip.operational.v1"&&data.number===v.number&&data.date===v.date&&data.hasRealGps===false&&data.source===IP_SOURCE&&Array.isArray(data.stops)&&(data.stops.length||isFreshOperational(data,{...v,now}))&&(!requireFresh||isFreshOperational(data,{...v,now})))return data;
  }catch{}
 }
 return normalizeIpJourney(await transport(ipJourneyUrl(v.number,v.date),{timeoutMs:8000}),{...v,now});
}

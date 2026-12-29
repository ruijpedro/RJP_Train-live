// The timestamp is the consultation time, not necessarily the observation time.
export const OPERATIONAL_MAX_AGE=300000;
export const FEED_MAX_AGE=120000;
const normalizedStatus=value=>typeof value==="string"?value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ").replace(/[.!]+$/,""):"";
// Exact/explicit IP wording only; a missing state or unknown phrase is not punctuality.
export function ipStatusKind(value){
 const s=normalizedStatus(value);
 if(/^(?:realizado|terminado|concluido)$/.test(s))return "completed";
 if(/^(?:comboio )?(?:suprimido parcialmente|parcialmente suprimido|supressao parcial|cancelado parcialmente)$/.test(s))return "partial";
 if(/^(?:comboio )?(?:suprimido|cancelado|nao circula|supressao total|suprimido na totalidade)$/.test(s))return "cancelled";
 if(/^(?:circula )?(?:a horas|a hora|sem atraso|pontual)$/.test(s))return "on-time";
 return "unknown";
}
export function operationalStatusKind(report){
 return report?.source==="Infraestruturas de Portugal"?ipStatusKind(report.status):"unknown";
}
export function ipStopSuppressed(observation){
 const s=normalizedStatus(observation);
 return /^(?:paragem suprimida|paragem cancelada|nao efetua paragem|nao para nesta estacao|suprimido|suprimida)$/.test(s);
}
export function statusBlocksPrediction(report){
 return ["completed","cancelled","partial"].includes(operationalStatusKind(report));
}
export function isFreshOperational(report,{number,date,now=Date.now()}={}){
 const stamp=Date.parse(report?.obtainedAt??"");
 return !!report&&String(report.number)===String(number)&&report.date===date&&
  report.hasRealGps===false&&Array.isArray(report.stops)&&(report.stops.length>0||(operationalStatusKind(report)==="cancelled"&&report.originDateVerified===true))&&
  report.stops.every(s=>typeof s?.station==="string"&&s.station.trim())&&
  Number.isFinite(stamp)&&stamp<=now+30000&&now-stamp<=OPERATIONAL_MAX_AGE;
}
export function freshReceipt(receivedAt,now=Date.now()){
 const stamp=receivedAt==null?NaN:Number(receivedAt);
 return Number.isFinite(stamp)&&stamp>0&&stamp<=now+10000&&now-stamp<=FEED_MAX_AGE;
}

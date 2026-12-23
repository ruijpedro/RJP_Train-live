// The timestamp is the consultation time, not necessarily the observation time.
export const OPERATIONAL_MAX_AGE=300000;
export const FEED_MAX_AGE=120000;
export function isFreshOperational(report,{number,date,now=Date.now()}={}){
 const stamp=Date.parse(report?.obtainedAt??"");
 return !!report&&String(report.number)===String(number)&&report.date===date&&
  report.hasRealGps===false&&Array.isArray(report.stops)&&report.stops.length>0&&
  report.stops.every(s=>typeof s?.station==="string"&&s.station.trim())&&
  Number.isFinite(stamp)&&stamp<=now+30000&&now-stamp<=OPERATIONAL_MAX_AGE;
}
export function freshReceipt(receivedAt,now=Date.now()){
 const stamp=receivedAt==null?NaN:Number(receivedAt);
 return Number.isFinite(stamp)&&stamp>0&&stamp<=now+10000&&now-stamp<=FEED_MAX_AGE;
}

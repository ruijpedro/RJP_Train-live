// Explicit reported status transition only; no timetable or coordinate inference.
export const MAX_DEPARTURE_GAP_MS=180000;
const text=v=>String(v??"").trim();
export function departureObservation(raw,day,nowMs){
 const live=raw?.data?.status??{};
 const station=text(live.lastStation),state=text(live.status??raw?.status).toUpperCase();
 if(!station||!Number.isFinite(nowMs))return null;
 return {station,state,day,at:nowMs};
}
export function reportedDeparture(previous,current){
 if(!previous||!current||previous.day!==current.day||previous.station!==current.station)return false;
 const gap=current.at-previous.at;
 if(!Number.isFinite(gap)||gap<=0||gap>MAX_DEPARTURE_GAP_MS)return false;
 return ["AT_ORIGIN","AT_STATION"].includes(previous.state)&&current.state==="IN_TRANSIT";
}

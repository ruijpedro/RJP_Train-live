import {etaProgress,minutesUntil,trainStopsEta} from './eta.js';

// Pure, presentation-only helpers. No Firebase, persistent alerts or shared GPS.
export function onboardTrainId(train){
  if(!train)return '';
  const number=train.type==='FT'?(train.vehicleId??train.trainNumber??train.number??String(train.id??'').replace(/^FT:/,'')):(train.trainNumber??train.number??train.id??train.vehicleId);
  if(number===undefined||number===null||String(number).trim()==='')return '';
  return (train.type==='FT'?'FT:':'CP:')+String(number).trim();
}
export function onboardStops(train){
  return trainStopsEta(train).map((stop,index)=>({
    ...stop,index,
    station:String(stop.station??'').trim()
  })).filter(stop=>stop.station&&stop.station!=='Estação');
}
export function onboardProgress(train){
  const p=etaProgress(train);
  return {lastIndex:p.lastIndex,total:p.stops.length,
    percent:p.lastIndex<0||!p.stops.length?null:Math.round(100*(p.lastIndex+1)/p.stops.length),
    next:p.nextIndex===null?String(train?.nextStop?.designation??train?.nextStop??''):p.stops[p.nextIndex]?.station??''};
}
export function onboardArrivalMinutes(station,train,date=new Date()){
  const stop=onboardStops(train).find(s=>s.station===station);
  return stop?.eta?minutesUntil(stop.eta,date):null;
}
export function gpsSpeedKmh(metersPerSecond){
  const n=Number(metersPerSecond);
  return metersPerSecond===null||metersPerSecond===undefined||!Number.isFinite(n)||n<0?null:Math.round(n*3.6);
}
export function validOnboardPosition(coords){
  if(coords?.latitude==null||coords?.longitude==null)return false;
  const lat=Number(coords.latitude),lon=Number(coords.longitude);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180;
}

// Screen visibility and GPS following are independent of the onboard session.
export function onboardViewTransition(view,action){
  switch(action){
    case 'map': return {expanded:false,following:true};
    case 'details': return {...view,expanded:true};
    case 'toggleFollow': return {...view,following:!view.following};
    default: return view;
  }
}

// Feed positions are distinct from device GPS.
export function onboardFeedPosition(train,receivedAt,now=Date.now()){
  const received=receivedAt==null?NaN:Number(receivedAt);
  if(!Number.isFinite(received)||now-received>120000||received>now+10000)return null;
  const latitude=train?.latitude??train?.lat,longitude=train?.longitude??train?.lng??train?.lon;
  if(latitude==null||longitude==null||String(latitude).trim()===''||String(longitude).trim()==='')return null;
  const lat=Number(latitude),lon=Number(longitude);
  if(!validOnboardPosition({latitude:lat,longitude:lon})||lat<35||lat>43||lon< -11||lon> -5)return null;
  if(train.positionTimestamp!=null){
    const raw=train.positionTimestamp,numeric=Number(raw);
    const stamp=Number.isFinite(numeric)?numeric*(numeric<1e11?1000:1):Date.parse(raw);
    if(!Number.isFinite(stamp)||now-stamp>120000||stamp>now+10000)return null;
  }
  return {latitude:lat,longitude:lon,kind:'feed',estimated:String(train.positionKind??'').includes('estimated')};
}

// Device fixes must be fresh. Do not silently use future or invalid timestamps.
export function onboardDevicePosition(gps,now=Date.now()){
  if(gps?.state!=='ready'||!validOnboardPosition(gps)||!Number.isFinite(gps.timestamp)||gps.timestamp>now+10000||now-gps.timestamp>120000)return null;
  return gps;
}
// Manual train-feed mode never substitutes the passenger's location.
export function chooseOnboardPosition(device,feed,mode='auto'){
  return mode==='feed'?(feed||null):(device||feed||null);
}

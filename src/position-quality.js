// Presentation and validation only: no network requests or alert changes.
export const POSITION_MAX_AGE=120000;
export function parsePositionTime(value){
 if(value==null||typeof value==='boolean'||(typeof value==='string'&&!value.trim()))return null;
 const n=Number(value);
 const time=Number.isFinite(n)?n*(n<1e11?1000:1):typeof value==='string'?Date.parse(value):NaN;
 return Number.isFinite(time)&&time>0?time:null;
}
export function railwayCoordinates(train){
 const rawLat=train?.latitude??train?.lat,rawLon=train?.longitude??train?.lng??train?.lon;
 if([rawLat,rawLon].some(v=>v==null||typeof v==='boolean'||(typeof v==='string'&&!v.trim())))return null;
 const latitude=Number(rawLat),longitude=Number(rawLon);
 return Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude>=35&&latitude<=43&&longitude>=-11&&longitude<=-5?{latitude,longitude}:null;
}
export function assessTrainPosition(train,receivedAt,now=Date.now()){
 const coordinates=railwayCoordinates(train);
 const kind=String(train?.positionKind??'').toLowerCase();
 const estimated=kind.includes('estimated');
 const provenance=estimated?'estimate':kind==='operator-gps'||(kind==='gps'&&train?.type==='FT')?'operator-reported':'unknown';
 const observedRaw=train?.positionTimestamp;
 const observedAt=parsePositionTime(observedRaw);
 const receipt=receivedAt==null?NaN:Number(receivedAt);
 const validReceipt=Number.isFinite(receipt)&&receipt>0&&receipt<=now+10000;
 const observationInvalid=observedRaw!=null&&(observedAt===null||observedAt>now+10000);
 const observedAge=observedAt===null||observationInvalid?null:Math.max(0,now-observedAt);
 const receiptAge=validReceipt?Math.max(0,now-receipt):null;
 const stale=observedAge!==null&&observedAge>POSITION_MAX_AGE||receiptAge!==null&&receiptAge>POSITION_MAX_AGE;
 const status=!coordinates?'unavailable':observationInvalid?'invalid-time':stale?'stale':!validReceipt?'unknown-receipt':'fresh-receipt';
 return {coordinates,provenance,estimated,status,observedAge,receiptAge,usable:status==='fresh-receipt',source:typeof train?.source==='string'?train.source:typeof train?.positionSource==='string'?train.positionSource:null};
}
export function positionQualityLabel(q){
 const source=q.provenance==='estimate'?'Estimativa ferroviária':q.provenance==='operator-reported'?'Posição comunicada pelo operador':'Posição da fonte · origem não confirmada';
 if(q.status==='unavailable')return 'Posição indisponível';
 if(q.status==='invalid-time')return source+' · hora da posição inválida';
 if(q.status==='stale')return source+' · dados desatualizados';
 const age=q.observedAge!==null?'posição de há '+Math.floor(q.observedAge/1000)+' s':q.receiptAge!==null?'dados recebidos há '+Math.floor(q.receiptAge/1000)+' s · hora da posição desconhecida':'hora de atualização desconhecida';
 return source+' · '+age;
}

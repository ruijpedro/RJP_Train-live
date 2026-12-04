import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {assessTrainPosition,positionQualityLabel} from './position-quality.js';
import {Geolocation} from '@capacitor/geolocation';
import {startOnboardLocationWatch,onboardLocationError} from './onboard-location.js';
import {onboardStops,onboardProgress,onboardArrivalMinutes,gpsSpeedKmh,validOnboardPosition,onboardViewTransition,onboardFeedPosition,onboardDevicePosition,chooseOnboardPosition} from './onboard.js';

export default function OnboardPanel({train,feedReceivedAt,onEnd,onPosition,onCenter,onShowMap,onRequestNotification,onNotify}){
  const [view,setView]=useState({expanded:true,following:false});
  const viewRef=useRef(view);
  const {expanded,following}=view;
  const [gps,setGps]=useState({state:'requesting'});
  const [gpsAttempt,setGpsAttempt]=useState(0);
  const [sourceMode,setSourceMode]=useState('auto');
  const [destination,setDestination]=useState('');
  const [lead,setLead]=useState(5);
  const [notifyEnabled,setNotifyEnabled]=useState(false);
  const [warning,setWarning]=useState('');
  const notifiedRef=useRef('');
  const [now,setNow]=useState(()=>new Date());
  const stations=useMemo(()=>onboardStops(train),[train]);
  const progress=onboardProgress(train);
  const selected=stations.find(s=>s.station===destination);
  const remaining=destination?onboardArrivalMinutes(destination,train,now):null;
  const currentTime=Date.now();
  const validPosition=onboardDevicePosition(gps,currentTime);
  const quality=assessTrainPosition(train,feedReceivedAt,currentTime);
  const sourcePoint=onboardFeedPosition(train,feedReceivedAt,currentTime);
  const trackingPoint=chooseOnboardPosition(validPosition,sourcePoint,sourceMode);
  const trackingDevice=!!trackingPoint&&trackingPoint===validPosition;
  const sourceLabel=sourcePoint?(quality.estimated?'Posição estimada do comboio':quality.provenance==='operator-reported'?'Posição comunicada pelo operador':'Posição do comboio · origem não confirmada'):'Sem posição recente do comboio';
  const activeLabel=trackingDevice?(gps.precise===false?'GPS aproximado':'GPS do telemóvel'):sourceLabel;
  const trackLat=trackingPoint?.latitude,trackLon=trackingPoint?.longitude,trackKind=trackingPoint?.kind,trackEstimated=trackingPoint?.estimated;
  useEffect(()=>{
    onPosition(trackingPoint||null);
    if(following&&trackingPoint)onCenter(trackingPoint);
  },[trackLat,trackLon,trackKind,trackEstimated,following]);
  useEffect(()=>()=>onPosition(null),[]);

  useEffect(()=>{
    let alive=true,precise=null;
    setGps({state:'requesting'});
    function onFix(p){
      if(!alive||!validOnboardPosition(p?.coords))return;
      const coords=p.coords;
      const next={state:'ready',latitude:coords.latitude,longitude:coords.longitude,
        accuracy:coords.accuracy,speed:gpsSpeedKmh(coords.speed),timestamp:p.timestamp,precise};
      setGps(next);
    }
    function onError(error){
      if(!alive)return;
      setGps({state:'error',message:onboardLocationError(error)});
    }
    if(Capacitor.isNativePlatform()&&Capacitor.isPluginAvailable('Geolocation')){
      const session=startOnboardLocationWatch(Geolocation,{onFix,onError,onPermission:p=>{precise=p.precise;}});
      return()=>{alive=false;session.stop();onPosition(null)};
    }
    if(!('geolocation' in navigator)){
      setGps({state:'unavailable',message:'GPS indisponível neste dispositivo.'});return;
    }
    let id;
    try{id=navigator.geolocation.watchPosition(onFix,onError,{enableHighAccuracy:true,maximumAge:10000,timeout:20000});}
    catch(error){onError(error);}
    return()=>{alive=false;if(id!==undefined)navigator.geolocation.clearWatch(id);onPosition(null)};
  },[gpsAttempt]);

  useEffect(()=>{const id=setInterval(()=>setNow(new Date()),15000);return()=>clearInterval(id)},[]);
  useEffect(()=>{notifiedRef.current='';setWarning('')},[destination,lead]);
  useEffect(()=>{
    if(!destination||remaining===null||remaining>lead)return;
    setWarning(remaining===0?'A hora prevista da estação de saída foi atingida.':`A estação de saída está prevista dentro de ${remaining} min.`);
    const key=destination+'|'+lead;
    if(!notifyEnabled||notifiedRef.current===key)return;
    notifiedRef.current=key;
    Promise.resolve(onNotify('🚆 RJP Train Live · Preparar saída',
      `${destination}: chegada prevista dentro de ${remaining} min. Confirma os anúncios a bordo.`,
      'onboard-'+key)).catch(console.warn);
  },[destination,remaining,lead,notifyEnabled,onNotify]);

  const positionLabel=validPosition?
    `${gps.precise===false?'Localização aproximada':'GPS do telemóvel'} · precisão ±${Number.isFinite(gps.accuracy)&&gps.accuracy>=0?Math.round(gps.accuracy)+' m':'desconhecida'}`:
    gps.state==='requesting'?'A obter GPS do telemóvel…':
    (gps.state==='ready'?'GPS do telemóvel sem atualização recente':gps.message||'GPS indisponível');
  const nextStation=progress.next||'Indisponível';
  function changeView(action){
    const next=onboardViewTransition(viewRef.current,action);
    viewRef.current=next;
    setView(next);
    if(action==='map')onShowMap();
    if((action==='map'||action==='toggleFollow')&&next.following&&trackingPoint)onCenter(trackingPoint);
  }

  return <section className={'onboardPanel'+(expanded?' onboardExpanded':'')} aria-label="Estou a bordo">
    <header className="onboardHeader">
      <button type="button" className="onboardCollapse" onClick={()=>changeView(expanded?'map':'details')}
        aria-expanded={expanded} aria-label={expanded?'Voltar ao mapa e seguir comboio':'Abrir detalhes da viagem a bordo'}>
        🚆 A bordo · {String(train?.trainNumber??train?.number??train?.id??'Comboio')} {expanded?'▾':'▴'}
        {!expanded&&<small className="onboardCompactStatus" role="status">{following?(trackingPoint?'A seguir · '+activeLabel:activeLabel):'Seguimento pausado'} · Detalhes</small>}
      </button>
      <button type="button" className="onboardEnd" onClick={onEnd}>Terminar</button>
    </header>
    {expanded&&<div className="onboardBody">
      <button type="button" className="onboardBackToMap" onClick={()=>changeView('map')}>← Voltar ao mapa · Seguir comboio</button>
      <div className="onboardNext"><small>Próxima estação (segundo a fonte)</small><strong>{nextStation}</strong></div>
      <div className="onboardProgress" role="progressbar" aria-label="Percurso estimado" aria-valuemin={0}
        aria-valuemax={100} aria-valuenow={progress.percent??undefined}>
        {progress.percent!==null&&<span style={{width:progress.percent+'%'}}/>}
      </div>
      <small>{progress.percent===null?'Progresso não confirmado':`Última estação conhecida: ${progress.lastIndex+1} de ${progress.total}. Progresso aproximado.`}</small>
      <label className="onboardLabel">Estação onde vou sair
        <select value={destination} onChange={e=>setDestination(e.target.value)}>
          <option value="">Escolher estação</option>
          {stations.map(s=><option key={s.key} value={s.station}>{s.station}</option>)}
        </select>
      </label>
      {stations.length===0&&<small>Esta fonte não fornece a lista de estações. Podes continuar a acompanhar a localização.</small>}
      {selected&&<div className="onboardEta"><span>Chegada prevista: <b>{selected.eta||'indisponível'}</b></span>
        <span>{remaining===null?'Contagem indisponível':`Faltam aproximadamente ${remaining} min`}</span>
        <small>ETA da fonte/horário; pode mudar. Não confirma paragem nem circulação.</small></div>}
      <label className="onboardLabel">Fonte de acompanhamento
        <select value={sourceMode} onChange={e=>setSourceMode(e.target.value)}>
          <option value="auto">Automática · GPS / comboio</option>
          <option value="feed">Apenas posição do comboio</option>
        </select>
      </label>
      <div className="onboardGps"><b>📍 {activeLabel}</b>
        <span>{positionLabel}</span>
        <small>{positionQualityLabel(quality)}</small>
        {quality.source&&<small>Fonte ferroviária: {quality.source}</small>}
        {!trackingDevice&&<span>{sourcePoint?'Acompanhamento pela fonte ferroviária. Não representa o GPS do passageiro.':'A aguardar uma posição válida da fonte ferroviária.'}</span>}
        <span>Velocidade do telemóvel: {validPosition&&gps.speed!==null?gps.speed+' km/h':'indisponível'}</span>
        <small>Localização do telemóvel usada apenas neste dispositivo. Não enviada para o servidor. Sem GPS do telemóvel, o mapa acompanha a fonte do comboio, quando disponível.</small>
        {gps.precise===false&&<small>Para seguir o comboio com maior precisão, ativa a localização exata nas permissões do Android.</small>}
        {!validPosition&&gps.state!=='requesting'&&<button type="button" className="onboardCenter" onClick={()=>setGpsAttempt(n=>n+1)}>Autorizar localização / Tentar novamente</button>}
      </div>
      <div className="onboardMapActions"><button type="button" className="onboardCenter" disabled={!trackingPoint}
        onClick={()=>onCenter(trackingPoint)}>{trackingDevice?'◎ Centrar no meu GPS':'◎ Centrar no comboio'}</button>
        <button type="button" className="onboardCenter" onClick={()=>changeView('toggleFollow')}>{following?'■ Parar seguimento':'▶ Seguir no mapa'}</button></div>
      <div className="onboardAlert"><label>Pré-aviso de saída
        <select value={lead} onChange={e=>setLead(Number(e.target.value))}>
          {[3,5,10,15].map(n=><option key={n} value={n}>{n} min antes</option>)}
        </select></label>
        <button type="button" disabled={notifyEnabled} onClick={async()=>{
          const ok=await onRequestNotification();
          setNotifyEnabled(ok);
          if(!ok)setWarning('Notificações não autorizadas. O aviso visual continua disponível.');
        }}>{notifyEnabled?'🔔 Notificações ativas':'🔔 Ativar aviso'}</button>
      </div>
      {warning&&<p className="onboardWarning" role="status">{warning}</p>}
      <small>O GPS e o aviso por ETA são acompanhados enquanto a aplicação está ativa. Esta versão não garante GPS em segundo plano nem avisos com a aplicação fechada.</small>
    </div>}
  </section>;
}

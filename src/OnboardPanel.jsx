import React,{useEffect,useRef,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {assessTrainPosition,positionQualityLabel} from './position-quality.js';
import {Geolocation} from '@capacitor/geolocation';
import {startOnboardLocationWatch,onboardLocationError} from './onboard-location.js';
import {gpsSpeedKmh,validOnboardPosition,onboardViewTransition,onboardFeedPosition,onboardDevicePosition,chooseOnboardPosition} from './onboard.js';
import {buildOnboardJourney,onboardDestination,onboardReminder,stationChoiceKey} from './v2/onboard-journey.js';
import {useOperationalJourney} from './v2/use-operational-journey.js';
import {delayLabel,delayClass} from './delay.js';

export default function OnboardPanel({session,train,feedReceivedAt,operationalReceivedAt,proxyBase,onEnd,onPosition,onCenter,onShowMap,onRequestNotification,onNotify}){
  const [view,setView]=useState({expanded:true,following:false});
  const viewRef=useRef(view);
  const {expanded,following}=view;
  const [gps,setGps]=useState({state:'requesting'});
  const [gpsAttempt,setGpsAttempt]=useState(0);
  const [sourceMode,setSourceMode]=useState('auto');
  const [destination,setDestination]=useState('');
  const [lead,setLead]=useState(5);
  const [notifyEnabled,setNotifyEnabled]=useState(false);
  const [notificationStatus,setNotificationStatus]=useState('');
  const notifiedRef=useRef(new Set());
  const activeNoticeRef=useRef('');
  const [,setNow]=useState(()=>new Date());
  const currentTime=Date.now();
  const number=String(train?.trainNumber??train?.number??train?.id??'');
  const date=session.date;
  const {data:operational}=useOperationalJourney({number,date,proxyBase,enabled:!session.id.startsWith('FT:')});
  const journey=buildOnboardJourney(train,operational,{number,date,receivedAt:operationalReceivedAt,now:currentTime});
  const {stations,progress}=journey;
  const nextStop=journey.nextIndex>=0?journey.stops[journey.nextIndex]:null;
  const nextTarget=nextStop?onboardDestination(journey,stationChoiceKey(nextStop.station)):null;
  const target=onboardDestination(journey,destination);
  const selected=target.station;
  const remaining=target.remaining;
  const reminder=onboardReminder(target,lead);
  const noticeKey=session.id+'|'+date+'|'+destination+'|'+lead;
  activeNoticeRef.current=noticeKey;
  const estimateSource=target.event?.basis==='calculated'&&target.event.delaySource?
    journey.source+' · atraso: '+target.event.delaySource:journey.source;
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
  useEffect(()=>{setNotificationStatus('')},[destination,lead]);
  useEffect(()=>{
    if(!reminder||!notifyEnabled||notifiedRef.current.has(noticeKey))return;
    notifiedRef.current.add(noticeKey);
    Promise.resolve(onNotify('🚆 RJP Train Live · Preparar saída',
      `${reminder.message} Fonte: ${estimateSource}. Confirma os anúncios a bordo.`,
      'onboard-'+noticeKey,estimateSource)).then(ok=>{
       if(ok===false){
        notifiedRef.current.delete(noticeKey);
        if(activeNoticeRef.current===noticeKey){setNotifyEnabled(false);setNotificationStatus('Aviso não enviado. Podes voltar a ativar as notificações.');}
       }
      }).catch(()=>{
       notifiedRef.current.delete(noticeKey);
       if(activeNoticeRef.current===noticeKey){setNotifyEnabled(false);setNotificationStatus('Não foi possível enviar o aviso. Tenta novamente.');}
      });
  },[noticeKey,reminder?.message,estimateSource,notifyEnabled,onNotify]);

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
      <div className="onboardNext"><small>{progress.nextEstimated?'Próxima estação estimada pelo horário':'Próxima estação indicada'}</small><strong>{nextStation}</strong>
      {nextTarget?.event?.forecast&&<small>{nextTarget.event.label==='Chegada'?'Chegada prevista':nextTarget.event.label==='Partida'?'Partida prevista':'Horário previsto'}: <b>{nextTarget.event.forecast}</b>{nextTarget.remaining!==null?' · '+nextTarget.remaining+' min (estimado)':''}</small>}
      {nextStop?.track&&<small>Linha indicada: {nextStop.track}</small>}</div>
      <div className="onboardProgress" role="progressbar" aria-label="Percurso estimado" aria-valuemin={0}
        aria-valuemax={100} aria-valuenow={progress.percent??undefined}>
        {progress.percent!==null&&<span style={{width:progress.percent+'%'}}/>}
      </div>
      <small>{progress.percent===null?'Progresso não confirmado':`Última estação indicada: ${progress.lastIndex+1} de ${progress.total}. Progresso aproximado.`}</small>
      <div className="onboardEta onboardOperational">
        <span>Atraso: <b className={delayClass(journey.delay)}>{delayLabel(journey.delay)}</b>{journey.delay.source?' · '+journey.delay.source:''}</span>
        <small>Horários e percurso: {journey.source} · {date}{journey.consultedAt?' · consulta '+new Date(journey.consultedAt).toLocaleTimeString('pt-PT',{timeZone:'Europe/Lisbon'}):''}</small>
        {journey.status&&<small>Estado: {journey.status}</small>}
        {journey.statusConflict&&<small className="delayUnknown">A IP indica supressão; confirmar com a CP. Pré-aviso suspenso.</small>}
        {!journey.fresh&&<small className="delayUnknown">Sem dados recentes para calcular o pré-aviso.</small>}
        {journey.delay.conflict&&<small className="delayUnknown">Divergência entre fontes; verifica a hora e a origem dos dados.</small>}
      </div>
      <label className="onboardLabel">Estação onde vou sair
        <select value={destination} onChange={e=>setDestination(e.target.value)}>
          <option value="">Escolher estação</option>
          {target.state==='unmatched'&&<option value={destination}>Estação selecionada indisponível na fonte atual</option>}
          {stations.map(s=><option key={s.key} value={s.value} disabled={s.ambiguous||s.behind||s.suppressed}>{s.station}{s.ambiguous?' (ambígua)':s.suppressed?' (suprimida)':s.behind?' (já indicada no percurso)':''}</option>)}
        </select>
      </label>
      {stations.length===0&&<small>Esta fonte não fornece a lista de estações. Podes continuar a acompanhar a localização.</small>}
      {target.state==='unmatched'&&<small className="delayUnknown">A estação não foi identificada sem ambiguidade. O aviso fica suspenso até voltar a estar disponível ou escolheres outra estação.</small>}
      {selected&&<div className="onboardEta">
        {target.state==='suspended'?<span>Pré-aviso suspenso devido ao estado operacional indicado.</span>:target.state==='passed'||target.state==='behind'?<span>{target.state==='passed'?'Passagem assinalada pela fonte.':'Estação situada até à última indicação do percurso.'} Pré-aviso suspenso.</span>:<>
        <span>{target.event?.label==='Chegada'?'Chegada prevista':target.event?.label==='Partida'?'Partida prevista':'Horário previsto'}: <b>{target.event?.forecast||'indisponível'}</b></span>
        {target.event?.scheduled&&<small>Programado: {target.event.scheduled}</small>}
        <span>{remaining===null?'Contagem indisponível':`Faltam aproximadamente ${remaining} min`}</span>
        <small>{target.event?.basis==='calculated'?'Estimativa calculada com o atraso':target.event?.basis==='source'?'Previsão comunicada pela fonte':'Sem previsão utilizável'} · {estimateSource}. Não confirma a passagem.</small>
        </>}
        </div>}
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
          try{
            const ok=await onRequestNotification();
            setNotifyEnabled(ok);
            setNotificationStatus(ok?'':'Notificações não autorizadas. O aviso visual continua disponível.');
          }catch{setNotifyEnabled(false);setNotificationStatus('Não foi possível solicitar notificações.');}
        }}>{notifyEnabled?'🔔 Notificações ativas':'🔔 Ativar aviso'}</button>
      </div>
      {reminder&&<p className="onboardWarning" role="status">{reminder.message} Confirma os anúncios a bordo.</p>}
      {notificationStatus&&<p className="onboardWarning" role="status">{notificationStatus}</p>}
      <small>O GPS e o aviso por ETA são acompanhados enquanto a aplicação está ativa. Esta versão não garante GPS em segundo plano nem avisos com a aplicação fechada.</small>
    </div>}
  </section>;
}

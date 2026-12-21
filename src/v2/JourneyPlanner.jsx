import React,{useEffect,useMemo,useRef,useState} from "react";
import {currentLisbon} from "./estimated-positions.js";
import {fetchRemoteJson} from "./native-http.js";
import {fetchPlannerManifest,fetchPlannerDay,fetchPlanningWindow} from "./planner-data.js";
import {stationCatalog,stationMatches,planJourneys,clockLabel,civilClock,civilDate,minutesLabel,journeyAlertForm} from "./journey-planner.js";
function StationPicker({label,stations,value,onChange}){
 const selected=stations.find(s=>s.id===value);
 const [query,setQuery]=useState(selected?.label??""),[open,setOpen]=useState(false);
 useEffect(()=>{if(selected){setQuery(selected.label);setOpen(false)}},[value,selected?.label]);
 const filtered=stations.filter(s=>stationMatches(s,query)).slice(0,12);
 return <div className="jpPicker"><label>{label}<input value={query} aria-label={label} autoComplete="off" placeholder="Escreve a estação…" onFocus={()=>setOpen(true)} onChange={e=>{setQuery(e.target.value);setOpen(true);if(value)onChange("")}} onBlur={()=>setTimeout(()=>setOpen(false),140)}/></label>
 {open&&<div className="jpSuggestions" role="listbox" aria-label={label}>{filtered.length?filtered.map(s=><button type="button" key={s.id} role="option" aria-selected={value===s.id} onMouseDown={e=>e.preventDefault()} onClick={()=>{onChange(s.id);setQuery(s.label);setOpen(false)}}>{s.label}</button>):<small>Não foi encontrada uma estação.</small>}</div>}
 </div>;
}
function LegAlert({leg,date,onConfigure}){
 const [index,setIndex]=useState(0),[mode,setMode]=useState("planned-departure"),[lead,setLead]=useState(10),[error,setError]=useState("");
 const stop=leg.stops[index];
 const departureAvailable=Number.isFinite(stop?.departure)&&stop.pickup&&index<leg.stops.length-1;
 const actualMode=departureAvailable?mode:"passage";
 return <details className="jpLegAlert"><summary>Criar alerta neste comboio</summary>
  <div className="jpAlertFields"><label>Estação<select value={index} onChange={e=>{setIndex(+e.target.value);setError("")}}>{leg.stops.map((s,i)=><option key={i} value={i}>{s.name} · {civilClock(s.departure??s.arrival)}</option>)}</select></label>
  <label>Avisar<select value={actualMode} onChange={e=>setMode(e.target.value)}>{departureAvailable&&<><option value="planned-departure">Antes da partida prevista</option><option value="reported-departure">Quando a partida for reportada</option></>}<option value="passage">Quando a passagem for detetada</option></select></label>
  {actualMode==="planned-departure"&&<label>Antecedência<select value={lead} onChange={e=>setLead(+e.target.value)}>{[1,5,10,15,20,30,60].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>}
  <small>{actualMode==="planned-departure"?"Aviso baseado na previsão da fonte operacional.":actualMode==="reported-departure"?"Depende de uma mudança explícita de estado da fonte. Não é uma confirmação GPS.":"Depende da passagem reportada pela fonte, não do horário teórico."}</small>
  <button type="button" onClick={()=>{try{onConfigure(journeyAlertForm(leg,stop,actualMode,date,lead));}catch(e){setError(e.message)}}}>Configurar alerta</button>{error&&<p role="alert">{error}</p>}</div>
 </details>;
}
export default function JourneyPlanner({onClose,onConfigureAlert}){
 const initial=currentLisbon();
 const [manifest,setManifest]=useState(null),[date,setDate]=useState(initial.date),[day,setDay]=useState(null);
 const [from,setFrom]=useState(""),[to,setTo]=useState(""),[time,setTime]=useState(civilClock(initial.minutes*60)),[directOnly,setDirectOnly]=useState(false),[minTransfer,setMinTransfer]=useState(10);
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0),[sort,setSort]=useState("departure");
 const token=useRef(0);
 useEffect(()=>{let active=true;setError("");fetchPlannerManifest(fetchRemoteJson).then(m=>{if(!active)return;setManifest(m);if(!m.days.some(d=>d.date===initial.date)){const next=m.days.find(d=>d.date>=initial.date);if(next)setDate(next.date)}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false;token.current++}},[retry]);
 useEffect(()=>{if(!manifest)return;let active=true;token.current++;setBusy(false);setResult(null);setDay(null);setError("");fetchPlannerDay(manifest,date,fetchRemoteJson).then(d=>{if(active)setDay(d)}).catch(e=>{if(active)setError(e.message)});return()=>{active=false;token.current++}},[manifest,date]);
 const stations=useMemo(()=>day?stationCatalog([day]):[],[day]);
 useEffect(()=>{if(day){if(from&&!stations.some(s=>s.id===from))setFrom("");if(to&&!stations.some(s=>s.id===to))setTo("")}},[day]);
 const clear=()=>{token.current++;setBusy(false);setResult(null)};
 const search=async e=>{e.preventDefault();if(!day||!from||!to||from===to||busy)return;const seq=++token.current;setBusy(true);setError("");setResult(null);
  try{const window=await fetchPlanningWindow(manifest,date,fetchRemoteJson);if(seq!==token.current)return;
   const journeys=planJourneys(window.days,{date,fromId:from,toId:to,after:time,minTransfer,directOnly});setResult({journeys,missing:window.missing,date});
  }catch(e){if(seq===token.current)setError(e.message)}finally{if(seq===token.current)setBusy(false)}
 };
 const journeys=useMemo(()=>{let a=result?.journeys??[];return sort==="arrival"?[...a].sort((a,b)=>a.arrival-b.arrival||a.departure-b.departure):a},[result,sort]);
 return <div className="jpOverlay" role="dialog" aria-modal="true" aria-labelledby="jpTitle"><div className="jpPanel">
  <div className="jpHeader"><div><h2 id="jpTitle">Planear viagem</h2><small>Horários programados CP</small></div><button type="button" onClick={onClose}>Voltar ao mapa</button></div>
  {manifest&&<div className="jpSource"><small>Horários publicados em {new Date(manifest.generatedAt).toLocaleString("pt-PT",{timeZone:"Europe/Lisbon"})}. {manifest.stale?"Atenção: dados com mais de 72 horas. ":""}Confirma atrasos, supressões e condições de embarque antes de viajar.</small></div>}
  {error&&<div className="jpError" role="alert">{error} <button type="button" onClick={()=>{setManifest(null);setRetry(v=>v+1)}}>Tentar novamente</button></div>}
  <form className="jpForm" onSubmit={search}>
   <label>Dia<select value={date} onChange={e=>{clear();setDate(e.target.value)}} disabled={!manifest}>{manifest?.days.filter(d=>d.date>=initial.date).map(d=><option key={d.date} value={d.date}>{new Date(d.date+"T12:00:00Z").toLocaleDateString("pt-PT",{weekday:"short",day:"2-digit",month:"2-digit",timeZone:"Europe/Lisbon"})}</option>)??<option value={date}>{date}</option>}</select></label>
   <label>Partida a partir das<input type="time" value={time} onChange={e=>{clear();setTime(e.target.value)}} required/></label>
   <StationPicker label="Origem" stations={stations} value={from} onChange={id=>{clear();setFrom(id)}}/>
   <StationPicker label="Destino" stations={stations} value={to} onChange={id=>{clear();setTo(id)}}/>
   <button type="button" className="jpSwap" aria-label="Trocar origem e destino" onClick={()=>{clear();setFrom(to);setTo(from)}}>⇄ Trocar estações</button>
   <label className="jpCheck"><input type="checkbox" checked={directOnly} onChange={e=>{clear();setDirectOnly(e.target.checked)}}/> Apenas diretos</label>
   {!directOnly&&<label>Tempo mínimo de transbordo<select value={minTransfer} onChange={e=>{clear();setMinTransfer(+e.target.value)}}>{[5,10,15,20,30].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>}
   <button className="jpSearch" type="submit" disabled={!day||busy||!from||!to||from===to||!time}>{busy?"A calcular…":"Pesquisar viagens"}</button>
  </form>
  {!day&&!error&&<p role="status">A carregar estações e horários…</p>}
  {result&&<div className="jpResults"><div className="jpResultHead"><h3>{journeys.length?(journeys.length===60?"60+ opções (primeiras 60)":journeys.length+" opções"):"Sem ligações encontradas"}</h3>{journeys.length>0&&<label>Ordenar<select value={sort} onChange={e=>setSort(e.target.value)}><option value="departure">Partida</option><option value="arrival">Chegada</option></select></label>}</div>
   {result.missing.length>0&&<small>Sem dados de um dia adjacente: ligações após a meia-noite podem estar incompletas.</small>}
   {!journeys.length&&<p>Experimenta outro horário ou permite transbordos. Esta versão procura viagens CP diretas ou com um transbordo na mesma estação.</p>}
   {journeys.map(j=><div className="jpJourney" key={j.key}><div className="jpJourneyHead"><b>{clockLabel(j.departure,date)} → {clockLabel(j.arrival,date)}</b><span>{minutesLabel(j.duration)} · {j.transfers?"1 transbordo":"Direto"}</span></div>
    {j.legs.map((l,i)=><div className="jpLeg" key={l.key}>{i>0&&<div className="jpTransfer">Transbordo em {l.from} · {minutesLabel(j.wait)} de espera</div>}<div className="jpLegTitle"><strong>{l.type} {l.number}</strong><span>Horário programado</span></div>
      <div className="jpStation"><b>{clockLabel(l.departure,date)}</b><span>{l.from}</span></div><div className="jpStation"><b>{clockLabel(l.arrival,date)}</b><span>{l.to}</span></div>
      <details className="jpStops"><summary>{l.stops.length} estações · ver percurso</summary>{l.stops.map((s,i)=><div className="jpStop" key={i}><span>{s.name}</span><b>{clockLabel(s.arrival??s.departure,date)}</b></div>)}</details>
      <LegAlert leg={l} date={date} onConfigure={onConfigureAlert}/>
    </div>)}
   </div>)}
  </div>}
 </div></div>;
}

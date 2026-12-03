// Explicit, foreground-only permissions. Injected API also supports unit tests.
export async function authorizeOnboardLocation(api){
  const before=await api.checkPermissions();
  if(before.location==='granted')return {granted:true,precise:true};
  const after=await api.requestPermissions({permissions:['location']});
  return {granted:after.location==='granted'||after.coarseLocation==='granted',
    precise:after.location==='granted'};
}
export function onboardLocationError(error){
  const code=String(error?.code??'');
  if(['1','OS-PLUG-GLOC-0003','OS-PLUG-GLOC-0008'].includes(code))
    return 'Permissão de localização recusada. Autoriza em Definições → Aplicações → RJP Train Live → Permissões.';
  if(['OS-PLUG-GLOC-0007','OS-PLUG-GLOC-0009','OS-PLUG-GLOC-0017'].includes(code))
    return 'Localização desativada ou indisponível. Liga a localização do telemóvel e tenta novamente.';
  if(['3','OS-PLUG-GLOC-0010'].includes(code))
    return 'GPS não respondeu. Tenta novamente.';
  return 'Sem localização disponível. Verifica o GPS e as permissões e tenta novamente.';
}
export function startOnboardLocationWatch(api,{onFix,onError,onPermission}){
  let active=true,id=null;
  const clear=async key=>{try{await api.clearWatch({id:key})}catch(e){console.warn('GPS clearWatch',e)}};
  const ready=(async()=>{
    try{
      const permission=await authorizeOnboardLocation(api);
      if(!active)return;
      if(!permission.granted){onError({code:1});return;}
      onPermission(permission);
      const key=await api.watchPosition({enableHighAccuracy:permission.precise,maximumAge:10000,timeout:20000},
        (position,error)=>{if(!active)return;if(error)onError(error);else if(position)onFix(position);});
      if(active)id=key;else await clear(key);
    }catch(error){if(active)onError(error);}
  })();
  return {ready,stop(){active=false;if(id!==null){const key=id;id=null;void clear(key)}}};
}

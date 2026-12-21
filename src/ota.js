import {Capacitor} from '@capacitor/core';
import {CapacitorUpdater} from '@capgo/capacitor-updater';

// Manual pilot. Existing push, Firebase, D1 and alert storage are untouched.
const URL=(import.meta.env.VITE_OTA_MANIFEST_URL||'https://raw.githubusercontent.com/ruijpedro/RJP_Train-live/main/ota/manifest.json').trim();
const APP='pt.rjp.trainlive';
const VERSION=(import.meta.env.VITE_APP_VERSION||'2.12.50').trim();
export const APP_VERSION=VERSION;
function parts(s){return /^\d+\.\d+\.\d+$/.test(s||'')?s.split('.').map(Number):null}
function isNewer(candidate,current){
 const a=parts(candidate),b=parts(current);
 if(!a||!b)return false;
 for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}
 return false;
}
export async function confirmOtaReady(){
 if(!Capacitor.isNativePlatform())return;
 await CapacitorUpdater.notifyAppReady();
}
export async function checkOtaUpdate(){
 if(!Capacitor.isNativePlatform())throw Error('OTA apenas disponível na APK Android.');
 const r=await fetch(URL,{cache:'no-store'});
 if(!r.ok)throw Error(`Manifesto HTTP ${r.status}`);
 const m=await r.json();
 if(m.appId!==APP||!parts(m.version))throw Error('Manifesto OTA inválido.');
 if(!isNewer(m.version,VERSION))return null;
 if(typeof m.url!=='string'||!/^https:\/\/(?:github\.com|objects\.githubusercontent\.com|rjp-train-live-ota\.rjpedro\.workers\.dev)\//.test(m.url))throw Error('URL OTA inválido.');
 if(typeof m.checksum!=='string'||!/^[a-fA-F0-9]{64}$/.test(m.checksum))throw Error('Checksum SHA-256 OTA em falta ou inválido.');
 const fallbackUrl=typeof m.fallbackUrl==="string"&&/^https:\/\/github\.com\/ruijpedro\/RJP_Train-live\/releases\/download\//.test(m.fallbackUrl)?m.fallbackUrl:null;
 return {version:m.version,url:m.url,checksum:m.checksum.toLowerCase(),fallbackUrl};
}
export async function installOtaUpdate(m){
 if(!Capacitor.isNativePlatform())throw Error('Apenas Android.');
 if(!m||!isNewer(m.version,VERSION)||!/^https:\/\/(?:github\.com|objects\.githubusercontent\.com|rjp-train-live-ota\.rjpedro\.workers\.dev)\//.test(m.url||''))throw Error('Pacote OTA inválido.');
 if(!/^[a-fA-F0-9]{64}$/.test(m.checksum||''))throw Error('Checksum SHA-256 obrigatório.');
 let bundle;
 try{bundle=await CapacitorUpdater.download({url:m.url,version:m.version,checksum:m.checksum});}
 catch(error){
  if(!m.fallbackUrl||m.fallbackUrl===m.url||!/^https:\/\/github\.com\/ruijpedro\/RJP_Train-live\/releases\/download\//.test(m.fallbackUrl))throw error;
  bundle=await CapacitorUpdater.download({url:m.fallbackUrl,version:m.version,checksum:m.checksum});
 }
 await CapacitorUpdater.set({id:bundle.id});
}

export async function getOtaVersionStatus(){
 const r=await fetch(URL,{cache:'no-store'});
 if(!r.ok)throw Error('Não foi possível consultar a versão publicada (HTTP '+r.status+').');
 const m=await r.json();
 if(m.appId!==APP||!parts(m.version))throw Error('Manifesto OTA inválido.');
 return {installed:VERSION,latest:m.version,updateAvailable:isNewer(m.version,VERSION)};
}

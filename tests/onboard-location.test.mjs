import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizeOnboardLocation,startOnboardLocationWatch} from '../src/onboard-location.js';
test('GPS native permission prompts when not already precise',async()=>{
  let request=0;
  const result=await authorizeOnboardLocation({
    checkPermissions:async()=>({location:'prompt',coarseLocation:'prompt'}),
    requestPermissions:async opts=>{request++;assert.deepEqual(opts,{permissions:['location']});return {location:'granted',coarseLocation:'granted'}}
  });
  assert.equal(request,1);assert.deepEqual(result,{granted:true,precise:true});
});
test('GPS already authorized does not prompt again',async()=>{
  assert.deepEqual(await authorizeOnboardLocation({checkPermissions:async()=>({location:'granted'}),requestPermissions:async()=>assert.fail('unexpected request')}),{granted:true,precise:true});
});
test('GPS approximate permission is distinguished',async()=>{
  assert.deepEqual(await authorizeOnboardLocation({checkPermissions:async()=>({location:'denied',coarseLocation:'granted'}),requestPermissions:async()=>({location:'denied',coarseLocation:'granted'})}),{granted:true,precise:false});
});
test('GPS denied never starts a watch',async()=>{
  let errors=0;
  const s=startOnboardLocationWatch({checkPermissions:async()=>({location:'prompt'}),requestPermissions:async()=>({location:'denied',coarseLocation:'denied'}),watchPosition:async()=>assert.fail('watch must not start')},{onFix:()=>{},onError:e=>{assert.equal(e.code,1);errors++},onPermission:()=>{}});
  await s.ready;assert.equal(errors,1);s.stop();
});
test('GPS ending session during async registration clears late watch',async()=>{
  let resolveWatch,started,cleared=[];
  const registration=new Promise(r=>{started=r});
  const s=startOnboardLocationWatch({checkPermissions:async()=>({location:'granted'}),watchPosition:async()=>{started();return new Promise(r=>{resolveWatch=r})},clearWatch:async({id})=>{cleared.push(id)}},{onFix:()=>{},onError:()=>assert.fail('unexpected error'),onPermission:()=>{}});
  await registration;s.stop();resolveWatch('gps-1');await s.ready;assert.deepEqual(cleared,['gps-1']);
});

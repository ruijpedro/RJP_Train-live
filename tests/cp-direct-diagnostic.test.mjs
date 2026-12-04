import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectJson,inspectHtml,probe} from '../scripts/cp-direct-diagnostic.mjs';
test('station coordinates are not vehicle GPS',()=>{
 const r=inspectJson({stops:[{station:{latitude:39.7,longitude:-8.8}}]});
 assert.equal(r.coordinateCandidates[0].context,'station-or-stop');
 assert.equal(r.vehicleGpsConfirmed,false);
});
test('unknown position coordinates remain unverified and credentials are omitted',()=>{
 const r=inspectJson({position:{lat:39.7,lon:-8.8,observedAt:'2026-12-04'},accessToken:'hidden',secret:{lat:39.7,lon:-8.8}});
 assert.equal(r.coordinateCandidates.length,1);
 assert.equal(r.coordinateCandidates[0].context,'unverified');
 assert.deepEqual(r.coordinateCandidates[0].timestampFields,['observedAt']);
 assert.equal(r.vehicleGpsConfirmed,false);
 assert.ok(!JSON.stringify(r).includes('hidden'));
});
test('invalid coordinates are rejected',()=>assert.deepEqual(inspectJson({lat:0,lon:0}).coordinateCandidates,[]));
test('HTML assets do not expose query strings or other hosts',()=>{
 assert.deepEqual(inspectHtml('<script src="/main.js?token=hidden"></script><script src="https://other.example/a.js"></script>').scriptAssets,['https://www.cp.pt/main.js']);
});
test('access denied stops without parsing response',async()=>{
 const r=await probe('test','https://www.cp.pt/',async()=>new Response('denied',{status:403}));
 assert.equal(r.http,403);assert.equal(r.vehicleGpsConfirmed,false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectScript,allowedAsset} from '../scripts/cp-public-assets-diagnostic.mjs';
test('static scan returns only indicators and safe route templates',()=>{
 const r=inspectScript('latitude longitude /trains/position?token=hidden ./TrainMap-abc.js');
 assert.ok(r.signals.some(x=>x.term==='latitude'));
 assert.deepEqual(r.routeTemplates,['/trains/position']);
 assert.ok(!JSON.stringify(r).includes('hidden'));
});
test('asset allowlist excludes foreign hosts, query strings and non-script resources',()=>{
 assert.equal(allowedAsset('./TrainMap-abc.js'),'https://www.cp.pt/js/TrainMap-abc.js');
 assert.equal(allowedAsset('https://other.example/js/a.js'),null);
 assert.equal(allowedAsset('/js/a.js?token=secret'),null);
 assert.equal(allowedAsset('/fe-config.json'),null);
});

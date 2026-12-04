import test from 'node:test';
import assert from 'node:assert/strict';
import {assessTrainPosition,positionQualityLabel,parsePositionTime,railwayCoordinates} from '../src/position-quality.js';
const now=Date.parse('2026-12-04T09:00:00Z'),train={latitude:39.7,longitude:-8.8};
test('receipt timestamp never masquerades as observation or GPS',()=>{
 const q=assessTrainPosition(train,now-30000,now);
 assert.equal(q.provenance,'unknown');assert.equal(q.observedAge,null);assert.equal(q.receiptAge,30000);assert.equal(q.usable,true);
 assert.match(positionQualityLabel(q),/hora da posição desconhecida/);
});
test('operator GPS and estimates retain distinct provenance',()=>{
 assert.equal(assessTrainPosition({...train,positionKind:'operator-gps'},now,now).provenance,'operator-reported');
 assert.equal(assessTrainPosition({...train,positionKind:'gps',type:'FT'},now,now).provenance,'operator-reported');
 assert.equal(assessTrainPosition({...train,positionKind:'cp-estimated'},now,now).provenance,'estimate');
 assert.equal(assessTrainPosition({...train,positionKind:'timetable-estimated'},now,now).estimated,true);
});
test('stale observation cannot be revived by fresh receipt',()=>{
 const q=assessTrainPosition({...train,positionTimestamp:now-120001},now,now);
 assert.equal(q.status,'stale');assert.equal(q.usable,false);
 assert.equal(assessTrainPosition(train,now-120001,now).usable,false);
});
test('reject invalid, future or missing receipt timestamps',()=>{
 assert.equal(assessTrainPosition({...train,positionTimestamp:now+10001},now,now).status,'invalid-time');
 assert.equal(assessTrainPosition({...train,positionTimestamp:''},now,now).usable,false);
 assert.equal(assessTrainPosition(train,null,now).usable,false);
 assert.equal(assessTrainPosition(train,now+10001,now).usable,false);
});
test('coordinate and timestamp validation',()=>{
 assert.equal(railwayCoordinates({...train,latitude:''}),null);
 assert.equal(railwayCoordinates({...train,latitude:true}),null);
 assert.equal(railwayCoordinates({...train,longitude:0}),null);
 assert.equal(parsePositionTime(now/1000),now);
 assert.equal(parsePositionTime(new Date(now).toISOString()),now);
 assert.equal(parsePositionTime(''),null);
});

import test from "node:test";
import assert from "node:assert/strict";
import {createOperationalCache} from "../src/v2/operational-cache.js";
const date="2026-12-23",base="https://example.test/api";
test("detail to onboard reuse both pending request and fresh cached result",async()=>{
 let time=1000,calls=0,resolve;
 const source={obtainedAt:"2026-12-23T06:26:00Z"};
 const cache=createOperationalCache({now:()=>time,lookup:()=>{calls++;return new Promise(r=>resolve=r)}});
 const a=cache.get("26450",date,base),b=cache.get("26450",date,base);
 assert.equal(a,b);await Promise.resolve();assert.equal(calls,1);
 resolve(source);const value=await a;assert.equal((await b),value);
 time+=60000;assert.equal(await cache.get("26450",date,base),value);
 assert.equal(cache.peek("26450",date,base).data.obtainedAt,source.obtainedAt);
 assert.equal(calls,1);
});
test("failed refresh retains history only and does not retry more often than cache TTL",async()=>{
 let time=1000,calls=0;
 const source={obtainedAt:"2026-12-23T06:26:00Z"};
 const cache=createOperationalCache({now:()=>time,lookup:()=>{if(++calls===1)return source;throw Error("offline")}});
 assert.equal((await cache.get("26450",date,base)).data,source);
 time+=300001;const value=await cache.get("26450",date,base);
 assert.equal(value.data,null);assert.equal(value.lastGood,source);assert.equal(calls,2);
 time+=60000;assert.equal(await cache.get("26450",date,base),value);assert.equal(calls,2);
});
test("different train, service date and proxy are separate requests",async()=>{
 let calls=0;
 const c=createOperationalCache({lookup:()=>({id:++calls})});
 const values=await Promise.all([c.get("26450",date,base),c.get("26451",date,base),
  c.get("26450","2026-12-24",base),c.get("26450",date,"https://other.test/api")]);
 assert.equal(new Set(values.map(v=>v.data.id)).size,4);assert.equal(calls,4);
});
test("cache bounded and most recently refreshed journeys replace oldest",async()=>{
 const c=createOperationalCache({maxEntries:2,lookup:({number})=>({number})});
 await c.get("1",date,base);await c.get("2",date,base);await c.get("3",date,base);
 assert.equal(c.peek("1",date,base),null);assert.equal(c.peek("2",date,base).data.number,"2");assert.equal(c.peek("3",date,base).data.number,"3");
});

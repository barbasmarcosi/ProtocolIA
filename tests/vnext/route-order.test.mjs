import test from "node:test";
import assert from "node:assert/strict";
import {orderRoutes} from "../../packages/adapters/route-order.mjs";
test("literal routes remain reachable ahead of identity routes without mutating IR",()=>{
 const ops=[{path:"/api/items/{sku}"},{path:"/api/items/search"},
   {path:"/api/items/{sku}/history"},{path:"/api/items/search/{page}"}];
 const original=structuredClone(ops);
 const ordered=orderRoutes(ops);
 function dispatch(path){return ordered.find(op=>new RegExp("^"+op.path.replace(/\{[^}]+\}/g,"[^/]+")+"$").test(path))?.path;}
 assert.equal(dispatch("/api/items/search"),"/api/items/search");
 assert.equal(dispatch("/api/items/GUITAR"),"/api/items/{sku}");
 assert.equal(dispatch("/api/items/search/history"),"/api/items/search/{page}");
 assert.equal(dispatch("/api/items/GUITAR/history"),"/api/items/{sku}/history");
 assert.deepEqual(ops,original);
 assert.deepEqual(orderRoutes([...ops].reverse()),ordered);
});

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtimeGroupedPlacement} from '../../packages/adapters/grouped-placement.mjs';
const root=process.argv[2],ir=JSON.parse(readFileSync(root+'/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(root+'/@typespec/openapi3/openapi.json','utf8'));
const plan=runtimeGroupedPlacement(ir,api);assert.equal(plan.order.name,'PlacedOrder');assert.match(plan.sql,/pg_advisory_xact_lock/);
const op=x=>x.operations.find(o=>o.name==='placeOrders');
for(const change of [
 x=>{op(x).behavior.groupedPlacement.productSupplier='name';},
 x=>{x.entities.find(e=>e.name==='PlacedOrder').uniqueTogether=undefined;},
 x=>{x.operations.push({name:'directLine',entity:'PlacedLine',behavior:{kind:'create'},capability:'placement-lines.write'});},
 x=>{x.operations.find(o=>o.name==='createSupplier').behavior.moveBatch={stockEntity:'StockEntry'};},
 x=>{op(x).capability='public';},
 x=>{x.entities.find(e=>e.name==='PlacedOrder').fields.find(f=>f.name==='orderedAt').nullable=true;}
]){const c=structuredClone(ir);change(c);assert.throws(()=>runtimeGroupedPlacement(c,api));}
const drift=structuredClone(api);delete drift.paths['/api/placements'].post.responses['409'];assert.throws(()=>runtimeGroupedPlacement(ir,drift));
console.log('GROUPED_PLACEMENT_PREFLIGHT_PASS 7 negative cases');

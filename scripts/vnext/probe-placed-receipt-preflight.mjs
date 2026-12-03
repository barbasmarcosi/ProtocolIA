import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtimeGroupedPlacement} from '../../packages/adapters/grouped-placement.mjs';
const root=process.argv[2],ir=JSON.parse(readFileSync(root+'/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(root+'/@typespec/openapi3/openapi.json','utf8'));
const p=runtimeGroupedPlacement(ir,api);assert.equal(p.receipt.entity.name,'GoodsReceipt');assert.equal(p.receipt.wire.version,null);
assert.match(p.receipt.sql,/FOR UPDATE OF s/);assert.match(p.receipt.sql,/protocolia_audit_event/);
const op=x=>x.operations.find(o=>o.name==='receiveGoods');
for(const change of [
 x=>{op(x).behavior.frozenReceipt.stockProduct='entryCode';},
 x=>{op(x).behavior.frozenReceipt.orderedAt='batchCode';},
 x=>{x.entities.find(e=>e.name==='GoodsReceipt').fields.find(f=>f.name==='orderCode').unique=false;},
 x=>{x.operations.push({name:'directLine',entity:'PlacedLine',behavior:{kind:'create'},capability:'placement-lines.write'});},
 x=>{op(x).capability='public';},
 x=>{x.operations=x.operations.filter(o=>o.name!=='receiveGoods');}
]){const copy=structuredClone(ir);change(copy);assert.throws(()=>runtimeGroupedPlacement(copy,api));}
console.log('PLACED_RECEIPT_PREFLIGHT_PASS 6 negative cases');

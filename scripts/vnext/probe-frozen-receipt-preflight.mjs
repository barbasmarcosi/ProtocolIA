import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtimePricedDocument} from '../../packages/adapters/priced-document-candidate.mjs';
const root=process.argv[2],ir=JSON.parse(readFileSync(root+'/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(root+'/@typespec/openapi3/openapi.json','utf8'));
const plan=runtimePricedDocument(ir,api);
assert.equal(plan.receipt.entity.name,'GoodsReceipt');
assert.match(plan.receipt.sql,/REVOKE ALL ON FUNCTION/);
assert.equal(plan.receipt.sql,runtimePricedDocument(structuredClone(ir),structuredClone(api)).receipt.sql);
const op=x=>x.operations.find(o=>o.name==='receiveGoods');
const receipt=x=>x.entities.find(e=>e.name==='GoodsReceipt');
const changes=[
 x=>{op(x).behavior.frozenReceipt.stockQuantity='priceMinor';},
 x=>{receipt(x).fields.find(f=>f.name==='orderCode').unique=false;},
 x=>{op(x).capability='public';},
 x=>{op(x).behavior.frozenReceipt.receivedAt='receiptCode';},
 x=>{x.operations.push({name:'directReceipt',entity:'GoodsReceipt',behavior:{kind:'create'},capability:'receipts.write'});},
 x=>{x.operations.find(o=>o.name==='closePurchaseOrder').behavior.to='received';},
 x=>{op(x).behavior.frozenReceipt.confirmation='bad; DROP TABLE';},
 x=>{op(x).behavior.frozenReceipt.stock='Store';}
];
for(const mutate of changes){const copy=structuredClone(ir);mutate(copy);assert.throws(()=>runtimePricedDocument(copy,api),/UNSAFE_RECEIPT|Invalid priced-document/);}
const drift=structuredClone(api);delete drift.paths['/api/receipts'].post.responses['409'];assert.throws(()=>runtimePricedDocument(ir,drift),/UNSAFE_RECEIPT/);
console.log('FROZEN_RECEIPT_PREFLIGHT_PASS 9 negative cases');

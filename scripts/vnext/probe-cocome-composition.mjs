import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtimePricedDocument} from '../../packages/adapters/priced-document-candidate.mjs';
const root=process.argv[2];
const ir=JSON.parse(readFileSync(root+'/@protocolia/compiler/ir.json','utf8'));
const api=JSON.parse(readFileSync(root+'/@typespec/openapi3/openapi.json','utf8'));
const plan=runtimePricedDocument(ir,api);assert.equal(plan.cat.name,'StockEntry');assert.equal(ir.entities.length,7);
const mutations=[
 x=>{x.operations.find(o=>o.name==='createPurchaseOrder').behavior.createDetails.childEntity='SaleLine';},
 x=>{x.operations.find(o=>o.name==='createPurchaseOrder').behavior.reserve={stockEntity:'StockEntry'};},
 x=>{x.operations.find(o=>o.name==='createPurchaseOrder').behavior.createDetails.versioned=false;},
 x=>{x.operations.find(o=>o.name==='createSupplier').behavior.moveBatch={stockEntity:'StockEntry'};},
 x=>{x.entities.find(e=>e.name==='OrderLine').fields.find(f=>f.name==='product').reference={target:'Sale',onDelete:'restrict'};},
 x=>{x.operations.find(o=>o.name==='createSupplier').capability='public';},
 x=>{x.operations.find(o=>o.name==='createSupplier').behavior.unknownEffect={entity:'StockEntry'};},
 x=>{x.operations.find(o=>o.name==='changePrice').behavior.field='quantity';}
];
for(const mutate of mutations){const copy=structuredClone(ir);mutate(copy);assert.throws(()=>runtimePricedDocument(copy,api),/Invalid priced-document|Unsafe bounded/);}
console.log('COCOME_COMPOSITION_PREFLIGHT_PASS 8 negative IR mutations');

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runtimePricedDocument} from '../../packages/adapters/priced-document-candidate.mjs';
const root=process.argv[2],ir=JSON.parse(readFileSync(root+'/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(root+'/@typespec/openapi3/openapi.json','utf8'));
const p=runtimePricedDocument(ir,api);assert.equal(ir.entities.length,9);assert.equal(p.hierarchy.parent.name,'Enterprise');assert.ok(p.receipt);
const report=x=>x.operations.find(o=>o.behavior.kind==='groupedStockPage');
for(const change of [
 x=>{x.operations=x.operations.filter(o=>o!==report(x));},
 x=>{report(x).behavior.groupedStock.quantity='priceMinor';},
 x=>{x.entities.find(e=>e.name==='Store').fields.find(f=>f.name==='enterpriseCode').reference.target='Supplier';},
 x=>{x.operations.find(o=>o.name==='createEnterprise').behavior.moveBatch={stockEntity:'StockEntry'};},
 x=>{x.operations.push({name:'changeEnterprise',entity:'Store',capability:'stores.write',behavior:{kind:'reassignReference',field:'enterpriseCode'}});},
 x=>{x.entities.push({...structuredClone(x.entities.find(e=>e.name==='Enterprise')),name:'TenthResource'});}
]){const c=structuredClone(ir);change(c);assert.throws(()=>runtimePricedDocument(c,api));}
console.log('ENTERPRISE_COMPOSITION_PREFLIGHT_PASS 6 negative cases');

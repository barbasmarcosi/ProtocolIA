import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileGroupedStock} from '../../packages/adapters/grouped-stock.mjs';
const root=process.argv[2],ir=JSON.parse(readFileSync(root+'/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(root+'/@typespec/openapi3/openapi.json','utf8'));
const plans=compileGroupedStock(ir,api);assert.equal(plans.size,1);
const p=plans.get('reportEnterpriseStock');assert.deepEqual(p.requiredRead,['enterprises.read','stores.read','stock.read']);
assert.match(p.sqlNest,/SUM/);assert.match(p.sqlSpring,/:identity/);
const op=x=>x.operations.find(o=>o.name==='reportEnterpriseStock');
for(const change of [
 x=>{op(x).behavior.groupedStock.quantity='priceMinor';},
 x=>{op(x).capability='public';},
 x=>{op(x).behavior.groupedStock.storeRef='entryCode';},
 x=>{x.operations.find(o=>o.name==='getStore').capability='stores.read.tenant';},
 x=>{op(x).behavior.groupedStock.profile='unreviewed';},
 x=>{op(x).behavior.otherEffect={stock:'StockEntry'};}
]){const c=structuredClone(ir);change(c);assert.throws(()=>compileGroupedStock(c,api),/UNSAFE_GROUPED_STOCK_REPORT/);}
const endpoint=x=>x.paths['/api/enterprises/{code}/stock-report'].get;
for(const change of [x=>{delete endpoint(x).responses['404'];},x=>{endpoint(x).parameters.push({name:'extra',in:'query',schema:{type:'string'}});}]){
 const c=structuredClone(api);change(c);assert.throws(()=>compileGroupedStock(ir,c),/UNSAFE_GROUPED_STOCK_REPORT/);}
console.log('GROUPED_STOCK_PREFLIGHT_PASS 8 negative cases');

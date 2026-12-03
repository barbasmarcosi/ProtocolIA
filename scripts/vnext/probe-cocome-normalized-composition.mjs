import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {planPricedDocument,pricedDocumentCandidateSql,runtimePricedDocument} from '../../packages/adapters/priced-document-candidate.mjs';
import {validateIr} from '../research/project-passport.mjs';
const root=process.argv[2];
assert.ok(root);
const ir=JSON.parse(readFileSync(join(root,'@protocolia/compiler/ir.json'),'utf8'));
const api=JSON.parse(readFileSync(join(root,'@typespec/openapi3/openapi.json'),'utf8'));
validateIr(ir);assert.equal(ir.entities.length,11);
const get=(x,n)=>x.operations.find(o=>o.name===n),field=(x,e,n)=>x.entities.find(v=>v.name===e).fields.find(f=>f.name===n);
const sale=get(ir,'commitSale');
assert.equal(sale.behavior.pricedDocument.profile,'local-int32-normalized-v2');
const plan=planPricedDocument(ir,api,sale.name),sql=pricedDocumentCandidateSql(plan,'public').sql;
assert.equal(plan.placement.op.name,'placeOrders');assert.equal(plan.placement.receipt.op.name,'receiveGoods');
assert.equal(plan.cat.name,'StockEntry');assert.equal(plan.scope.name,'Store');
assert.equal(plan.placement.op.behavior.groupedPlacement.stock,plan.cat.name);
assert.equal(plan.placement.receipt.op.behavior.frozenReceipt.stockQuantity,plan.config.catalogUnits);
assert.deepEqual(field(ir,'StockEntry','productCode').reference,{target:'Product',onDelete:'restrict'});
assert.match(sql,/FOR UPDATE/);assert.match(sql,/ORDER BY 1/);
assert.match(plan.placement.receipt.sql,/ORDER BY s\."entry_code" COLLATE "C" FOR UPDATE OF s/);
assert.match(sql,/UPDATE public\."stock_entry" SET "quantity"="quantity"-r.n/);
assert.match(plan.placement.receipt.sql,/UPDATE public\."stock_entry" s SET "quantity"=/);
assert.throws(()=>runtimePricedDocument(ir,api),/UNSUPPORTED_NORMALIZED_COMPOSITION_RUNTIME|UNSUPPORTED_PRICED_DOCUMENT_RUNTIME/);
// Full source bindings and DTOs remain intact: no weakening a FK or threshold
// merely to reuse an older sale planner.
for(const mutate of [
 x=>{delete field(x,'StockEntry','productCode').reference;},
 x=>{field(x,'StockEntry','maxStock').greaterThanField='quantity';},
 x=>{field(x,'StockEntry','priceMinor').max=100000000;},
 x=>{get(x,'commitSale').behavior.pricedDocument.catalogUnits='minStock';},
 x=>{get(x,'commitSale').behavior.pricedDocument.lookupField='entryCode';},
 x=>{delete get(x,'commitSale').behavior.pricedDocument.expectedPrice;},
 x=>{get(x,'receiveGoods').behavior.frozenReceipt.stockQuantity='minStock';},
 x=>{get(x,'placeOrders').behavior.groupedPlacement.stockProduct='entryCode';},
 x=>{get(x,'completedDuration').behavior.durationReport.receipt='getReceipt';},
 x=>{get(x,'commitSale').capability=get(x,'receiveGoods').capability;},
 x=>{x.operations.push({...get(x,'getSale'),name:'eraseSale',method:'DELETE',path:'/api/sales/{saleCode}',behavior:{kind:'delete'}});},
 x=>{x.operations.push({...get(x,'getReceipt'),name:'eraseReceipt',method:'DELETE',path:'/api/receipts/{receiptCode}',behavior:{kind:'delete'}});},
 x=>{x.entities.push({...x.entities[0],name:'Unreviewed'});},
 x=>{get(x,'changePrice').behavior.field='quantity';},
 x=>{get(x,'searchSaleLines').behavior.filters[0].field='entryCode';},
 x=>{get(x,'getSale').capability='public';},
 x=>{x.operations.push({...get(x,'getSale'),name:'duplicateRoute'});}
]){
 const c=structuredClone(ir);mutate(c);assert.throws(()=>planPricedDocument(c,api,sale.name));
}
const wrong=structuredClone(api);
delete wrong.paths[sale.path].post.responses['409'];
assert.throws(()=>planPricedDocument(ir,wrong,sale.name));
console.log('COCOME_NORMALIZED_COMPOSITION_PREFLIGHT_PASS (11 resources, real IR/OpenAPI, 18 rejected mutations, matching stock effects and lock order, runtime intentionally blocked)');

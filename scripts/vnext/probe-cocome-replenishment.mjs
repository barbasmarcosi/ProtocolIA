import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {planReplenishment} from '../../experiments/cocome-replenishment/plan.mjs';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const b={enterprise:'Enterprise',store:'Store',supplier:'Supplier',product:'Product',enrollment:'SupplierEnrollment',stock:'StockEntry',storeEnterprise:'enterpriseCode',productSupplier:'supplierCode',enrollmentEnterprise:'enterpriseCode',enrollmentSupplier:'supplierCode',stockStore:'storeCode',stockProduct:'productCode',quantity:'quantity',minimum:'minStock',maximum:'maxStock'};
const plan=planReplenishment(ir,b);
assert.deepEqual(plan.requiredRead,['enterprises.read','stores.read','suppliers.read','products.read','enrollments.read','stock.read']);
for(const change of [
 x=>{x.entities.find(e=>e.name==='Product').fields.find(f=>f.name==='supplierCode').reference.target='Store';},
 x=>{x.entities.find(e=>e.name==='SupplierEnrollment').uniqueTogether=undefined;},
 x=>{x.entities.find(e=>e.name==='StockEntry').fields.find(f=>f.name==='maxStock').greaterThanField=undefined;},
 x=>{x.entities.find(e=>e.name==='StockEntry').fields.find(f=>f.name==='quantity').readCapability='hidden';},
 x=>{x.operations.find(o=>o.name==='getProduct').capability='public';}
]){const c=structuredClone(ir);change(c);assert.throws(()=>planReplenishment(c,b),/UNSAFE_REPLENISHMENT_PLAN/);}
assert.throws(()=>planReplenishment(ir,{...b,quantity:'priceMinor'}),/UNSAFE_REPLENISHMENT_PLAN/);
async function req(method,path,body,status=200){
 const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();assert.ok((Array.isArray(status)?status:[status]).includes(r.status),method+' '+path+' '+t.slice(0,300));return r.ok&&t?JSON.parse(t):null;
}
const post=(p,b,s=201)=>req('POST',p,b,s);
for(const code of ['E1','E2'])await post('/api/enterprises',{code,name:code});
for(const [code,enterpriseCode] of [['A','E1'],['B','E2']])await post('/api/stores',{code,name:code,enterpriseCode});
for(const code of ['S1','S2','S3'])await post('/api/suppliers',{code,name:code});
for(const [code,supplierCode] of [['P','S1'],['Q','S1'],['R','S2'],['X','S3'],['Y','S3']])await post('/api/products',{code,name:code,supplierCode});
for(const [code,enterpriseCode,supplierCode] of [['E1-S1','E1','S1'],['E1-S2','E1','S2'],['E2-S3','E2','S3']])await post('/api/supplier-enrollments',{code,enterpriseCode,supplierCode});
const stock=(entryCode,storeCode,productCode,quantity,minStock,maxStock,status=201)=>post('/api/stock',{entryCode,storeCode,productCode,description:productCode,quantity,minStock,maxStock,priceMinor:125},status);
await stock('A-P','A','P',3,5,20);await stock('A-Q','A','Q',5,5,20);await stock('A-R','A','R',0,2,15);await stock('A-X','A','X',1,2,10);await stock('B-Y','B','Y',0,4,20);
await stock('INVALID','B','P',1,10,5,[400,409]);await req('GET','/api/stock/INVALID',undefined,404);
await post('/api/supplier-enrollments',{code:'DUP','enterpriseCode':'E1','supplierCode':'S1'},409);
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const literal=s=>"'"+s.replaceAll("'","''")+"'";
function low(code){const out=sql("BEGIN READ ONLY; PREPARE low(text) AS "+plan.low+" EXECUTE low("+literal(code)+"); COMMIT;");return out?JSON.parse(out):null;}
function group(code,items){return JSON.parse(sql("BEGIN READ ONLY; PREPARE grouping(text,jsonb) AS "+plan.grouping+" EXECUTE grouping("+literal(code)+","+literal(JSON.stringify(items))+"::jsonb); COMMIT;"));}
const before=await req('GET','/api/stock?limit=50');
assert.deepEqual(low('A'),[{product:'P',available:3,minimum:5,maximum:20,supplier:'S1',eligible:true},{product:'R',available:0,minimum:2,maximum:15,supplier:'S2',eligible:true},{product:'X',available:1,minimum:2,maximum:10,supplier:'S3',eligible:false}]);
assert.deepEqual(low('B').map(x=>[x.product,x.eligible]),[['Y',true]]);assert.equal(low('ABSENT'),null);
const row=(product,units)=>({product,units});
assert.deepEqual(group('A',[row('R',7),row('Q',2),row('P',4)]),{status:'ready',groups:[{supplier:'S1',lines:[row('P',4),row('Q',2)]},{supplier:'S2',lines:[row('R',7)]}]});
assert.deepEqual(group('B',[row('Y',9)]),{status:'ready',groups:[{supplier:'S3',lines:[row('Y',9)]}]});
for(const invalid of [[],[row('P',0)],[row('P',101)],[row('P',1.5)],[row('P','2')],[row('P',1),row('P',2)],[row('P',1),row('X',1)],[row('Y',1)],[row('ABSENT',1)],[{...row('P',1),supplier:'S3'}],[null],[[]],{product:'P',units:1},Array.from({length:21},(_,i)=>row('P'+i,1))])assert.deepEqual(group('A',invalid),{status:'invalid-selection'});
assert.deepEqual(group('ABSENT',[row('P',1)]),{status:'unknown-store'});
assert.deepEqual(await req('GET','/api/stock?limit=50'),before);
console.log('COCOME_REPLENISHMENT_PLAN_SQL_PASS (per-product minimum, supplier enrollment, all-or-nothing selection, no orders written)');

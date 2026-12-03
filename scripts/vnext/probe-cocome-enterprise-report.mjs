import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {planGroupedStock} from '../../experiments/cocome-enterprise-report/plan.mjs';
const [root,project,envFile]=process.argv.slice(2);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const binding={enterprise:'Enterprise',store:'Store',stock:'StockEntry',enterpriseRef:'enterpriseCode',storeRef:'storeCode',group:'productCode',quantity:'quantity'};
const plan=planGroupedStock(ir,binding);
assert.deepEqual(plan.requiredRead,['enterprises.read','stores.read','stock.read']);
for(const mutate of [
 x=>x.entities.find(e=>e.name==='Store').fields.find(f=>f.name==='enterpriseCode').reference.target='StockEntry',
 x=>x.entities.find(e=>e.name==='StockEntry').uniqueTogether=undefined,
 x=>x.entities.find(e=>e.name==='StockEntry').fields.find(f=>f.name==='quantity').readCapability='private',
 x=>x.entities.find(e=>e.name==='Store').fields.find(f=>f.name==='enterpriseCode').nullable=true,
 x=>x.operations.find(o=>o.name==='getStore').capability='public'
]){const copy=structuredClone(ir);mutate(copy);assert.throws(()=>planGroupedStock(copy,binding),/UNSAFE_GROUPED_STOCK_REPORT/);}
assert.throws(()=>planGroupedStock(ir,{...binding,group:'product;DROP TABLE'}),/UNSAFE_GROUPED_STOCK_REPORT/);
async function create(path,body,status=201){
 const r=await fetch(new URL(path,base),{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 assert.equal(r.status,status,(await r.text()).slice(0,300));
}
for(const code of ['E1','E2','EMPTY'])await create('/api/enterprises',{code,name:code});
for(const [code,enterpriseCode] of [['A','E1'],['B','E1'],['C','E2']])await create('/api/stores',{code,name:code,enterpriseCode});
const stock=(entryCode,storeCode,productCode,quantity)=>create('/api/stock',{entryCode,storeCode,productCode,description:productCode,quantity,priceMinor:125});
await stock('A-P','A','P',10);await stock('B-P','B','P',15);await stock('C-P','C','P',999);
await stock('A-Z','A','Z',0);await stock('C-OTHER','C','OTHER',99);
function sql(input){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function report(code,limit=50,offset=0){
 assert.match(code,/^[A-Z0-9]+$/);assert.ok(Number.isInteger(limit)&&limit>=1&&limit<=50&&Number.isInteger(offset)&&offset>=0);
 const out=sql("BEGIN READ ONLY; PREPARE report(text,integer,integer) AS "+plan.sql+" EXECUTE report('"+code+"',"+limit+","+offset+"); COMMIT;");
 return out?JSON.parse(out):null;
}
assert.deepEqual(report('E1'),{items:[{product:'P',units:'25'},{product:'Z',units:'0'}],total:'2',limit:50,offset:0});
assert.deepEqual(report('E2').items,[{product:'OTHER',units:'99'},{product:'P',units:'999'}]);
assert.deepEqual(report('EMPTY').items,[]);assert.equal(report('ABSENT'),null);
// More than a single page of groups, and one product distributed across enough
// stores to exceed int32. SQL only seeds synthetic fixtures into the generated schema.
sql("INSERT INTO public.stock_entry(entry_code,store_code,product_code,description,quantity,price_minor) SELECT 'X-'||i,'A','X-'||lpad(i::text,3,'0'),'Synthetic',i,125 FROM generate_series(1,55) i; INSERT INTO public.store(code,name,enterprise_code) SELECT 'BIG-'||i,'Synthetic','E1' FROM generate_series(1,2150) i; INSERT INTO public.stock_entry(entry_code,store_code,product_code,description,quantity,price_minor) SELECT 'BIG-'||i,'BIG-'||i,'BIG','Synthetic',1000000,125 FROM generate_series(1,2150) i;");
const first=report('E1'),second=report('E1',50,50);
assert.equal(first.total,'58');assert.equal(first.items.length,50);assert.equal(second.items.length,8);
assert.deepEqual(first.items.find(r=>r.product==='BIG'),{product:'BIG',units:'2150000000'});
const groups=[...first.items,...second.items];assert.equal(new Set(groups.map(r=>r.product)).size,58);
assert.deepEqual(report('E1',50,58).items,[]);assert.equal(report('E2').total,'2');
console.log('COCOME_ENTERPRISE_REPORT_CANDIDATE_SQL_PASS (two enterprises, exact sum before pagination; no generated report endpoint)');

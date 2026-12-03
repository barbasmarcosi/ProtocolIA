import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,limited=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&limited&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,status=200,credential=auth){
 const r=await fetch(new URL(path,base),{method,headers:{...(credential?{authorization:credential}:{}),'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const t=await r.text();assert.equal(r.status,status,t.slice(0,300));return r.ok&&t?JSON.parse(t):null;
}
const post=(path,body)=>req('POST',path,body,201);
for(const code of ['E1','E2','EMPTY'])await post('/api/enterprises',{code,name:code});
for(const [code,enterpriseCode] of [['A','E1'],['B','E1'],['C','E2']])await post('/api/stores',{code,name:code,enterpriseCode});
for(const [entryCode,storeCode,productCode,quantity] of [['A-P','A','P',10],['B-P','B','P',15],['C-P','C','P',999],['A-Z','A','Z',0]])
 await post('/api/stock',{entryCode,storeCode,productCode,description:productCode,quantity,priceMinor:125});
const path='/api/enterprises/E1/stock-report',get=(suffix='',status=200,credential=auth)=>req('GET',path+suffix,undefined,status,credential);
const expected={items:[{product:'P',units:'25'},{product:'Z',units:'0'}],total:'2',limit:25,offset:0};
assert.deepEqual(await get(),expected);assert.deepEqual(await get('',200,reader),expected);
await get('',403,limited);await get('',401,'');
for(const suffix of ['?limit=0','?limit=51','?offset=-1','?offset=1000001','?limit=1.5','?unknown=true'])await get(suffix,400);
assert.deepEqual(await req('GET','/api/enterprises/E2/stock-report'),{items:[{product:'P',units:'999'}],total:'1',limit:25,offset:0});
assert.deepEqual(await req('GET','/api/enterprises/EMPTY/stock-report'),{items:[],total:'0',limit:25,offset:0});
await req('GET','/api/enterprises/ABSENT/stock-report',undefined,404);
const sql="INSERT INTO public.stock_entry(entry_code,store_code,product_code,description,quantity,price_minor) SELECT 'X-'||i,'A','X-'||lpad(i::text,3,'0'),'Synthetic',i,125 FROM generate_series(1,55) i; INSERT INTO public.store(code,name,enterprise_code) SELECT 'BIG-'||i,'Synthetic','E1' FROM generate_series(1,2150) i; INSERT INTO public.stock_entry(entry_code,store_code,product_code,description,quantity,price_minor) SELECT 'BIG-'||i,'BIG-'||i,'BIG','Synthetic',1000000,125 FROM generate_series(1,2150) i;";
const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:sql,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);
const a=await get('?limit=50'),b=await get('?limit=50&offset=50');assert.equal(a.total,'58');assert.equal(a.items.length,50);assert.equal(b.items.length,8);assert.equal(new Set([...a.items,...b.items].map(x=>x.product)).size,58);assert.deepEqual(a.items.find(x=>x.product==='BIG'),{product:'BIG',units:'2150000000'});
assert.equal((await get('?offset=58')).items.length,0);
console.log('COCOME_ENTERPRISE_REPORT_GENERATED_HTTP_PASS (exact grouped stock, capabilities, local scope)');

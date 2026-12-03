import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
const [root,project,envFile]=process.argv.slice(2);
assert.ok(base&&new URL(base).hostname==='127.0.0.1'&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile);
const path='/api/schedule-preview';
async function req(body,status,credential=auth,suffix=''){
 const r=await fetch(new URL(path+suffix,base),{method:'POST',headers:{'content-type':'application/json',...(credential?{authorization:credential}:{})},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const text=await r.text();assert.equal(r.status,status,JSON.stringify(body)+' '+r.status+' '+text.slice(0,250));
 if(status===200){assert.ok(r.headers.get('cache-control')?.includes('no-store'));return JSON.parse(text);}
}
function db(){
 const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:"SELECT jsonb_build_object('branch',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM branch ORDER BY code) t),'customer',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM synthetic_customer ORDER BY code) t),'draft',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM loan_policy_draft ORDER BY code) t))::text;\n",encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
}
const before=db();
const py=spawnSync('python',['-c',[
'import json,sys,random',
'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
'from credit_oracle import Terms,schedule,PRIORITIES',
'r=random.Random(7020311)',
'cases=[(10001,3,30,100,50,100),(1,60,90,1000,0,0),(1000000000000,60,90,1000,100000000,94600),(5,1,1,1000,0,0),(4,1,1,1000,0,0),(1000000000000,1,1,1000,100000000,99999)]',
'for _ in range(500):',
' n=r.randint(1,60); period=r.randint(1,90)',
' cases.append((r.randint(1,10**12),n,period,r.randint(0,1000),r.randint(0,10**8),r.randint(0,100000-n*period)))',
'print(json.dumps([{"body":dict(zip(["principal","count","period","rate","fee","day"],map(str,c))),"items":[{k:str(v) for k,v in x.items()} for x in schedule(Terms(*c[:5],PRIORITIES[0],c[5]))]} for c in cases]))'
].join('\n')],{encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});
assert.equal(py.status,0,py.stderr);const cases=JSON.parse(py.stdout),timings=[];
let rows=0;
for(let i=0;i<cases.length;i+=20)await Promise.all(cases.slice(i,i+20).map(async c=>{
 const start=performance.now();const result=await req(c.body,200);timings.push(performance.now()-start);
 assert.deepEqual(result,{items:c.items},JSON.stringify(c.body));rows+=result.items.length;
}));
const golden=cases[0].body;
assert.deepEqual(await req(golden,200,reader),{items:cases[0].items});
await req(golden,403,scoped);await req(golden,401,'');
const invalid=[
 {...golden,principal:'01'}, {...golden,principal:'-0'}, {...golden,principal:'1\n'},
 {...golden,principal:10001}, {...golden,count:'0'}, {...golden,count:'61'},
 {...golden,rate:'1001'}, {...golden,fee:'-1'}, {...golden,principal:'1000000000001'},
 {...golden,day:'99911'}, {...golden,day:'100001'}, {...golden,principal:'1; DROP TABLE branch'},
 {...golden,principal:'1'.repeat(33)}, {...golden,principal:true}, {...golden,principal:null},
 {...golden,forged:'1'}, Object.fromEntries(Object.entries(golden).filter(([k])=>k!=='fee'))
];
for(const c of invalid)await req(c,400);
await req(golden,400,auth,'?unknown=1');
assert.deepEqual(db(),before);
const latency=[...timings].sort((a,b)=>a-b),q=p=>Math.round(latency[Math.ceil(p*latency.length)-1]);
console.log('EXACT_TABLE_HTTP_DIFFERENTIAL_PASS '+JSON.stringify({cases:cases.length,rows,invalidInputs:invalid.length+1,concurrency:20,latencyMs:{p50:q(.5),p95:q(.95),p99:q(.99)},seed:7020311,scope:'local preview; no financial writes, not C13 load gate'}));

const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>errors.push(e.message));
  const [u,pw]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('heading',{name:/Registros/}).waitFor();
  return p;
 }
 const p=await login(reader);
 await p.getByRole('button',{name:'Borradores de políticas',exact:true}).click();
 const t=n=>p.getByTestId(n);
 await t('exact-table-panel').waitFor();
 for(const [key,value] of Object.entries(golden))await t('exact-input-'+key).fill(value);
 await t('exact-calculate').click();await t('exact-result').waitFor();
 for(let i=0;i<cases[0].items.length;i++)for(const [key,value] of Object.entries(cases[0].items[i]))
  assert.equal(await t('exact-row-'+i+'-'+key).innerText(),value);
 await t('exact-input-day').fill('99911');assert.equal(await t('exact-result').count(),0);
 await t('exact-calculate').click();await t('exact-error').waitFor();
 assert.equal(await t('exact-result').count(),0);
 await t('exact-input-day').fill('100');await t('exact-calculate').click();await t('exact-result').waitFor();
 assert.equal(await t('exact-row-0-principal').innerText(),'3334');
 const denied=await login(scoped);assert.equal(await denied.getByTestId('exact-table-panel').count(),0);
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
assert.deepEqual(db(),before);
console.log('EXACT_TABLE_BROWSER_PASS (mobile reader preview, exact cells, date guard rejection, recovery, restricted capability, database unchanged)');

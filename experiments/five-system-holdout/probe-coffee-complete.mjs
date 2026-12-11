import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);
const out=resolve(outArg),reports=resolve(reportArg),root='examples/vnext/coffee-holdout-full-attempt';
mkdirSync(reports,{recursive:true});
const manifest=JSON.parse(readFileSync('experiments/five-system-holdout/coffee-acceptance.json','utf8'));
assert.equal(new Set(manifest.criteria.map(x=>x.id)).size,30);
const rows=manifest.criteria.map(x=>({...x,status:'NOT_RUN'}));
const report={system:'coffee',scope:manifest.scope,criteria:rows,source:'independent source-derived',fullSystem:'NOT_APPROVED'};
const save=()=>writeFileSync(join(reports,'coffee-complete.json'),JSON.stringify(report,null,2)+'\n');
function record(id,fn){const c=rows.find(x=>x.id===id);assert.ok(c&&c.status==='NOT_RUN');return Promise.resolve().then(fn).then(()=>{c.status='PASS';},e=>{c.status='FAIL';c.reason=String(e.message).slice(0,300);}).finally(save);}
function exec(cmd,args,opts={}){const r=spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});if(r.error)throw r.error;return r;}
const build=exec('npm',['run','app:build','--',root,'--target','nestjs','--out',out,'--passport']);
const log=build.stdout+build.stderr;writeFileSync(join(reports,'coffee-complete-build.log'),log);
report.build={exit:build.status,diagnostics:log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsafe|unsupported/i.test(x)).slice(-40)};
if(build.status!==0){
 for(const c of rows){c.status='BLOCKED_BUILD';c.reason='Full candidate did not generate; no acceptance executed';}
 save();console.log('COFFEE_COMPLETE_GATE '+JSON.stringify({build:report.build,criteria:rows.length,passed:0,blocked:rows.length,fullSystem:report.fullSystem}));process.exit(0);
}
assert.equal(JSON.parse(readFileSync(join(out,'protocolia-contract-ir.json'),'utf8')).namespace,'CoffeeFullAttempt');
const project='pia_coffee_full_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-coffee-full-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'coffee_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'coffee_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const envFile=join(scratch,'env');
function docker(...args){const r=exec('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:out,env:{...process.env,...env},timeout:600000});assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();}
let started=false;
try{
 env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT,auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 let healthy=false;for(let i=0;i<120;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy);
 async function req(method,path,body){const r=await fetch(base+path,{method,headers:{authorization:auth,...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const txt=await r.text();let data;try{data=JSON.parse(txt);}catch{data=txt;}return {status:r.status,body:data};}
 const post=(p,x)=>req('POST',p,x),get=p=>req('GET',p),put=(p,x)=>req('PUT',p,x);
 const successful=r=>assert.ok(r.status>=200&&r.status<300,'expected success, got '+r.status);
 const rejected=r=>assert.ok(r.status>=400&&r.status<500,'expected business rejection, got '+r.status);
 async function list(path){const r=await get(path+'?limit=50&offset=0');successful(r);assert.ok(Array.isArray(r.body.items));return r.body.items;}
 async function snapshot(){return {ingredients:(await list('/api/ingredients')).sort((a,b)=>a.name.localeCompare(b.name)),recipes:(await list('/api/recipes')).sort((a,b)=>a.code.localeCompare(b.code)),lines:(await list('/api/recipe-ingredients')).sort((a,b)=>a.lineCode.localeCompare(b.lineCode))};}
 const ingredient=(name,units)=>({name,units});
 const line=(code,ingredient,units)=>({lineCode:code+'-'+ingredient,ingredient,units});
 const recipe=(code,price=5,lines=[line(code,'coffee',2),line(code,'milk',1)])=>({code,price,lines});
 async function unchanged(fn){const before=await snapshot();rejected(await fn());assert.deepEqual(await snapshot(),before);}
 const create=x=>post('/api/recipes',x),edit=(code,price,lines)=>put('/api/recipes/'+code,{price,lines}),remove=codes=>post('/api/recipes/delete',{codes});
 const stock=async()=>Object.fromEntries((await list('/api/ingredients')).map(x=>[x.name,x.units]));
 const buy=payment=>post('/api/beverage-orders',{recipe:'r1',payment});
 const assertRecipe=async(code,price,parts)=>{const r=await get('/api/recipes/'+code);successful(r);assert.equal(r.body.price,price);const actual=Object.fromEntries((await list('/api/recipe-ingredients')).filter(x=>x.recipeCode===code).map(x=>[x.ingredient,x.units]));assert.deepEqual(actual,parts);};
 await record('UC7.add',async()=>{successful(await post('/api/ingredients',ingredient('coffee',20)));successful(await post('/api/ingredients',ingredient('milk',20)));successful(await post('/api/ingredients',ingredient('sugar',20)));assert.deepEqual(await stock(),{coffee:20,milk:20,sugar:20});});
 await record('UC7.duplicate',()=>unchanged(()=>post('/api/ingredients',ingredient('coffee',999))));
 await record('UC7.invalid',async()=>{for(const v of [0,-1,1.5,'bad'])await unchanged(()=>post('/api/ingredients',ingredient('invalid',v)));});
 await record('UC2.create',async()=>{successful(await create(recipe('r1')));await assertRecipe('r1',5,{coffee:2,milk:1});});
 await record('UC2.duplicate',()=>unchanged(()=>create(recipe('r1',6))));
 await record('UC2.price',async()=>{for(const v of [0,-1,1.5,'bad'])await unchanged(()=>create(recipe('bad',v)));});
 await record('UC2.units',async()=>{for(const v of [0,-1,1.5,'bad'])await unchanged(()=>create(recipe('bad',5,[line('bad','coffee',v)])));});
 await record('UC2.empty',()=>unchanged(()=>create(recipe('bad',5,[]))));
 await record('UC2.limit',async()=>{successful(await create(recipe('r2')));successful(await create(recipe('r3')));await unchanged(()=>create(recipe('r4')));assert.equal((await list('/api/recipes')).length,3);});
 await record('UC4.edit',async()=>{successful(await edit('r1',7,[line('r1','coffee',3),line('r1','sugar',2)]));await assertRecipe('r1',7,{coffee:3,sugar:2});});
 await record('UC4.invalidPrice',async()=>{for(const v of [0,-1,1.5,'bad'])await unchanged(()=>edit('r1',v,[line('r1','coffee',3)]));});
 await record('UC4.invalidUnits',async()=>{for(const v of [0,-1,1.5,'bad'])await unchanged(()=>edit('r1',7,[line('r1','coffee',v)]));});
 await record('UC4.empty',()=>unchanged(()=>edit('r1',7,[])));
 await record('UC3.multi',async()=>{successful(await remove(['r2','r3']));assert.deepEqual((await list('/api/recipes')).map(x=>x.code),['r1']);assert.equal((await list('/api/recipe-ingredients')).filter(x=>['r2','r3'].includes(x.recipeCode)).length,0);});
 await record('UC3.stale',()=>unchanged(()=>remove(['r2'])));
 await record('UC4.stale',()=>unchanged(()=>edit('r2',7,[line('r2','coffee',1)])));
 await record('UC5.add',async()=>{const before=await stock();successful(await post('/api/inventory',{additions:[{ingredient:'coffee',units:5},{ingredient:'sugar',units:7}]}));assert.deepEqual(await stock(),{...before,coffee:before.coffee+5,sugar:before.sugar+7});});
 await record('UC5.atomic',async()=>{for(const v of [0,-1,1.5,'bad'])await unchanged(()=>post('/api/inventory',{additions:[{ingredient:'coffee',units:2},{ingredient:'sugar',units:v}]}));});
 async function success(payment,change){const before=await stock(),r=await buy(payment);successful(r);assert.equal(r.body.change,change);assert.deepEqual(await stock(),{...before,coffee:before.coffee-3,sugar:before.sugar-2});}
 await record('UC6.success',()=>success(10,3));
 await record('UC6.exact',()=>success(7,0));
 async function refund(payment){const before=await snapshot(),r=await buy(payment);rejected(r);assert.deepEqual(await snapshot(),before);assert.equal(r.body.refund,payment);}
 await record('UC6.payment',()=>refund(6));
 await record('UC6.invalid',async()=>{await refund(7.5);await unchanged(()=>buy('bad'));});
 await record('UC6.stock',async()=>{let n=0;while((await stock()).coffee>=3&&(await stock()).sugar>=2){assert.ok(++n<30);await success(7,0);}await refund(7);});
 // Browser criteria intentionally remain NOT_RUN until a source-faithful UI probe exists.
 report.fullSystem=rows.every(x=>x.status==='PASS')?'APPROVED':'NOT_APPROVED';
}finally{
 save();console.log('COFFEE_COMPLETE_GATE '+JSON.stringify({criteria:rows.length,passed:rows.filter(x=>x.status==='PASS').length,failed:rows.filter(x=>x.status==='FAIL').length,notRun:rows.filter(x=>x.status==='NOT_RUN').length,fullSystem:report.fullSystem}));
 if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});
}

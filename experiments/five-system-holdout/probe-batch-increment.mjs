import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_batch_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-batch-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/CREATE FUNCTION public\.pia_batch_increment_0/);
const envFile=join(scratch,'env'),manager='catalog_manager',reader='catalog_reader',scoped='catalog_partial';
const pw=randomBytes(18).toString('hex'),rp=randomBytes(18).toString('hex'),sp=randomBytes(18).toString('hex');
const basic=(u,p)=>'Basic '+Buffer.from(u+':'+p).toString('base64');
function docker(...args){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:generated,encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});assert.equal(r.status,0,'Docker '+args[0]+' failed: '+String(r.stderr).slice(-800));return r.stdout.trim();}
let started=false;
try{
 const port=await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
 writeFileSync(envFile,[
 'PROTOCOLIA_DB_PASSWORD='+randomBytes(18).toString('hex'),'PROTOCOLIA_ALLOW_DEMO_AUTH=true','PROTOCOLIA_MANAGER_USERNAME='+manager,'PROTOCOLIA_MANAGER_PASSWORD='+pw,
 'PROTOCOLIA_READER_USERNAME='+reader,'PROTOCOLIA_READER_PASSWORD='+rp,'PROTOCOLIA_SCOPED_USERNAME='+scoped,'PROTOCOLIA_SCOPED_PASSWORD='+sp,
 'PROTOCOLIA_SCOPED_CAPABILITIES=recipes.write,recipes.read','PROTOCOLIA_HOST_PORT='+port].join('\n')+'\n',{mode:0o600});
 docker('config','--quiet');started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+port;let ready=false;
 for(let i=0;i<150;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}if(!ready){console.error('Cardinality startup diagnostics:',docker('ps','-a'),docker('logs','--no-color','--tail=80','app','db'));}assert.ok(ready);
 async function req(method,path,body,who='manager'){const auth=who==='manager'?basic(manager,pw):who==='reader'?basic(reader,rp):who==='scoped'?basic(scoped,sp):null;
  const r=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);


 const sql=statement=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc',statement);
 const stock=()=>sql("SELECT string_agg(name||':'||units,',' ORDER BY name) FROM ingredient");
 const row=(ingredient,units)=>({ingredient,units});
 const add=(additions,who)=>post('/api/inventory',{additions},who);
 for(const [name,units] of [['coffee',20],['milk',20],['sugar',2147483646]])assert.equal((await post('/api/ingredients',{name,units})).status,201);
 assert.equal(stock(),'coffee:20,milk:20,sugar:2147483646');
 const ok=await add([row('milk',7),row('coffee',5)]);assert.equal(ok.status,200);assert.deepEqual(ok.body,{updated:2});
 const initial=stock();assert.equal(initial,'coffee:25,milk:27,sugar:2147483646');
 for(const value of [0,-1,1.5,'bad',null]){assert.equal((await add([row('coffee',2),row('milk',value)])).status,400);assert.equal(stock(),initial);}
 for(const rows of [[],[row('coffee',1),row('coffee',2)],Array.from({length:21},(_,i)=>row('i'+i,1)),[{ingredient:'coffee',units:1,extra:1}]]){assert.equal((await add(rows)).status,400);assert.equal(stock(),initial);}
 for(const rows of [[row('coffee',1),row('zz-missing',1)],[row('coffee',1),row('sugar',2)]]){assert.equal((await add(rows)).status,409);assert.equal(stock(),initial);}
 assert.equal((await add([row('coffee',1)],'reader')).status,403);
 assert.equal((await add([row('coffee',1)],'scoped')).status,403);
 assert.equal((await add([row('coffee',1)],null)).status,401);
 assert.equal(stock(),initial);
 const race=await Promise.all(Array.from({length:8},(_,i)=>add(i%2?[row('sugar',1),row('coffee',1)]:[row('coffee',1),row('sugar',1)])));
 assert.deepEqual(race.map(x=>x.status).sort(),[200,409,409,409,409,409,409,409]);
 assert.equal(stock(),'coffee:26,milk:27,sugar:2147483647');
 const parallel=await Promise.all(Array.from({length:12},(_,i)=>add(i%2?[row('milk',1),row('coffee',1)]:[row('coffee',1),row('milk',1)])));
 assert.ok(parallel.every(x=>x.status===200));assert.equal(stock(),'coffee:38,milk:39,sugar:2147483647');
 const direct=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-c',"SELECT public.pia_batch_increment_0('{\"additions\":[{\"ingredient\":\"coffee\",\"units\":1},{\"ingredient\":\"sugar\",\"units\":1}]}'::jsonb)"],{cwd:generated,encoding:'utf8',timeout:30000});
 assert.notEqual(direct.status,0);assert.match(direct.stderr,/Batch conflicts/);assert.equal(stock(),'coffee:38,milk:39,sugar:2147483647');
 // Existing nested creation and cardinality remain composed in the same graph.
 const recipe=code=>post('/api/recipes',{code,price:7,lines:[{lineCode:code+'-1',ingredient:'coffee',units:2}]});
 for(const code of ['r1','r2','r3'])assert.equal((await recipe(code)).status,201);
 assert.equal((await recipe('r4')).status,409);
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/ingredients/coffee')).body?.units===38){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);assert.equal(stock(),'coffee:38,milk:39,sugar:2147483647');
 console.log('BATCH_INCREMENT_PASS '+JSON.stringify({target,multiRow:true,rollback:true,overflowRaceWinners:1,reversedOrderConcurrent:12,authorization:true,cardinalityComposition:true,restart:true,fullCoffeeApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

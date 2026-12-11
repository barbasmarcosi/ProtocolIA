import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {planRelatedDecrement} from '../../packages/adapters/related-collection-candidate.mjs';
import {batchIncrementPlans} from '../../packages/adapters/batch-increment.mjs';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target,baselinePath]=process.argv.slice(2);
assert.ok(generatedArg&&baselinePath&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_related_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-related-'));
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



 const ir=JSON.parse(readFileSync(join(generated,'protocolia-contract-ir.json'),'utf8'));
 const {batchIncrementPlans:original}=await import(baselinePath);
 assert.deepEqual([...batchIncrementPlans(ir)],[...original(ir)],'Existing emitted increment SQL must be identical');
 const plan=planRelatedDecrement(ir,{parent:'Recipe',batchOperation:'addInventory',targetRef:'ingredient',amountField:'units'});
 const args=statement=>['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-Atqc',statement];
 const psql=statement=>spawnSync('docker',args(statement),{cwd:generated,encoding:'utf8',timeout:30000});
 const sql=statement=>{const r=psql(statement);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
 const asyncSql=statement=>new Promise((resolve,reject)=>{const child=spawn('docker',args(statement),{cwd:generated});let stdout='',stderr='';child.stdout.on('data',x=>stdout+=x);child.stderr.on('data',x=>stderr+=x);child.on('error',reject);child.on('close',status=>resolve({status,stdout,stderr}));});
 const stock=()=>sql("SELECT string_agg(name||':'||units,',' ORDER BY name) FROM ingredient");
 const consume=code=>"SELECT public."+plan.functionName+"('"+code+"')";
 assert.ok(!schema.includes(plan.functionName),'Candidate is not a generated API capability');
 sql(plan.sql);
 for(const [name,units] of [['coffee',20],['milk',20],['sugar',1],['water',20]])assert.equal((await post('/api/ingredients',{name,units})).status,201);
 const recipe=(code,items)=>post('/api/recipes',{code,price:7,lines:items.map(([ingredient,units],i)=>({lineCode:code+'-'+i,ingredient,units}))});
 assert.equal((await recipe('r1',[['coffee',2],['milk',1]])).status,201);
 assert.equal((await recipe('r2',[['coffee',1],['sugar',3]])).status,201);
 sql("INSERT INTO recipe(code,price) VALUES ('r3',7)");
 assert.equal(sql(consume('r1')),'2');assert.equal(stock(),'coffee:18,milk:19,sugar:1,water:20');
 for(const code of ['r2','r3','missing']){const before=stock(),bad=psql(consume(code));assert.notEqual(bad.status,0);assert.match(bad.stderr,/conflicts|unavailable/);assert.equal(stock(),before);}
 // Parent FOR UPDATE is held until commit, blocking a new detail's FK key-share check.
 const pending=asyncSql("SET application_name='pia_related_lock_probe'; BEGIN; "+consume('r1')+"; SELECT pg_sleep(5); COMMIT;");
 let locked=false;for(let i=0;i<40;i++){if(sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='pia_related_lock_probe' AND wait_event='PgSleep'")==='1'){locked=true;break;}await new Promise(r=>setTimeout(r,100));}
 assert.ok(locked,'Consumption transaction must be live');
 const insert="INSERT INTO recipe_ingredient(line_code,recipe_code,ingredient,units) VALUES ('r1-water','r1','water',1)";
 const blocked=psql("SET lock_timeout='200ms'; "+insert);assert.notEqual(blocked.status,0);assert.match(blocked.stderr,/lock timeout/);
 assert.equal((await pending).status,0);
 sql(insert);
 assert.equal(sql(consume('r1')),'3');assert.equal(stock(),'coffee:14,milk:17,sugar:1,water:19');
 // Seven units of capacity for the recipe remain; all losers must leave every row unchanged.
 const race=await Promise.all(Array.from({length:12},()=>asyncSql(consume('r1'))));
 assert.equal(race.filter(x=>x.status===0).length,7);
 assert.ok(race.filter(x=>x.status!==0).every(x=>/Batch conflicts/.test(x.stderr)));
 assert.equal(stock(),'coffee:0,milk:10,sugar:1,water:12');
 // Independent direct detail appends can exceed the createDetails request limit.
 // The selector must reject rather than silently truncate the collection.
 sql("INSERT INTO ingredient(name,units) SELECT 'extra'||i,1 FROM generate_series(1,21) i");
 sql("INSERT INTO recipe_ingredient(line_code,recipe_code,ingredient,units) SELECT 'r3-'||i,'r3','extra'||i,1 FROM generate_series(1,21) i");
 const before=stock(),oversized=psql(consume('r3'));assert.notEqual(oversized.status,0);assert.match(oversized.stderr,/unbounded/);assert.equal(stock(),before);
 docker('restart','app');let persisted=false;for(let i=0;i<90;i++){try{if((await get('/api/ingredients/coffee')).body?.units===0){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);assert.equal(stock(),before);
 console.log('RELATED_COLLECTION_NATIVE_PASS '+JSON.stringify({target,canonicalSource:true,rollback:true,sourceInsertBlocked:true,concurrentWinners:7,oversizedRejected:true,unchangedIncrementSql:true,restart:true,httpCandidate:false,fullCoffeeApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

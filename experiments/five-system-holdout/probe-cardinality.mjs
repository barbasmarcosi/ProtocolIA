import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target,mode]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target)&&['coffee','warehouse'].includes(mode));
const generated=resolve(generatedArg),project='pia_capacity_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-capacity-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/CREATE TABLE public\.pia_cardinality_0/);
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
 'PROTOCOLIA_SCOPED_CAPABILITIES='+(mode==='coffee'?'recipes.write,recipes.read':'appointments.write,appointments.read'),'PROTOCOLIA_HOST_PORT='+port].join('\n')+'\n',{mode:0o600});
 docker('config','--quiet');started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+port;let ready=false;
 for(let i=0;i<150;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}if(!ready){console.error('Cardinality startup diagnostics:',docker('ps','-a'),docker('logs','--no-color','--tail=80','app','db'));}assert.ok(ready);
 async function req(method,path,body,who='manager'){const auth=who==='manager'?basic(manager,pw):who==='reader'?basic(reader,rp):who==='scoped'?basic(scoped,sp):null;
  const r=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);

 const sql=statement=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc',statement);
 const direct=statement=>spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-c',statement],{cwd:generated,encoding:'utf8',timeout:30000});
 let persistedPath,verify;
 if(mode==='coffee'){
  const add=(code,ingredient='coffee',who)=>post('/api/recipes',{code,price:7,lines:[{lineCode:code+'-1',ingredient,units:2},{lineCode:code+'-2',ingredient:'milk',units:3}]},who);
  const count=()=>sql("SELECT (SELECT count(*) FROM recipe)||':'||(SELECT count(*) FROM recipe_ingredient)||':'||COALESCE((SELECT used::text FROM pia_cardinality_0 WHERE scope_key=''),'0')");
  assert.equal((await post('/api/ingredients',{name:'coffee',units:20})).status,201);
  assert.equal((await post('/api/ingredients',{name:'milk',units:20})).status,201);
  assert.equal((await add('first')).status,201);assert.equal(count(),'1:2:1');
  assert.equal((await add('rollback','absent')).status,400);
  assert.ok([400,409].includes((await add('duplicate-lines','milk')).status));assert.equal(count(),'1:2:1');
  assert.equal((await add('second')).status,201);
  assert.equal((await add('third')).status,201);
  assert.equal((await add('fourth')).status,409);assert.equal(count(),'3:6:3');
  assert.equal((await add('reader','coffee','reader')).status,403);
  assert.equal((await add('anon','coffee',null)).status,401);
  assert.notEqual(direct("INSERT INTO recipe(code,price) VALUES ('bypass',7)").status,0);
  assert.notEqual(direct("TRUNCATE recipe CASCADE").status,0);
  assert.equal(count(),'3:6:3');
  assert.equal(direct("BEGIN; DELETE FROM recipe_ingredient WHERE recipe_code='third'; DELETE FROM recipe WHERE code='third'; COMMIT;").status,0);
  assert.equal(count(),'2:4:2');
  const race=await Promise.all(Array.from({length:8},(_,i)=>add('race-'+i)));
  assert.deepEqual(race.map(r=>r.status).sort(),[201,409,409,409,409,409,409,409]);
  assert.equal(count(),'3:6:3');
  persistedPath='/api/recipes/first';verify=()=>assert.equal(count(),'3:6:3');
 }else{
  const add=(code,warehouseCode='w1')=>post('/api/appointments',{code,warehouseCode,title:code,meetingDays:'m',startMinute:100,endExclusive:120});
  const count=()=>sql("SELECT (SELECT count(*) FROM appointment)||':'||(SELECT COALESCE(sum(used),0) FROM pia_cardinality_0)");
  for(const code of ['w1','w2'])assert.equal((await post('/api/warehouses',{code,title:code})).status,201);
  assert.equal((await add('missing','absent')).status,400);assert.equal(count(),'0:0');
  assert.equal((await add('first')).status,201);assert.equal((await add('second')).status,201);
  assert.equal((await add('third')).status,409);
  assert.equal((await add('other','w2')).status,201);assert.equal(count(),'3:3');
  assert.equal((await req('DELETE','/api/appointments/second')).status,204);
  assert.notEqual(direct("INSERT INTO appointment(code,warehouse_code,title,meeting_days,start_minute,end_exclusive) VALUES ('x','w1','x','m',100,120),('y','w1','y','m',100,120)").status,0);
  assert.equal(count(),'2:2');
  assert.notEqual(direct("UPDATE appointment SET warehouse_code='w2' WHERE code='first'").status,0);
  const race=await Promise.all(Array.from({length:8},(_,i)=>add('race-'+i)));
  assert.deepEqual(race.map(r=>r.status).sort(),[201,409,409,409,409,409,409,409]);
  assert.equal((await add('other2','w2')).status,201);
  assert.equal((await add('other3','w2')).status,409);assert.equal(count(),'4:4');
  persistedPath='/api/appointments/first';verify=()=>assert.equal(count(),'4:4');
 }
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get(persistedPath)).status===200){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);verify();
 console.log('CARDINALITY_PASS '+JSON.stringify({target,mode,limit:true,rollback:true,concurrentWinners:1,databaseSourceProtected:true,restart:true,fullCoffeeApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

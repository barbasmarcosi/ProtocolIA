import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_effect_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-effect-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/CREATE FUNCTION public\.pia_related_decrement_0/);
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
 'PROTOCOLIA_SCOPED_CAPABILITIES=ingredients.write,ingredients.read,recipes.read','PROTOCOLIA_HOST_PORT='+port].join('\n')+'\n',{mode:0o600});
 docker('config','--quiet');started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+port;let ready=false;
 for(let i=0;i<150;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}if(!ready){console.error('Cardinality startup diagnostics:',docker('ps','-a'),docker('logs','--no-color','--tail=80','app','db'));}assert.ok(ready);
 async function req(method,path,body,who='manager'){const auth=who==='manager'?basic(manager,pw):who==='reader'?basic(reader,rp):who==='scoped'?basic(scoped,sp):null;
  const r=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);




 const sql=statement=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc',statement);
 const stock=()=>sql("SELECT string_agg(name||':'||units,',' ORDER BY name) FROM ingredient");
 const consume=(recipe,who)=>post('/api/consume',{recipe},who);
 const recipe=(code,items)=>post('/api/recipes',{code,price:7,lines:items.map(([ingredient,units],i)=>({lineCode:code+'-'+i,ingredient,units}))});
 for(const [name,units] of [['coffee',20],['milk',20],['sugar',1]])assert.equal((await post('/api/ingredients',{name,units})).status,201);
 assert.equal((await recipe('r1',[['coffee',2],['milk',1]])).status,201);
 assert.equal((await recipe('r2',[['coffee',1],['sugar',3]])).status,201);
 const ok=await consume('r1');assert.equal(ok.status,200);assert.deepEqual(ok.body,{updated:2});
 const initial=stock();assert.equal(initial,'coffee:18,milk:19,sugar:1');
 for(const who of ['reader','scoped',null]){assert.equal((await consume('r1',who)).status,who===null?401:403);assert.equal(stock(),initial);}
 // Scoped principal actually has target write authority, but lacks detail read authority.
 assert.equal((await post('/api/inventory',{additions:[{ingredient:'coffee',units:1}]},'scoped')).status,200);
 assert.equal(stock(),'coffee:19,milk:19,sugar:1');
 for(const body of [{recipe:'r1',units:0},{recipe:''},{recipe:3},{other:'r1'},{}])assert.equal((await post('/api/consume',body)).status,400);
 for(const code of ['r2','missing'])assert.equal((await consume(code)).status,409);
 assert.equal(stock(),'coffee:19,milk:19,sugar:1');
 const race=await Promise.all(Array.from({length:12},()=>consume('r1')));
 assert.deepEqual(race.map(x=>x.status).sort(),[...Array(9).fill(200),...Array(3).fill(409)]);
 assert.equal(stock(),'coffee:1,milk:10,sugar:1');
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/ingredients/coffee')).body?.units===1){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);assert.equal((await consume('r1')).status,409);assert.equal(stock(),'coffee:1,milk:10,sugar:1');
 const verify=spawnSync(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:generated,encoding:'utf8'});
 assert.equal(verify.status,0,verify.stderr);assert.match(verify.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 console.log('RELATED_DECREMENT_HTTP_PASS '+JSON.stringify({target,canonicalSource:true,rollback:true,readWriteAuthority:true,concurrentWinners:9,portablePassport:true,restart:true,fullCoffeeApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

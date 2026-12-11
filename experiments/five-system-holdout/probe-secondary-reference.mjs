import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_fk_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-fk-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/FOREIGN KEY \(recipe_code\) REFERENCES recipe \(code\)/i);
assert.match(schema,/FOREIGN KEY \(ingredient\) REFERENCES ingredient \(name\)/i);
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
 for(let i=0;i<150;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(ready);
 async function req(method,path,body,who='manager'){const auth=who==='manager'?basic(manager,pw):who==='reader'?basic(reader,rp):who==='scoped'?basic(scoped,sp):null;
  const r=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);
 const line=(code,ingredient,units=2)=>({lineCode:code,ingredient,units});
 const recipe=(code,lines)=>({code,price:7,lines});
 const create=(code,lines,who)=>post('/api/recipes',recipe(code,lines),who);
 const rejected=r=>assert.ok([400,409].includes(r.status),JSON.stringify(r));
 const counts=()=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc',"SELECT (SELECT count(*) FROM recipe)||':'||(SELECT count(*) FROM recipe_ingredient)||':'||(SELECT count(*) FROM recipe_ingredient l LEFT JOIN ingredient i ON l.ingredient=i.name WHERE i.name IS NULL)");
 assert.equal((await post('/api/ingredients',{name:'coffee',units:20})).status,201);
 assert.equal((await post('/api/ingredients',{name:'milk',units:20})).status,201);
 assert.equal((await create('ok',[line('ok-1','coffee'),line('ok-2','milk',3)])).status,201);
 assert.equal((await get('/api/recipe-ingredients/ok-2')).body.ingredient,'milk');
 assert.equal(counts(),'1:2:0');
 // Failure at the SECOND row must roll back the first row and the header.
 rejected(await create('missing',[line('missing-1','coffee'),line('missing-2','absent')]));
 assert.equal((await get('/api/recipes/missing')).status,404);
 assert.equal((await get('/api/recipe-ingredients/missing-1')).status,404);
 assert.equal(counts(),'1:2:0');
 rejected(await create('duplicate',[line('dup-1','coffee'),line('dup-2','coffee')]));
 assert.equal(counts(),'1:2:0');
 rejected(await create('injected',[{...line('inject-1','coffee'),recipeCode:'ok'}]));
 assert.equal(counts(),'1:2:0');
 assert.equal((await create('noauth',[line('noauth-1','coffee')],null)).status,401);
 assert.equal((await create('reader',[line('reader-1','coffee')],'reader')).status,403);
 assert.equal((await create('scoped',[line('scoped-1','coffee')],'scoped')).status,403);
 assert.equal(counts(),'1:2:0');
 rejected(await post('/api/recipe-ingredients',{...line('bad-append','absent'),recipeCode:'ok'}));
 assert.equal(counts(),'1:2:0');
 const race=await Promise.all(Array.from({length:5},()=>create('race',[line('race-1','coffee'),line('race-2','milk')])));
 assert.equal(race.filter(x=>x.status===201).length,1);
 assert.equal(race.filter(x=>x.status===409).length,4);
 assert.equal(counts(),'2:4:0');
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/recipe-ingredients/race-2')).body.ingredient==='milk'){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);assert.equal(counts(),'2:4:0');
 console.log('SECONDARY_REFERENCE_RUNTIME_PASS '+JSON.stringify({target,originalContract:true,atomicRollback:true,duplicateRollback:true,independentChildWriteDenied:true,missingReferenceAppendRejected:true,concurrentWinners:1,headers:2,details:4,orphans:0,restart:true}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

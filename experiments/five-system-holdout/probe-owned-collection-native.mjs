import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {planOwnedCollectionMutation} from '../../packages/adapters/owned-collection-mutation-candidate.mjs';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_lifecycle_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-lifecycle-'));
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
  let r;try{r=await fetch(base+path,{method,headers:{Connection:'close',...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});}catch(e){throw new Error(method+' '+path+' transport failure',{cause:e});}
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);





 const ir=JSON.parse(readFileSync(join(generated,'protocolia-contract-ir.json'),'utf8'));
 const p=planOwnedCollectionMutation(ir,'Recipe');
 assert.ok(!schema.includes(p.deleteName)&&!schema.includes(p.replaceName));
 const args=statement=>['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-Atqc',statement];
 const psql=statement=>spawnSync('docker',args(statement),{cwd:generated,encoding:'utf8',timeout:30000});
 const sql=statement=>{const r=psql(statement);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
 const asyncSql=statement=>new Promise((resolve,reject)=>{const c=spawn('docker',args(statement),{cwd:generated});let stdout='',stderr='';c.stdout.on('data',x=>stdout+=x);c.stderr.on('data',x=>stderr+=x);c.on('error',reject);c.on('close',status=>resolve({status,stdout,stderr}));});
 const snapshot=()=>sql("SELECT jsonb_build_object('recipes',(SELECT jsonb_agg(to_jsonb(r) ORDER BY code) FROM recipe r),'lines',(SELECT jsonb_agg(to_jsonb(l) ORDER BY line_code) FROM recipe_ingredient l),'used',(SELECT used FROM pia_cardinality_0 WHERE scope_key=''))");
 const json=x=>"'"+JSON.stringify(x).replaceAll("'","''")+"'::jsonb";
 const remove=keys=>"SELECT public."+p.deleteName+"("+json(keys)+")";
 const replace=(key,x)=>"SELECT public."+p.replaceName+"('"+key+"',"+json(x)+")";
 const line=(lineCode,ingredient,units)=>({lineCode,ingredient,units});
 const recipe=(code,price,lines)=>post('/api/recipes',{code,price,lines});
 const reject=statement=>{const before=snapshot(),r=psql(statement);assert.notEqual(r.status,0,statement);assert.equal(snapshot(),before);return r;};
 sql(p.deleteSql);sql(p.replaceSql);
 for(const name of ['coffee','milk','sugar'])assert.equal((await post('/api/ingredients',{name,units:100})).status,201);
 assert.equal((await recipe('r1',7,[line('r1-a','coffee',2),line('r1-b','milk',1)])).status,201);
 assert.equal((await recipe('r2',7,[line('r2-a','coffee',2)])).status,201);
 assert.equal((await recipe('r3',7,[line('r3-a','milk',1)])).status,201);
 assert.equal(sql(replace('r1',{price:9,lines:[line('r1-a','coffee',3),line('r1-c','sugar',2)]})),'2');
 assert.equal(sql("SELECT price FROM recipe WHERE code='r1'"),'9');
 assert.equal(sql("SELECT string_agg(ingredient||':'||units,',' ORDER BY ingredient) FROM recipe_ingredient WHERE recipe_code='r1'"),'coffee:3,sugar:2');
 for(const price of [0,-1,1.5,'bad'])reject(replace('r1',{price,lines:[line('x','coffee',1)]}));
 for(const units of [0,-1,1.5,'bad'])reject(replace('r1',{price:7,lines:[line('x','coffee',units)]}));
 reject(replace('r1',{price:7,lines:[]}));
 reject(replace('r1',{price:7,lines:[line('x','coffee',1),line('y','missing',1)]}));
 reject(replace('r1',{price:7,lines:[line('x','coffee',1),line('y','coffee',1)]}));
 reject(replace('r1',{price:7,code:'r2',lines:[line('x','coffee',1)]}));
 reject(remove(['r1','missing']));reject(remove(['r1','r1']));reject(remove([]));
 assert.equal(sql(remove(['r3','r2'])),'2');
 assert.equal(sql("SELECT string_agg(code,',' ORDER BY code) FROM recipe"),'r1');
 assert.equal(sql("SELECT used FROM pia_cardinality_0 WHERE scope_key=''"),'1');
 reject(remove(['r2']));reject(replace('r2',{price:7,lines:[line('x','coffee',1)]}));
 assert.equal((await recipe('r4',7,[line('r4-a','milk',1)])).status,201);
 assert.equal((await recipe('r5',7,[line('r5-a','milk',1)])).status,201);
 // Two overlapping requests: exactly one removes r4/r5. Loser cannot partially delete.
 const results=await Promise.all([asyncSql(remove(['r4','r5'])),asyncSql(remove(['r5','r4']))]);
 assert.equal(results.filter(x=>x.status===0).length,1);assert.ok(results.filter(x=>x.status!==0).every(x=>/Collection lifecycle conflict/.test(x.stderr)));
 assert.equal(sql("SELECT used FROM pia_cardinality_0 WHERE scope_key=''"),'1');
 assert.equal((await recipe('r6',7,[line('r6-a','milk',1)])).status,201);
 // Deletion holds the parent lock while a stale replacement waits.
 const deleting=asyncSql("SET application_name='pia_lifecycle_delete'; BEGIN; "+remove(['r6'])+"; SELECT pg_sleep(3); COMMIT;");
 let locked=false;for(let i=0;i<50;i++){if(sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='pia_lifecycle_delete' AND wait_event='PgSleep'")==='1'){locked=true;break;}await new Promise(r=>setTimeout(r,100));}
 assert.ok(locked);const stale=asyncSql(replace('r6',{price:8,lines:[line('z','coffee',2)]}));
 assert.equal((await deleting).status,0);assert.notEqual((await stale).status,0);
 assert.equal(sql("SELECT count(*) FROM recipe WHERE code='r6'"),'0');
 assert.equal(sql("SELECT used FROM pia_cardinality_0 WHERE scope_key=''"),'1');
 // A valid replacement is visible to the existing generated consume operation.
 assert.equal((await post('/api/consume',{recipe:'r1'})).status,200);
 assert.equal(sql("SELECT string_agg(name||':'||units,',' ORDER BY name) FROM ingredient"),'coffee:97,milk:100,sugar:98');
 const before=snapshot();docker('restart','app');let readyAgain=false;
 for(let i=0;i<90;i++){try{if((await get('/api/recipes/r1')).body?.price===9){readyAgain=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(readyAgain);assert.equal(snapshot(),before);
 console.log('OWNED_COLLECTION_NATIVE_PASS '+JSON.stringify({target,replace:true,deleteMultiple:true,rollback:true,stale:true,concurrentWinners:1,capacityReleased:true,consumeComposition:true,restart:true,httpCandidate:false,fullCoffeeApproval:false}));
}catch(e){if(started){try{console.error('Failure diagnostics:',docker('ps','-a'),docker('logs','--no-color','--tail=100','app','db'));}catch(diag){console.error(diag);}}throw e;}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

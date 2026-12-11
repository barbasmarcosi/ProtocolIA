import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_purchase_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-purchase-'));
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
 const buy=(recipe,payment,who)=>post('/api/beverage-orders',{recipe,payment},who);
 const recipe=(code,price,items)=>post('/api/recipes',{code,price,lines:items.map(([ingredient,units],i)=>({lineCode:code+'-'+i,ingredient,units}))});
 for(const [name,units] of [['coffee',20],['milk',20],['sugar',1]])assert.equal((await post('/api/ingredients',{name,units})).status,201);
 assert.equal((await recipe('r1',7,[['coffee',2],['milk',1]])).status,201);
 assert.equal((await recipe('r2',9,[['coffee',1],['sugar',3]])).status,201);
 const passed=[];
 const record=async(id,fn)=>{await fn();passed.push(id);};
 const success=async(payment,change,expected)=>{const r=await buy('r1',payment);assert.equal(r.status,200,JSON.stringify(r));assert.deepEqual(r.body,{change});assert.equal(stock(),expected);};
 const refund=async(code,payment,status)=>{const before=stock(),r=await buy(code,payment);assert.equal(r.status,status,JSON.stringify(r));assert.equal(r.body.refund,payment);assert.equal(stock(),before);};
 await record('UC6.success',()=>success(10,3,'coffee:18,milk:19,sugar:1'));
 await record('UC6.exact',()=>success(7,0,'coffee:16,milk:18,sugar:1'));
 await record('UC6.payment',()=>refund('r1',6,409));
 await record('UC6.stock',()=>refund('r2',9,409));
 await record('UC6.invalid',async()=>{
  await refund('r1',7.5,400);await refund('r1',-1,400);await refund('r1',2147483648,400);
  const before=stock();for(const v of ['bad','7',null,true]){const r=await buy('r1',v);assert.equal(r.status,400,JSON.stringify(r));assert.equal(r.body.refund,undefined);assert.equal(stock(),before);}
 });
 for(const who of ['reader','scoped',null]){const before=stock(),r=await buy('r1',7,who);assert.equal(r.status,who===null?401:403);assert.equal(stock(),before);}
 const initial=stock();for(const body of [{recipe:'r1',payment:7,price:1},{recipe:'r1',payment:7,units:0},{recipe:'r1'},{}]){assert.equal((await post('/api/beverage-orders',body)).status,400);assert.equal(stock(),initial);}
 await refund('missing',7,409);
 // Different canonical prices must be read from the persisted row, never supplied by the caller.
 sql("UPDATE recipe SET price=8 WHERE code='r1'");await refund('r1',7,409);
 const race=await Promise.all(Array.from({length:12},()=>buy('r1',10)));
 assert.deepEqual(race.map(x=>x.status).sort(),[...Array(8).fill(200),...Array(4).fill(409)]);
 for(const r of race)if(r.status===200)assert.deepEqual(r.body,{change:2});else assert.equal(r.body.refund,10);
 assert.equal(stock(),'coffee:0,milk:10,sugar:1');
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/ingredients/coffee')).body?.units===0){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);await refund('r1',8,409);
 const verify=spawnSync(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:generated,encoding:'utf8'});
 assert.equal(verify.status,0,verify.stderr);assert.match(verify.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 console.log('GUARDED_PURCHASE_PASS '+JSON.stringify({target,criteria:passed,canonicalPrice:true,refund:true,concurrentWinners:8,portablePassport:true,restart:true,fullCoffeeApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

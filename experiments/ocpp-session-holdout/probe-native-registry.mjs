import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
const root=resolve(process.argv[2]),project='pia_ocpp_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-ocpp-'));
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8')).namespace,'ChargingRegistry');
const secret=()=>randomBytes(18).toString('hex');
const env={PROTOCOLIA_DB_PASSWORD:secret(),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'station_a',PROTOCOLIA_MANAGER_PASSWORD:secret(),PROTOCOLIA_READER_USERNAME:'reader_a',PROTOCOLIA_READER_PASSWORD:secret(),PROTOCOLIA_SCOPED_USERNAME:'station_b',PROTOCOLIA_SCOPED_PASSWORD:secret(),PROTOCOLIA_SCOPED_CAPABILITIES:'stations.read,events.read,events.command',PROTOCOLIA_TEST_TENANT_MANAGER:'ST1',PROTOCOLIA_TEST_TENANT_READER:'ST1',PROTOCOLIA_TEST_TENANT_SCOPED:'ST2'};
const envFile=join(scratch,'env');
function docker(...args){
 const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
 assert.equal(r.status,0,'Compose '+args[0]+' failed (credentials omitted)');return r.stdout.trim();
}
function sql(s){return docker('exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-c',s);}
function basic(role){return 'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');}
let started=false;
try{
 env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;
 docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 let healthy=false;for(let i=0;i<120;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy);
 sql("INSERT INTO station(id,name) VALUES ('ST1','Alpha'),('ST2','Beta');");
 async function request(path,role,body){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{...(role?{authorization:basic(role)}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const txt=await r.text();return {status:r.status,body:txt?JSON.parse(txt):null};}
 const event=(id,seq,kind,wh,timestamp)=>({command:'cmd-'+id,event_id:id,transaction_id:'TX',seq:String(seq),kind:String(kind),timestamp:String(timestamp),wh:String(wh),offline:'0'});
 const post=(role,x)=>request('/api/record-event',role,x);
 const a=event('E3',3,2,1300,103),b=event('E1',1,1,1050,101),c=event('E0',0,0,1000,100),d=event('E2',2,1,1200,102);
 assert.equal((await post(null,a)).status,401);assert.equal((await post('READER',a)).status,403);
 for(const x of [a,b,c,d])assert.equal((await post('MANAGER',x)).status,200);
 const first=await post('MANAGER',a),again=await post('MANAGER',a);assert.equal(first.status,200);assert.deepEqual(first,again);
 assert.equal((await post('MANAGER',{...a,wh:'1301'})).status,409);
 assert.equal((await request('/api/charge-events/E3','SCOPED')).status,404);
 assert.equal((await post('SCOPED',event('B3',3,2,1300,103))).status,200);
 assert.equal(sql('SELECT count(*) FROM charge_event;'),'5');
 console.log('OCPP_BASELINE_REGISTRY_PASS scope, exact retry, divergent command, unordered independent event rows');
 // Same tuple, different caller-supplied command and surrogate. Record exact
 // response without claiming correct conflict mapping; persistence must reject.
 const duplicate=await post('MANAGER',event('D3',3,2,1300,103));
 assert.ok(duplicate.status>=400);assert.equal(sql('SELECT count(*) FROM charge_event;'),'5');
 // Same public surrogate across scopes is globally unique, unlike frozen tuple.
 const foreign=await post('SCOPED',{...event('E0',0,0,1000,100),command:'beta-reuse'});
 assert.ok(foreign.status>=400);assert.equal(sql('SELECT count(*) FROM charge_event;'),'5');
 // Positive gap witnesses: existing native creation has no cross-event policy.
 const late=await post('MANAGER',event('E4',4,1,1400,104));
 const invalidStart=await post('SCOPED',event('B0',0,1,1000,100));
 assert.equal(late.status,200);assert.equal(invalidStart.status,200);
 assert.equal(sql('SELECT count(*) FROM charge_event;'),'7');
 console.log('OCPP_BASELINE_UNSUPPORTED_WITNESS '+JSON.stringify({duplicateTupleStatus:duplicate.status,globalSurrogateStatus:foreign.status,postEndAccepted:late.status,wrongStartAccepted:invalidStart.status,missingProjection:'no session API'}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}

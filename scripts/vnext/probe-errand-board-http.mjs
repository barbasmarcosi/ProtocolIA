// F2 witness for atomic batches (examples/vnext/errand-board, a
// neighborhood errand board, a domain outside the known evaluation systems).
// Checked against the generated OpenAPI 3.1 document and PostgreSQL on either
// target: a batch finishes, changes or removes several errands in one
// request; each errand is checked as the single request checks it (owner or
// coordinator, existence, state); a refused errand (403), a missing one
// (404), an errand already finished (409) and a late failure (a title taken
// by the batch itself, 409) leave every errand of the request unchanged;
// invalid lists are refused (400) before any row is touched; two batches
// racing over the same errands in opposite orders end with one winner and no
// deadlock; restart.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
import {request as httpRequest} from 'node:http';
import {openApiConformance} from './openapi-conformance.mjs';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-errand-board-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'ErrandBoard');
assert.deepEqual(ir.operations.find(o=>o.name==='changeErrands').behavior.batch,{of:'changeErrand',ids:'ids',changes:'changes',max:20});
assert.deepEqual(ir.operations.find(o=>o.name==='dropErrands').behavior.batch,{of:'dropErrand',ids:'ids',max:20});
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_errands_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-errands-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'errands_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'errands_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const psql=q=>run('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q);
const sql=q=>{const r=psql(q);if(r.status!==0)throw Error('psql failed: '+r.stderr);return r.stdout.trim();};
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const port=Number(env.PROTOCOLIA_HOST_PORT);
  const send=(method,path,body,headers={})=>new Promise((ok,ko)=>{
    const payload=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
    const r=httpRequest({host:'127.0.0.1',port,path,method,agent:false,headers:{Connection:'close',...headers,...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{
      let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,text}));});
    r.on('error',ko);if(payload!==undefined)r.write(payload);r.end();});
  const healthy=async()=>{for(let i=0;;i++){try{if((await send('GET','/health')).status===200)return;}catch{}
    if(i>240)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}};
  await healthy();
  const conformant={n:0};
  async function call(method,template,status,{values={},query,body,token}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    spec.request(method,template,{query,body});
    const r=await send(method,path,body,token?{Authorization:'Bearer '+token}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,400));
    spec.response(method,template,status,r.text);conformant.n++;
    return r.text?JSON.parse(r.text):null;
  }
  const raw=(method,path,body,token)=>send(method,path,body,token?{Authorization:'Bearer '+token}:{});

  const tokens={};
  for(const name of ['ana','bo','cy']){
    const email=name+'@errands.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/runners',201,{body:{email,displayName:name,password}}),{joined:true});
  }
  sql("UPDATE runner SET role='coordinator' WHERE email='cy@errands.test'");
  const login=async name=>(await call('POST','/api/runners/session',200,{body:{email:name+'@errands.test',password:'pass-'+name+'-1234'}})).token;
  for(const name of ['ana','bo','cy'])tokens[name]=await login(name);
  const {ana,bo,cy}=tokens;
  const post=async(token,title,priority=1)=>(await call('POST','/api/errands',201,{body:{title,priority},token})).id;
  const a1=await post(ana,'Buy bread'),a2=await post(ana,'Water plants'),a3=await post(ana,'Return books',2),a4=await post(ana,'Walk dog');
  const b1=await post(bo,'Fix bike'),b2=await post(bo,'Post letter');
  const state=()=>sql('SELECT id,poster,title,priority,done FROM errand ORDER BY id');
  let snapshot=state();
  const same=()=>assert.equal(state(),snapshot);
  const refused=async(path,status,body,token)=>{await call('POST',path,status,{body,token});same();};
  // Finishing two errands at once; the answer follows the order of the request.
  const done=await call('POST','/api/errands/batch/done',200,{body:{ids:[a2,a1]},token:ana});
  assert.deepEqual(done.items.map(x=>[x.id,x.done]),[[a2,true],[a1,true]]);
  // The server records when an errand was finished, through the batch too;
  // the client never sends it and a later edit or a direct write keeps it.
  assert.ok(done.items.every(x=>typeof x.finishedAt==='string'&&!Number.isNaN(Date.parse(x.finishedAt))),JSON.stringify(done.items));
  assert.equal(sql('SELECT count(*) FROM errand WHERE finished_at IS NULL AND id IN ('+a1+','+a2+')'),'0');
  assert.equal(sql('SELECT count(*) FROM errand WHERE finished_at IS NOT NULL AND NOT done'),'0');
  const stamped=sql('SELECT finished_at FROM errand WHERE id='+a1);
  const edited=await call('PATCH','/api/errands/{id}',200,{values:{id:a1},body:{priority:3},token:ana});
  assert.equal(Date.parse(edited.finishedAt),Date.parse(done.items[1].finishedAt));
  sql("UPDATE errand SET finished_at=now()-interval '3 days' WHERE id="+a1);
  assert.equal(sql('SELECT finished_at FROM errand WHERE id='+a1),stamped);
  // A moment sent by a client is not taken: the row starts unfinished, unstamped.
  const forged=await raw('POST','/api/errands',{title:'Stamped by hand',priority:1,finishedAt:new Date().toISOString()},ana);
  if(forged.status===201){const id=JSON.parse(forged.text).id;
    assert.equal(sql('SELECT finished_at IS NULL FROM errand WHERE id='+id),'t');
    assert.equal((await raw('DELETE','/api/errands/'+id,undefined,ana)).status,204);}
  else assert.equal(forged.status,400);
  snapshot=state();
  // An errand of another runner (403), a missing one (404), one already
  // finished (409): nothing of the request changes.
  await refused('/api/errands/batch/done',403,{ids:[a3,b1]},ana);
  await refused('/api/errands/batch/done',404,{ids:[a3,999999]},ana);
  await refused('/api/errands/batch/done',409,{ids:[a3,a1]},ana);
  // A late failure: the second errand cannot take the title the first just
  // took; the first is restored. A later errand of another runner undoes the
  // removal of the earlier one.
  await refused('/api/errands/batch/change',409,{ids:[a3,a4],changes:{title:'Same title'}},ana);
  await refused('/api/errands/batch/change',409,{ids:[a3],changes:{title:'Fix bike'}},ana);
  await refused('/api/errands/batch/drop',403,{ids:[a3,b1]},ana);
  await refused('/api/errands/batch/change',403,{ids:[a4,b2],changes:{priority:3}},ana);
  // Invalid lists and changes are refused before any errand is touched.
  for(const body of [{ids:[]},{ids:Array.from({length:21},(_,i)=>i+1)},{ids:[a3,a3]},{ids:['x']},{ids:[a3],extra:1},{}])
    assert.equal((await raw('POST','/api/errands/batch/done',body,ana)).status,400,JSON.stringify(body));
  for(const body of [{ids:[a3]},{ids:[a3],changes:{}},{ids:[a3],changes:{done:true}},{ids:[a3],changes:{poster:'x'}},{ids:[a3],changes:{priority:9}},{ids:[a3],changes:'x'}])
    assert.equal((await raw('POST','/api/errands/batch/change',body,ana)).status,400,JSON.stringify(body));
  assert.equal((await raw('POST','/api/errands/batch/drop',{ids:[a3],changes:{}},ana)).status,400);
  assert.equal((await raw('POST','/api/errands/batch/done',{ids:[a3]})).status,401);
  same();
  // A batch that passes changes every errand it names, and only those.
  const changed=await call('POST','/api/errands/batch/change',200,{body:{ids:[a4,a3],changes:{priority:3}},token:ana});
  assert.deepEqual(changed.items.map(x=>[x.id,x.priority,x.title]),[[a4,3,'Walk dog'],[a3,3,'Return books']]);
  snapshot=state();
  // The coordinator may change errands of several runners at once.
  await refused('/api/errands/batch/change',409,{ids:[b1,a3],changes:{priority:2,title:'Shared title'}},cy);
  const both=await call('POST','/api/errands/batch/change',200,{body:{ids:[b1,a3],changes:{priority:1}},token:cy});
  assert.deepEqual(both.items.map(x=>[x.id,x.priority]),[[b1,1],[a3,1]]);
  snapshot=state();
  // Two batches racing over the same errands in opposite orders: one wins,
  // the other finds them finished (409) and changes nothing; no deadlock.
  const race=await Promise.all([raw('POST','/api/errands/batch/done',{ids:[a3,a4,b1]},cy),raw('POST','/api/errands/batch/done',{ids:[b1,a4,a3]},cy)]);
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409],race.map(r=>r.status+' '+r.text.slice(0,120)).join(' | '));
  assert.equal(sql('SELECT count(*) FROM errand WHERE done AND id IN ('+[a3,a4,b1].join(',')+')'),'3');
  snapshot=state();
  // Removing several errands at once, and nothing when one is refused.
  await refused('/api/errands/batch/drop',403,{ids:[b2,a1]},ana);
  await call('POST','/api/errands/batch/drop',204,{body:{ids:[a1,a2]},token:ana});
  assert.equal(sql('SELECT count(*) FROM errand WHERE id IN ('+[a1,a2].join(',')+')'),'0');
  await call('GET','/api/errands/{id}',404,{values:{id:a1},token:ana});
  snapshot=state();
  await refused('/api/errands/batch/drop',404,{ids:[a1,a3]},ana);
  // Bo removes their own; after a restart the board is the same.
  await call('POST','/api/errands/batch/drop',204,{body:{ids:[b2]},token:bo});
  snapshot=state();
  const before=await call('GET','/api/errands',200,{query:{limit:'50'},token:bo});
  assert.equal(before.total,3);
  docker('restart','app');await healthy();
  assert.deepEqual(await call('GET','/api/errands',200,{query:{limit:'50'},token:await login('bo')}),before);
  same();
  console.log('ERRAND_BOARD_OPENAPI_CHECKED '+conformant.n);
  console.log('ERRAND_BOARD_BATCH_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

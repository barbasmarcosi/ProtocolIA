// F4 witness of levels per operation and per property on shared records
// (examples/vnext/studio-bookings), checked against the generated OpenAPI 3.1
// document and PostgreSQL: roles of the domain mapped to levels, a property
// answered to managers only (get, lists, query, create and edit answers), an
// operation that needs more than its default level (a rename, a cancellation,
// a create, reads that an instructor does not even find, and a write on such a
// row answered as missing), exact decimal edits, promotion and demotion on the
// next request, outsiders, restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-studio-bookings-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'StudioBookings');
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_studio_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-studio-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'studio_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'studio_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  // A refused input outside the document: only the answer is checked.
  async function refuse(method,template,status,{values={},body,token}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]));
    const r=await raw(method,path,body,token);
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,400));
    spec.response(method,template,status,r.text);conformant.n++;
  }

  const t={};
  for(const u of ['fia','ian','mia','out'])
    t[u]=(await call('POST','/api/members',201,{body:{username:u,email:u+'@studio.test',password:'pass-'+u+'-1234'}})).token;
  const s=await call('POST','/api/studios',201,{body:{name:'Norte'},token:t.fia});
  const other=await call('POST','/api/studios',201,{body:{name:'Sur'},token:t.out});
  // Roles of the domain, each giving one level.
  const ian=await call('POST','/api/staff',201,{body:{studio:s.id,member:'ian',role:'instructor'},token:t.fia});
  assert.equal(ian.role,'instructor');
  await call('POST','/api/staff',201,{body:{studio:s.id,member:'mia',role:'manager'},token:t.fia});
  await refuse('POST','/api/staff',400,{body:{studio:s.id,member:'out',role:'write'},token:t.fia});
  await call('POST','/api/staff',403,{body:{studio:s.id,member:'out',role:'instructor'},token:t.ian});
  assert.equal(sql("SELECT role FROM staff WHERE member='ian'"),'instructor');
  assert.equal((await call('GET','/api/studios/{id}',200,{values:{id:s.id},token:t.ian})).level,'write');
  assert.equal((await call('GET','/api/studios/{id}',200,{values:{id:s.id},token:t.mia})).level,'admin');
  // An operation's own level: renaming is a manager's.
  await call('PUT','/api/studios/{id}',403,{values:{id:s.id},body:{name:'Norte 2'},token:t.ian});
  assert.equal((await call('PUT','/api/studios/{id}',200,{values:{id:s.id},body:{name:'Norte 2'},token:t.mia})).name,'Norte 2');
  await call('PUT','/api/studios/{id}',404,{values:{id:s.id},body:{name:'X'},token:t.out});

  // A property answered to managers only.
  const room=await call('POST','/api/rooms',201,{body:{studio:s.id,name:'Sala A',hourlyRate:'40.00',hourlyCost:'15.50'},token:t.fia});
  assert.equal(room.hourlyCost,'15.50');
  await call('POST','/api/rooms',201,{body:{studio:s.id,name:'Sala B',hourlyRate:'30.00'},token:t.mia});
  await call('POST','/api/rooms',403,{body:{studio:s.id,name:'Sala C',hourlyRate:'30.00',hourlyCost:'1.00'},token:t.ian});
  await call('POST','/api/rooms',201,{body:{studio:other.id,name:'Sala Sur',hourlyRate:'10.00',hourlyCost:'9.00'},token:t.out});
  const seen=await call('GET','/api/rooms/{id}',200,{values:{id:room.id},token:t.ian});
  assert.equal(seen.hourlyRate,'40.00');assert.ok(!('hourlyCost' in seen));
  assert.equal((await call('GET','/api/rooms/{id}',200,{values:{id:room.id},token:t.mia})).hourlyCost,'15.50');
  for(const page of [await call('GET','/api/rooms/all',200,{token:t.ian}),await call('GET','/api/rooms',200,{query:{studio:String(s.id)},token:t.ian})]){
    assert.deepEqual(page.items.map(r=>r.name).sort(),['Sala A','Sala B']);
    assert.ok(page.items.every(r=>!('hourlyCost' in r)));
  }
  assert.equal((await call('GET','/api/rooms',200,{query:{studio:String(s.id),q:'A'},token:t.mia})).items[0].hourlyCost,'15.50');
  await call('GET','/api/rooms/{id}',404,{values:{id:room.id},token:t.out});
  // Exact decimal edits; the cost is changed by those who read it.
  await refuse('PUT','/api/rooms/{id}/rate',400,{values:{id:room.id},body:{hourlyRate:'1.234'},token:t.mia});
  await refuse('PUT','/api/rooms/{id}/rate',400,{values:{id:room.id},body:{hourlyRate:'-1.00'},token:t.mia});
  await refuse('PUT','/api/rooms/{id}/rate',400,{values:{id:room.id},body:{hourlyRate:45.5},token:t.mia});
  await call('PUT','/api/rooms/{id}/rate',403,{values:{id:room.id},body:{hourlyRate:'45.50'},token:t.ian});
  assert.equal((await call('PUT','/api/rooms/{id}/rate',200,{values:{id:room.id},body:{hourlyRate:'45.50'},token:t.mia})).hourlyRate,'45.50');
  assert.equal(sql('SELECT hourly_rate FROM room WHERE id='+room.id),'45.50');
  await call('PUT','/api/rooms/{id}/cost',403,{values:{id:room.id},body:{hourlyCost:'0.00'},token:t.ian});
  assert.equal((await call('PUT','/api/rooms/{id}/cost',200,{values:{id:room.id},body:{hourlyCost:'16.25'},token:t.mia})).hourlyCost,'16.25');

  // A cancellation needs a manager, though an instructor reads and edits the booking.
  const b=await call('POST','/api/bookings',201,{body:{studio:s.id,room:'Sala A',title:'Yoga',hours:2},token:t.ian});
  assert.equal((await call('PATCH','/api/bookings/{id}',200,{values:{id:b.id},body:{hours:3},token:t.ian})).hours,3);
  await call('DELETE','/api/bookings/{id}',403,{values:{id:b.id},token:t.ian});
  assert.equal(sql('SELECT count(*) FROM booking'),'1');
  await call('DELETE','/api/bookings/{id}',404,{values:{id:b.id},token:t.out});
  await call('DELETE','/api/bookings/{id}',204,{values:{id:b.id},token:t.mia});
  assert.equal(sql('SELECT count(*) FROM booking'),'0');

  // Payouts: an instructor neither adds nor finds one; a write on it is answered as missing.
  await call('POST','/api/payouts',403,{body:{studio:s.id,payee:'ian',amount:'100.00'},token:t.ian});
  const p=await call('POST','/api/payouts',201,{body:{studio:s.id,payee:'ian',amount:'100.00'},token:t.mia});
  await call('GET','/api/payouts/{id}',404,{values:{id:p.id},token:t.ian});
  assert.equal((await call('GET','/api/payouts',200,{token:t.ian})).total,0);
  await call('PUT','/api/payouts/{id}',404,{values:{id:p.id},body:{amount:'1.00'},token:t.ian});
  assert.equal((await call('PUT','/api/payouts/{id}',200,{values:{id:p.id},body:{amount:'120.75'},token:t.mia})).amount,'120.75');
  assert.equal((await call('GET','/api/payouts',200,{token:t.fia})).total,1);
  await call('GET','/api/payouts/{id}',404,{values:{id:p.id},token:t.out});
  assert.equal(sql('SELECT amount FROM payout WHERE id='+p.id),'120.75');

  // Promotion and demotion apply on the next request.
  await call('PUT','/api/staff/{id}',200,{values:{id:ian.id},body:{role:'manager'},token:t.fia});
  assert.equal((await call('GET','/api/rooms/{id}',200,{values:{id:room.id},token:t.ian})).hourlyCost,'16.25');
  assert.equal((await call('GET','/api/payouts',200,{token:t.ian})).total,1);
  await call('PUT','/api/staff/{id}',200,{values:{id:ian.id},body:{role:'instructor'},token:t.mia});
  assert.ok(!('hourlyCost' in await call('GET','/api/rooms/{id}',200,{values:{id:room.id},token:t.ian})));
  assert.equal((await call('GET','/api/payouts',200,{token:t.ian})).total,0);

  const snapshot=sql('SELECT id,name,hourly_rate,hourly_cost FROM room ORDER BY id')+'|'+sql('SELECT id,amount FROM payout')+'|'+sql('SELECT member,role FROM staff ORDER BY member');
  docker('restart','app');await healthy();
  assert.equal(sql('SELECT id,name,hourly_rate,hourly_cost FROM room ORDER BY id')+'|'+sql('SELECT id,amount FROM payout')+'|'+sql('SELECT member,role FROM staff ORDER BY member'),snapshot);
  const ian2=(await call('POST','/api/session',200,{body:{username:'ian',password:'pass-ian-1234'}})).token;
  assert.ok(!('hourlyCost' in await call('GET','/api/rooms/{id}',200,{values:{id:room.id},token:ian2})));
  await call('GET','/api/payouts/{id}',404,{values:{id:p.id},token:ian2});
  console.log('STUDIO_BOOKINGS_OPENAPI_CHECKED '+conformant.n);
  console.log('STUDIO_BOOKINGS_LEVELS_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

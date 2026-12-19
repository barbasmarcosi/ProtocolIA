// F4.C witness for S061 (examples/vnext/pin-wall, a domain outside the known
// evaluation systems): rows that anyone reads, where naming a row needs the
// authority to write it. A pin may be put up on, or moved to, only a wall its
// writer may write (the wall's keeper or a moderator). Checked against the
// generated OpenAPI 3.1 document and PostgreSQL on either target: anonymous
// reads of walls and pins; foreign wall 403 and missing wall 400 with no
// change, on create and on move; the moderator's override; the pin's own owner
// guard still applies; removing a wall removes its pins and nothing else;
// concurrent removal and pinning never leave a pin on a missing wall; the
// state survives an app restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-pin-wall-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'PinWall');
assert.deepEqual(ir.entities.find(e=>e.name==='Pin').fields.find(f=>f.name==='wall').reference,{target:'Wall',onDelete:'cascade',authority:'write'});
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_pinwall_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-pinwall-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'pinwall_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'pinwall_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  const pins=()=>sql("SELECT coalesce(string_agg(id||':'||wall||':'||title,',' ORDER BY id),'') FROM pin");

  // Members join; the operator makes one a moderator before they sign in.
  const ids={},tokens={};
  for(const name of ['ana','ben','mod']){
    const email=name+'@wall.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/members',201,{body:{email,displayName:name,password}}),{joined:true});
    ids[name]=sql("SELECT id FROM member WHERE email='"+email+"'");
  }
  sql("UPDATE member SET role='moderator' WHERE email='mod@wall.test'");
  for(const name of ['ana','ben','mod'])
    tokens[name]=(await call('POST','/api/members/session',200,{body:{email:name+'@wall.test',password:'pass-'+name+'-1234'}})).token;
  const {ana,ben,mod}=tokens;

  const anaWall=await call('POST','/api/walls',201,{body:{title:'Ana plans'},token:ana});
  const anaSpare=await call('POST','/api/walls',201,{body:{title:'Ana spare'},token:ana});
  const benWall=await call('POST','/api/walls',201,{body:{title:'Ben plans'},token:ben});
  assert.equal(anaWall.keeper,ids.ana);assert.equal(benWall.keeper,ids.ben);
  // Anyone reads every wall, signed in or not.
  assert.deepEqual(await call('GET','/api/walls/{id}',200,{values:{id:benWall.id}}),benWall);
  assert.deepEqual(await call('GET','/api/walls/{id}',200,{values:{id:benWall.id},token:ana}),benWall);

  // Create: own wall accepted; another member's wall 403; a missing wall 400; nothing written.
  const pin=await call('POST','/api/pins',201,{body:{wall:anaWall.id,title:'First'},token:ana});
  assert.equal(pin.author,ids.ana);assert.equal(pin.wall,anaWall.id);
  assert.deepEqual(await call('GET','/api/pins/{id}',200,{values:{id:pin.id}}),pin);
  const before=pins();
  await call('POST','/api/pins',403,{body:{wall:benWall.id,title:'Intrusion'},token:ana});
  const missing=await call('POST','/api/pins',400,{body:{wall:999999,title:'Nowhere'},token:ana});
  assert.equal(JSON.stringify(missing).includes('wall'),true,JSON.stringify(missing));
  await call('POST','/api/pins',401,{body:{wall:anaWall.id,title:'Anonymous'}});
  assert.equal(pins(),before);
  // The moderator may pin on any wall.
  const modPin=await call('POST','/api/pins',201,{body:{wall:benWall.id,title:'Pinned by mod'},token:mod});
  assert.equal(modPin.author,ids.mod);

  // Move: to the writer's other wall accepted; to a foreign or missing wall refused with no change.
  const moved=await call('PATCH','/api/pins/{id}',200,{values:{id:pin.id},body:{wall:anaSpare.id},token:ana});
  assert.equal(moved.wall,anaSpare.id);
  const afterMove=pins();
  await call('PATCH','/api/pins/{id}',403,{values:{id:pin.id},body:{wall:benWall.id},token:ana});
  await call('PATCH','/api/pins/{id}',400,{values:{id:pin.id},body:{wall:424242},token:ana});
  await call('PATCH','/api/pins/{id}',403,{values:{id:pin.id},body:{title:'Renamed',wall:benWall.id},token:ana});
  assert.equal(pins(),afterMove);
  // Without the wall, the pin's own owner guard decides: ben cannot edit ana's pin,
  // and owning the wall does not let him move ana's pin onto it.
  await call('PATCH','/api/pins/{id}',403,{values:{id:pin.id},body:{title:'Stolen'},token:ben});
  await call('PATCH','/api/pins/{id}',403,{values:{id:pin.id},body:{wall:benWall.id},token:ben});
  assert.equal((await call('PATCH','/api/pins/{id}',200,{values:{id:pin.id},body:{wall:anaWall.id},token:mod})).wall,anaWall.id);
  assert.equal((await raw('PATCH','/api/pins/'+pin.id,{wall:'one'},ana)).status,400);
  assert.equal((await raw('POST','/api/pins',{wall:'one',title:'x'},ana)).status,400);

  // Removing a wall removes its pins and nothing else; another member cannot remove it.
  const second=await call('POST','/api/pins',201,{body:{wall:anaWall.id,title:'Second'},token:ana});
  await call('DELETE','/api/walls/{id}',403,{values:{id:anaWall.id},token:ben});
  const others=sql('SELECT count(*) FROM pin WHERE wall<>'+anaWall.id);
  await call('DELETE','/api/walls/{id}',204,{values:{id:anaWall.id},token:ana});
  assert.equal(sql('SELECT count(*) FROM pin WHERE wall='+anaWall.id),'0');
  assert.equal(sql('SELECT count(*) FROM pin WHERE wall<>'+anaWall.id),others);
  await call('GET','/api/pins/{id}',404,{values:{id:second.id}});

  // Race: removing a wall while its keeper pins on it. Either the pin lands
  // first and goes with the wall, or the wall goes first and the pin is refused;
  // never a pin on a missing wall.
  for(let i=0;i<6;i++){
    const w=await call('POST','/api/walls',201,{body:{title:'Race '+i},token:ana});
    const [post,del]=await Promise.all([raw('POST','/api/pins',{wall:w.id,title:'race '+i},ana),raw('DELETE','/api/walls/'+w.id,undefined,ana)]);
    assert.equal(del.status,204,'race '+i+' removal');
    assert.ok([201,400].includes(post.status),'race '+i+': '+post.status);
  }
  assert.equal(sql('SELECT count(*) FROM pin p LEFT JOIN wall w ON w.id=p.wall WHERE w.id IS NULL'),'0');

  // Restart: the state and the rule survive.
  const durable=pins();
  docker('restart','app');await healthy();
  const again=(await call('POST','/api/members/session',200,{body:{email:'ana@wall.test',password:'pass-ana-1234'}})).token;
  assert.equal(pins(),durable);
  await call('POST','/api/pins',403,{body:{wall:benWall.id,title:'After restart'},token:again});
  assert.equal(pins(),durable);
  console.log('PIN_WALL_OPENAPI_CHECKED '+conformant.n);
  console.log('PIN_WALL_NAMED_PUBLIC_ROW_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

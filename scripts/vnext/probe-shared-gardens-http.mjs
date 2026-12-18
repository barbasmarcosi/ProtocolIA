// F2 witness (examples/vnext/shared-gardens, a domain outside the known
// evaluation systems): access granted per record, to people and to groups,
// and reached through relations. Checked against the generated OpenAPI 3.1
// document and PostgreSQL on either target: a record nobody shared is
// missing (404) and absent from lists and totals; read, write and admin
// levels from a direct grant or a crew; a record named without its level is
// refused (403), one the writer cannot see answers as missing (400); a reached
// row moves only between records the writer may write; a note's author alone
// changes it; a revoked grant stops working on the next request; a steward's
// override; removing a garden removes its beds, notes and grants; races
// between revocation and writes and between removal and creation leave no
// orphan row; the state survives an app restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-shared-gardens-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'SharedGardens');
assert.deepEqual(ir.entities.find(e=>e.name==='GardenShare').accessGrant,{resource:'garden',principal:'gardener',level:'level'});
assert.deepEqual(ir.entities.find(e=>e.name==='Note').accessVia,{field:'bed'});
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_garden_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-garden-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'garden_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'garden_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  const ids=async(path,token)=>{const p=await call('GET',path,200,{query:{limit:'50'},token});assert.equal(p.total,p.items.length);return p.items.map(x=>x.id).sort((a,b)=>a-b);};
  const get=(path,id,status,token)=>call('GET',path+'/{id}',status,{values:{id},token});
  const state=()=>sql("SELECT (SELECT coalesce(string_agg(id||':'||name,',' ORDER BY id),'') FROM garden)||'|'||(SELECT coalesce(string_agg(id||':'||garden||':'||name,',' ORDER BY id),'') FROM bed)||'|'||"+
    "(SELECT coalesce(string_agg(id||':'||bed||':'||text,',' ORDER BY id),'') FROM note)||'|'||(SELECT coalesce(string_agg(garden||':'||level,',' ORDER BY id),'') FROM garden_share)||'|'||"+
    "(SELECT coalesce(string_agg(crew||':'||level,',' ORDER BY id),'') FROM crew_member)||'|'||(SELECT coalesce(string_agg(garden||':'||crew||':'||level,',' ORDER BY id),'') FROM garden_crew_share)");

  // Gardeners join; the operator makes one a steward before they sign in.
  const who={},tokens={};
  for(const name of ['kim','lou','ned','sam']){
    const email=name+'@garden.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/gardeners',201,{body:{email,displayName:name,password}}),{joined:true});
    who[name]=sql("SELECT id FROM gardener WHERE email='"+email+"'");
  }
  sql("UPDATE gardener SET role='steward' WHERE email='sam@garden.test'");
  for(const name of ['kim','lou','ned','sam'])
    tokens[name]=(await call('POST','/api/gardeners/session',200,{body:{email:name+'@garden.test',password:'pass-'+name+'-1234'}})).token;
  const {kim,lou,ned,sam}=tokens;

  // Nobody sees, counts or names a garden they were not given.
  const g1=await call('POST','/api/gardens',201,{body:{name:'Kim north'},token:kim});
  const g2=await call('POST','/api/gardens',201,{body:{name:'Kim south'},token:kim});
  const l1=await call('POST','/api/gardens',201,{body:{name:'Lou patch'},token:lou});
  assert.equal(g1.keeper,who.kim);
  await get('/api/gardens',g1.id,404,lou);
  assert.deepEqual(await ids('/api/gardens',lou),[l1.id]);
  assert.deepEqual(await ids('/api/gardens',kim),[g1.id,g2.id]);
  assert.deepEqual(await ids('/api/gardens',ned),[]);
  await call('PUT','/api/gardens/{id}',404,{values:{id:g1.id},body:{name:'Taken'},token:lou});
  await call('DELETE','/api/gardens/{id}',404,{values:{id:g1.id},token:lou});
  await call('GET','/api/gardens',401,{});

  // A direct read grant: lou reads but cannot change, share or add to the garden.
  const share=await call('POST','/api/garden-shares',201,{body:{garden:g1.id,gardener:who.lou,level:'read'},token:kim});
  await call('POST','/api/garden-shares',409,{body:{garden:g1.id,gardener:who.lou,level:'write'},token:kim});
  assert.deepEqual(await get('/api/gardens',g1.id,200,lou),g1);
  assert.deepEqual(await ids('/api/gardens',lou),[g1.id,l1.id]);
  await call('PUT','/api/gardens/{id}',403,{values:{id:g1.id},body:{name:'Lou rename'},token:lou});
  await call('POST','/api/garden-shares',403,{body:{garden:g1.id,gardener:who.ned,level:'read'},token:lou});
  // Naming a garden lou cannot see answers as if it did not exist.
  await call('POST','/api/garden-shares',400,{body:{garden:g2.id,gardener:who.ned,level:'read'},token:lou});
  await call('POST','/api/beds',400,{body:{garden:g2.id,name:'Hidden'},token:lou});
  await call('POST','/api/beds',400,{body:{garden:987654,name:'Nowhere'},token:lou});
  await call('POST','/api/beds',403,{body:{garden:g1.id,name:'Read only'},token:lou});
  // The grants of a garden are read under its read level only.
  assert.deepEqual(await ids('/api/garden-shares',lou),[share.id]);
  assert.deepEqual(await ids('/api/garden-shares',ned),[]);
  await get('/api/garden-shares',share.id,404,ned);
  await call('PUT','/api/garden-shares/{id}',403,{values:{id:share.id},body:{level:'admin'},token:lou});

  // Beds are reached through their garden; notes through their bed.
  const b1=await call('POST','/api/beds',201,{body:{garden:g1.id,name:'Tomatoes'},token:kim});
  assert.deepEqual(await get('/api/beds',b1.id,200,lou),b1);
  await get('/api/beds',b1.id,404,ned);
  assert.deepEqual(await ids('/api/beds',ned),[]);
  await call('PATCH','/api/beds/{id}',403,{values:{id:b1.id},body:{name:'Lou beds'},token:lou});
  // Adding a note needs read on its bed; only its author changes it.
  const n1=await call('POST','/api/notes',201,{body:{bed:b1.id,text:'Needs water'},token:lou});
  assert.equal(n1.author,who.lou);
  await call('POST','/api/notes',400,{body:{bed:b1.id,text:'Ned was here'},token:ned});
  assert.deepEqual(await get('/api/notes',n1.id,200,kim),n1);
  await call('PUT','/api/notes/{id}',403,{values:{id:n1.id},body:{text:'Kim edits'},token:kim});
  await call('DELETE','/api/notes/{id}',403,{values:{id:n1.id},token:kim});
  await call('PUT','/api/notes/{id}',404,{values:{id:n1.id},body:{text:'Ned edits'},token:ned});
  assert.equal((await call('PUT','/api/notes/{id}',200,{values:{id:n1.id},body:{text:'Watered'},token:lou})).text,'Watered');

  // Write level: lou renames and adds beds, but cannot remove the garden or share it.
  await call('PUT','/api/garden-shares/{id}',200,{values:{id:share.id},body:{level:'write'},token:kim});
  assert.equal((await call('PUT','/api/gardens/{id}',200,{values:{id:g1.id},body:{name:'Kim north (shared)'},token:lou})).name,'Kim north (shared)');
  await call('DELETE','/api/gardens/{id}',403,{values:{id:g1.id},token:lou});
  await call('POST','/api/garden-shares',403,{body:{garden:g1.id,gardener:who.ned,level:'read'},token:lou});
  const b2=await call('POST','/api/beds',201,{body:{garden:g1.id,name:'Beans'},token:lou});
  // A bed moves only to a garden the writer may write; a refused move changes nothing.
  const beforeMove=state();
  await call('PATCH','/api/beds/{id}',400,{values:{id:b2.id},body:{garden:g2.id},token:lou});
  await call('PATCH','/api/beds/{id}',400,{values:{id:b2.id},body:{name:'Renamed',garden:g2.id},token:lou});
  assert.equal(state(),beforeMove);
  assert.equal((await call('PATCH','/api/beds/{id}',200,{values:{id:b2.id},body:{garden:l1.id},token:lou})).garden,l1.id);
  // Kim may no longer reach the bed lou moved into a garden she was not given.
  await get('/api/beds',b2.id,404,kim);
  assert.equal((await raw('PATCH','/api/beds/'+b1.id,{garden:'one'},kim)).status,400);

  // Groups: a crew's members receive the crew's grants.
  const crew=await call('POST','/api/crews',201,{body:{name:'Weekend crew'},token:kim});
  await get('/api/crews',crew.id,404,ned);
  const member=await call('POST','/api/crew-members',201,{body:{crew:crew.id,gardener:who.ned,level:'read'},token:kim});
  assert.deepEqual(await get('/api/crews',crew.id,200,ned),crew);
  await call('POST','/api/crew-members',403,{body:{crew:crew.id,gardener:who.lou,level:'read'},token:ned});
  await get('/api/gardens',g2.id,404,ned);
  const crewShare=await call('POST','/api/garden-crew-shares',201,{body:{garden:g2.id,crew:crew.id,level:'read'},token:kim});
  assert.deepEqual(await get('/api/gardens',g2.id,200,ned),g2);
  assert.deepEqual(await ids('/api/gardens',ned),[g2.id]);
  await call('POST','/api/beds',403,{body:{garden:g2.id,name:'Ned bed'},token:ned});
  // Naming a crew needs the authority to read it.
  await call('POST','/api/garden-crew-shares',400,{body:{garden:l1.id,crew:crew.id,level:'read'},token:lou});
  // A crew admin manages its members; a plain member does not.
  await call('PUT','/api/crew-members/{id}',200,{values:{id:member.id},body:{level:'admin'},token:kim});
  const louMember=await call('POST','/api/crew-members',201,{body:{crew:crew.id,gardener:who.lou,level:'read'},token:ned});
  await call('POST','/api/crew-members',403,{body:{crew:crew.id,gardener:who.sam,level:'read'},token:lou});
  await call('DELETE','/api/crew-members/{id}',204,{values:{id:louMember.id},token:ned});
  await call('PUT','/api/crew-members/{id}',200,{values:{id:member.id},body:{level:'read'},token:kim});

  // Revocation stops working on the next request.
  await call('DELETE','/api/crew-members/{id}',204,{values:{id:member.id},token:kim});
  await get('/api/gardens',g2.id,404,ned);
  await get('/api/crews',crew.id,404,ned);
  assert.deepEqual(await ids('/api/gardens',ned),[]);
  await call('DELETE','/api/garden-shares/{id}',204,{values:{id:share.id},token:kim});
  await get('/api/gardens',g1.id,404,lou);
  await get('/api/beds',b1.id,404,lou);
  await get('/api/notes',n1.id,404,lou);
  await call('PUT','/api/notes/{id}',404,{values:{id:n1.id},body:{text:'Too late'},token:lou});
  assert.deepEqual(await ids('/api/gardens',lou),[l1.id]);
  assert.deepEqual(await ids('/api/beds',lou),[b2.id]);

  // A steward holds admin on every garden.
  assert.deepEqual(await ids('/api/gardens',sam),[g1.id,g2.id,l1.id]);
  assert.equal((await call('PUT','/api/gardens/{id}',200,{values:{id:l1.id},body:{name:'Lou patch (checked)'},token:sam})).name,'Lou patch (checked)');
  await call('POST','/api/garden-shares',201,{body:{garden:l1.id,gardener:who.ned,level:'read'},token:sam});
  assert.deepEqual(await ids('/api/gardens',ned),[l1.id]);

  // Removing a garden removes its beds, notes and grants.
  const rival=await call('POST','/api/garden-shares',201,{body:{garden:g1.id,gardener:who.ned,level:'read'},token:kim});
  await call('DELETE','/api/gardens/{id}',204,{values:{id:g1.id},token:kim});
  assert.equal(sql('SELECT count(*) FROM bed WHERE garden='+g1.id)+'/'+sql('SELECT count(*) FROM note WHERE bed='+b1.id)+'/'+sql('SELECT count(*) FROM garden_share WHERE garden='+g1.id),'0/0/0');
  await get('/api/garden-shares',rival.id,404,kim);
  await call('DELETE','/api/crews/{id}',204,{values:{id:crew.id},token:kim});
  assert.equal(sql('SELECT count(*) FROM garden_crew_share WHERE id='+crewShare.id),'0');

  // Races: a revocation against a write by the grantee, and a removal against an addition.
  for(let i=0;i<6;i++){
    const g=await call('POST','/api/gardens',201,{body:{name:'Race '+i},token:kim});
    const s=await call('POST','/api/garden-shares',201,{body:{garden:g.id,gardener:who.lou,level:'write'},token:kim});
    const [rename,revoke]=await Promise.all([raw('PUT','/api/gardens/'+g.id,{name:'Lou '+i},lou),raw('DELETE','/api/garden-shares/'+s.id,undefined,kim)]);
    assert.ok([200,404].includes(rename.status)&&revoke.status===204,'revoke race '+i+': '+rename.status+'/'+revoke.status);
    await get('/api/gardens',g.id,404,lou);
    const [bed,removal]=await Promise.all([raw('POST','/api/beds',{garden:g.id,name:'late '+i},kim),raw('DELETE','/api/gardens/'+g.id,undefined,kim)]);
    assert.ok([201,400].includes(bed.status)&&removal.status===204,'removal race '+i+': '+bed.status+'/'+removal.status);
  }
  assert.equal(sql('SELECT count(*) FROM bed b LEFT JOIN garden g ON g.id=b.garden WHERE g.id IS NULL'),'0');
  assert.equal(sql('SELECT count(*) FROM note n LEFT JOIN bed b ON b.id=n.bed WHERE b.id IS NULL'),'0');

  // Restart: the state and the rules survive.
  const durable=state();
  docker('restart','app');await healthy();
  const again=(await call('POST','/api/gardeners/session',200,{body:{email:'lou@garden.test',password:'pass-lou-1234'}})).token;
  assert.equal(state(),durable);
  await get('/api/gardens',g2.id,404,again);
  assert.deepEqual(await ids('/api/gardens',again),[l1.id]);
  await call('POST','/api/beds',400,{body:{garden:g2.id,name:'After restart'},token:again});
  assert.equal(state(),durable);
  console.log('SHARED_GARDENS_OPENAPI_CHECKED '+conformant.n);
  console.log('SHARED_GARDENS_ACCESS_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

// F1 witness: one behaviour served by two transport profiles
// (examples/vnext/binding-canonical and binding-declared). The probe reads the
// verb, path and success status of every operation from the generated IR, runs
// the same scenario against either app, and checks requests and responses
// against the generated OpenAPI 3.1 document and the state in PostgreSQL:
// sign-up (201 or a declared 200), sign-in, the member's own profile, private
// bookings created (POST/201 or PUT/200), read by a renamed path parameter,
// edited (PATCH or POST, partial) and listed (limit/offset or page/size). The
// behaviour, authorization and storage must not depend on the profile, and
// the verb of the other profile must change nothing.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-declared-binding-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.ok(['ClubCanonical','ClubDeclared'].includes(ir.namespace));
const declared=ir.namespace==='ClubDeclared';
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const op=name=>{const o=ir.operations.find(x=>x.name===name);assert.ok(o,name);
  return {method:o.wire?.method??o.method,path:o.path,success:o.wire?.success??(o.statuses.includes(201)?201:200),canonical:o.method,page:o.wire?.page};};
const register=op('register'),signIn=op('signIn'),me=op('me'),book=op('book'),getBooking=op('getBooking'),change=op('changeBooking'),list=op('listBookings');
// The IR keeps the canonical behaviour; only the wire differs between profiles.
assert.deepEqual([register.canonical,book.canonical,change.canonical],['POST','POST','PATCH']);
assert.deepEqual(declared?[register.success,book.method,book.success,change.method,getBooking.path]:[register.success,book.method,book.success,change.method,getBooking.path],
  declared?[200,'PUT',200,'POST','/api/bookings/{booking}']:[201,'POST',201,'PATCH','/api/bookings/{code}']);
const key=getBooking.path.match(/\{(\w+)\}/)[1];

const project='pia_binding_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-binding-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'club_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'club_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const sql=q=>docker('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q).trim();
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const port=Number(env.PROTOCOLIA_HOST_PORT);
  const send=(method,path,body,headers={})=>new Promise((ok,ko)=>{
    const payload=body===undefined?undefined:JSON.stringify(body);
    const r=httpRequest({host:'127.0.0.1',port,path,method,agent:false,headers:{Connection:'close',...headers,...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{
      let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>ok({status:res.statusCode,text}));});
    r.on('error',ko);if(payload!==undefined)r.write(payload);r.end();});
  for(let i=0;;i++){try{if((await send('GET','/health')).status===200)break;}catch{}
    if(i>240)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  let calls=0;
  async function call(o,status,{values={},query,body,token,conform=true}={}){
    const path=o.path.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    if(conform&&status<300)spec.request(o.method,o.path,{query,body});
    const r=await send(o.method,path,body,token?{Authorization:'Bearer '+token}:{});
    assert.equal(r.status,status,o.method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,300));
    if(conform)spec.response(o.method,o.path,status,r.text);calls++;
    return r.text?JSON.parse(r.text):null;
  }
  const count=(t,where='')=>Number(sql('SELECT count(*) FROM '+t+(where?' WHERE '+where:'')));

  // Sign-up answers the declared success status; the password is never stored or echoed.
  const ana=await call(register,register.success,{body:{username:'ana',name:'Ana',password:'correct horse 1'}});
  assert.deepEqual(Object.keys(ana).sort(),['name','token','username']);
  const bob=await call(register,register.success,{body:{username:'bob',name:'Bob',password:'another pass 2'}});
  await call(register,409,{body:{username:'ana',name:'Again',password:'whatever 123'}});
  await call(register,400,{body:{username:'cy',name:'Cy',password:'short'},conform:false});
  await call(register,400,{body:{username:'cy',name:'Cy',password:'whatever 123',admin:true},conform:false});
  assert.equal(count('member'),2);
  assert.equal(count('protocolia_account_credential',"password_hash LIKE '%correct horse%'"),0);
  // Sign-in and the member's own profile.
  const signed=await call(signIn,200,{body:{username:'ana',password:'correct horse 1'}});
  assert.equal(signed.username,'ana');
  await call(signIn,401,{body:{username:'ana',password:'wrong password 1'}});
  assert.deepEqual({...await call(me,200,{token:signed.token}),token:undefined},{username:'ana',name:'Ana',token:undefined});
  assert.equal((await call(me,200,{token:bob.token})).username,'bob');
  await call(me,401,{conform:false});

  // Private bookings: created with the declared verb and success status.
  const made=[];
  for(let i=1;i<=7;i++)made.push(await call(book,book.success,{token:ana.token,body:{code:'A'+i,court:'C'+(i%3),players:1+i%4}}));
  assert.deepEqual(made[0],{code:'A1',owner:'ana',court:'C1',players:2});
  await call(book,book.success,{token:bob.token,body:{code:'B1',court:'C9',players:4}});
  await call(book,409,{token:bob.token,body:{code:'A1',court:'C9',players:4}});
  await call(book,400,{token:ana.token,body:{code:'X1',court:'C1',players:9},conform:false});
  await call(book,400,{token:ana.token,body:{code:'X2',court:'C1',players:2,owner:'bob'},conform:false});
  await call(book,401,{body:{code:'X3',court:'C1',players:2},conform:false});
  assert.equal(count('booking'),8);
  assert.equal(count('booking',"owner='ana'"),7);
  assert.equal(count('booking',"code LIKE 'X%'"),0);
  // The other profile's verb on the same paths changes nothing.
  const other=declared?'POST':'PUT';
  const stray=await send(other,'/api/bookings',{code:'Z1',court:'C1',players:2},{Authorization:'Bearer '+ana.token});
  assert.ok([404,405].includes(stray.status),'stray '+other+' -> '+stray.status);
  const strayEdit=await send(declared?'PATCH':'POST','/api/bookings/A1',{players:1},{Authorization:'Bearer '+ana.token});
  assert.ok([404,405].includes(strayEdit.status),'stray edit -> '+strayEdit.status);
  assert.equal(count('booking',"code='Z1'"),0);
  assert.equal(sql("SELECT players FROM booking WHERE code='A1'"),'2');

  // Read by the declared path parameter; another member's row is not visible.
  assert.deepEqual(await call(getBooking,200,{token:ana.token,values:{[key]:'A1'}}),made[0]);
  const hidden=await send('GET','/api/bookings/A1',undefined,{Authorization:'Bearer '+bob.token});
  assert.ok([403,404].includes(hidden.status),'foreign read -> '+hidden.status);
  await call(getBooking,404,{token:ana.token,values:{[key]:'none'}});

  // Partial edit with the declared verb; the absent field keeps its value.
  assert.deepEqual(await call(change,200,{token:ana.token,values:{[key]:'A1'},body:{players:3}}),{...made[0],players:3});
  assert.deepEqual(await call(change,200,{token:ana.token,values:{[key]:'A1'},body:{court:'C7'}}),{...made[0],players:3,court:'C7'});
  assert.equal(sql("SELECT court||'/'||players FROM booking WHERE code='A1'"),'C7/3');
  const foreignEdit=await send(change.method,'/api/bookings/A1',{players:1},{Authorization:'Bearer '+bob.token});
  assert.ok([403,404].includes(foreignEdit.status),'foreign edit -> '+foreignEdit.status);
  await call(change,400,{token:ana.token,values:{[key]:'A1'},body:{players:0},conform:false});
  await call(change,400,{token:ana.token,values:{[key]:'A1'},body:{owner:'bob'},conform:false});
  assert.equal(sql("SELECT owner||'/'||court||'/'||players FROM booking WHERE code='A1'"),'ana/C7/3');

  // Listing: only the member's own rows, in a stable order across pages.
  const walked=[];
  if(list.page){
    const p=list.page;
    for(let page=1;page<=3;page++){
      const r=await call(list,200,{token:ana.token,query:{[p.index]:String(page),[p.size]:'3'}});
      assert.equal(r[p.total],7);assert.equal(r[p.pages],3);assert.equal(r[p.number],page);assert.equal(r[p.sizeField],3);
      walked.push(...r[p.items].map(x=>x.code));
    }
    const d=await call(list,200,{token:ana.token});
    assert.equal(d[p.items].length,5);
    await call(list,400,{token:ana.token,query:{limit:'3'},conform:false});
    await call(list,400,{token:ana.token,query:{[p.size]:'21'},conform:false});
  }else{
    for(let offset=0;offset<7;offset+=3){
      const r=await call(list,200,{token:ana.token,query:{limit:'3',offset:String(offset)}});
      assert.equal(r.total,7);walked.push(...r.items.map(x=>x.code));
    }
    assert.equal((await call(list,200,{token:ana.token})).items.length,5);
    await call(list,400,{token:ana.token,query:{page:'1'},conform:false});
    await call(list,400,{token:ana.token,query:{limit:'21'},conform:false});
  }
  assert.deepEqual(walked.slice().sort(),['A1','A2','A3','A4','A5','A6','A7']);
  assert.equal(new Set(walked).size,7);
  await call(list,401,{conform:false});
  console.log('DECLARED_BINDING_OK '+target+' '+ir.namespace+' calls='+calls);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

// F2 witness for links kept together with their declared inverse
// (examples/vnext/linked-notes, a shared knowledge base, a domain outside the
// known evaluation systems). Checked against the generated OpenAPI 3.1
// document and PostgreSQL on either target: adding a link adds its inverse
// (and a symmetric link its mirror) in the same statement; a duplicate of
// either is refused (409) with nothing added, also when two requests race; a
// note never links to itself (400); the note linked to must exist and be
// readable (400) and the note linked from writable (403); removing either row
// removes both; removing a note removes its links and their inverses; links
// are reached through the note they start from; rows are never changed in
// place; revocation on the next request; restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-linked-notes-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'LinkedNotes');
assert.deepEqual(ir.entities.find(e=>e.name==='NoteLink').inverseLink,{source:'source',target:'target',kind:'kind',
  pairs:{cites:'cited_by',cited_by:'cites',replaces:'replaced_by',replaced_by:'replaces',related:'related'}});
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_links_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-links-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'links_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'links_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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

  const who={},tokens={};
  for(const name of ['ana','bo','cy','ed']){
    const email=name+'@notes.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/writers',201,{body:{email,displayName:name,password}}),{joined:true});
    who[name]=sql("SELECT id FROM writer WHERE email='"+email+"'");
  }
  sql("UPDATE writer SET role='editor' WHERE email='ed@notes.test'");
  const login=async name=>(await call('POST','/api/writers/session',200,{body:{email:name+'@notes.test',password:'pass-'+name+'-1234'}})).token;
  for(const name of ['ana','bo','cy','ed'])tokens[name]=await login(name);
  const {ana,bo,cy,ed}=tokens;
  const n1=await call('POST','/api/notebooks',201,{body:{title:'Ana'},token:ana});
  const n2=await call('POST','/api/notebooks',201,{body:{title:'Bo shared'},token:bo});
  const n3=await call('POST','/api/notebooks',201,{body:{title:'Bo private'},token:bo});
  const note=async(token,nb,title)=>(await call('POST','/api/notes',201,{body:{notebook:nb.id,title},token})).id;
  const a1=await note(ana,n1,'One'),a2=await note(ana,n1,'Two'),a3=await note(ana,n1,'Three');
  const b1=await note(bo,n2,'Shared'),b3=await note(bo,n3,'Private');
  await call('POST','/api/notebook-shares',201,{body:{notebook:n2.id,writer:who.ana,level:'read'},token:bo});
  // The stored pairs, read straight from PostgreSQL.
  const pairs=()=>sql("SELECT string_agg(source||'>'||target||':'||kind, ' ' ORDER BY source,target,kind) FROM note_link");
  const pairOf=(s,t,k)=>s+'>'+t+':'+k;
  const expect=new Set();
  const same=()=>assert.equal(pairs(),[...expect].sort((x,y)=>{const [a,b]=[x,y].map(v=>v.split(/[>:]/));return Number(a[0])-Number(b[0])||Number(a[1])-Number(b[1])||(a[2]<b[2]?-1:a[2]>b[2]?1:0);}).join(' '));
  const link=async(token,source,target,kind,status=201)=>call('POST','/api/note-links',status,{body:{source,target,kind},token});
  const inverse={cites:'cited_by',cited_by:'cites',replaces:'replaced_by',replaced_by:'replaces',related:'related'};
  const added=(s,t,k)=>{expect.add(pairOf(s,t,k));expect.add(pairOf(t,s,inverse[k]));};
  const removed=(s,t,k)=>{expect.delete(pairOf(s,t,k));expect.delete(pairOf(t,s,inverse[k]));};
  // A link adds its inverse; a symmetric link its mirror.
  const l1=await link(ana,a1,a2,'cites');added(a1,a2,'cites');same();
  assert.deepEqual([l1.source,l1.target,l1.kind],[a1,a2,'cites']);
  const back=await call('GET','/api/note-links',200,{query:{note:String(a2)},token:ana});
  assert.deepEqual(back.items.map(x=>[x.source,x.target,x.kind]),[[a2,a1,'cited_by']]);assert.equal(back.total,1);
  await link(ana,a1,a3,'related');added(a1,a3,'related');same();
  // Duplicates of either row, a self link, a missing or unreadable target,
  // an unwritable source and an unknown kind: refused, nothing added.
  await link(ana,a1,a2,'cites',409);await link(ana,a2,a1,'cited_by',409);await link(ana,a3,a1,'related',409);
  await link(ana,a1,a1,'related',400);
  await link(ana,a1,999999,'cites',400);
  await link(ana,a1,b3,'cites',400);
  await link(ana,b1,a1,'cites',403);
  assert.equal((await raw('POST','/api/note-links',{source:a1,target:a2,kind:'mentions'},ana)).status,400);
  same();
  // Linking to a note the caller may only read: the inverse is reached
  // through that note, so its owner sees it and the caller sees it too.
  const l3=await link(ana,a1,b1,'cites');added(a1,b1,'cites');same();
  const bos=await call('GET','/api/note-links/all',200,{token:bo});
  assert.deepEqual(bos.items.map(x=>[x.source,x.target,x.kind]),[[b1,a1,'cited_by']]);assert.equal(bos.total,1);
  assert.equal((await call('GET','/api/note-links/all',200,{token:ana})).total,6);
  // No access: nothing listed, a link answered as missing.
  assert.equal((await call('GET','/api/note-links/all',200,{token:cy})).total,0);
  await call('GET','/api/note-links/{id}',404,{values:{id:l1.id},token:cy});
  await call('DELETE','/api/note-links/{id}',404,{values:{id:l1.id},token:cy});
  assert.equal((await raw('GET','/api/note-links/all')).status,401);
  // Removing either row removes both: the owner of the linked note removes
  // the inverse it holds, the author removes the link it made.
  const bInverse=Number(sql('SELECT id FROM note_link WHERE source='+b1+' AND target='+a1));
  await call('DELETE','/api/note-links/{id}',204,{values:{id:bInverse},token:bo});removed(a1,b1,'cites');same();
  await call('GET','/api/note-links/{id}',404,{values:{id:l3.id},token:ana});
  const aInverse=Number(sql("SELECT id FROM note_link WHERE source="+a2+" AND target="+a1));
  await call('DELETE','/api/note-links/{id}',204,{values:{id:aInverse},token:ana});removed(a1,a2,'cites');same();
  // Two opposite requests racing for one pair: one wins, the other is a conflict.
  const race=await Promise.all([raw('POST','/api/note-links',{source:a1,target:a2,kind:'replaces'},ana),raw('POST','/api/note-links',{source:a2,target:a1,kind:'replaced_by'},ana)]);
  assert.deepEqual(race.map(r=>r.status).sort(),[201,409],race.map(r=>r.status+' '+r.text.slice(0,120)).join(' | '));
  added(a1,a2,'replaces');same();
  // Rows are never changed in place, even straight in PostgreSQL.
  assert.notEqual(psql("UPDATE note_link SET kind='related' WHERE source="+a1+" AND target="+a2).status,0);
  assert.notEqual(psql("UPDATE note_link SET target="+a3+" WHERE source="+a1+" AND target="+a2).status,0);
  assert.notEqual(psql("INSERT INTO note_link (source,target,kind) VALUES ("+a2+","+a2+",'related')").status,0);
  same();
  // Removing a note removes its links and their inverses.
  await call('DELETE','/api/notes/{id}',204,{values:{id:a3},token:ana});removed(a1,a3,'related');same();
  // Revocation on the next request: the note is no longer readable.
  const shareId=Number(sql('SELECT id FROM notebook_share WHERE notebook='+n2.id));
  await call('DELETE','/api/notebook-shares/{id}',204,{values:{id:shareId},token:bo});
  await link(ana,a1,b1,'related',400);same();
  // The editor sees every link; after a restart, the same.
  const before=await call('GET','/api/note-links/all',200,{query:{limit:'50'},token:ed});
  assert.equal(before.total,expect.size);
  docker('restart','app');await healthy();
  assert.deepEqual(await call('GET','/api/note-links/all',200,{query:{limit:'50'},token:await login('ed')}),before);
  same();
  console.log('LINKED_NOTES_OPENAPI_CHECKED '+conformant.n);
  console.log('LINKED_NOTES_INVERSE_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

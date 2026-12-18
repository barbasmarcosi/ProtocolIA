// F2 second witness for shared access and the hierarchy primitive
// (examples/vnext/shared-folders, an archive, a domain outside the known
// evaluation systems). Checked against the generated OpenAPI 3.1 document and
// PostgreSQL on either target: a level held on a folder is held on every
// folder below it, and only there; a folder never moves inside itself or below
// its descendants, even when two opposite moves race; moving needs write on
// the folder and on its new parent; the depth bound; levels from circles;
// documents reached through their folder; revocation on the next request; the
// curator override; removing a folder removes its subtree; the state survives
// an app restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-shared-folders-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'SharedFolders');
assert.deepEqual(ir.entities.find(e=>e.name==='Folder').accessVia,{field:'parent'});
assert.deepEqual(ir.entities.find(e=>e.name==='Document').accessVia,{field:'folder'});
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_folder_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-folder-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'folder_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'folder_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  const state=()=>sql("SELECT (SELECT coalesce(string_agg(id||':'||coalesce(parent::text,'-')||':'||title,',' ORDER BY id),'') FROM folder)||'|'||"+
    "(SELECT coalesce(string_agg(id||':'||folder||':'||title,',' ORDER BY id),'') FROM document)||'|'||(SELECT coalesce(string_agg(folder||':'||level,',' ORDER BY id),'') FROM folder_share)||'|'||"+
    "(SELECT coalesce(string_agg(circle||':'||level,',' ORDER BY id),'') FROM circle_member)||'|'||(SELECT coalesce(string_agg(folder||':'||circle||':'||level,',' ORDER BY id),'') FROM folder_circle_share)");

  const who={},tokens={};
  for(const name of ['ana','bo','cy','dee']){
    const email=name+'@archive.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/archivists',201,{body:{email,displayName:name,password}}),{enrolled:true});
    who[name]=sql("SELECT id FROM archivist WHERE email='"+email+"'");
  }
  sql("UPDATE archivist SET role='curator' WHERE email='dee@archive.test'");
  for(const name of ['ana','bo','cy','dee'])
    tokens[name]=(await call('POST','/api/archivists/session',200,{body:{email:name+'@archive.test',password:'pass-'+name+'-1234'}})).token;
  const {ana,bo,cy,dee}=tokens;

  // A tree kept by Ana: top > mid > leaf, plus a sibling folder.
  const top=await call('POST','/api/folders',201,{body:{title:'Top'},token:ana});
  assert.equal(top.keeper,who.ana);assert.equal(top.parent??null,null);
  const mid=await call('POST','/api/folders',201,{body:{title:'Mid',parent:top.id},token:ana});
  const leaf=await call('POST','/api/folders',201,{body:{title:'Leaf',parent:mid.id},token:ana});
  const side=await call('POST','/api/folders',201,{body:{title:'Side',parent:null},token:ana});
  assert.equal(mid.parent,top.id);assert.equal(leaf.parent,mid.id);
  const doc=await call('POST','/api/documents',201,{body:{folder:leaf.id,title:'Deed'},token:ana});
  // Bo sees nothing, counts nothing, names nothing.
  assert.deepEqual(await ids('/api/folders',bo),[]);
  assert.deepEqual(await ids('/api/documents',bo),[]);
  await get('/api/folders',leaf.id,404,bo);
  await call('POST','/api/folders',400,{body:{title:'Bo under top',parent:top.id},token:bo});
  await call('POST','/api/documents',400,{body:{folder:leaf.id,title:'Bo doc'},token:bo});

  // A read grant on Mid is inherited by Leaf and its documents, and only below Mid.
  const share=await call('POST','/api/folder-shares',201,{body:{folder:mid.id,archivist:who.bo,level:'read'},token:ana});
  assert.deepEqual(await ids('/api/folders',bo),[mid.id,leaf.id].sort((a,b)=>a-b));
  assert.deepEqual(await ids('/api/documents',bo),[doc.id]);
  await get('/api/folders',top.id,404,bo);await get('/api/folders',side.id,404,bo);
  await get('/api/documents',doc.id,200,bo);
  await call('PATCH','/api/folders/{id}',403,{values:{id:leaf.id},body:{title:'Bo leaf'},token:bo});
  await call('POST','/api/folders',403,{body:{title:'Bo child',parent:leaf.id},token:bo});
  await call('POST','/api/documents',403,{body:{folder:leaf.id,title:'Bo doc'},token:bo});
  // Write on Mid lets Bo add below Mid, rename Leaf and file documents there, but not remove Leaf (admin).
  await call('PUT','/api/folder-shares/{id}',200,{values:{id:share.id},body:{level:'write'},token:ana});
  const boChild=await call('POST','/api/folders',201,{body:{title:'Bo child',parent:leaf.id},token:bo});
  assert.equal(boChild.keeper,who.bo);
  await call('PATCH','/api/folders/{id}',200,{values:{id:leaf.id},body:{title:'Leaf 2'},token:bo});
  const boDoc=await call('POST','/api/documents',201,{body:{folder:leaf.id,title:'Bo doc'},token:bo});
  await call('DELETE','/api/folders/{id}',403,{values:{id:leaf.id},token:bo});
  await call('PUT','/api/documents/{id}',403,{values:{id:doc.id},body:{title:'Not mine'},token:bo});
  // Moving needs the new parent's write level: Top and Side are not Bo's to name.
  await call('PATCH','/api/folders/{id}',400,{values:{id:leaf.id},body:{parent:side.id},token:bo});
  await call('PATCH','/api/folders/{id}',400,{values:{id:leaf.id},body:{parent:top.id},token:bo});
  assert.equal(sql('SELECT parent FROM folder WHERE id='+leaf.id),String(mid.id));

  // No cycles: a folder never moves inside itself or its descendants.
  await call('PATCH','/api/folders/{id}',400,{values:{id:top.id},body:{parent:top.id},token:ana});
  await call('PATCH','/api/folders/{id}',400,{values:{id:top.id},body:{parent:leaf.id},token:ana});
  await call('PATCH','/api/folders/{id}',400,{values:{id:mid.id},body:{parent:boChild.id},token:ana});
  const cycle=await raw('PATCH','/api/folders/'+mid.id,{parent:leaf.id},ana);
  assert.equal(cycle.status,400);assert.match(cycle.text,/cycle/);
  assert.equal(sql('SELECT parent FROM folder WHERE id='+top.id),'');
  // A legal move: Side under Top; Bo has no access to it there (Top is not shared).
  await call('PATCH','/api/folders/{id}',200,{values:{id:side.id},body:{parent:top.id},token:ana});
  await get('/api/folders',side.id,404,bo);
  // Moving Leaf (with Bo's child and documents) out from under Mid removes Bo's inherited access.
  await call('PATCH','/api/folders/{id}',200,{values:{id:leaf.id},body:{parent:side.id},token:ana});
  // Bo keeps the subfolder they made (its keeper holds admin on it), but not Leaf or its documents.
  assert.deepEqual(await ids('/api/folders',bo),[mid.id,boChild.id].sort((a,b)=>a-b));
  assert.deepEqual(await ids('/api/documents',bo),[]);
  await get('/api/folders',leaf.id,404,bo);
  await get('/api/documents',boDoc.id,404,bo);
  await call('PATCH','/api/folders/{id}',200,{values:{id:leaf.id},body:{parent:mid.id},token:ana});
  assert.deepEqual(await ids('/api/folders',bo),[mid.id,leaf.id,boChild.id].sort((a,b)=>a-b));
  // To the top level and back.
  await call('PATCH','/api/folders/{id}',200,{values:{id:leaf.id},body:{parent:null},token:ana});
  assert.equal(sql('SELECT coalesce(parent::text,\'-\') FROM folder WHERE id='+leaf.id),'-');
  await call('PATCH','/api/folders/{id}',200,{values:{id:leaf.id},body:{parent:mid.id},token:ana});

  // Opposite moves racing: A under B and B under A; at most one wins, never a cycle.
  for(let i=0;i<6;i++){
    const a=await call('POST','/api/folders',201,{body:{title:'A'+i},token:ana});
    const b=await call('POST','/api/folders',201,{body:{title:'B'+i},token:ana});
    const [x,y]=await Promise.all([raw('PATCH','/api/folders/'+a.id,{parent:b.id},ana),raw('PATCH','/api/folders/'+b.id,{parent:a.id},ana)]);
    assert.ok([x.status,y.status].sort().join()==='200,400','race '+i+': '+x.status+'/'+y.status+' '+x.text+' '+y.text);
  }
  const cycles=sql("WITH RECURSIVE w(start,id,d) AS (SELECT id,parent,1 FROM folder WHERE parent IS NOT NULL UNION ALL SELECT w.start,f.parent,w.d+1 FROM w JOIN folder f ON f.id=w.id WHERE f.parent IS NOT NULL AND w.d<100) SELECT count(*) FROM w WHERE start=id");
  assert.equal(cycles,'0');

  // Depth bound: a chain of 32 is allowed, the 33rd level is refused, and moving a subtree past it too.
  let chain=[await call('POST','/api/folders',201,{body:{title:'D1'},token:ana})];
  for(let i=2;i<=32;i++)chain.push(await call('POST','/api/folders',201,{body:{title:'D'+i,parent:chain.at(-1).id},token:ana}));
  await call('POST','/api/folders',400,{body:{title:'D33',parent:chain.at(-1).id},token:ana});
  const deep=await raw('PATCH','/api/folders/'+mid.id,{parent:chain.at(-1).id},ana);
  assert.equal(deep.status,400);assert.match(deep.text,/depth/);
  // A grant at the root of the chain reaches the bottom.
  await call('POST','/api/folder-shares',201,{body:{folder:chain[0].id,archivist:who.cy,level:'read'},token:ana});
  await get('/api/folders',chain.at(-1).id,200,cy);

  // Circles: a circle's members inherit its grant down the tree.
  const circle=await call('POST','/api/circles',201,{body:{name:'Readers'},token:ana});
  await call('POST','/api/circle-members',201,{body:{circle:circle.id,archivist:who.cy,level:'read'},token:ana});
  const viaCircle=await call('POST','/api/folder-circle-shares',201,{body:{folder:top.id,circle:circle.id,level:'read'},token:ana});
  await get('/api/folders',leaf.id,200,cy);await get('/api/documents',doc.id,200,cy);
  await call('DELETE','/api/folder-circle-shares/{id}',204,{values:{id:viaCircle.id},token:ana});
  await get('/api/folders',leaf.id,404,cy);

  // Curator override reaches everything; revocation is effective on the next request.
  await get('/api/folders',leaf.id,200,dee);
  await call('PATCH','/api/folders/{id}',200,{values:{id:boChild.id},body:{title:'Curated'},token:dee});
  await call('DELETE','/api/folder-shares/{id}',204,{values:{id:share.id},token:ana});
  await get('/api/folders',leaf.id,404,bo);
  assert.deepEqual(await ids('/api/folders',bo),[boChild.id]);
  await get('/api/documents',boDoc.id,404,bo);

  // Removing a folder removes its whole subtree, documents and grants.
  await call('POST','/api/folder-shares',201,{body:{folder:leaf.id,archivist:who.cy,level:'read'},token:ana});
  await call('DELETE','/api/folders/{id}',204,{values:{id:top.id},token:ana});
  for(const f of [top,mid,leaf,side,boChild])assert.equal(sql('SELECT count(*) FROM folder WHERE id='+f.id),'0');
  assert.equal(sql('SELECT count(*) FROM document WHERE id IN ('+doc.id+','+boDoc.id+')'),'0');
  assert.equal(sql('SELECT count(*) FROM folder_share WHERE folder='+leaf.id),'0');

  // Restart: the state and the rules survive.
  const durable=state();
  docker('restart','app');await healthy();
  const again=(await call('POST','/api/archivists/session',200,{body:{email:'cy@archive.test',password:'pass-cy-1234'}})).token;
  assert.equal(state(),durable);
  await get('/api/folders',chain.at(-1).id,200,again);
  await call('POST','/api/folders',403,{body:{title:'Cy',parent:chain.at(-1).id},token:again});
  assert.equal(state(),durable);
  console.log('SHARED_FOLDERS_OPENAPI_CHECKED '+conformant.n);
  console.log('SHARED_FOLDERS_HIERARCHY_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

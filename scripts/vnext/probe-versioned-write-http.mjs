// S24 acceptance probe: database-enforced document revisions. Runs only
// against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-versioned-write-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]);
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const domain={VersionedPurchaseDraft:'drafts',VersionedSchedule:'schedules'}[ir.namespace];
assert.ok(domain,'unexpected contract '+ir.namespace);
const project='pia_version_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-version-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'version_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'version_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'version_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:domain+'.read'
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
}
function sql(statement){
  return spawnSync('docker',compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',statement),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000});
}
const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  for(let i=0;i<180;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).status===200)return;}catch{}await new Promise(r=>setTimeout(r,1000));}
  throw Error('Generated app not healthy');
}
const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  // Domain vocabulary only; every expectation below is the same for both.
  const d=domain==='drafts'?{root:'drafts',child:'draft-lines',fk:'draftCode',childPatch:'item',childValue:()=>({item:'widget',units:3}),patched:'bolt',table:'draft',childTable:'draft_line',fkColumn:'draft_code'}
                         :{root:'schedules',child:'meetings',fk:'scheduleCode',childPatch:'day',childValue:()=>({day:'MW',startMinute:600}),patched:'TH',table:'schedule',childTable:'meeting',fkColumn:'schedule_code'};
  async function call(role,method,path,{status,body,ifMatch}={}){
    const r=await fetch(base+'/api/'+path,{method,signal:AbortSignal.timeout(15000),
      headers:{...(role?{Authorization:basic(role)}:{}),...(body?{'Content-Type':'application/json'}:{}),...(ifMatch!==undefined?{'If-Match':ifMatch}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    if(status!==undefined)assert.equal(r.status,status,method+' '+path+' '+text.slice(0,300));
    return {status:r.status,etag:r.headers.get('etag'),revision:r.headers.get('x-protocolia-document-version'),body:text?JSON.parse(text):null};
  }
  const version=async code=>{const r=await call('READER','GET',d.root+'/'+code,{status:200});assert.equal(r.etag,'"'+r.body.documentVersion+'"');return r.body.documentVersion;};
  const tag=n=>'"'+n+'"';
  // Creation needs no revision and starts at 1.
  const created=await call('MANAGER','POST',d.root,{status:201,body:{code:'D1',title:'First'}});
  assert.equal(created.body.documentVersion,1);assert.equal(created.etag,tag(1));
  assert.equal(await version('D1'),1);
  // Missing, weak, list and stale revisions never change the document.
  await call('MANAGER','PATCH',d.root+'/D1/title',{status:428,body:{title:'x'}});
  await call('MANAGER','PATCH',d.root+'/D1/title',{status:400,body:{title:'x'},ifMatch:'W/"1"'});
  await call('MANAGER','PATCH',d.root+'/D1/title',{status:400,body:{title:'x'},ifMatch:'"1", "2"'});
  await call('MANAGER','PATCH',d.root+'/D1/title',{status:412,body:{title:'x'},ifMatch:tag(7)});
  assert.equal(await version('D1'),1);
  assert.equal((await call('READER','GET',d.root+'/D1',{status:200})).body.title,'First');
  const renamed=await call('MANAGER','PATCH',d.root+'/D1/title',{status:200,body:{title:'Second'},ifMatch:tag(1)});
  assert.equal(renamed.body.documentVersion,2);assert.equal(renamed.etag,tag(2));assert.equal(renamed.revision,'2');
  await call('MANAGER','PATCH',d.root+'/D1/title',{status:412,body:{title:'Lost'},ifMatch:tag(1)});
  assert.equal((await call('READER','GET',d.root+'/D1',{status:200})).body.title,'Second');
  // Every child write requires the document revision and invalidates drafts.
  await call('MANAGER','POST',d.child,{status:428,body:{code:'L1',[d.fk]:'D1',...d.childValue()}});
  await call('MANAGER','POST',d.child,{status:412,body:{code:'L1',[d.fk]:'D1',...d.childValue()},ifMatch:tag(1)});
  await call('READER','GET',d.child+'/L1',{status:404});
  // Child writes return the document revision they reached (S24b).
  assert.equal((await call('MANAGER','POST',d.child,{status:201,body:{code:'L1',[d.fk]:'D1',...d.childValue()},ifMatch:tag(2)})).revision,'3');
  assert.equal(await version('D1'),3);
  await call('MANAGER','PATCH',d.child+'/L1/'+d.childPatch,{status:412,body:{[d.childPatch]:d.patched},ifMatch:tag(2)});
  assert.equal((await call('MANAGER','PATCH',d.child+'/L1/'+d.childPatch,{status:200,body:{[d.childPatch]:d.patched},ifMatch:tag(3)})).revision,'4');
  assert.equal(await version('D1'),4);
  await call('MANAGER','POST',d.child,{status:201,body:{code:'L2',[d.fk]:'D1',...d.childValue()},ifMatch:tag(4)});
  await call('MANAGER','DELETE',d.child+'/L2',{status:412,ifMatch:tag(4)});
  assert.equal((await call('MANAGER','DELETE',d.child+'/L2',{status:204,ifMatch:tag(5)})).revision,'6');
  assert.equal(await version('D1'),6);
  // Authority is checked as before; a reader cannot write even with a revision.
  await call('READER','PATCH',d.root+'/D1/title',{status:403,body:{title:'x'},ifMatch:tag(6)});
  await call(null,'PATCH',d.root+'/D1/title',{status:401,body:{title:'x'},ifMatch:tag(6)});
  // Lost updates: ten writers holding the same revision, exactly one wins.
  for(const [label,attempt] of [
    ['rename',i=>call('MANAGER','PATCH',d.root+'/D1/title',{body:{title:'Race '+i},ifMatch:tag(6)})],
    ['child insert',i=>call('MANAGER','POST',d.child,{body:{code:'R'+i,[d.fk]:'D1',...d.childValue()},ifMatch:tag(7)})]]){
    const results=await Promise.all(Array.from({length:10},(_,i)=>attempt(i)));
    const codes=results.map(r=>r.status).sort();
    assert.equal(codes.filter(c=>c===200||c===201).length,1,label+' '+codes.join(','));
    assert.equal(codes.filter(c=>c===412).length,9,label+' '+codes.join(','));
  }
  assert.equal(await version('D1'),8);
  const lines=(await call('READER','GET',d.child+'?limit=50',{status:200})).body.items.filter(x=>x[d.fk]==='D1');
  assert.equal(lines.length,2,'exactly one raced child survived');
  // Transition with a revision; delete refuses stale revisions.
  const submitted=await call('MANAGER','POST',d.root+'/D1/submit',{status:200,ifMatch:tag(8)});
  assert.equal(submitted.body.status,'submitted');assert.equal(submitted.body.documentVersion,9);
  await call('MANAGER','POST',d.root,{status:201,body:{code:'D2',title:'Empty'}});
  await call('MANAGER','DELETE',d.root+'/D2',{status:412,ifMatch:tag(2)});
  await call('MANAGER','DELETE',d.root+'/D2',{status:204,ifMatch:tag(1)});
  await call('READER','GET',d.root+'/D2',{status:404});
  // The database itself refuses writes without the transaction revision,
  // and the document reference of a child cannot move.
  let r=sql("UPDATE "+d.table+" SET title='direct' WHERE code='D1'");
  assert.notEqual(r.status,0);assert.match(r.stderr,/Document revision required/);
  r=sql("INSERT INTO "+d.childTable+" (code,"+d.fkColumn+","+Object.keys(d.childValue()).map(k=>k.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase()).join(",")+") VALUES ('X1','D1',"+Object.values(d.childValue()).map(v=>typeof v==='string'?"'"+v+"'":v).join(",")+")");
  assert.notEqual(r.status,0);assert.match(r.stderr,/Document revision required/);
  r=sql("BEGIN; SELECT set_config('protocolia.if_match','9',true); UPDATE "+d.table+" SET title='direct' WHERE code='D1'; COMMIT;");
  assert.equal(r.status,0,r.stderr);
  r=sql("BEGIN; SELECT set_config('protocolia.if_match','10',true); INSERT INTO "+d.table+" (code,title,status) VALUES ('D3','Other','open'); UPDATE "+d.childTable+" SET "+d.fkColumn+"='D3' WHERE code='L1'; COMMIT;");
  assert.notEqual(r.status,0);assert.match(r.stderr,/Document reference is immutable/);
  r=sql("TRUNCATE "+d.childTable);
  assert.notEqual(r.status,0);
  assert.equal(await version('D1'),10);
  // S25 reset composed with revisions: one transaction removes every line and
  // renames the draft; a stale revision changes nothing.
  if(domain==='drafts'){
    await call('MANAGER','POST',d.root,{status:201,body:{code:'D4',title:'To clear'}});
    await call('MANAGER','POST',d.child,{status:201,body:{code:'C1',[d.fk]:'D4',...d.childValue()},ifMatch:tag(1)});
    await call('MANAGER','POST',d.child,{status:201,body:{code:'C2',[d.fk]:'D4',...d.childValue()},ifMatch:tag(2)});
    await call('MANAGER','POST',d.root+'/D4/clear',{status:412,ifMatch:tag(2)});
    await call('MANAGER','POST',d.root+'/D4/clear',{status:428});
    await call('READER','GET',d.child+'/C1',{status:200});
    const cleared=await call('MANAGER','POST',d.root+'/D4/clear',{status:200,ifMatch:tag(3)});
    assert.equal(cleared.body.title,'Untitled draft');assert.ok(cleared.body.documentVersion>3);
    assert.equal(cleared.etag,tag(cleared.body.documentVersion));
    assert.equal(await version('D4'),cleared.body.documentVersion);
    for(const c of ['C1','C2'])await call('READER','GET',d.child+'/'+c,{status:404});
    await call('READER','POST',d.root+'/D4/clear',{status:403,ifMatch:tag(cleared.body.documentVersion)});
  }
  // Restart: revisions persist.
  docker('up','--detach','--force-recreate','app');await ready(base);
  assert.equal(await version('D1'),10);
  await call('MANAGER','PATCH',d.root+'/D1/title',{status:412,body:{title:'x'},ifMatch:tag(9)});
  console.log('VERSIONED_WRITE_PASS',metadata.target,domain);
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}

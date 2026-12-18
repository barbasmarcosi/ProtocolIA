// F4.A witness (roadmap §6.A, criteria R01–R11): the collaborative project
// and task application of examples/vnext/team-projects, written with the
// general F2 primitives, checked case by case against
// docs/vnext/s33r/ACCEPTANCE.md on either target, against the generated
// OpenAPI 3.1 document and PostgreSQL. Every refusal is followed by a read of
// the stored state, so "nothing changed" is checked, not assumed. The last
// part restarts the app and repeats reads and refusals on the persisted data.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-team-projects-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'TeamProjects');
const task=ir.entities.find(e=>e.name==='Task');
assert.deepEqual(task.fields.find(f=>f.name==='assignees').referenceList,{target:'Person',key:'username',mode:'existing'});
assert.equal(task.fields.find(f=>f.name==='assignees').principalAccess,'read');
assert.equal(task.fields.find(f=>f.name==='doneAt').stampedWhen,'done');
assert.equal(ir.entities.find(e=>e.name==='Project').fields.find(f=>f.name==='archived').writeLock,true);
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_team_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-team-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'team_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'team_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  const status=async(method,path,body,token)=>(await raw(method,path,body,token)).status;
  // The stored state the refusals must leave untouched.
  const state=()=>[
    sql('SELECT id,founder,name FROM team ORDER BY id'),
    sql('SELECT team,person,level FROM team_member ORDER BY team,person'),
    sql('SELECT id,owner,parent,title,description,archived FROM project ORDER BY id'),
    sql('SELECT project,person,level FROM project_share ORDER BY project,person'),
    sql('SELECT project,team,level FROM project_team_share ORDER BY project,team'),
    sql('SELECT id,project,title,done,priority,percent_done,done_at FROM task ORDER BY id'),
    sql('SELECT owner_id,target_id,position FROM task__assignees ORDER BY owner_id,position'),
    sql('SELECT id,author,task,text FROM comment ORDER BY id'),
    sql('SELECT source,target,kind FROM task_relation ORDER BY source,target,kind')].join('\n--\n');
  let snapshot='';
  const keep=()=>{snapshot=state();};
  const same=()=>assert.equal(state(),snapshot);

  // R01: accounts.
  const tokens={},people=['ana','ben','cai','dee','eve'];
  for(const name of people){
    const made=await call('POST','/api/people',201,{body:{username:name,email:name+'@team.test',password:'pass-'+name+'-1234'}});
    assert.equal(made.username,name);assert.equal(made.email,name+'@team.test');assert.ok(made.token);
    assert.ok(!('password' in made)&&!JSON.stringify(made).includes('pass-'+name));
  }
  assert.ok(!sql("SELECT row_to_json(p)::text FROM person p WHERE username='ana'").includes('pass-ana-1234'));
  await call('POST','/api/people',409,{body:{username:'ana',email:'other@team.test',password:'pass-other-1234'}});
  await call('POST','/api/people',409,{body:{username:'anabel',email:'ana@team.test',password:'pass-other-1234'}});
  assert.equal(sql("SELECT count(*) FROM person WHERE username='anabel'"),'0');
  for(const name of people)tokens[name]=(await call('POST','/api/session',200,{body:{username:name,password:'pass-'+name+'-1234'}})).token;
  await call('POST','/api/session',401,{body:{username:'ana',password:'wrong-password-1'}});
  await call('POST','/api/session',401,{body:{username:'zed',password:'pass-zed-1234'}});
  const me=await call('GET','/api/me',200,{token:tokens.ana});
  assert.equal(me.username,'ana');assert.equal(me.email,'ana@team.test');
  assert.equal(await status('GET','/api/me'),401);
  assert.equal(await status('GET','/api/projects/all'),401);
  assert.equal(await status('POST','/api/projects',{title:'x'}),401);
  const {ana,ben,cai,dee,eve}=tokens;

  // R02: teams.
  const t1=await call('POST','/api/teams',201,{body:{name:'Core'},token:ana});
  assert.equal(t1.founder,'ana');
  await call('GET','/api/teams/{id}',404,{values:{id:t1.id},token:ben});
  assert.equal((await call('GET','/api/teams',200,{token:ben})).total,0);
  const eveIn=await call('POST','/api/team-members',201,{body:{team:t1.id,person:'eve',level:'read'},token:ana});
  const caiIn=await call('POST','/api/team-members',201,{body:{team:t1.id,person:'cai',level:'admin'},token:ana});
  keep();
  await call('POST','/api/team-members',403,{body:{team:t1.id,person:'dee',level:'read'},token:eve});same();
  await call('POST','/api/team-members',400,{body:{team:t1.id,person:'dee',level:'read'},token:ben});same();
  const deeIn=await call('POST','/api/team-members',201,{body:{team:t1.id,person:'dee',level:'read'},token:cai});
  await call('POST','/api/team-members',409,{body:{team:t1.id,person:'dee',level:'admin'},token:cai});
  await call('PUT','/api/team-members/{id}',200,{values:{id:eveIn.id},body:{level:'admin'},token:cai});
  await call('DELETE','/api/team-members/{id}',204,{values:{id:deeIn.id},token:eve});
  await call('PUT','/api/team-members/{id}',200,{values:{id:eveIn.id},body:{level:'read'},token:cai});
  // A member leaves on their own; another member's row is not theirs.
  const dee2=await call('POST','/api/team-members',201,{body:{team:t1.id,person:'dee',level:'read'},token:cai});
  keep();
  await call('DELETE','/api/team-members/{id}',403,{values:{id:caiIn.id},token:dee});same();
  await call('PUT','/api/team-members/{id}',403,{values:{id:dee2.id},body:{level:'admin'},token:dee});same();
  await call('DELETE','/api/team-members/{id}',204,{values:{id:dee2.id},token:dee});
  await call('GET','/api/teams/{id}',404,{values:{id:t1.id},token:dee});
  // The founder is the owner, not a member row: no row names her, the team keeps her.
  assert.equal(sql("SELECT count(*) FROM team_member WHERE person='ana'"),'0');
  await call('GET','/api/teams/{id}',200,{values:{id:t1.id},token:eve});

  // R03/R04: projects and their shares.
  assert.equal(await status('POST','/api/projects',{title:''},ana),400);
  const p1=await call('POST','/api/projects',201,{body:{title:'Launch',description:'first'},token:ana});
  assert.equal(p1.owner,'ana');assert.equal(p1.archived,false);assert.equal(p1.level,'admin');
  const benShare=await call('POST','/api/project-shares',201,{body:{project:p1.id,person:'ben',level:'read'},token:ana});
  await call('POST','/api/project-team-shares',201,{body:{project:p1.id,team:t1.id,level:'write'},token:ana});
  assert.equal((await call('GET','/api/projects/{id}',200,{values:{id:p1.id},token:ben})).level,'read');
  assert.equal((await call('GET','/api/projects/{id}',200,{values:{id:p1.id},token:cai})).level,'write');
  keep();
  await call('PATCH','/api/projects/{id}',403,{values:{id:p1.id},body:{title:'Mine'},token:ben});same();
  await call('POST','/api/project-shares',403,{body:{project:p1.id,person:'dee',level:'read'},token:ben});same();
  await call('POST','/api/project-shares',403,{body:{project:p1.id,person:'dee',level:'read'},token:cai});same();
  const deeShare=await call('POST','/api/project-shares',201,{body:{project:p1.id,person:'dee',level:'read'},token:ana});
  await call('GET','/api/projects/{id}',200,{values:{id:p1.id},token:dee});
  await call('DELETE','/api/project-shares/{id}',204,{values:{id:deeShare.id},token:ana});
  await call('GET','/api/projects/{id}',404,{values:{id:p1.id},token:dee});
  const renamed=await call('PATCH','/api/projects/{id}',200,{values:{id:p1.id},body:{title:'Launch plan'},token:cai});
  assert.equal(renamed.title,'Launch plan');assert.equal(renamed.level,'write');
  // R02 again: leaving the team ends the access it gave, on the next request.
  await call('GET','/api/projects/{id}',200,{values:{id:p1.id},token:eve});
  await call('DELETE','/api/team-members/{id}',204,{values:{id:eveIn.id},token:eve});
  await call('GET','/api/projects/{id}',404,{values:{id:p1.id},token:eve});

  // R04: a hierarchy; writing under a project needs write on it.
  const p2=await call('POST','/api/projects',201,{body:{title:'Docs',parent:p1.id},token:cai});
  assert.equal(p2.level,'admin');assert.equal(p2.owner,'cai');
  keep();
  await call('POST','/api/projects',403,{body:{title:'Side',parent:p1.id},token:ben});same();
  await call('PATCH','/api/projects/{id}',400,{values:{id:p1.id},body:{parent:p2.id},token:ana});same();
  await call('PATCH','/api/projects/{id}',400,{values:{id:p1.id},body:{parent:p1.id},token:ana});same();
  const p9=await call('POST','/api/projects',201,{body:{title:'Private'},token:dee});
  keep();
  await call('PATCH','/api/projects/{id}',400,{values:{id:p1.id},body:{parent:p9.id},token:ana});same();
  await call('POST','/api/project-shares',201,{body:{project:p9.id,person:'ana',level:'read'},token:dee});
  keep();
  await call('PATCH','/api/projects/{id}',403,{values:{id:p1.id},body:{parent:p9.id},token:ana});same();
  const p3=await call('POST','/api/projects',201,{body:{title:'Ops'},token:ana});
  await call('POST','/api/project-shares',201,{body:{project:p3.id,person:'cai',level:'write'},token:ana});

  // R05: tasks.
  const base={done:false,priority:3,percentDone:0};
  const t1a=await call('POST','/api/tasks',201,{body:{project:p1.id,title:'Write brief',...base,dueDate:'2027-03-01T12:00:00Z'},token:cai});
  assert.deepEqual(t1a.assignees,[]);assert.equal(t1a.doneAt??null,null);assert.equal(t1a.level,'write');
  keep();
  for(const body of [{project:p1.id,title:'',...base},{project:p1.id,title:'x',...base,priority:6},{project:p1.id,title:'x',...base,percentDone:101},
    {project:p1.id,title:'x',...base,priority:0},{project:999999,title:'x',...base}])
    assert.equal(await status('POST','/api/tasks',body,cai),400,JSON.stringify(body));
  same();
  await call('POST','/api/tasks',403,{body:{project:p1.id,title:'Read only',...base},token:ben});same();
  await call('POST','/api/tasks',400,{body:{project:p1.id,title:'Stranger',...base},token:dee});same();
  // The server stamps when a task is done; a client never writes the stamp.
  const done=await call('PATCH','/api/tasks/{id}',200,{values:{id:t1a.id},body:{done:true},token:cai});
  assert.ok(done.doneAt&&Date.parse(done.doneAt)>0);
  const again=await call('PATCH','/api/tasks/{id}',200,{values:{id:t1a.id},body:{percentDone:50},token:cai});
  assert.equal(again.doneAt,done.doneAt);
  const undone=await call('PATCH','/api/tasks/{id}',200,{values:{id:t1a.id},body:{done:false},token:cai});
  assert.equal(undone.doneAt??null,null);
  keep();
  assert.equal(await status('PATCH','/api/tasks/'+t1a.id,{doneAt:'2020-01-01T00:00:00Z'},cai),400);same();
  const sneaky=await raw('POST','/api/tasks',{project:p1.id,title:'Sneaky',...base,doneAt:'2020-01-01T00:00:00Z'},cai);
  if(sneaky.status===201){const id=JSON.parse(sneaky.text).id;assert.equal(sql('SELECT done_at IS NULL FROM task WHERE id='+id),'t');
    await call('DELETE','/api/tasks/{id}',204,{values:{id},token:cai});}
  else assert.equal(sneaky.status,400);
  same();
  // Moving a task needs write on the destination.
  const moved=await call('PATCH','/api/tasks/{id}',200,{values:{id:t1a.id},body:{project:p3.id},token:cai});
  assert.equal(moved.project,p3.id);
  await call('PATCH','/api/tasks/{id}',200,{values:{id:t1a.id},body:{project:p1.id},token:cai});
  keep();
  await call('PATCH','/api/tasks/{id}',403,{values:{id:t1a.id},body:{project:p9.id},token:ana});same();
  await call('PATCH','/api/tasks/{id}',400,{values:{id:t1a.id},body:{project:999999},token:cai});same();
  await call('PATCH','/api/tasks/{id}',400,{values:{id:t1a.id},body:{project:p9.id},token:cai});same();

  // R06: assignees, replaced as a whole; each must read the task.
  const two=await call('PUT','/api/tasks/{id}/assignees',200,{values:{id:t1a.id},body:{assignees:['ben','cai']},token:cai});
  assert.deepEqual(two.assignees,['ben','cai']);
  keep();
  await call('PUT','/api/tasks/{id}/assignees',400,{values:{id:t1a.id},body:{assignees:['cai','dee']},token:cai});same();
  await call('PUT','/api/tasks/{id}/assignees',400,{values:{id:t1a.id},body:{assignees:['cai','nobody']},token:cai});same();
  assert.equal(await status('PUT','/api/tasks/'+t1a.id+'/assignees',{assignees:['cai','cai']},cai),400);same();
  await call('PUT','/api/tasks/{id}/assignees',403,{values:{id:t1a.id},body:{assignees:['ben']},token:ben});same();
  await call('PUT','/api/tasks/{id}/assignees',404,{values:{id:t1a.id},body:{assignees:['ben']},token:dee});same();
  const one=await call('PUT','/api/tasks/{id}/assignees',200,{values:{id:t1a.id},body:{assignees:['cai']},token:cai});
  assert.deepEqual(one.assignees,['cai']);
  assert.deepEqual((await call('GET','/api/tasks/{id}',200,{values:{id:t1a.id},token:ben})).assignees,['cai']);
  // Comments: readers read, writers write, only the author edits or removes.
  const note=await call('POST','/api/comments',201,{body:{task:t1a.id,text:'Draft ready'},token:cai});
  assert.equal(note.author,'cai');
  keep();
  await call('POST','/api/comments',403,{body:{task:t1a.id,text:'From a reader'},token:ben});same();
  assert.deepEqual((await call('GET','/api/comments',200,{query:{task:String(t1a.id)},token:ben})).items.map(c=>c.id),[note.id]);
  await call('GET','/api/comments/{id}',200,{values:{id:note.id},token:ben});
  await call('GET','/api/comments/{id}',404,{values:{id:note.id},token:dee});
  await call('PUT','/api/comments/{id}',403,{values:{id:note.id},body:{text:'Not mine'},token:ana});same();
  await call('DELETE','/api/comments/{id}',403,{values:{id:note.id},token:ana});same();
  assert.equal((await call('PUT','/api/comments/{id}',200,{values:{id:note.id},body:{text:'Draft final'},token:cai})).text,'Draft final');

  // R07: relations kept with their inverse.
  const t1b=await call('POST','/api/tasks',201,{body:{project:p1.id,title:'Review brief',...base,priority:5},token:cai});
  const t9=await call('POST','/api/tasks',201,{body:{project:p9.id,title:'Hidden',...base},token:dee});
  const rel=await call('POST','/api/task-relations',201,{body:{source:t1a.id,target:t1b.id,kind:'blocking'},token:cai});
  assert.equal(sql('SELECT kind FROM task_relation WHERE source='+t1b.id+' AND target='+t1a.id),'blocked');
  await call('POST','/api/task-relations',201,{body:{source:t1a.id,target:t1b.id,kind:'related'},token:cai});
  assert.equal(sql("SELECT count(*) FROM task_relation WHERE kind='related'"),'2');
  keep();
  await call('POST','/api/task-relations',409,{body:{source:t1a.id,target:t1b.id,kind:'blocking'},token:cai});same();
  await call('POST','/api/task-relations',409,{body:{source:t1b.id,target:t1a.id,kind:'blocked'},token:cai});same();
  await call('POST','/api/task-relations',400,{body:{source:t1a.id,target:t1a.id,kind:'related'},token:cai});same();
  const hidden=await raw('POST','/api/task-relations',{source:t1a.id,target:t9.id,kind:'related'},cai);
  const missing=await raw('POST','/api/task-relations',{source:t1a.id,target:999999,kind:'related'},cai);
  assert.equal(hidden.status,400);assert.equal(missing.status,400);
  assert.equal(JSON.parse(hidden.text).message,JSON.parse(missing.text).message);same();
  await call('DELETE','/api/task-relations/{id}',204,{values:{id:rel.id},token:cai});
  assert.equal(sql("SELECT count(*) FROM task_relation WHERE kind IN ('blocking','blocked')"),'0');
  await call('POST','/api/task-relations',201,{body:{source:t1a.id,target:t1b.id,kind:'precedes'},token:cai});
  const gone=await call('POST','/api/tasks',201,{body:{project:p1.id,title:'Throwaway',...base},token:cai});
  await call('POST','/api/task-relations',201,{body:{source:gone.id,target:t1a.id,kind:'follows'},token:cai});
  await call('DELETE','/api/tasks/{id}',204,{values:{id:gone.id},token:cai});
  assert.equal(sql('SELECT count(*) FROM task_relation WHERE source='+gone.id+' OR target='+gone.id),'0');

  // R08: queries over readable projects only.
  const T=x=>'2027-0'+x+'-01T12:00:00Z';
  const more=[
    {project:p1.id,title:'Fix printer',description:'in lobby',done:false,priority:5,percentDone:10,dueDate:T(2)},
    {project:p1.id,title:'Order chairs',description:'printer room',done:true,priority:2,percentDone:100,dueDate:null},
    {project:p2.id,title:'Printer manual',description:null,done:false,priority:3,percentDone:0,dueDate:T(4)},
    {project:p3.id,title:'Ops review',description:'monthly',done:false,priority:4,percentDone:0,dueDate:null}];
  for(const b of more)await call('POST','/api/tasks',201,{body:b,token:cai});
  await call('PUT','/api/tasks/{id}/assignees',200,{values:{id:t1b.id},body:{assignees:['ben']},token:cai});
  const all=JSON.parse(sql("SELECT coalesce(json_agg(json_build_object('id',t.id,'project',t.project,'title',t.title,'description',t.description,'done',t.done,"+
    "'priority',t.priority,'percentDone',t.percent_done,'dueDate',t.due_date,'assignees',(SELECT coalesce(json_agg(a.target_id),'[]') FROM task__assignees a WHERE a.owner_id=t.id))),'[]') FROM task t"));
  const readable={ana:[p1.id,p2.id,p3.id,p9.id],ben:[p1.id,p2.id],cai:[p1.id,p2.id,p3.id],dee:[p9.id],eve:[]};
  const like=(v,s)=>v!=null&&v.toLowerCase().includes(s.toLowerCase());
  const cmp=(a,b)=>a==null&&b==null?0:a==null?1:b==null?-1:a<b?-1:a>b?1:0;
  function expected(who,q,keys=[]){
    let r=all.filter(t=>readable[who].includes(t.project));
    if(q.q!==undefined||q.inDescription!==undefined)r=r.filter(t=>(q.q!==undefined&&like(t.title,q.q))||(q.inDescription!==undefined&&like(t.description,q.inDescription)));
    if(q.project!==undefined)r=r.filter(t=>t.project===Number(q.project));
    if(q.done!==undefined)r=r.filter(t=>t.done===(q.done==='true'));
    if(q.priorities!==undefined)r=r.filter(t=>q.priorities.split(',').map(Number).includes(t.priority));
    if(q.dueBefore!==undefined||q.dueUnset!==undefined)r=r.filter(t=>(q.dueBefore!==undefined&&t.dueDate!=null&&Date.parse(t.dueDate)<=Date.parse(q.dueBefore))||
      (q.dueUnset!==undefined&&(q.dueUnset==='true'?t.dueDate==null:t.dueDate!=null)));
    if(q.assignee!==undefined)r=r.filter(t=>t.assignees.includes(q.assignee));
    return r.sort((a,b)=>{for(const [k,d] of keys){const c=k==='dueDate'?cmp(a.dueDate&&Date.parse(a.dueDate),b.dueDate&&Date.parse(b.dueDate)):cmp(a[k],b[k]);
      if(c!==0)return (a[k]==null)!==(b[k]==null)?c:c*d;}return a.id-b.id;}).map(t=>t.id);
  }
  const parse=s=>s===undefined?[]:s.split(',').map(k=>k.startsWith('-')?[k.slice(1),-1]:[k,1]);
  async function check(who,q){
    const page=await call('GET','/api/tasks',200,{query:{...q,limit:'50'},token:tokens[who]});
    const want=expected(who,q,parse(q.sort));
    assert.deepEqual(page.items.map(t=>t.id),want,who+' '+JSON.stringify(q));
    assert.equal(page.total,want.length);
    return want;
  }
  assert.equal((await check('eve',{})).length,0);
  await check('ben',{});await check('cai',{});await check('dee',{});
  assert.equal((await check('ben',{project:String(p9.id)})).length,0);
  assert.equal((await check('ben',{project:String(p3.id)})).length,0);
  assert.ok((await check('cai',{q:'printer',inDescription:'printer'})).length===3);
  await check('cai',{q:'PRINTER'});
  await check('cai',{done:'true'});
  await check('cai',{priorities:'4,5'});
  await check('cai',{dueBefore:T(3),dueUnset:'true'});
  await check('cai',{dueUnset:'false'});
  assert.deepEqual(await check('cai',{assignee:'ben'}),[t1b.id]);
  assert.deepEqual(await check('ben',{assignee:'cai'}),[t1a.id]);
  assert.equal((await check('cai',{assignee:'eve'})).length,0);
  await check('cai',{q:'printer',inDescription:'printer',done:'false',priorities:'3,5',dueBefore:T(3),dueUnset:'true'});
  await check('cai',{sort:'title'});await check('cai',{sort:'-priority,title'});
  await check('cai',{sort:'dueDate,-percentDone,title'});await check('ana',{sort:'done,-dueDate'});
  const order=expected('cai',{},parse('-priority'));const paged=[];
  for(let offset=0;offset<order.length;offset+=2){
    const p=await call('GET','/api/tasks',200,{query:{sort:'-priority',limit:'2',offset:String(offset)},token:cai});
    assert.equal(p.total,order.length);paged.push(...p.items.map(t=>t.id));
  }
  assert.deepEqual(paged,order);
  for(const q of [{priorities:'9'},{priorities:'3,3'},{done:'yes'},{sort:'owner'},{sort:'title,title'},{sort:'title,priority,dueDate,done'},
    {dueBefore:'soon'},{assignee:'x'},{q:''},{nope:'1'},{limit:'0'},{limit:'51'}])
    assert.equal(await status('GET','/api/tasks?'+new URLSearchParams(q),undefined,cai),400,JSON.stringify(q));
  // R04: the list of projects, each with the caller's level; archived ones on request.
  const levels=async(who,q={})=>Object.fromEntries((await call('GET','/api/projects',200,{query:{...q,limit:'50'},token:tokens[who]})).items.map(p=>[p.title,p.level]));
  assert.deepEqual(await levels('cai'),{'Launch plan':'write','Docs':'admin','Ops':'write'});
  assert.deepEqual(await levels('ben'),{'Launch plan':'read','Docs':'read'});
  assert.deepEqual(await levels('ana'),{'Launch plan':'admin','Docs':'admin','Ops':'admin','Private':'read'});
  assert.deepEqual(await levels('eve'),{});

  // R04: an archived project, and everything under it, refuses writes until unarchived.
  const arch=await call('PUT','/api/projects/{id}/archived',200,{values:{id:p1.id},body:{archived:true},token:ana});
  assert.equal(arch.archived,true);
  keep();
  await call('PATCH','/api/projects/{id}',403,{values:{id:p1.id},body:{title:'Again'},token:ana});same();
  await call('POST','/api/tasks',403,{body:{project:p1.id,title:'Late',...base},token:cai});same();
  await call('PATCH','/api/tasks/{id}',403,{values:{id:t1a.id},body:{priority:1},token:cai});same();
  await call('POST','/api/tasks',403,{body:{project:p2.id,title:'Child late',...base},token:cai});same();
  await call('POST','/api/projects',403,{body:{title:'Under archive',parent:p1.id},token:ana});same();
  await call('PATCH','/api/tasks/{id}',403,{values:{id:t1a.id},body:{project:p3.id},token:cai});same();
  await call('PUT','/api/tasks/{id}/assignees',403,{values:{id:t1a.id},body:{assignees:[]},token:cai});same();
  await call('PUT','/api/projects/{id}/archived',403,{values:{id:p1.id},body:{archived:false},token:ben});same();
  assert.deepEqual(await levels('cai',{archived:'true'}),{'Launch plan':'write'});
  assert.deepEqual(await levels('cai',{archived:'false'}),{'Docs':'admin','Ops':'write'});
  await call('PUT','/api/projects/{id}/archived',200,{values:{id:p1.id},body:{archived:false},token:ana});
  await call('PATCH','/api/tasks/{id}',200,{values:{id:t1a.id},body:{priority:1},token:cai});

  // R09: batches, all or nothing.
  const ids=all.filter(t=>[p1.id,p2.id].includes(t.project)).map(t=>t.id).filter(id=>id!==gone.id&&sql('SELECT count(*) FROM task WHERE id='+id)==='1');
  const batch=await call('POST','/api/tasks/batch',200,{body:{ids:[...ids].reverse(),changes:{priority:2}},token:cai});
  assert.deepEqual(batch.items.map(t=>[t.id,t.priority]),[...ids].reverse().map(id=>[id,2]));
  const t3=all.find(t=>t.project===p3.id).id;
  await call('PUT','/api/project-shares/{id}',200,{values:{id:benShare.id},body:{level:'write'},token:ana});
  await call('POST','/api/project-shares',201,{body:{project:p3.id,person:'ben',level:'read'},token:ana});
  keep();
  await call('POST','/api/tasks/batch',403,{body:{ids:[ids[0],t3],changes:{priority:4}},token:ben});same();
  await call('POST','/api/tasks/batch',400,{body:{ids:[ids[0],ids[1]],changes:{project:999999}},token:ben});same();
  await call('POST','/api/tasks/batch',404,{body:{ids:[ids[0],t9.id],changes:{priority:4}},token:ben});same();
  for(const body of [{ids:[],changes:{priority:1}},{ids:[ids[0],ids[0]],changes:{priority:1}},{ids:[ids[0]],changes:{priority:9}},{ids:[ids[0]],changes:{doneAt:T(1)}}])
    assert.equal(await status('POST','/api/tasks/batch',body,ben),400,JSON.stringify(body));
  same();
  const race=await Promise.all([raw('POST','/api/tasks/batch',{ids,changes:{percentDone:20}},cai),raw('POST','/api/tasks/batch',{ids:[...ids].reverse(),changes:{percentDone:80}},ben)]);
  assert.ok(race.every(r=>[200,409].includes(r.status))&&race.some(r=>r.status===200),race.map(r=>r.status+' '+r.text.slice(0,120)).join(' | '));
  const values=sql('SELECT DISTINCT percent_done FROM task WHERE id IN ('+ids.join(',')+')');
  assert.ok(['20','80'].includes(values),values);

  // R04: deleting a project removes its tree, tasks, links and shares; nothing is orphaned.
  const doomed=await call('POST','/api/projects',201,{body:{title:'Doomed'},token:ana});
  const child=await call('POST','/api/projects',201,{body:{title:'Doomed child',parent:doomed.id},token:ana});
  const dt=await call('POST','/api/tasks',201,{body:{project:child.id,title:'Doomed task',...base},token:ana});
  await call('POST','/api/comments',201,{body:{task:dt.id,text:'bye'},token:ana});
  await call('POST','/api/project-shares',201,{body:{project:child.id,person:'ben',level:'read'},token:ana});
  await call('POST','/api/project-team-shares',201,{body:{project:doomed.id,team:t1.id,level:'read'},token:ana});
  await call('PUT','/api/tasks/{id}/assignees',200,{values:{id:dt.id},body:{assignees:['ben']},token:ana});
  await call('POST','/api/task-relations',201,{body:{source:dt.id,target:t1a.id,kind:'related'},token:ana});
  await call('DELETE','/api/projects/{id}',404,{values:{id:doomed.id},token:ben});
  await call('DELETE','/api/projects/{id}',403,{values:{id:doomed.id},token:cai});
  await call('DELETE','/api/projects/{id}',204,{values:{id:doomed.id},token:ana});
  assert.equal(sql('SELECT count(*) FROM project WHERE id IN ('+doomed.id+','+child.id+')'),'0');
  assert.equal(sql('SELECT (SELECT count(*) FROM task WHERE id='+dt.id+')+(SELECT count(*) FROM comment WHERE task='+dt.id+')+(SELECT count(*) FROM task__assignees WHERE owner_id='+dt.id+
    ')+(SELECT count(*) FROM task_relation WHERE source='+dt.id+' OR target='+dt.id+')+(SELECT count(*) FROM project_share WHERE project='+child.id+')+(SELECT count(*) FROM project_team_share WHERE project='+doomed.id+')'),'0');

  // R11: restart on the persisted data; the same reads and the same refusals.
  keep();
  const beforeTasks=await call('GET','/api/tasks',200,{query:{sort:'-priority,title',limit:'50'},token:cai});
  const beforeProjects=await call('GET','/api/projects',200,{query:{limit:'50'},token:ben});
  docker('restart','app');await healthy();
  same();
  const cai2=(await call('POST','/api/session',200,{body:{username:'cai',password:'pass-cai-1234'}})).token;
  const ben2=(await call('POST','/api/session',200,{body:{username:'ben',password:'pass-ben-1234'}})).token;
  assert.deepEqual(await call('GET','/api/tasks',200,{query:{sort:'-priority,title',limit:'50'},token:cai2}),beforeTasks);
  assert.deepEqual(await call('GET','/api/projects',200,{query:{limit:'50'},token:ben2}),beforeProjects);
  await call('PUT','/api/tasks/{id}/assignees',400,{values:{id:t1a.id},body:{assignees:['dee']},token:cai2});
  await call('POST','/api/project-shares',403,{body:{project:p1.id,person:'eve',level:'read'},token:cai2});
  await call('GET','/api/projects/{id}',404,{values:{id:p9.id},token:cai2});
  await call('POST','/api/task-relations',409,{body:{source:t1a.id,target:t1b.id,kind:'related'},token:cai2});
  same();
  console.log('TEAM_PROJECTS_OPENAPI_CHECKED '+conformant.n);
  console.log('TEAM_PROJECTS_ACCEPTANCE_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

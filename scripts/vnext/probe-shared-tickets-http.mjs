// F2 witness for composable queries over shared rows
// (examples/vnext/shared-tickets, a help desk, a domain outside the known
// evaluation systems). Checked against the generated OpenAPI 3.1 document and
// PostgreSQL on either target. The expected pages are computed here from the
// rows the probe created, independently of the generated SQL: only tickets
// of desks the caller may read are paged and counted; a text search over the
// title or the notes (OR); a list of statuses (in); a boolean; a lowest
// priority; a due date before a moment or unset (OR); every group and filter
// together (AND); the default and caller-chosen orders with the identity as
// tie-break; stable pages; invalid input refused with 400 and nothing read;
// revocation on the next request; supervisor override; restart. F2 second
// witness (team-projects is the first) of a paused desk locking its tickets,
// the caller's level on each desk, an agent leaving a share given to them,
// watchers who must write on the desk when named, and the search by watcher.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-shared-tickets-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'SharedTickets');
assert.deepEqual(ir.entities.find(e=>e.name==='Ticket').accessVia,{field:'desk'});
const search=ir.operations.find(o=>o.name==='searchTickets');
assert.deepEqual(search.behavior.sortable,{parameter:'sort',fields:['title','priority','dueAt','status']});
assert.deepEqual(search.behavior.filters.filter(f=>f.group).map(f=>f.parameter+':'+f.group),['q:text','inNotes:text','dueBefore:due','dueUnset:due']);
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_ticket_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-ticket-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'ticket_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'ticket_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  for(const name of ['ana','bo','cy','sue']){
    const email=name+'@desk.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/agents',201,{body:{email,displayName:name,password}}),{joined:true});
    who[name]=sql("SELECT id FROM agent WHERE email='"+email+"'");
  }
  sql("UPDATE agent SET role='supervisor' WHERE email='sue@desk.test'");
  for(const name of ['ana','bo','cy','sue'])
    tokens[name]=(await call('POST','/api/agents/session',200,{body:{email:name+'@desk.test',password:'pass-'+name+'-1234'}})).token;
  const {ana,bo,cy,sue}=tokens;

  const deskA=await call('POST','/api/desks',201,{body:{name:'Front'},token:ana});
  const deskB=await call('POST','/api/desks',201,{body:{name:'Back'},token:bo});
  const T=x=>'2027-0'+x+'-01T10:00:00Z';
  const seed=[
    [ana,deskA,{title:'Printer jam',notes:'tray two',status:'open',urgent:true,priority:5,dueAt:T(1)}],
    [ana,deskA,{title:'Badge reader',notes:null,status:'waiting',urgent:false,priority:2,dueAt:null}],
    [ana,deskA,{title:'Wifi drops',notes:'printer floor',status:'open',urgent:false,priority:3,dueAt:T(3)}],
    [ana,deskA,{title:'Chair broken',status:'closed',urgent:true,priority:1}],
    [ana,deskA,{title:'Printer toner',notes:'order more',status:'waiting',urgent:true,priority:3,dueAt:T(2)}],
    [ana,deskA,{title:'Ac noise',notes:'Printer room',status:'open',urgent:false,priority:4,dueAt:null}],
    [bo,deskB,{title:'Printer secret',notes:'printer',status:'open',urgent:true,priority:5,dueAt:T(1)}],
    [bo,deskB,{title:'Door code',status:'open',urgent:false,priority:2}],
  ];
  const rows=[];
  for(const [token,desk,t] of seed){
    const made=await call('POST','/api/tickets',201,{body:{desk:desk.id,...t},token});
    rows.push({...made,notes:made.notes??null,dueAt:made.dueAt??null});
  }
  // The oracle: the same criteria evaluated over the rows the probe created.
  const readable={ana:[deskA.id],bo:[deskB.id],cy:[],sue:[deskA.id,deskB.id]};
  const like=(v,s)=>v!=null&&v.toLowerCase().includes(s.toLowerCase());
  const cmp=(a,b)=>a==null&&b==null?0:a==null?1:b==null?-1:a<b?-1:a>b?1:0;
  function expected(who,q,sortKeys){
    let r=rows.filter(t=>readable[who].includes(t.desk));
    if(q.q!==undefined||q.inNotes!==undefined)r=r.filter(t=>(q.q!==undefined&&like(t.title,q.q))||(q.inNotes!==undefined&&like(t.notes,q.inNotes)));
    if(q.desk!==undefined)r=r.filter(t=>t.desk===Number(q.desk));
    if(q.status!==undefined)r=r.filter(t=>q.status.split(',').includes(t.status));
    if(q.urgent!==undefined)r=r.filter(t=>t.urgent===(q.urgent==='true'));
    if(q.priorityFrom!==undefined)r=r.filter(t=>t.priority>=Number(q.priorityFrom));
    if(q.dueBefore!==undefined||q.dueUnset!==undefined)r=r.filter(t=>(q.dueBefore!==undefined&&t.dueAt!=null&&Date.parse(t.dueAt)<=Date.parse(q.dueBefore))||
      (q.dueUnset!==undefined&&(q.dueUnset==='true'?t.dueAt==null:t.dueAt!=null)));
    const keys=sortKeys??[['priority',-1]];
    return r.sort((a,b)=>{for(const [k,d] of keys){const c=k==='dueAt'?cmp(a.dueAt&&Date.parse(a.dueAt),b.dueAt&&Date.parse(b.dueAt)):cmp(a[k],b[k]);
      if(c!==0)return (a[k]==null)!==(b[k]==null)?c:c*d;}return a.id-b.id;}).map(t=>t.id);
  }
  const parse=s=>s===undefined?undefined:s.split(',').map(k=>k.startsWith('-')?[k.slice(1),-1]:[k,1]);
  async function check(who,q){
    const page=await call('GET','/api/tickets',200,{query:{...q,limit:'50'},token:tokens[who]});
    const want=expected(who,q,parse(q.sort));
    assert.deepEqual(page.items.map(t=>t.id),want,who+' '+JSON.stringify(q));
    assert.equal(page.total,want.length);
    return want;
  }
  const A=rows.filter(t=>t.desk===deskA.id).map(t=>t.id),B=rows.filter(t=>t.desk===deskB.id).map(t=>t.id);
  // Only readable desks, in the page and in the total.
  assert.equal((await check('cy',{})).length,0);
  assert.deepEqual((await check('ana',{})).slice().sort((a,b)=>a-b),A);
  assert.deepEqual((await check('bo',{})).slice().sort((a,b)=>a-b),B);
  assert.equal((await check('sue',{})).length,rows.length);
  // Naming another desk reveals nothing.
  assert.equal((await check('ana',{desk:String(deskB.id)})).length,0);
  // Text: title OR notes; each alone.
  const both=await check('ana',{q:'printer',inNotes:'printer'});
  assert.ok(both.length===4);
  assert.equal((await check('ana',{q:'printer'})).length,2);
  assert.equal((await check('ana',{inNotes:'PRINTER'})).length,2);
  assert.equal((await check('ana',{q:'100%'})).length,0);
  // Lists, booleans, bounds and the due group.
  await check('ana',{status:'open,waiting'});
  await check('ana',{status:'closed'});
  await check('ana',{urgent:'true'});
  await check('ana',{urgent:'false',priorityFrom:'3'});
  await check('ana',{dueBefore:'2027-02-15T00:00:00Z',dueUnset:'true'});
  await check('ana',{dueUnset:'false'});
  await check('ana',{dueBefore:'2027-02-15T00:00:00Z'});
  // Everything together: (title OR notes) AND status AND urgent AND (due before OR unset).
  const mix=await check('ana',{q:'printer',inNotes:'printer',status:'open,waiting',urgent:'true',dueBefore:'2027-01-31T00:00:00Z',dueUnset:'true'});
  assert.equal(mix.length,1);
  // Orders chosen by the caller, the identity breaking ties.
  await check('ana',{sort:'title'});
  await check('ana',{sort:'-priority,title'});
  await check('ana',{sort:'dueAt'});
  await check('ana',{sort:'-dueAt,priority'});
  await check('sue',{sort:'status,-priority,title'});
  await check('ana',{sort:'priority'});
  // Stable pages: two-row pages over the same order give the whole list once.
  const all=expected('sue',{},parse('status'));
  const paged=[];
  for(let offset=0;offset<all.length;offset+=2){
    const p=await call('GET','/api/tickets',200,{query:{sort:'status',limit:'2',offset:String(offset)},token:sue});
    assert.equal(p.total,all.length);paged.push(...p.items.map(t=>t.id));
  }
  assert.deepEqual(paged,all);
  // Invalid input: refused before anything is read.
  for(const q of [{status:'lost'},{status:'open,open'},{status:'open,'},{status:Array(21).fill('open').join(',')},{urgent:'yes'},{priorityFrom:'9'},
    {sort:'keeper'},{sort:'-title,title'},{sort:'title,priority,dueAt,status'},{sort:''},{sort:'id'},{dueBefore:'yesterday'},{dueUnset:'1'},{q:''},{nope:'1'}]){
    const r=await raw('GET','/api/tickets?'+new URLSearchParams(q),undefined,ana);
    assert.equal(r.status,400,JSON.stringify(q)+' -> '+r.status+' '+r.text.slice(0,200));
  }
  assert.equal((await raw('GET','/api/tickets?status=open')).status,401);
  // Sharing and revocation take effect on the next request.
  const share=await call('POST','/api/desk-shares',201,{body:{desk:deskA.id,agent:who.cy,level:'read'},token:ana});
  readable.cy=[deskA.id];
  await check('cy',{q:'printer',inNotes:'printer',sort:'-priority,title'});
  await call('DELETE','/api/desk-shares/{id}',204,{values:{id:share.id},token:ana});
  readable.cy=[];
  assert.equal((await check('cy',{status:'open,waiting,closed'})).length,0);
  // F2 batches: each ticket needs the level the single request needs; the
  // first refusal (also after earlier tickets were written) leaves all unchanged.
  const state=()=>sql('SELECT id,desk,title,status,urgent,priority FROM ticket ORDER BY id');
  let snapshot=state();
  const same=()=>assert.equal(state(),snapshot);
  const [a1,a2]=[rows[0].id,rows[1].id],[b1,b2]=[rows[6].id,rows[7].id];
  const readB=await call('POST','/api/desk-shares',201,{body:{desk:deskB.id,agent:who.ana,level:'read'},token:bo});
  await call('POST','/api/tickets/batch/change',403,{body:{ids:[b1,a1],changes:{status:'closed'}},token:ana});same();
  await call('POST','/api/tickets/batch/drop',403,{body:{ids:[a2,b2]},token:ana});same();
  await call('POST','/api/tickets/batch/change',404,{body:{ids:[a1],changes:{status:'closed'}},token:cy});same();
  for(const body of [{ids:[a1],changes:{desk:deskB.id}},{ids:[a1],changes:{status:'lost'}},{ids:[a1,a1],changes:{urgent:true}},{ids:[],changes:{urgent:true}}])
    assert.equal((await raw('POST','/api/tickets/batch/change',body,ana)).status,400,JSON.stringify(body));
  same();
  await call('DELETE','/api/desk-shares/{id}',204,{values:{id:readB.id},token:bo});
  await call('POST','/api/tickets/batch/change',404,{body:{ids:[a1,b1],changes:{status:'closed'}},token:ana});same();
  await call('POST','/api/desk-shares',201,{body:{desk:deskB.id,agent:who.ana,level:'write'},token:bo});
  const closed=await call('POST','/api/tickets/batch/change',200,{body:{ids:[b1,a1],changes:{status:'closed',priority:1}},token:ana});
  assert.deepEqual(closed.items.map(t=>[t.id,t.status,t.priority]),[[b1,'closed',1],[a1,'closed',1]]);
  await call('POST','/api/tickets/batch/drop',204,{body:{ids:[b2,a2]},token:ana});
  assert.equal(sql('SELECT count(*) FROM ticket WHERE id IN ('+[a2,b2].join(',')+')'),'0');
  snapshot=state();
  // F2: the caller's level on each desk, a paused desk, watchers and leaving.
  const locks=()=>sql('SELECT id,paused FROM desk ORDER BY id')+'|'+sql('SELECT owner_id,target_id,position FROM ticket__watchers ORDER BY 1,3');
  let locked=locks();
  const kept=()=>{same();assert.equal(locks(),locked);};
  assert.equal((await call('GET','/api/desks/{id}',200,{values:{id:deskA.id},token:ana})).level,'admin');
  assert.equal((await call('GET','/api/desks/{id}',200,{values:{id:deskB.id},token:ana})).level,'write');
  const cyRead=await call('POST','/api/desk-shares',201,{body:{desk:deskA.id,agent:who.cy,level:'read'},token:ana});
  const deskAs=async t=>(await call('GET','/api/desks',200,{token:t})).items.map(d=>[d.id,d.level]);
  assert.deepEqual(await deskAs(cy),[[deskA.id,'read']]);
  assert.deepEqual(await deskAs(ana),[[deskA.id,'admin'],[deskB.id,'write']]);
  const [w1,w2]=[rows[2].id,rows[4].id];
  // Watchers must write on the desk when named; a refusal changes nothing.
  for(const watchers of [[who.cy],[who.ana,who.bo],['00000000-0000-0000-0000-000000000000']]){
    assert.equal((await raw('PUT','/api/tickets/'+w1+'/watchers',{watchers},ana)).status,400,JSON.stringify(watchers));kept();}
  assert.equal((await raw('PUT','/api/tickets/'+w1+'/watchers',{watchers:[who.ana,who.ana]},ana)).status,400);kept();
  await call('PUT','/api/tickets/{id}/watchers',404,{values:{id:w1},body:{watchers:[who.bo]},token:bo});kept();
  await call('PUT','/api/tickets/{id}/watchers',403,{values:{id:w1},body:{watchers:[]},token:cy});kept();
  assert.deepEqual((await call('PUT','/api/tickets/{id}/watchers',200,{values:{id:w1},body:{watchers:[who.ana]},token:ana})).watchers,[who.ana]);
  await call('DELETE','/api/desk-shares/{id}',204,{values:{id:cyRead.id},token:ana});
  const cyWrite=await call('POST','/api/desk-shares',201,{body:{desk:deskA.id,agent:who.cy,level:'write'},token:ana});
  assert.deepEqual((await call('PUT','/api/tickets/{id}/watchers',200,{values:{id:w2},body:{watchers:[who.cy,who.ana]},token:cy})).watchers,[who.cy,who.ana]);
  assert.deepEqual((await call('PUT','/api/tickets/{id}/watchers',200,{values:{id:b1},body:{watchers:[who.bo,who.ana]},token:bo})).watchers,[who.bo,who.ana]);
  assert.deepEqual((await call('GET','/api/tickets/{id}',200,{values:{id:w2},token:ana})).watchers,[who.cy,who.ana]);
  const watched=async(t,agent)=>(await call('GET','/api/tickets',200,{query:{watcher:agent,limit:'50'},token:t})).items.map(x=>x.id).sort((a,b)=>a-b);
  assert.deepEqual(await watched(ana,who.ana),[w1,w2,b1].sort((a,b)=>a-b));
  assert.deepEqual(await watched(cy,who.ana),[w1,w2].sort((a,b)=>a-b));
  // Naming an agent who watches only another desk's tickets reveals nothing.
  assert.deepEqual(await watched(cy,who.bo),[]);
  const page=await call('GET','/api/tickets',200,{query:{watcher:who.cy,status:'open,waiting,closed',limit:'50'},token:sue});
  assert.deepEqual([page.total,page.items.map(x=>x.id)],[1,[w2]]);
  for(const q of [{watcher:'short'},{watcher:'x'.repeat(37)}])
    assert.equal((await raw('GET','/api/tickets?'+new URLSearchParams(q),undefined,ana)).status,400,JSON.stringify(q));
  locked=locks();snapshot=state();
  // A paused desk keeps its tickets as they are and takes no new share; shares may still be dropped; a reader cannot pause.
  const cyB=await call('POST','/api/desk-shares',201,{body:{desk:deskB.id,agent:who.cy,level:'read'},token:bo});
  await call('PUT','/api/desks/{id}/paused',403,{values:{id:deskB.id},body:{paused:true},token:cy});kept();
  const boA=await call('POST','/api/desk-shares',201,{body:{desk:deskA.id,agent:who.bo,level:'read'},token:ana});
  const paused=await call('PUT','/api/desks/{id}/paused',200,{values:{id:deskA.id},body:{paused:true},token:cy});
  assert.deepEqual([paused.paused,paused.level],[true,'write']);
  locked=locks();
  await call('PATCH','/api/tickets/{id}',403,{values:{id:w1},body:{priority:4},token:ana});kept();
  await call('POST','/api/tickets/batch/change',403,{body:{ids:[b1,w1],changes:{urgent:false}},token:ana});kept();
  await call('POST','/api/tickets/batch/drop',403,{body:{ids:[w2]},token:sue});kept();
  await call('PUT','/api/tickets/{id}/watchers',403,{values:{id:w1},body:{watchers:[]},token:ana});kept();
  await call('POST','/api/tickets',403,{body:{desk:deskA.id,title:'Late',status:'open',urgent:false,priority:1},token:ana});kept();
  await call('DELETE','/api/tickets/{id}',403,{values:{id:w1},token:ana});kept();
  assert.equal((await call('GET','/api/tickets/{id}',200,{values:{id:w1},token:cy})).id,w1);
  await call('POST','/api/desk-shares',403,{body:{desk:deskA.id,agent:who.sue,level:'read'},token:ana});kept();
  await call('DELETE','/api/desk-shares/{id}',204,{values:{id:boA.id},token:bo});
  await call('GET','/api/desks/{id}',404,{values:{id:deskA.id},token:bo});
  // The other desk is not locked.
  await call('PATCH','/api/tickets/{id}',200,{values:{id:b1},body:{priority:2},token:ana});
  assert.equal((await call('PUT','/api/desks/{id}/paused',200,{values:{id:deskA.id},body:{paused:false},token:ana})).paused,false);
  await call('PATCH','/api/tickets/{id}',200,{values:{id:w1},body:{priority:4},token:ana});
  // An agent leaves a share given to them; not one given to someone else.
  const boA2=await call('POST','/api/desk-shares',201,{body:{desk:deskA.id,agent:who.bo,level:'read'},token:ana});
  await call('DELETE','/api/desk-shares/{id}',403,{values:{id:boA2.id},token:cy});
  await call('DELETE','/api/desk-shares/{id}',204,{values:{id:cyB.id},token:cy});
  await call('GET','/api/desks/{id}',404,{values:{id:deskB.id},token:cy});
  assert.deepEqual(await deskAs(cy),[[deskA.id,'write']]);
  await call('DELETE','/api/desk-shares/{id}',204,{values:{id:cyWrite.id},token:cy});
  assert.deepEqual(await deskAs(cy),[]);
  await call('GET','/api/tickets/{id}',404,{values:{id:w1},token:cy});
  snapshot=state();locked=locks();
  // Restart: the same pages.
  const before=await call('GET','/api/tickets',200,{query:{sort:'-dueAt,title',limit:'50'},token:sue});
  docker('restart','app');await healthy();
  kept();
  const sue2=(await call('POST','/api/agents/session',200,{body:{email:'sue@desk.test',password:'pass-sue-1234'}})).token;
  assert.deepEqual(await call('GET','/api/tickets',200,{query:{sort:'-dueAt,title',limit:'50'},token:sue2}),before);
  console.log('SHARED_TICKETS_OPENAPI_CHECKED '+conformant.n);
  console.log('SHARED_TICKETS_QUERY_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

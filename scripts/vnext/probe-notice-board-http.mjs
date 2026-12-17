// GEN-3 transport witness (notice board, a domain outside the known
// evaluation systems): declared page/size envelopes next to a canonical
// limit/offset list, a 200 literal delete acknowledgment, a transition
// declared as PUT, a whole-body PUT edit, {notice:{...}} body envelopes on the
// notice create, read and edit, and per-operation pin projections on a create,
// read, edit and transition, freely named path parameters bound to the row
// identity, and a server-assigned int32 identity composed with every
// transport form. Every request and response is
// checked against the generated OpenAPI 3.1 document (2xx closed-world), and
// state, absence, errors and authorization are checked in PostgreSQL.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { openApiConformance } from './openapi-conformance.mjs';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-notice-board-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'NoticeBoard');
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_notice_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-notice-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'board_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'board_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  for(let i=0;;i++){try{if((await send('GET','/health')).status===200)break;}catch{}
    if(i>240)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  const basic=(u,p)=>'Basic '+Buffer.from(u+':'+p).toString('base64');
  const manager=basic(env.PROTOCOLIA_MANAGER_USERNAME,env.PROTOCOLIA_MANAGER_PASSWORD);
  const reader=basic(env.PROTOCOLIA_READER_USERNAME,env.PROTOCOLIA_READER_PASSWORD);
  const conformant={n:0};
  // template: the OpenAPI path; values: path parameters; query: raw strings.
  async function call(method,template,status,{values={},query,body,auth=manager,checkRequest=true}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    if(checkRequest)spec.request(method,template,{query,body});
    const r=await send(method,path,body,auth?{Authorization:auth}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,300));
    spec.response(method,template,status,r.text);conformant.n++;
    return r.text?JSON.parse(r.text):null;
  }
  const count=(t,where='')=>Number(sql('SELECT count(*) FROM '+t+(where?' WHERE '+where:'')));

  // Canonical list and 204 delete keep their own wire next to the declared ones.
  const boards=[];
  for(const [slug,title] of [['ops','Operations'],['hr','People'],['spare','Spare']])
    boards.push(await call('POST','/api/boards',201,{body:{slug,title}}));
  const canonical=await call('GET','/api/boards',200,{query:{limit:'2',offset:'0'},auth:reader});
  assert.deepEqual(Object.keys(canonical).sort(),['items','limit','offset','total']);
  assert.equal(canonical.total,3);assert.equal(canonical.items.length,2);assert.equal(canonical.limit,2);
  await call('GET','/api/boards',400,{query:{page:'0',size:'2'},auth:reader,checkRequest:false});

  const created=[];
  for(let i=1;i<=12;i++){
    const code='N'+String(i).padStart(2,'0');
    const reply=await call('POST','/api/notices',201,{body:{notice:{code,board:i%3===0?'hr':'ops',headline:'Notice '+i,priority:i%10,status:'draft'}}});
    assert.deepEqual(Object.keys(reply),['notice']);created.push(reply.notice);
  }
  assert.equal(count('notice'),12);
  const codes=created.map(x=>x.code);
  // Body envelopes: the wrapper is required on input and present on output;
  // the flat form, an empty or non-object wrapper and extra keys are refused.
  assert.deepEqual(created[0],{code:'N01',board:'ops',headline:'Notice 1',priority:1,status:'draft'});
  assert.deepEqual(await call('GET','/api/notices/{code}',200,{values:{code:'N01'},auth:reader}),{notice:created[0]});
  await call('GET','/api/notices/{code}',404,{values:{code:'missing'},auth:reader});
  await call('GET','/api/notices/{code}',401,{values:{code:'N01'},auth:null});
  for(const body of [{code:'F1',board:'ops',headline:'Flat',priority:1,status:'draft'},{},{notice:null},{notice:'x'},{notice:[]},
    {notice:{code:'F2',board:'ops',headline:'Extra',priority:1,status:'draft'},extra:1},{notice:{code:'F3',board:'ops',headline:'',priority:1,status:'draft'}}])
    await call('POST','/api/notices',400,{body,checkRequest:false});
  await call('POST','/api/notices',409,{body:{notice:{code:'N01',board:'ops',headline:'Again',priority:1,status:'draft'}}});
  await call('POST','/api/notices',403,{body:{notice:{code:'R1',board:'ops',headline:'Reader',priority:1,status:'draft'}},auth:reader});
  assert.equal(count('notice',"code IN ('F1','F2','F3','R1')"),0);
  assert.equal(count('notice'),12);

  // listPage, page/size from 0 with the declared envelope.
  const pageKeys=['content','last','page','size','totalElements','totalPages'];
  const first=await call('GET','/api/notices',200,{auth:reader});
  assert.deepEqual(Object.keys(first).sort(),pageKeys);
  assert.deepEqual({...first,content:first.content.map(x=>x.code)},{content:codes.slice(0,5),page:0,size:5,totalElements:12,totalPages:3,last:false});
  const walked=[];
  for(let page=0;page<3;page++){
    const r=await call('GET','/api/notices',200,{query:{page:String(page),size:'5'},auth:reader});
    assert.equal(r.page,page);assert.equal(r.size,5);assert.equal(r.totalElements,12);assert.equal(r.totalPages,3);
    assert.equal(r.last,page===2);walked.push(...r.content.map(x=>x.code));
  }
  assert.deepEqual(walked,codes,'stable order, no duplicates or gaps across pages');
  const beyond=await call('GET','/api/notices',200,{query:{page:'7',size:'5'},auth:reader});
  assert.deepEqual(beyond,{content:[],page:7,size:5,totalElements:12,totalPages:3,last:true});
  const whole=await call('GET','/api/notices',200,{query:{page:'0',size:'20'},auth:reader});
  assert.equal(whole.content.length,12);assert.equal(whole.totalPages,1);assert.equal(whole.last,true);
  assert.deepEqual(whole.content,created,'items are the canonical read projection');
  // Bounds, types and the canonical names are refused before any SQL.
  for(const query of [{page:'-1'},{page:'1001'},{size:'0'},{size:'21'},{page:'x'},{size:'1.5'},{page:'01x'},{limit:'5'},{offset:'0'},{page:'0',limit:'5'}])
    await call('GET','/api/notices',400,{query,auth:reader,checkRequest:false});
  await call('GET','/api/notices',401,{auth:null});

  // queryPage, page/size from 1, other names, filters and a first-page flag.
  const keys=['count','first','pageNumber','results'];
  const ops=created.filter(x=>x.board==='ops'&&x.priority>=2).map(x=>x.code).sort();
  const s1=await call('GET','/api/notices/search',200,{query:{board:'ops',minPriority:'2'},auth:reader});
  assert.deepEqual(Object.keys(s1).sort(),keys);
  assert.deepEqual({...s1,results:s1.results.map(x=>x.code)},{results:ops.slice(0,3),pageNumber:1,count:ops.length,first:true});
  const collected=[];
  for(let n=1;n<=Math.ceil(ops.length/3);n++){
    const r=await call('GET','/api/notices/search',200,{query:{board:'ops',minPriority:'2',pageNumber:String(n),pageSize:'3'},auth:reader});
    assert.equal(r.first,n===1);assert.equal(r.count,ops.length);collected.push(...r.results.map(x=>x.code));
  }
  assert.deepEqual(collected,ops);
  for(const query of [{pageNumber:'0'},{pageNumber:'501'},{pageSize:'11'},{pageSize:'0'},{limit:'3'},{offset:'0'},{page:'1'},{minPriority:'x'}])
    await call('GET','/api/notices/search',400,{query,auth:reader,checkRequest:false});

  // A coherent snapshot: total, page count and items always agree, even
  // while other requests insert rows in between.
  const writes=Array.from({length:12},(_,i)=>send('POST','/api/notices',{notice:{code:'B'+String(i).padStart(2,'0'),board:'ops',headline:'Burst '+i,priority:1,status:'draft'}},{Authorization:manager}));
  const reads=Array.from({length:24},(_,i)=>send('GET','/api/notices?page='+(i%5)+'&size=5',undefined,{Authorization:reader}));
  for(const r of await Promise.all(reads)){
    assert.equal(r.status,200);spec.response('GET','/api/notices',200,r.text);
    const b=JSON.parse(r.text);
    assert.equal(b.content.length,Math.max(0,Math.min(5,b.totalElements-b.page*5)),'items agree with total');
    assert.equal(b.totalPages,Math.ceil(b.totalElements/5));assert.equal(b.last,(b.page+1)*5>=b.totalElements);
  }
  assert.ok((await Promise.all(writes)).every(r=>r.status===201));
  assert.equal(count('notice'),24);

  // Whole-body PUT edit: every edited field required, errors unchanged.
  const edited=await call('PUT','/api/notices/{code}/headline',200,{values:{code:'N01'},body:{notice:{headline:'Updated headline'}}});
  assert.deepEqual(edited,{notice:{...created[0],headline:'Updated headline'}});
  assert.equal(sql("SELECT headline FROM notice WHERE code='N01'"),'Updated headline');
  for(const body of [{},{notice:{}},{notice:{headline:''}},{headline:'Flat'},{notice:null}])
    await call('PUT','/api/notices/{code}/headline',400,{values:{code:'N01'},body,checkRequest:false});
  await call('PUT','/api/notices/{code}/headline',404,{values:{code:'missing'},body:{notice:{headline:'Ghost'}}});
  await call('PUT','/api/notices/{code}/headline',403,{values:{code:'N01'},body:{notice:{headline:'Denied'}},auth:reader});
  await call('PUT','/api/notices/{code}/headline',401,{values:{code:'N01'},body:{notice:{headline:'Denied'}},auth:null});
  assert.equal(sql("SELECT headline FROM notice WHERE code='N01'"),'Updated headline');
  // The method is part of the contract: PATCH is not an alias.
  const patched=await send('PATCH','/api/notices/N01/headline',{notice:{headline:'Alias'}},{Authorization:manager});
  assert.ok(patched.status>=400&&patched.status<500,'PATCH alias -> '+patched.status);
  assert.equal(sql("SELECT headline FROM notice WHERE code='N01'"),'Updated headline');

  // A transition declared as PUT, next to a POST transition; guards unchanged.
  const published=await call('PUT','/api/notices/{code}/publish',200,{values:{code:'N02'}});
  assert.equal(published.status,'published');
  await call('PUT','/api/notices/{code}/publish',409,{values:{code:'N02'}});
  await call('PUT','/api/notices/{code}/publish',403,{values:{code:'N03'},auth:reader});
  await call('PUT','/api/notices/{code}/publish',404,{values:{code:'missing'}});
  const aliased=await send('POST','/api/notices/N03/publish',undefined,{Authorization:manager});
  assert.ok(aliased.status>=400&&aliased.status<500,'POST alias -> '+aliased.status);
  assert.equal(sql("SELECT status FROM notice WHERE code='N03'"),'draft');
  await call('POST','/api/notices/{code}/archive',409,{values:{code:'N03'}});
  assert.equal((await call('POST','/api/notices/{code}/archive',200,{values:{code:'N02'}})).status,'archived');

  // Delete with a declared 200 literal acknowledgment.
  await call('DELETE','/api/notices/{code}',403,{values:{code:'N04'},auth:reader});
  assert.equal(count('notice',"code='N04'"),1);
  const ack=await call('DELETE','/api/notices/{code}',200,{values:{code:'N04'}});
  assert.deepEqual(ack,{success:true,message:'Notice removed'});
  assert.equal(count('notice',"code='N04'"),0);
  await call('DELETE','/api/notices/{code}',404,{values:{code:'N04'}});
  // Canonical 204 and restrict on the other entity.
  await call('DELETE','/api/boards/{slug}',409,{values:{slug:'hr'}});
  await call('DELETE','/api/boards/{slug}',204,{values:{slug:'spare'}});
  await call('DELETE','/api/boards/{slug}',404,{values:{slug:'spare'}});
  assert.equal(count('board'),2);

  // Per-operation projections: each operation answers only its declared fields
  // of the written or read row, inside its own envelope; errors are unchanged.
  const pin={label:'P1',note:'Kitchen rota',weight:3,featured:true,state:'draft'};
  assert.deepEqual(await call('POST','/api/pins',201,{body:pin}),{pin:{label:'P1',featured:true}});
  assert.deepEqual(await call('POST','/api/pins',201,{body:{...pin,label:'P2',featured:false}}),{pin:{label:'P2',featured:false}});
  assert.equal(sql("SELECT note||'|'||weight||'|'||featured||'|'||state FROM pin WHERE label='P1'"),'Kitchen rota|3|true|draft');
  await call('POST','/api/pins',409,{body:pin});
  await call('POST','/api/pins',400,{body:{...pin,label:'P3',weight:100},checkRequest:false});
  await call('POST','/api/pins',400,{body:{pin:{...pin,label:'P3'}},checkRequest:false});
  await call('POST','/api/pins',403,{body:{...pin,label:'P3'},auth:reader});
  assert.equal(count('pin'),2);
  assert.deepEqual(await call('GET','/api/pins/{pin}',200,{values:{pin:'P1'},auth:reader}),{pin:{label:'P1',note:'Kitchen rota',weight:3,state:'draft'}});
  await call('GET','/api/pins/{pin}',404,{values:{pin:'missing'},auth:reader});
  assert.deepEqual(await call('PUT','/api/pins/{pin}/note',200,{values:{pin:'P1'},body:{note:'Fridge rota'}}),{pin:{label:'P1',note:'Fridge rota'}});
  assert.equal(sql("SELECT note FROM pin WHERE label='P1'"),'Fridge rota');
  await call('PUT','/api/pins/{pin}/note',400,{values:{pin:'P1'},body:{note:''},checkRequest:false});
  await call('PUT','/api/pins/{pin}/note',403,{values:{pin:'P1'},body:{note:'Denied'},auth:reader});
  await call('PUT','/api/pins/{pin}/note',404,{values:{pin:'missing'},body:{note:'Ghost'}});
  assert.equal(sql("SELECT note FROM pin WHERE label='P1'"),'Fridge rota');
  assert.deepEqual(await call('POST','/api/pins/{pin}/activate',200,{values:{pin:'P1'}}),{pin:{label:'P1',state:'active'}});
  await call('POST','/api/pins/{pin}/activate',409,{values:{pin:'P1'}});
  await call('POST','/api/pins/{pin}/activate',403,{values:{pin:'P2'},auth:reader});
  assert.equal(sql("SELECT state FROM pin WHERE label='P2'"),'draft');
  assert.deepEqual(await call('GET','/api/pins/{pin}',200,{values:{pin:'P1'},auth:reader}),{pin:{label:'P1',note:'Fridge rota',weight:3,state:'active'}});
  assert.deepEqual(await call('GET','/api/pins',200,{auth:reader}),{pins:[{label:'P1',state:'active'},{label:'P2',state:'draft'}],total:2});
  assert.deepEqual(await call('GET','/api/pins',200,{query:{limit:'1',offset:'1'},auth:reader}),{pins:[{label:'P2',state:'draft'}],total:2});
  await call('GET','/api/pins',400,{query:{limit:'0'},auth:reader,checkRequest:false});

  // Server-assigned int32 identity addressed by a freely named {ticketId}.
  const tickets=[];
  for(let i=1;i<=6;i++){
    const r=await call('POST','/api/tickets',201,{body:{ticket:{title:'Ticket '+i,...(i%2?{urgent:true}:{}),state:'open'}}});
    assert.deepEqual(Object.keys(r),['ticket']);tickets.push(r.ticket);
  }
  const ids=tickets.map(t=>t.id);
  assert.ok(ids.every(Number.isInteger)&&new Set(ids).size===6&&ids.every((x,i)=>!i||x>ids[i-1]),JSON.stringify(ids));
  assert.deepEqual(tickets[1],{id:ids[1],title:'Ticket 2',urgent:false,state:'open'});
  await call('POST','/api/tickets',400,{body:{ticket:{id:999,title:'Forged',state:'open'}},checkRequest:false});
  await call('POST','/api/tickets',400,{body:{title:'Flat',state:'open'},checkRequest:false});
  assert.equal(count('ticket'),6);
  assert.deepEqual(await call('GET','/api/tickets/{ticketId}',200,{values:{ticketId:ids[0]},auth:reader}),{ticket:tickets[0]});
  for(const bad of ['x','1.5','01','2147483648'])
    assert.deepEqual((await call('GET','/api/tickets/{ticketId}',400,{values:{ticketId:bad},auth:reader,checkRequest:false})).errors?.map(e=>e.field)??['ticketId'],['ticketId']);
  await call('GET','/api/tickets/{ticketId}',404,{values:{ticketId:ids[5]+100},auth:reader});
  const tp=await call('GET','/api/tickets',200,{query:{page:'2',size:'4'},auth:reader});
  assert.deepEqual({...tp,tickets:tp.tickets.map(t=>t.id)},{tickets:ids.slice(4),page:2,total:6,last:true});
  assert.deepEqual(await call('PUT','/api/tickets/{ticketId}/title',200,{values:{ticketId:ids[0]},body:{title:'Renamed'}}),{...tickets[0],title:'Renamed'});
  await call('PUT','/api/tickets/{ticketId}/title',400,{values:{ticketId:'x'},body:{title:'Bad'},checkRequest:false});
  await call('PUT','/api/tickets/{ticketId}/title',403,{values:{ticketId:ids[0]},body:{title:'Denied'},auth:reader});
  assert.equal((await call('PUT','/api/tickets/{ticketId}/close',200,{values:{ticketId:ids[1]}})).state,'closed');
  await call('PUT','/api/tickets/{ticketId}/close',409,{values:{ticketId:ids[1]}});
  await call('PUT','/api/tickets/{ticketId}/close',404,{values:{ticketId:ids[5]+100}});
  await call('PUT','/api/tickets/{ticketId}/close',400,{values:{ticketId:'x'},checkRequest:false});
  await call('PUT','/api/tickets/{ticketId}/close',403,{values:{ticketId:ids[2]},auth:reader});
  assert.equal(sql('SELECT state FROM ticket WHERE id='+ids[2]),'open');
  assert.deepEqual(await call('DELETE','/api/tickets/{ticketId}',200,{values:{ticketId:ids[5]}}),{deleted:true});
  await call('DELETE','/api/tickets/{ticketId}',404,{values:{ticketId:ids[5]}});
  await call('DELETE','/api/tickets/{ticketId}',400,{values:{ticketId:'x'},checkRequest:false});
  assert.equal(count('ticket'),5);

  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[],seen=[];
      page.on('pageerror',e=>errors.push(String(e)));
      const bodies=[];
      page.on('request',r=>{if(r.url().includes('/api/notices')){seen.push(r.method()+' '+new URL(r.url()).pathname+new URL(r.url()).search);if(r.postData())bodies.push(r.method()+' '+new URL(r.url()).pathname+' '+r.postData());}});
      await page.goto('http://127.0.0.1:'+port+'/');
      await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
      await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
      await page.getByRole('button',{name:'Entrar'}).click();
      await page.getByTestId('open-create').first().waitFor();
      await page.getByRole('button',{name:'Avisos',exact:true}).click();
      // The screen lists through the filtered search (sorted by code, base 1):
      // its declared size caps the page at 10, so 23 notices make 3 pages.
      await page.getByTestId('open-detail-B00').waitFor();
      assert.equal(await page.locator('table tbody tr').count(),10);
      await page.getByRole('button',{name:'Siguiente'}).click();
      await page.getByTestId('open-detail-N09').waitFor();
      await page.getByRole('button',{name:'Siguiente'}).click();
      await page.getByTestId('open-detail-N12').waitFor();
      assert.equal(await page.locator('table tbody tr').count(),3);
      const searched=seen.filter(x=>x.startsWith('GET /api/notices/search?')).map(x=>Object.fromEntries(new URLSearchParams(x.split('?')[1])));
      assert.ok(searched.some(q=>q.pageNumber==='3'&&q.pageSize==='10'),seen.join('\n'));
      assert.ok(!seen.some(x=>/[?&](limit|offset)=/.test(x)),seen.join('\n'));
      await page.getByTestId('open-detail-N12').click();
      await page.getByTestId('rename').fill('Browser headline');
      await page.getByRole('button',{name:'Guardar cambios'}).click();
      await page.getByText('Cambios guardados correctamente.').waitFor();
      assert.equal(sql("SELECT headline FROM notice WHERE code='N12'"),'Browser headline');
      await page.getByTestId('transition-publishNotice').click();
      for(let i=0;i<50&&sql("SELECT status FROM notice WHERE code='N12'")!=='published';i++)await new Promise(r=>setTimeout(r,200));
      assert.equal(sql("SELECT status FROM notice WHERE code='N12'"),'published');
      assert.ok(seen.includes('PUT /api/notices/N12/headline')&&seen.includes('PUT /api/notices/N12/publish'),seen.join('\n'));
      // The screen sends and reads the declared envelope.
      assert.ok(bodies.includes('PUT /api/notices/N12/headline {"notice":{"headline":"Browser headline"}}'),bodies.join('\n'));
      // The pin screen answers with projections only, so it is not offered as a CRUD screen.
      assert.equal(await page.getByRole('button',{name:'Fijados',exact:true}).count(),0);
      // The ticket screen pages with page/size from 1 and closes a ticket
      // through its freely named path parameter.
      await page.keyboard.press('Escape');
      const ticketCalls=[];page.on('request',r=>{if(r.url().includes('/api/tickets'))ticketCalls.push(r.method()+' '+new URL(r.url()).pathname+new URL(r.url()).search);});
      await page.getByRole('button',{name:'Tickets',exact:true}).click();
      await page.getByTestId('open-detail-'+ids[2]).waitFor();
      await page.getByTestId('open-detail-'+ids[2]).click();
      await page.getByTestId('transition-closeTicket').click();
      for(let i=0;i<50&&sql('SELECT state FROM ticket WHERE id='+ids[2])!=='closed';i++)await new Promise(r=>setTimeout(r,200));
      assert.equal(sql('SELECT state FROM ticket WHERE id='+ids[2]),'closed');
      assert.ok(ticketCalls.includes('PUT /api/tickets/'+ids[2]+'/close'),ticketCalls.join('\n'));
      assert.ok(ticketCalls.some(x=>/^GET \/api\/tickets\?page=1&size=\d+$/.test(x))&&!ticketCalls.some(x=>/[?&](limit|offset)=/.test(x)),ticketCalls.join('\n'));
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Avisos',exact:true}).click();
      // The notice screen keeps the page it was left on.
      await page.locator('[data-testid^="open-detail-N"],[data-testid="open-detail-B00"]').first().waitFor();
      // A create from the screen is sent inside the envelope too.
      await page.keyboard.press('Escape');
      await page.getByTestId('open-create').click();
      await page.getByTestId('create-code').fill('UI1');
      await page.getByTestId('create-board').click();
      await page.getByRole('option').filter({hasText:/Operations|ops/}).first().click();
      await page.getByTestId('create-headline').fill('From the screen');
      await page.getByTestId('create-priority').fill('4');
      if(await page.getByTestId('create-status').count())await page.getByTestId('create-status').fill('draft');
      await page.getByRole('button',{name:'Crear',exact:true}).click();
      await page.getByText('Registro creado correctamente.').waitFor();
      assert.equal(sql("SELECT board||'|'||headline||'|'||priority||'|'||status FROM notice WHERE code='UI1'"),'ops|From the screen|4|draft');
      const posted=bodies.filter(x=>x.startsWith('POST /api/notices '));
      assert.equal(posted.length,1,bodies.join('\n'));
      assert.deepEqual(Object.keys(JSON.parse(posted[0].slice('POST /api/notices '.length))),['notice']);
      console.log('NOTICE_BOARD_BROWSER_PASS '+target);
      assert.deepEqual(errors,[]);
    }finally{await browser.close();}
  }
  console.log('NOTICE_BOARD_OPENAPI_CHECKED '+conformant.n);
  console.log('NOTICE_BOARD_TRANSPORT_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

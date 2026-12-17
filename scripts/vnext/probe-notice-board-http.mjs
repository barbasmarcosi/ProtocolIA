// GEN-3 transport witness (notice board, a domain outside the known
// evaluation systems): declared page/size envelopes next to a canonical
// limit/offset list, a 200 literal delete acknowledgment, a transition
// declared as PUT and a whole-body PUT edit. Every request and response is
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
    created.push(await call('POST','/api/notices',201,{body:{code,board:i%3===0?'hr':'ops',headline:'Notice '+i,priority:i%10,status:'draft'}}));
  }
  assert.equal(count('notice'),12);
  const codes=created.map(x=>x.code);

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
  const writes=Array.from({length:12},(_,i)=>send('POST','/api/notices',{code:'B'+String(i).padStart(2,'0'),board:'ops',headline:'Burst '+i,priority:1,status:'draft'},{Authorization:manager}));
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
  const edited=await call('PUT','/api/notices/{code}/headline',200,{values:{code:'N01'},body:{headline:'Updated headline'}});
  assert.deepEqual(edited,{...created[0],headline:'Updated headline'});
  assert.equal(sql("SELECT headline FROM notice WHERE code='N01'"),'Updated headline');
  await call('PUT','/api/notices/{code}/headline',400,{values:{code:'N01'},body:{},checkRequest:false});
  await call('PUT','/api/notices/{code}/headline',400,{values:{code:'N01'},body:{headline:''},checkRequest:false});
  await call('PUT','/api/notices/{code}/headline',404,{values:{code:'missing'},body:{headline:'Ghost'}});
  await call('PUT','/api/notices/{code}/headline',403,{values:{code:'N01'},body:{headline:'Denied'},auth:reader});
  await call('PUT','/api/notices/{code}/headline',401,{values:{code:'N01'},body:{headline:'Denied'},auth:null});
  // The method is part of the contract: PATCH is not an alias.
  const patched=await send('PATCH','/api/notices/N01/headline',{headline:'Alias'},{Authorization:manager});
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

  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[],seen=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('request',r=>{if(r.url().includes('/api/notices'))seen.push(r.method()+' '+new URL(r.url()).pathname+new URL(r.url()).search);});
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

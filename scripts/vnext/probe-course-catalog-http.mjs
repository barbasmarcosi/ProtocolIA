// GEN-4 relational witness (course catalog, a domain outside the known
// evaluation systems): child resources addressed under their parent
// (/courses/{course}/lessons/{lessonId}), a parent named by another unique
// field (/catalog/{slug}/lessons), a many-to-many read through a link entity
// on the path (/courses/{code}/students) and on a query filter
// (/course-search?studentEmail=). Checked against the generated OpenAPI 3.1
// document and PostgreSQL: the parent comes from the path and never from the
// body, a child of another parent answers 404 and is left untouched, a
// missing parent answers 404, totals count only the scoped rows, scoped reads
// need the parent's (and the link's) read grant, and a parent removed while
// children are created concurrently leaves no orphan.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { openApiConformance } from './openapi-conformance.mjs';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-course-catalog-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'CourseCatalog');
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_course_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-course-'));
// The scoped user may work with lessons and read students, but holds no
// course read grant: every lesson operation addressed under a course is 403
// for it, while the unscoped lesson search stays open.
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'catalog_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'catalog_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'lesson_editor',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:'lessons.read,lessons.write,students.read'};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const psqlArgs=q=>compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q);
const sql=q=>{const r=spawnSync('docker',psqlArgs(q),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:120000});if(r.status!==0)throw Error('psql failed: '+r.stderr);return r.stdout.trim();};
// Non-blocking psql, so HTTP requests keep flowing while it runs.
const sqlAsync=q=>new Promise(ok=>{const p=spawn('docker',psqlArgs(q),{cwd:root,env:{...process.env,...env}});let out='',err='';
  p.stdout.on('data',c=>out+=c);p.stderr.on('data',c=>err+=c);p.on('close',code=>ok({code,out:out.trim(),err}));});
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
  const scoped=basic(env.PROTOCOLIA_SCOPED_USERNAME,env.PROTOCOLIA_SCOPED_PASSWORD);
  const conformant={n:0};
  async function call(method,template,status,{values={},query,body,auth=manager,checkRequest=true}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    if(checkRequest)spec.request(method,template,{query,body});
    const r=await send(method,path,body,auth?{Authorization:auth}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,300));
    spec.response(method,template,status,r.text);conformant.n++;
    return r.text?JSON.parse(r.text):null;
  }
  const count=(t,where='')=>Number(sql('SELECT count(*) FROM '+t+(where?' WHERE '+where:'')));
  const L='/api/courses/{course}/lessons',ONE='/api/courses/{course}/lessons/{lessonId}';

  for(const [code,slug,title] of [['ALG','algebra','Algebra'],['BIO','biology','Biology'],['EMP','empty','Empty'],['GONE','gone','Gone']])
    await call('POST','/api/courses',201,{body:{code,slug,title}});
  for(const [handle,email] of [['ana','ana@school.test'],['ben','ben@school.test'],['cai','cai@school.test']])
    await call('POST','/api/students',201,{body:{handle,email}});
  const enrolled={};
  for(const [student,course] of [['ana','ALG'],['ana','BIO'],['ben','ALG']])
    enrolled[student+course]=(await call('POST','/api/enrollments',201,{body:{student,course}})).id;

  // Create under the parent: the course comes from the path and is echoed.
  const alg=[],bio=[];
  for(let i=1;i<=5;i++){const l=await call('POST',L,201,{values:{course:'ALG'},body:{title:'Algebra '+i,position:i}});
    assert.deepEqual(l,{id:l.id,course:'ALG',title:'Algebra '+i,position:i,state:'draft'});alg.push(l.id);}
  for(let i=1;i<=3;i++)bio.push((await call('POST',L,201,{values:{course:'BIO'},body:{title:'Biology '+i,position:i}})).id);
  assert.equal(count('lesson',"course='ALG'"),5);assert.equal(count('lesson',"course='BIO'"),3);
  // The parent never travels in the body, an absent parent is 404, a
  // malformed one is 400, and refused writes leave no row.
  await call('POST',L,400,{values:{course:'ALG'},body:{title:'Smuggled',position:9,course:'BIO'},checkRequest:false});
  await call('POST',L,400,{values:{course:'ALG'},body:{title:'Smuggled',position:9,course:'ALG'},checkRequest:false});
  await call('POST',L,404,{values:{course:'NOPE'},body:{title:'Orphan',position:1}});
  await call('POST',L,400,{values:{course:'not valid'},body:{title:'Orphan',position:1},checkRequest:false});
  await call('POST',L,400,{values:{course:'ALG'},body:{title:'',position:1},checkRequest:false});
  await call('POST',L,403,{values:{course:'ALG'},body:{title:'Reader',position:1},auth:reader});
  await call('POST',L,403,{values:{course:'ALG'},body:{title:'No course read',position:1},auth:scoped});
  assert.equal((await send('POST','/api/courses/ALG/lessons',{title:'Anonymous',position:1})).status,401);
  assert.equal(count('lesson'),8);assert.equal(count('lesson',"title IN ('Smuggled','Orphan','Reader','No course read','Anonymous')"),0);

  // Member reads and writes are addressed through the parent: a lesson of
  // another course is 404 and stays as it was.
  assert.deepEqual(await call('GET',ONE,200,{values:{course:'ALG',lessonId:alg[0]},auth:reader}),{id:alg[0],course:'ALG',title:'Algebra 1',position:1,state:'draft'});
  await call('GET',ONE,404,{values:{course:'BIO',lessonId:alg[0]},auth:reader});
  await call('GET',ONE,404,{values:{course:'NOPE',lessonId:alg[0]},auth:reader});
  await call('GET',ONE,404,{values:{course:'ALG',lessonId:999999},auth:reader});
  await call('GET',ONE,400,{values:{course:'ALG',lessonId:'x'},auth:reader,checkRequest:false});
  await call('GET',ONE,403,{values:{course:'ALG',lessonId:alg[0]},auth:scoped});
  await call('PATCH',ONE,404,{values:{course:'BIO',lessonId:alg[1]},body:{title:'Hijacked'}});
  assert.equal(sql('SELECT title FROM lesson WHERE id='+alg[1]),'Algebra 2');
  assert.equal((await call('PATCH',ONE,200,{values:{course:'ALG',lessonId:alg[1]},body:{title:'Algebra two'}})).title,'Algebra two');
  await call('PATCH',ONE,400,{values:{course:'ALG',lessonId:alg[1]},body:{title:'Moved',course:'BIO'},checkRequest:false});
  assert.equal(sql("SELECT course||'|'||title FROM lesson WHERE id="+alg[1]),'ALG|Algebra two');
  await call('PATCH',ONE,403,{values:{course:'ALG',lessonId:alg[1]},body:{title:'Scoped'},auth:scoped});
  await call('POST',ONE+'/publish',404,{values:{course:'BIO',lessonId:alg[2]}});
  assert.equal(sql('SELECT state FROM lesson WHERE id='+alg[2]),'draft');
  for(const id of [alg[2],alg[4]])assert.equal((await call('POST',ONE+'/publish',200,{values:{course:'ALG',lessonId:id}})).state,'published');
  await call('POST',ONE+'/publish',409,{values:{course:'ALG',lessonId:alg[2]}});
  assert.equal((await call('POST',ONE+'/publish',200,{values:{course:'BIO',lessonId:bio[0]}})).state,'published');
  await call('DELETE',ONE,404,{values:{course:'BIO',lessonId:alg[3]}});
  assert.equal(count('lesson','id='+alg[3]),1);
  await call('DELETE',ONE,403,{values:{course:'ALG',lessonId:alg[3]},auth:scoped});
  await call('DELETE',ONE,204,{values:{course:'ALG',lessonId:alg[3]}});
  await call('DELETE',ONE,404,{values:{course:'ALG',lessonId:alg[3]}});
  assert.equal(count('lesson'),7);
  const algLeft=[alg[0],alg[1],alg[2],alg[4]];

  // Lists under the parent count only its rows.
  const pageKeys=['items','limit','offset','total'];
  const algPage=await call('GET',L,200,{values:{course:'ALG'},auth:reader});
  assert.deepEqual(Object.keys(algPage).sort(),pageKeys);
  assert.deepEqual([algPage.total,algPage.items.map(x=>x.id)],[4,algLeft]);
  assert.ok(algPage.items.every(x=>x.course==='ALG'));
  const second=await call('GET',L,200,{values:{course:'ALG'},query:{limit:'2',offset:'2'},auth:reader});
  assert.deepEqual([second.total,second.limit,second.offset,second.items.map(x=>x.id)],[4,2,2,algLeft.slice(2)]);
  assert.deepEqual((await call('GET',L,200,{values:{course:'BIO'},auth:reader})).items.map(x=>x.id),bio);
  assert.deepEqual(await call('GET',L,200,{values:{course:'EMP'},auth:reader}),{items:[],limit:20,offset:0,total:0});
  await call('GET',L,404,{values:{course:'NOPE'},auth:reader});
  await call('GET',L,400,{values:{course:'ALG'},query:{limit:'0'},auth:reader,checkRequest:false});
  await call('GET',L,403,{values:{course:'ALG'},auth:scoped});
  // The unscoped lesson search needs no course read grant.
  const searched=await call('GET','/api/lesson-search',200,{query:{course:'BIO'},auth:scoped});
  assert.deepEqual([searched.total,searched.items.map(x=>x.id)],[3,bio]);

  // A parent named by its slug, with a state filter, newest position first.
  const C='/api/catalog/{slug}/lessons';
  const published=await call('GET',C,200,{values:{slug:'algebra'},query:{state:'published'},auth:reader});
  assert.deepEqual([published.total,published.items.map(x=>x.id)],[2,[alg[4],alg[2]]]);
  const allAlg=await call('GET',C,200,{values:{slug:'algebra'},auth:reader});
  assert.deepEqual([allAlg.total,allAlg.items.map(x=>x.id)],[4,[...algLeft].reverse()]);
  assert.deepEqual((await call('GET',C,200,{values:{slug:'biology'},query:{state:'published'},auth:reader})).items.map(x=>x.id),[bio[0]]);
  assert.equal((await call('GET',C,200,{values:{slug:'empty'},auth:reader})).total,0);
  await call('GET',C,404,{values:{slug:'missing'},auth:reader});
  await call('GET',C,400,{values:{slug:'Not A Slug'},auth:reader,checkRequest:false});
  await call('GET',C,403,{values:{slug:'algebra'},auth:scoped});

  // Students of a course through the enrollment link, on the path.
  const S='/api/courses/{code}/students';
  const algStudents=await call('GET',S,200,{values:{code:'ALG'},auth:reader});
  assert.deepEqual(algStudents,{items:[{handle:'ana',email:'ana@school.test'},{handle:'ben',email:'ben@school.test'}],limit:20,offset:0,total:2});
  assert.deepEqual((await call('GET',S,200,{values:{code:'BIO'},auth:reader})).items.map(x=>x.handle),['ana']);
  assert.deepEqual((await call('GET',S,200,{values:{code:'ALG'},query:{limit:'1',offset:'1'},auth:reader})),{items:[{handle:'ben',email:'ben@school.test'}],limit:1,offset:1,total:2});
  assert.equal((await call('GET',S,200,{values:{code:'EMP'},auth:reader})).total,0);
  await call('GET',S,404,{values:{code:'NOPE'},auth:reader});
  await call('GET',S,403,{values:{code:'ALG'},auth:scoped});
  await call('GET','/api/students',200,{auth:scoped});

  // Courses searched by an enrolled student's e-mail, a link filter on the query.
  const Q='/api/course-search';
  assert.deepEqual((await call('GET',Q,200,{query:{studentEmail:'ana@school.test'},auth:reader})).items.map(x=>x.code),['ALG','BIO']);
  const ben=await call('GET',Q,200,{query:{studentEmail:'ben@school.test'},auth:reader});
  assert.deepEqual([ben.total,ben.items.map(x=>x.code)],[1,['ALG']]);
  assert.deepEqual(await call('GET',Q,200,{query:{studentEmail:'cai@school.test'},auth:reader}),{items:[],limit:20,offset:0,total:0});
  assert.deepEqual(await call('GET',Q,200,{query:{studentEmail:'nobody@school.test'},auth:reader}),{items:[],limit:20,offset:0,total:0});
  assert.deepEqual((await call('GET',Q,200,{query:{studentEmail:'ana@school.test',title:'bio'},auth:reader})).items.map(x=>x.code),['BIO']);
  assert.equal((await call('GET',Q,200,{auth:reader})).total,4);
  await call('GET',Q,403,{query:{studentEmail:'ana@school.test'},auth:scoped});
  // A removed enrollment leaves both link reads at once.
  await call('DELETE','/api/enrollments/{id}',204,{values:{id:enrolled.anaBIO}});
  assert.deepEqual((await call('GET',Q,200,{query:{studentEmail:'ana@school.test'},auth:reader})).items.map(x=>x.code),['ALG']);
  assert.equal((await call('GET',S,200,{values:{code:'BIO'},auth:reader})).total,0);

  // Concurrent creates under one parent all land, each on its own row.
  const burst=await Promise.all(Array.from({length:12},(_,i)=>send('POST','/api/courses/BIO/lessons',{title:'Burst '+i,position:10+i},{Authorization:manager})));
  assert.deepEqual(burst.map(r=>r.status),Array(12).fill(201),burst.map(r=>r.text.slice(0,120)).join('\n'));
  assert.equal(new Set(burst.map(r=>JSON.parse(r.text).id)).size,12);
  assert.equal(count('lesson',"course='BIO' AND title LIKE 'Burst %'"),12);
  // A parent removed while children are being created under it. The
  // removal holds its row lock: the creates resolve the course (still
  // visible), then wait on the foreign key and fail once the removal
  // commits. Each answers 404 and no lesson refers to the missing course.
  const removal=sqlAsync("BEGIN; DELETE FROM course WHERE code='GONE'; SELECT pg_sleep(4); COMMIT;");
  for(let i=0;!Number(sql("SELECT count(*) FROM pg_stat_activity WHERE state='active' AND query LIKE '%pg_sleep(4)%' AND pid<>pg_backend_pid()"));i++){
    assert.ok(i<100,'removal did not start');await new Promise(r=>setTimeout(r,100));}
  const raceStart=Date.now();
  const raced=await Promise.all(Array.from({length:6},(_,i)=>send('POST','/api/courses/GONE/lessons',{title:'Race '+i,position:1},{Authorization:manager})));
  const waited=Date.now()-raceStart;
  const removed=await removal;assert.equal(removed.code,0,removed.err);
  // They waited on the removal's lock, so the refusal came from the insert.
  assert.ok(waited>1500,'creates did not wait on the removal: '+waited+'ms');
  for(const r of raced){assert.equal(r.status,404,r.text.slice(0,200));spec.response('POST',L,404,r.text);conformant.n++;}
  assert.equal(count('course',"code='GONE'"),0);assert.equal(count('lesson',"course='GONE'"),0);
  assert.equal(count('lesson l','NOT EXISTS (SELECT 1 FROM course c WHERE c.code=l.course)'),0);
  await call('GET',L,404,{values:{course:'GONE'},auth:reader});

  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[],seen=[],bodies=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/')){seen.push(r.method()+' '+u.pathname+u.search);if(r.postData())bodies.push(r.method()+' '+u.pathname+' '+r.postData());}});
      page.on('dialog',d=>d.accept());
      await page.goto('http://127.0.0.1:'+port+'/');
      await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
      await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
      await page.getByRole('button',{name:'Entrar'}).click();
      await page.getByTestId('open-create').first().waitFor();
      await page.getByRole('button',{name:'Cursos',exact:true}).click();
      await page.getByTestId('open-detail-ALG').click();
      // A course offers its lessons (through the lesson search) and its
      // students (through the enrollment link, a list scoped to the course).
      await page.getByTestId('related-Student-Enrollment').waitFor();
      await page.getByTestId('related-Student-Enrollment').click();
      await page.getByTestId('open-detail-ben').waitFor();
      assert.equal(await page.locator('table tbody tr').count(),2);
      assert.ok(seen.some(x=>/^GET \/api\/courses\/ALG\/students\?/.test(x)),seen.join('\n'));
      assert.ok(new URL(page.url()).searchParams.get('filter.code')==='ALG',page.url());
      await page.getByRole('button',{name:'Cursos',exact:true}).click();
      await page.getByTestId('open-detail-ALG').click();
      await page.getByTestId('related-Lesson-course').click();
      await page.getByTestId('open-detail-'+alg[0]).waitFor();
      assert.equal(await page.locator('table tbody tr').count(),4);
      // Every lesson action goes to its course's address.
      await page.getByTestId('open-detail-'+alg[0]).click();
      await page.getByTestId('rename').fill('Algebra from the screen');
      await page.getByRole('button',{name:'Guardar cambios'}).click();
      await page.getByText('Cambios guardados correctamente.').waitFor();
      assert.equal(sql('SELECT title FROM lesson WHERE id='+alg[0]),'Algebra from the screen');
      await page.getByTestId('transition-publishLesson').click();
      for(let i=0;i<50&&sql('SELECT state FROM lesson WHERE id='+alg[0])!=='published';i++)await new Promise(r=>setTimeout(r,200));
      assert.equal(sql('SELECT state FROM lesson WHERE id='+alg[0]),'published');
      assert.ok(seen.includes('PATCH /api/courses/ALG/lessons/'+alg[0])&&seen.includes('POST /api/courses/ALG/lessons/'+alg[0]+'/publish'),seen.join('\n'));
      await page.keyboard.press('Escape');
      await page.getByTestId('open-detail-'+alg[1]).click();
      await page.getByRole('button',{name:'Eliminar',exact:true}).click();
      for(let i=0;i<50&&count('lesson','id='+alg[1]);i++)await new Promise(r=>setTimeout(r,200));
      assert.equal(count('lesson','id='+alg[1]),0);
      assert.ok(seen.includes('DELETE /api/courses/ALG/lessons/'+alg[1]),seen.join('\n'));
      // A lesson created from the screen sends its course on the path only.
      await page.keyboard.press('Escape');
      await page.getByTestId('open-create').click();
      await page.getByTestId('create-course').click();
      await page.getByRole('option').filter({hasText:/Biology|BIO/}).first().click();
      await page.getByTestId('create-title').fill('From the screen');
      await page.getByTestId('create-position').fill('7');
      await page.getByRole('button',{name:'Crear',exact:true}).click();
      await page.getByText('Registro creado correctamente.').waitFor();
      assert.equal(sql("SELECT course||'|'||position||'|'||state FROM lesson WHERE title='From the screen'"),'BIO|7|draft');
      const posted=bodies.filter(x=>x.startsWith('POST /api/courses/BIO/lessons '));
      assert.equal(posted.length,1,bodies.join('\n'));
      const sent=JSON.parse(posted[0].slice('POST /api/courses/BIO/lessons '.length));
      assert.ok(!('course' in sent),posted[0]);
      assert.deepEqual([sent.title,sent.position],['From the screen',7]);
      assert.ok(!seen.some(x=>/^GET \/api\/catalog\//.test(x)),seen.join('\n'));
      assert.deepEqual(errors,[]);
      console.log('COURSE_CATALOG_BROWSER_PASS '+target);
    }finally{await browser.close();}
  }
  console.log('COURSE_CATALOG_OPENAPI_CHECKED '+conformant.n);
  console.log('COURSE_CATALOG_RELATIONAL_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

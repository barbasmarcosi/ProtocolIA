// F4 witness of derivations on shared records (examples/vnext/print-quotes),
// checked against the generated OpenAPI 3.1 document and PostgreSQL: a quote
// and its lines written as one document, line amounts derived from the
// material's price with unit conversion inside one family (cm/m, g/kg),
// money rounded half up to cents, the quote's number from the shop's counter
// under concurrent writes, conditions refused with their reason and nothing
// written, derived fields refused in requests, levels (viewer, clerk,
// manager, outsider), a recomputation at today's prices that leaves the
// quoted total as it was, restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-print-quotes-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'PrintQuotes');
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_quotes_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-quotes-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'quotes_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'quotes_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  // A refused input outside the document: only the answer is checked.
  async function refuse(method,template,status,{values={},body,token}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]));
    const r=await raw(method,path,body,token);
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,400));
    spec.response(method,template,status,r.text);conformant.n++;
  }


  const t={};
  for(const u of ['ona','val','cle','man','out'])
    t[u]=(await call('POST','/api/clerks',201,{body:{username:u,email:u+'@print.test',password:'pass-'+u+'-1234'}})).token;
  await refuse('POST','/api/shops',400,{body:{name:'Centro',quotes:5},token:t.ona});
  await refuse('POST','/api/shops',400,{body:{name:'Centro',timeZone:'Mars/Olympus'},token:t.ona});
  const s=await call('POST','/api/shops',201,{body:{name:'Centro',timeZone:'America/Santiago',footer:'Validez 15 días'},token:t.ona});
  assert.deepEqual([s.quotes,s.timeZone],[0,'America/Santiago']);
  const other=await call('POST','/api/shops',201,{body:{name:'Otra'},token:t.out});
  await call('POST','/api/desks',201,{body:{shop:s.id,clerk:'val',role:'viewer'},token:t.ona});
  await call('POST','/api/desks',201,{body:{shop:s.id,clerk:'cle',role:'clerk'},token:t.ona});
  await call('POST','/api/desks',201,{body:{shop:s.id,clerk:'man',role:'manager'},token:t.ona});
  // Materials, priced per their own unit by managers.
  const material=(body,token,status=201)=>call('POST','/api/materials',status,{body:{shop:s.id,active:true,...body},token});
  await material({name:'Vinilo',unit:'m',price:'1200'},t.cle,403);
  const vinyl=await material({name:'Vinilo',unit:'m',price:'1200'},t.man);
  const ink=await material({name:'Tinta',unit:'kg',price:'35000'},t.ona);
  const paper=await material({name:'Papel',unit:'sheet',price:'0.5'},t.ona);
  const sticker=await material({name:'Sticker',unit:'sheet',price:'0.125'},t.ona);
  const foreign=await call('POST','/api/materials',201,{body:{shop:other.id,name:'Ajeno',unit:'m',price:'1',active:true},token:t.out});
  assert.equal(vinyl.price,'1200.0000');

  // A quote and its lines, one document: amounts converted and rounded.
  const q1Body={shop:s.id,customer:'Bar Sol',lines:[{material:vinyl.id,quantity:'150',unit:'cm'},{material:ink.id,quantity:'250',unit:'g'},{material:paper.id,quantity:'40',unit:'sheet'}]};
  await call('POST','/api/quotes',403,{body:q1Body,token:t.val});
  await call('POST','/api/quotes',400,{body:q1Body,token:t.out});
  await call('POST','/api/quotes',401,{body:q1Body});
  for(const bad of [{...q1Body,number:9},{...q1Body,total:'1.00'},{...q1Body,currentValue:'1.00'},{...q1Body,lines:[{...q1Body.lines[0],amount:'1.00'}]},{...q1Body,lines:[]},
    {...q1Body,lines:Array.from({length:21},()=>q1Body.lines[0])},{...q1Body,lines:[{...q1Body.lines[0],quantity:'0'}]},{...q1Body,lines:[{...q1Body.lines[0],unit:'ft'}]}])
    await refuse('POST','/api/quotes',400,{body:bad,token:t.cle});
  // A line naming another shop's material is refused as a reference.
  await call('POST','/api/quotes',400,{body:{...q1Body,lines:[{material:foreign.id,quantity:'1',unit:'m'}]},token:t.cle});
  // Units that do not convert: refused with the reason, nothing written.
  for(const lines of [[{material:vinyl.id,quantity:'1',unit:'g'}],[q1Body.lines[0],{material:ink.id,quantity:'1',unit:'sheet'}]]){
    const e=await call('POST','/api/quotes',422,{body:{...q1Body,lines},token:t.cle});
    assert.equal(e.message,'A line unit must convert to the unit of its material');
  }
  assert.equal(sql('SELECT count(*) FROM quote')+'|'+sql('SELECT count(*) FROM quote_line')+'|'+sql('SELECT quotes FROM shop WHERE id='+s.id),'0|0|0');
  const before=Date.now();
  const q1=await call('POST','/api/quotes',201,{body:q1Body,token:t.cle});
  // 1.5 m x 1200 + 0.25 kg x 35000 + 40 x 0.5
  assert.deepEqual([q1.number,q1.total,q1.currentValue??null],[1,'10570.00',null]);
  // Dated by the server, in the shop's own calendar; the line count is the managers'.
  assert.ok(Math.abs(Date.parse(q1.quotedAt)-before)<120000);
  assert.equal(q1.quotedMonth,Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Santiago',month:'numeric'}).format(new Date(q1.quotedAt))));
  assert.ok(!('lineCount' in q1));
  // A deposit from 1000 up; the footer as the shop had it.
  assert.deepEqual([q1.deposit,q1.footer],['3171.00','Validez 15 días']);
  assert.equal((await call('GET','/api/quotes/{id}',200,{values:{id:q1.id},token:t.man})).lineCount,3);
  for(const bad of [{...q1Body,quotedAt:new Date().toISOString()},{...q1Body,lineCount:1},{...q1Body,reprints:3},{...q1Body,deposit:'0.00'},{...q1Body,footer:'x'}])await refuse('POST','/api/quotes',400,{body:bad,token:t.cle});
  const lines=await call('GET','/api/quote-lines',200,{query:{quote:String(q1.id)},token:t.val});
  assert.deepEqual(lines.items.map(l=>[l.quantity,l.unit,l.amount]),[['150.000','cm','1800.00'],['250.000','g','8750.00'],['40.000','sheet','20.00']]);
  // Half up to cents: 3 x 0.125 = 0.375 -> 0.38.
  const q2=await call('POST','/api/quotes',201,{body:{shop:s.id,customer:'Kiosco',lines:[{material:sticker.id,quantity:'3',unit:'sheet'}]},token:t.man});
  assert.deepEqual([q2.number,q2.total,q2.deposit],[2,'0.38','0.00']);
  // A reprint is written by the caller and counts on its quote.
  await call('POST','/api/reprints',403,{body:{quote:q1.id,copies:2},token:t.val});
  await refuse('POST','/api/reprints',400,{body:{quote:q1.id,copies:2,author:'man'},token:t.cle});
  const rp1=await call('POST','/api/reprints',201,{body:{quote:q1.id,copies:2},token:t.cle});
  await call('POST','/api/reprints',201,{body:{quote:q1.id,copies:3},token:t.man});
  assert.deepEqual([rp1.author,rp1.copies,!!rp1.reprintedAt],['cle',2,true]);
  assert.equal((await call('GET','/api/quotes/{id}',200,{values:{id:q1.id},token:t.val})).reprints,5);
  assert.equal((await call('GET','/api/shops/{id}',200,{values:{id:s.id},token:t.val})).quotes,2);
  // An inactive material is refused by its condition.
  await call('PUT','/api/materials/{id}/active',200,{values:{id:paper.id},body:{active:false},token:t.man});
  const search=q=>call('GET','/api/materials/search',200,{query:{shop:String(s.id),...q},token:t.val});
  assert.deepEqual((await search({})).items.map(m=>m.name),['Sticker','Tinta','Vinilo']);
  assert.deepEqual((await search({active:'false'})).items.map(m=>m.name),['Papel']);
  const off=await call('POST','/api/quotes',422,{body:{shop:s.id,customer:'X',lines:[{material:paper.id,quantity:'1',unit:'sheet'}]},token:t.cle});
  assert.equal(off.message,'A line names an active material');
  // Concurrent quotes take distinct consecutive numbers.
  const parallel=await Promise.all(Array.from({length:6},(_,i)=>raw('POST','/api/quotes',{shop:s.id,customer:'C'+i,lines:[{material:sticker.id,quantity:'1',unit:'sheet'}]},t.cle)));
  assert.deepEqual(parallel.map(r=>r.status),[201,201,201,201,201,201]);
  assert.deepEqual(parallel.map(r=>JSON.parse(r.text).number).sort((a,b)=>a-b),[3,4,5,6,7,8]);
  assert.equal(sql('SELECT quotes FROM shop WHERE id='+s.id),'8');
  assert.equal(sql('SELECT count(DISTINCT number) FROM quote WHERE shop='+s.id),'8');
  // Outsiders find nothing; viewers read.
  await call('GET','/api/quotes/{id}',404,{values:{id:q1.id},token:t.out});
  assert.equal((await call('GET','/api/quotes',200,{query:{shop:String(s.id)},token:t.val})).items[0].number,8);

  // Today's value of the same lines; what was quoted stays.
  await call('PUT','/api/materials/{id}/price',200,{values:{id:vinyl.id},body:{price:'1500'},token:t.man});
  await call('POST','/api/quotes/{id}/revalue',403,{values:{id:q1.id},token:t.val});
  await call('POST','/api/quotes/{id}/revalue',404,{values:{id:q1.id},token:t.out});
  await call('POST','/api/quotes/{id}/revalue',404,{values:{id:999999},token:t.cle});
  const r1=await call('POST','/api/quotes/{id}/revalue',200,{values:{id:q1.id},token:t.cle});
  // 1.5 x 1500 + 8750 + 20
  assert.deepEqual([r1.total,r1.currentValue],['10570.00','11020.00']);
  assert.equal(sql('SELECT amount FROM quote_line WHERE quote='+q1.id+' ORDER BY id LIMIT 1'),'1800.00');
  // A sum with a further condition: vinyl quoted in m only (the 150 cm line is left out).
  await call('POST','/api/quotes',201,{body:{shop:s.id,customer:'Metros',lines:[{material:vinyl.id,quantity:'2.5',unit:'m'},{material:vinyl.id,quantity:'30',unit:'cm'}]},token:t.cle});
  // A material is the managers' to write, its count included.
  await call('POST','/api/materials/{id}/usage',403,{values:{id:vinyl.id},token:t.cle});
  assert.equal((await call('POST','/api/materials/{id}/usage',200,{values:{id:vinyl.id},token:t.man})).quotedInOwnUnit,'2.500');

  // A shop with no footer: the quote stores none, which is not an error.
  const qo=await call('POST','/api/quotes',201,{body:{shop:other.id,customer:'Zona',lines:[{material:foreign.id,quantity:'1',unit:'m'}]},token:t.out});
  assert.deepEqual([qo.footer??null,qo.number],[null,1]);
  // A desk's role, changed through a record that names the grant row; "former" gives no access.
  const desks=(await call('GET','/api/desks',200,{token:t.ona})).items;
  const valDesk=desks.find(d=>d.clerk==='val');
  await call('POST','/api/desk-changes',403,{body:{shop:s.id,desk:valDesk.id,newRole:'former'},token:t.cle});
  await call('POST','/api/desk-changes',400,{body:{shop:other.id,desk:valDesk.id,newRole:'former'},token:t.out});
  const dc=await call('POST','/api/desk-changes',201,{body:{shop:s.id,desk:valDesk.id,newRole:'former'},token:t.man});
  assert.deepEqual([dc.changedBy,dc.previousRole,dc.newRole],['man','viewer','former']);
  await call('GET','/api/quotes/{id}',404,{values:{id:q1.id},token:t.val});
  assert.equal((await call('GET','/api/shops',200,{token:t.val})).total,0);
  docker('restart','app');await healthy();
  const cle2=(await call('POST','/api/session',200,{body:{username:'cle',password:'pass-cle-1234'}})).token;
  const back=await call('GET','/api/quotes/{id}',200,{values:{id:q1.id},token:cle2});
  assert.deepEqual([back.number,back.total,back.currentValue],[1,'10570.00','11020.00']);
  assert.equal((await call('POST','/api/quotes',201,{body:{shop:s.id,customer:'Tras reinicio',lines:[{material:sticker.id,quantity:'2',unit:'sheet'}]},token:cle2})).number,10);
  console.log('PRINT_QUOTES_OPENAPI_CHECKED '+conformant.n);
  console.log('PRINT_QUOTES_DERIVATIONS_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

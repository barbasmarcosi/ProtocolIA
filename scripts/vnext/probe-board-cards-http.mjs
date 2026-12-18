// F2 witness (examples/vnext/board-cards, a domain outside the known
// evaluation systems): naming a row needs the authority to write it. A card
// may be posted on, or moved to, only a board its writer may write (the
// board's keeper or a moderator). Checked against the generated OpenAPI 3.1
// document and PostgreSQL on either target: foreign board 403 and missing
// board 400 with no change, on create and on move; the moderator's override;
// the card's own owner guard still applies; a board holding cards cannot be
// removed; concurrent removal and posting never leave a card on a missing
// board; the state survives an app restart.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-board-cards-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'BoardCards');
assert.deepEqual(ir.entities.find(e=>e.name==='Card').fields.find(f=>f.name==='board').reference,{target:'Board',onDelete:'restrict',authority:'write'});
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_board_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-board-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'board_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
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
  const cards=()=>sql("SELECT coalesce(string_agg(id||':'||board||':'||title,',' ORDER BY id),'') FROM card");

  // Members join; the operator makes one a moderator before they sign in.
  const ids={},tokens={};
  for(const name of ['ana','ben','mod']){
    const email=name+'@board.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/members',201,{body:{email,displayName:name,password}}),{joined:true});
    ids[name]=sql("SELECT id FROM member WHERE email='"+email+"'");
  }
  sql("UPDATE member SET role='moderator' WHERE email='mod@board.test'");
  for(const name of ['ana','ben','mod'])
    tokens[name]=(await call('POST','/api/members/session',200,{body:{email:name+'@board.test',password:'pass-'+name+'-1234'}})).token;
  const {ana,ben,mod}=tokens;

  const anaBoard=await call('POST','/api/boards',201,{body:{title:'Ana plans'},token:ana});
  const anaSpare=await call('POST','/api/boards',201,{body:{title:'Ana spare'},token:ana});
  const benBoard=await call('POST','/api/boards',201,{body:{title:'Ben plans'},token:ben});
  assert.equal(anaBoard.keeper,ids.ana);assert.equal(benBoard.keeper,ids.ben);
  // Everyone reads every board.
  assert.deepEqual(await call('GET','/api/boards/{id}',200,{values:{id:benBoard.id},token:ana}),benBoard);

  // Create: own board accepted; another member's board 403; a missing board 400; nothing written.
  const card=await call('POST','/api/cards',201,{body:{board:anaBoard.id,title:'First'},token:ana});
  assert.equal(card.author,ids.ana);assert.equal(card.board,anaBoard.id);
  const before=cards();
  await call('POST','/api/cards',403,{body:{board:benBoard.id,title:'Intrusion'},token:ana});
  const missing=await call('POST','/api/cards',400,{body:{board:999999,title:'Nowhere'},token:ana});
  assert.equal(JSON.stringify(missing).includes('board'),true,JSON.stringify(missing));
  await call('POST','/api/cards',401,{body:{board:anaBoard.id,title:'Anonymous'}});
  assert.equal(cards(),before);
  // The moderator may post on any board.
  const modCard=await call('POST','/api/cards',201,{body:{board:benBoard.id,title:'Pinned by mod'},token:mod});
  assert.equal(modCard.author,ids.mod);

  // Move: to the writer's other board accepted; to a foreign or missing board refused with no change.
  const moved=await call('PATCH','/api/cards/{id}',200,{values:{id:card.id},body:{board:anaSpare.id},token:ana});
  assert.equal(moved.board,anaSpare.id);
  const afterMove=cards();
  await call('PATCH','/api/cards/{id}',403,{values:{id:card.id},body:{board:benBoard.id},token:ana});
  await call('PATCH','/api/cards/{id}',400,{values:{id:card.id},body:{board:424242},token:ana});
  // A late refusal of the board leaves the title untouched too (one transaction).
  await call('PATCH','/api/cards/{id}',403,{values:{id:card.id},body:{title:'Renamed',board:benBoard.id},token:ana});
  assert.equal(cards(),afterMove);
  // Without the board, the card's own owner guard decides: ben cannot edit ana's card.
  await call('PATCH','/api/cards/{id}',403,{values:{id:card.id},body:{title:'Stolen'},token:ben});
  // Ben owns the board but not the card: moving ana's card onto his board is still refused.
  await call('PATCH','/api/cards/{id}',403,{values:{id:card.id},body:{board:benBoard.id},token:ben});
  // The moderator may move any card to any board.
  assert.equal((await call('PATCH','/api/cards/{id}',200,{values:{id:card.id},body:{board:benBoard.id},token:mod})).board,benBoard.id);
  assert.equal((await call('PATCH','/api/cards/{id}',200,{values:{id:card.id},body:{title:'Back home',board:anaBoard.id},token:mod})).board,anaBoard.id);
  // A wrongly typed board is a validation error, not an authority decision.
  assert.equal((await raw('PATCH','/api/cards/'+card.id,{board:'one'},ana)).status,400);
  assert.equal((await raw('POST','/api/cards',{board:'one',title:'x'},ana)).status,400);

  // A board that holds cards cannot be removed; an empty one can.
  await call('DELETE','/api/boards/{id}',409,{values:{id:anaBoard.id},token:ana});
  await call('DELETE','/api/boards/{id}',204,{values:{id:anaSpare.id},token:ana});
  assert.equal(sql('SELECT count(*) FROM board WHERE id='+anaSpare.id),'0');

  // Race: removing an empty board while its keeper posts on it. Either the card
  // lands first and the removal is refused, or the board goes and the post is
  // refused; never a card on a missing board.
  for(let i=0;i<6;i++){
    const b=await call('POST','/api/boards',201,{body:{title:'Race '+i},token:ana});
    const [post,del]=await Promise.all([raw('POST','/api/cards',{board:b.id,title:'race '+i},ana),raw('DELETE','/api/boards/'+b.id,undefined,ana)]);
    assert.ok(post.status===201&&del.status===409||post.status===400&&del.status===204,'race '+i+': '+post.status+'/'+del.status);
  }
  assert.equal(sql('SELECT count(*) FROM card c LEFT JOIN board b ON b.id=c.board WHERE b.id IS NULL'),'0');

  // Restart: the state and the rule survive.
  const durable=cards();
  docker('restart','app');await healthy();
  const again=(await call('POST','/api/members/session',200,{body:{email:'ana@board.test',password:'pass-ana-1234'}})).token;
  assert.equal(cards(),durable);
  await call('POST','/api/cards',403,{body:{board:benBoard.id,title:'After restart'},token:again});
  assert.equal(cards(),durable);
  console.log('BOARD_CARDS_OPENAPI_CHECKED '+conformant.n);
  console.log('BOARD_CARDS_NAMED_ROW_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

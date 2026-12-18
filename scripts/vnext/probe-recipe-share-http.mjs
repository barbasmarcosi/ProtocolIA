// GEN-5 ownership witness (recipe sharing, a domain outside the known
// evaluation systems): owner OR moderator rules on several entities, the
// recipe's author acting on reviews of their own recipe, guards independent per
// operation and per field, a multi-column replacement and a partial edit, a
// typed boolean transition, a child created and removed under its required
// parent, references that must exist, and the declared responses. Checked
// against the generated OpenAPI 3.1 document and PostgreSQL: owner, third
// party, moderator, anonymous, a parent crossing, escalation through the body
// and through a demoted role, a late failure rolled back, and races; every
// refusal leaves the rows as they were.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-recipe-share-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'RecipeShare');
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_recipe_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-recipe-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'recipe_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'recipe_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const sql=q=>{const r=run('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q);if(r.status!==0)throw Error('psql failed: '+r.stderr);return r.stdout.trim();};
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
  const conformant={n:0};
  async function call(method,template,status,{values={},query,body,token,checkRequest=true}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    if(checkRequest)spec.request(method,template,{query,body});
    const r=await send(method,path,body,token?{Authorization:'Bearer '+token}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,300));
    spec.response(method,template,status,r.text);conformant.n++;
    return r.text?JSON.parse(r.text):null;
  }
  const raw=(method,template,values,body,token)=>send(method,template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k])),body,token?{Authorization:'Bearer '+token}:{});
  const count=(t,where='')=>Number(sql('SELECT count(*) FROM '+t+(where?' WHERE '+where:'')));
  const R='/api/recipes',ONE='/api/recipes/{id}',REV='/api/recipes/{recipe}/reviews',REV1='/api/recipes/{recipe}/reviews/{id}';

  // Cooks join (every new cook holds the initial role) and sign in.
  const cooks={};
  for(const [name,email] of [['ana','ana@cook.test'],['ben','ben@cook.test'],['cy','cy@cook.test'],['mia','mia@cook.test']]){
    assert.deepEqual(await call('POST','/api/cooks',201,{body:{email,displayName:name,password:'pass-'+name+'-1234'}}),{joined:true});
    cooks[name]={token:(await call('POST','/api/cooks/session',200,{body:{email,password:'pass-'+name+'-1234'}})).token,
      id:sql("SELECT id FROM cook WHERE email='"+email+"'")};
  }
  assert.equal(sql("SELECT string_agg(DISTINCT role,',') FROM cook"),'cook');
  // The operator names the moderator; the role is read on every request.
  sql("UPDATE cook SET role='moderator' WHERE email='mia@cook.test'");
  assert.deepEqual(await call('GET','/api/cooks/me',200,{token:cooks.mia.token}),{displayName:'mia',role:'moderator'});
  const {ana,ben,cy,mia}=Object.fromEntries(Object.entries(cooks).map(([k,v])=>[k,v.token]));

  // Only a moderator manages the cuisine catalog.
  for(const [code,name] of [['italian','Italian'],['mexican','Mexican'],['spare','Spare']])
    await call('POST','/api/cuisines',201,{body:{code,name},token:mia});
  await call('POST','/api/cuisines',403,{body:{code:'french',name:'French'},token:ana});
  await call('POST','/api/cuisines',401,{body:{code:'french',name:'French'}});
  assert.equal(count('cuisine'),3);
  // GEN-7: anyone, signed in or not, browses the cuisine catalog: the same
  // rows and page as a signed-in cook; a missing cuisine is still missing.
  assert.deepEqual(await call('GET','/api/cuisines/{code}',200,{values:{code:'italian'}}),{code:'italian',name:'Italian',curator:cooks.mia.id});
  const catalog=await call('GET','/api/cuisines',200,{query:{limit:'2',offset:'1'}});
  assert.deepEqual(catalog,await call('GET','/api/cuisines',200,{query:{limit:'2',offset:'1'},token:cy}));
  assert.equal(catalog.total,3);assert.equal(catalog.items.length,2);
  await call('GET','/api/cuisines/{code}',404,{values:{code:'french'}});
  await call('GET','/api/cuisines',400,{query:{limit:'999'},checkRequest:false});

  // Create: the author comes from the session, never from the body; the
  // cuisine must exist; booleans take their declared defaults.
  const pasta=await call('POST',R,201,{body:{title:'Pasta',cuisine:'italian',servings:2},token:ana});
  assert.deepEqual(pasta,{id:pasta.id,author:cooks.ana.id,title:'Pasta',cuisine:'italian',servings:2,vegetarian:false,published:false});
  const tacos=await call('POST',R,201,{body:{title:'Tacos',cuisine:'mexican',servings:4,vegetarian:true},token:ana});
  const soup=await call('POST',R,201,{body:{title:'Soup',cuisine:'italian',servings:3},token:ben});
  await call('POST',R,400,{body:{title:'Smuggled',cuisine:'italian',servings:2,author:cooks.ben.id},token:ana,checkRequest:false});
  await call('POST',R,400,{body:{title:'Smuggled',cuisine:'italian',servings:2,published:true},token:ana});
  // GEN-7: stating the default state is not choosing another one.
  const draft=await call('POST',R,201,{body:{title:'Draft',cuisine:'mexican',servings:1,published:false},token:cy});
  assert.equal(draft.published,false);
  await call('DELETE',ONE,204,{values:{id:draft.id},token:cy});
  await call('POST',R,400,{body:{title:'Nowhere',cuisine:'nowhere',servings:2},token:ana});
  await call('POST',R,401,{body:{title:'Anonymous',cuisine:'italian',servings:2}});
  assert.equal(count('recipe'),3);assert.equal(count('recipe',"title IN ('Smuggled','Nowhere','Anonymous')"),0);
  assert.equal(sql('SELECT author FROM recipe WHERE id='+soup.id),cooks.ben.id);

  // Everyone signed in reads every recipe; nobody anonymous does.
  assert.equal((await call('GET',ONE,200,{values:{id:pasta.id},token:cy})).title,'Pasta');
  assert.equal((await call('GET',R,200,{token:ben})).total,3);
  await call('GET',ONE,401,{values:{id:pasta.id}});

  // Replacement (PUT): all four fields at once, by the author or a moderator.
  const full={title:'Pasta al pomodoro',cuisine:'italian',servings:3,vegetarian:true};
  assert.deepEqual(await call('PUT',ONE,200,{values:{id:pasta.id},body:full,token:ana}),{...pasta,...full});
  const before=sql("SELECT title||'|'||cuisine||'|'||servings||'|'||vegetarian||'|'||published FROM recipe WHERE id="+pasta.id);
  assert.equal(before,'Pasta al pomodoro|italian|3|true|false');
  await call('PUT',ONE,403,{values:{id:pasta.id},body:{...full,title:'Ben was here'},token:ben});
  await call('PUT',ONE,403,{values:{id:pasta.id},body:{...full,title:'Cy was here'},token:cy});
  await call('PUT',ONE,401,{values:{id:pasta.id},body:full});
  for(const body of [{title:'Partial',cuisine:'italian',servings:3},{...full,author:cooks.ben.id},{...full,published:true},{...full,id:999},{...full,extra:1},{...full,vegetarian:'yes'},{...full,servings:0},{...full,title:''},{...full,vegetarian:null}])
    await call('PUT',ONE,400,{values:{id:pasta.id},body,token:ana,checkRequest:false});
  // A late failure (the cuisine does not exist) is reported on the field and
  // undoes the whole replacement, including the fields written before it.
  const late=await call('PUT',ONE,400,{values:{id:pasta.id},body:{title:'Should not stay',cuisine:'nowhere',servings:9,vegetarian:false},token:ana});
  assert.deepEqual(late.issues?.map(i=>[i.field,i.code]),[['cuisine','reference']]);
  assert.equal(sql("SELECT title||'|'||cuisine||'|'||servings||'|'||vegetarian||'|'||published FROM recipe WHERE id="+pasta.id),before);
  await call('PUT',ONE,404,{values:{id:999999},body:full,token:ana});
  await call('PUT',ONE,400,{values:{id:'x'},body:full,token:ana,checkRequest:false});
  // A moderator may change another cook's recipe; the author stays.
  const moderated=await call('PUT',ONE,200,{values:{id:soup.id},body:{title:'Soup (edited)',cuisine:'mexican',servings:5,vegetarian:false},token:mia});
  assert.equal(moderated.author,cooks.ben.id);assert.equal(moderated.cuisine,'mexican');

  // Partial edit (PATCH): only the listed fields, only the present ones.
  assert.equal((await call('PATCH',ONE,200,{values:{id:pasta.id},body:{servings:6},token:ana})).servings,6);
  assert.equal(sql("SELECT title||'|'||servings||'|'||vegetarian FROM recipe WHERE id="+pasta.id),'Pasta al pomodoro|6|true');
  for(const body of [{},{cuisine:'mexican'},{vegetarian:false},{author:cooks.ben.id},{servings:'6'},{title:null}])
    await call('PATCH',ONE,400,{values:{id:pasta.id},body,token:ana,checkRequest:false});
  await call('PATCH',ONE,403,{values:{id:pasta.id},body:{title:'Ben'},token:ben});
  assert.equal(sql("SELECT title||'|'||cuisine||'|'||servings||'|'||vegetarian FROM recipe WHERE id="+pasta.id),'Pasta al pomodoro|italian|6|true');

  // Boolean transition: false -> true -> false, guarded by its source value.
  assert.equal((await call('PUT',ONE+'/publish',200,{values:{id:pasta.id},token:ana})).published,true);
  await call('PUT',ONE+'/publish',409,{values:{id:pasta.id},token:ana});
  await call('PUT',ONE+'/unpublish',403,{values:{id:pasta.id},token:ben});
  assert.equal(sql('SELECT published FROM recipe WHERE id='+pasta.id),'t');
  assert.equal((await call('PUT',ONE+'/unpublish',200,{values:{id:pasta.id},token:mia})).published,false);
  await call('PUT',ONE+'/unpublish',409,{values:{id:pasta.id},token:ana});
  await call('PUT',ONE+'/publish',404,{values:{id:999999},token:ana});
  await call('PUT',ONE+'/publish',401,{values:{id:pasta.id}});
  assert.equal(sql('SELECT published FROM recipe WHERE id='+pasta.id),'f');
  // Two publishes race: exactly one changes the row.
  const raced=await Promise.all(Array.from({length:6},()=>raw('PUT',ONE+'/publish',{id:tacos.id},undefined,ana)));
  assert.deepEqual(raced.map(r=>r.status).sort(),[200,409,409,409,409,409]);
  for(const r of raced)spec.response('PUT',ONE+'/publish',r.status,r.text);conformant.n+=raced.length;
  assert.equal(sql('SELECT published FROM recipe WHERE id='+tacos.id),'t');

  // Reviews live under their recipe: the recipe comes from the path only.
  const r1=await call('POST',REV,201,{values:{recipe:pasta.id},body:{rating:5,text:'Great'},token:ben});
  assert.deepEqual(r1,{id:r1.id,recipe:pasta.id,reviewer:cooks.ben.id,rating:5,text:'Great'});
  const r2=await call('POST',REV,201,{values:{recipe:pasta.id},body:{rating:2,text:'Bland'},token:cy});
  const r3=await call('POST',REV,201,{values:{recipe:soup.id},body:{rating:4,text:'Warm'},token:ana});
  await call('POST',REV,400,{values:{recipe:pasta.id},body:{rating:5,text:'Smuggled',recipe:soup.id},token:ben,checkRequest:false});
  await call('POST',REV,400,{values:{recipe:pasta.id},body:{rating:5,text:'Smuggled',reviewer:cooks.ana.id},token:ben,checkRequest:false});
  await call('POST',REV,404,{values:{recipe:999999},body:{rating:5,text:'Orphan'},token:ben});
  await call('POST',REV,401,{values:{recipe:pasta.id},body:{rating:5,text:'Anonymous'}});
  assert.equal(count('review'),3);assert.equal(count('review',"text IN ('Smuggled','Orphan','Anonymous')"),0);
  assert.equal((await call('GET',REV,200,{values:{recipe:pasta.id},token:ana})).total,2);
  await call('GET',REV1,404,{values:{recipe:soup.id,id:r1.id},token:ana});

  // Edit a review: its reviewer or a moderator; the recipe's author may not.
  assert.equal((await call('PATCH',REV1,200,{values:{recipe:pasta.id,id:r1.id},body:{text:'Great, again'},token:ben})).text,'Great, again');
  await call('PATCH',REV1,403,{values:{recipe:pasta.id,id:r1.id},body:{rating:1},token:ana});
  await call('PATCH',REV1,403,{values:{recipe:pasta.id,id:r1.id},body:{rating:1},token:cy});
  await call('PATCH',REV1,404,{values:{recipe:soup.id,id:r1.id},body:{rating:1},token:ben});
  await call('PATCH',REV1,400,{values:{recipe:pasta.id,id:r1.id},body:{recipe:soup.id},token:ben,checkRequest:false});
  assert.equal(sql("SELECT recipe||'|'||rating||'|'||text FROM review WHERE id="+r1.id),pasta.id+'|5|Great, again');
  assert.equal((await call('PATCH',REV1,200,{values:{recipe:pasta.id,id:r1.id},body:{rating:4},token:mia})).rating,4);

  // Remove a review: its reviewer, a moderator, or the author of its recipe.
  await call('DELETE',REV1,403,{values:{recipe:pasta.id,id:r1.id},token:cy});
  await call('DELETE',REV1,403,{values:{recipe:soup.id,id:r3.id},token:cy});
  await call('DELETE',REV1,404,{values:{recipe:soup.id,id:r2.id},token:ana});
  assert.equal(count('review'),3);
  await call('DELETE',REV1,204,{values:{recipe:pasta.id,id:r2.id},token:ana});
  await call('DELETE',REV1,204,{values:{recipe:soup.id,id:r3.id},token:ana});
  await call('DELETE',REV1,404,{values:{recipe:soup.id,id:r3.id},token:ana});
  assert.equal(count('review'),1);

  // A recipe with reviews cannot be removed (restrict), and stays whole.
  await call('DELETE',ONE,403,{values:{id:pasta.id},token:ben});
  await call('DELETE',ONE,409,{values:{id:pasta.id},token:ana});
  assert.equal(count('recipe','id='+pasta.id),1);
  // A cuisine named by recipes cannot be removed either.
  await call('DELETE','/api/cuisines/{code}',409,{values:{code:'italian'},token:mia});
  await call('DELETE','/api/cuisines/{code}',204,{values:{code:'spare'},token:mia});

  // Escalation: a demoted moderator loses the override on the next request,
  // with the same token; the role is not in the token.
  sql("UPDATE cook SET role='cook' WHERE email='mia@cook.test'");
  await call('PATCH',REV1,403,{values:{recipe:pasta.id,id:r1.id},body:{rating:1},token:mia});
  await call('DELETE',REV1,403,{values:{recipe:pasta.id,id:r1.id},token:mia});
  await call('PUT',ONE+'/unpublish',403,{values:{id:tacos.id},token:mia});
  await call('POST','/api/cuisines',403,{body:{code:'thai',name:'Thai'},token:mia});
  assert.equal(sql("SELECT rating||'|'||count(*) OVER () FROM review"),'4|1');
  sql("UPDATE cook SET role='moderator' WHERE email='mia@cook.test'");
  await call('DELETE',REV1,204,{values:{recipe:pasta.id,id:r1.id},token:mia});
  await call('DELETE',ONE,204,{values:{id:pasta.id},token:ana});
  await call('DELETE',ONE,404,{values:{id:pasta.id},token:ana});

  // Tips: declared responses (envelopes, projections, a delete
  // acknowledgment) compose with the same guarded writes.
  const T='/api/tips',T1='/api/tips/{id}';
  const tip=(await call('POST',T,201,{body:{tip:{text:'Salt the water'}},token:ana})).tip;
  assert.deepEqual(tip,{id:tip.id,author:cooks.ana.id,text:'Salt the water',pinned:false});
  await call('POST',T,400,{body:{text:'Bare'},token:ana,checkRequest:false});
  await call('POST',T,400,{body:{tip:{text:'Smuggled',author:cooks.ben.id}},token:ana,checkRequest:false});
  await call('POST',T,400,{body:{tip:{text:'Smuggled',pinned:true}},token:ana,checkRequest:false});
  assert.equal(count('tip'),1);
  assert.deepEqual(await call('GET',T1,200,{values:{id:tip.id},token:cy}),{tip:{id:tip.id,text:'Salt the water'}});
  assert.equal((await call('PUT',T1,200,{values:{id:tip.id},body:{tip:{text:'Salt the water well'}},token:ana})).tip.text,'Salt the water well');
  await call('PUT',T1,403,{values:{id:tip.id},body:{tip:{text:'Ben was here'}},token:ben});
  for(const body of [{text:'Bare'},{tip:{text:'Pinned',pinned:true}},{tip:{}},{tip:{text:'A'},extra:1}])
    await call('PUT',T1,400,{values:{id:tip.id},body,token:ana,checkRequest:false});
  assert.equal(sql('SELECT text FROM tip WHERE id='+tip.id),'Salt the water well');
  assert.deepEqual(await call('PUT',T1+'/pin',200,{values:{id:tip.id},token:mia}),{tip:{id:tip.id,text:'Salt the water well'}});
  await call('PUT',T1+'/pin',409,{values:{id:tip.id},token:ana});
  assert.equal(sql('SELECT pinned FROM tip WHERE id='+tip.id),'t');
  await call('DELETE',T1,403,{values:{id:tip.id},token:ben});
  assert.deepEqual(await call('DELETE',T1,200,{values:{id:tip.id},token:ana}),{removed:true});
  await call('DELETE',T1,404,{values:{id:tip.id},token:ana});
  assert.equal(count('tip'),0);

  // An edit racing the removal of its row: either the edit commits first and
  // the removal follows, or the edit finds no row; never a half-written row.
  for(let i=0;i<5;i++){
    const r=await call('POST',R,201,{body:{title:'Race '+i,cuisine:'mexican',servings:2},token:ben});
    const [edit,drop]=await Promise.all([raw('PUT',ONE,{id:r.id},{title:'Raced '+i,cuisine:'italian',servings:7,vegetarian:true},ben),raw('DELETE',ONE,{id:r.id},undefined,mia)]);
    assert.equal(drop.status,204,drop.text);assert.ok([200,404].includes(edit.status),edit.status+' '+edit.text);
    spec.response('PUT',ONE,edit.status,edit.text);spec.response('DELETE',ONE,204,drop.text);conformant.n+=2;
    assert.equal(count('recipe','id='+r.id),0);
  }
  // A parent removed while a child is created: never an orphan.
  const lonely=await call('POST',R,201,{body:{title:'Lonely',cuisine:'mexican',servings:1},token:cy});
  const [child,gone]=await Promise.all([raw('POST',REV,{recipe:lonely.id},{rating:3,text:'Late'},ben),raw('DELETE',ONE,{id:lonely.id},undefined,cy)]);
  assert.ok([[201,409],[404,204],[400,204]].some(([a,b])=>child.status===a&&gone.status===b),child.status+'/'+gone.status+' '+child.text+' '+gone.text);
  assert.equal(count('review r','NOT EXISTS (SELECT 1 FROM recipe c WHERE c.id=r.recipe)'),0);

  // GEN-7: a private shopping list. Only the cook who added an item reads or
  // changes it; another cook's item, even for a moderator, is answered as
  // missing on every read and write, and the row is left as it was.
  const S='/api/shopping',S1='/api/shopping/{id}';
  const flour=await call('POST',S,201,{body:{item:'Flour',quantity:2},token:ana});
  assert.deepEqual(flour,{id:flour.id,shopper:cooks.ana.id,item:'Flour',quantity:2,bought:false});
  const eggs=await call('POST',S,201,{body:{item:'Eggs',quantity:12},token:ben});
  await call('POST',S,400,{body:{item:'Flour',quantity:2,shopper:cooks.ben.id},token:ana,checkRequest:false});
  await call('POST',S,401,{body:{item:'Salt',quantity:1}});
  assert.equal(count('shopping_item'),2);
  const shelf=()=>sql("SELECT string_agg(id||'|'||shopper||'|'||item||'|'||quantity||'|'||bought,';' ORDER BY id) FROM shopping_item");
  const kept=shelf();
  for(const who of [ben,mia]){
    await call('GET',S1,404,{values:{id:flour.id},token:who});
    await call('PUT',S1,404,{values:{id:flour.id},body:{item:'Sugar',quantity:9},token:who});
    await call('PUT',S1+'/bought',404,{values:{id:flour.id},token:who});
    await call('DELETE',S1,404,{values:{id:flour.id},token:who});
  }
  await call('GET',S1,401,{values:{id:flour.id}});
  assert.equal(shelf(),kept);
  // Each list holds its owner's items only.
  assert.deepEqual((await call('GET',S,200,{token:ana})).items.map(x=>x.item),['Flour']);
  assert.deepEqual((await call('GET',S,200,{token:ben})).items.map(x=>x.item),['Eggs']);
  assert.equal((await call('GET',S,200,{token:mia})).total,0);
  // The owner replaces both fields at once; a bad value changes nothing.
  await call('PUT',S1,400,{values:{id:flour.id},body:{item:'Flour',quantity:100},token:ana,checkRequest:false});
  await call('PUT',S1,400,{values:{id:flour.id},body:{item:'Flour',quantity:3,bought:true},token:ana,checkRequest:false});
  assert.equal(shelf(),kept);
  assert.deepEqual(await call('PUT',S1,200,{values:{id:flour.id},body:{item:'Rye flour',quantity:3},token:ana}),
    {id:flour.id,shopper:cooks.ana.id,item:'Rye flour',quantity:3,bought:false});
  // Ticking an item off happens once, even when raced.
  const ticks=await Promise.all(Array.from({length:6},()=>raw('PUT',S1+'/bought',{id:flour.id},undefined,ana)));
  assert.deepEqual(ticks.map(r=>r.status).sort(),[200,409,409,409,409,409]);
  assert.equal(sql('SELECT bought FROM shopping_item WHERE id='+flour.id),'t');
  assert.equal((await call('GET',S1,200,{values:{id:eggs.id},token:ben})).bought,false);
  // The owner removes the item; it is then missing for everyone.
  await call('DELETE',S1,204,{values:{id:flour.id},token:ana});
  await call('GET',S1,404,{values:{id:flour.id},token:ana});
  assert.equal(shelf(),eggs.id+'|'+cooks.ben.id+'|Eggs|12|false');

  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    // The generated screen offers each change only to whoever the server would
    // let make it, and sends exactly the contract's request.
    const pie=await call('POST',R,201,{body:{title:'Screen pie',cuisine:'italian',servings:2},token:ana});
    const stew=await call('POST',R,201,{body:{title:'Ben stew',cuisine:'mexican',servings:5},token:ben});
    const note=await call('POST',REV,201,{values:{recipe:pie.id},body:{rating:3,text:'From ben'},token:ben});
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage(),errors=[],writes=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/')&&r.method()!=='GET')writes.push(r.method()+' '+u.pathname+' '+(r.postData()??''));});
      page.on('dialog',d=>d.accept());
      await page.goto('http://127.0.0.1:'+port+'/');
      await page.getByTestId('account-login').waitFor();
      await page.getByTestId('username').fill('ana@cook.test');
      await page.getByTestId('password').fill('pass-ana-1234');
      await page.getByTestId('login-submit').click();
      await page.getByRole('button',{name:'Cerrar sesión'}).waitFor();
      await page.getByRole('button',{name:'Recetas',exact:true}).click();
      // A recipe's state is not chosen at creation.
      await page.getByTestId('open-create').click();
      await page.getByTestId('create-title').waitFor();
      assert.equal(await page.getByTestId('create-published').count(),0);
      assert.equal(await page.getByTestId('create-author').count(),0);
      await page.keyboard.press('Escape');
      await page.getByTestId('open-detail-'+pie.id).click();
      const change=page.getByTestId('generic-edit-changeRecipe');await change.waitFor();
      await change.getByTestId('create-title').fill('Screen pie v2');
      writes.length=0;
      await change.getByTestId('save-changeRecipe').click();
      await page.getByText('Cambios guardados correctamente.').waitFor();
      assert.deepEqual(writes,['PATCH /api/recipes/'+pie.id+' {"title":"Screen pie v2"}']);
      const replace=page.getByTestId('generic-edit-replaceRecipe');
      await replace.getByTestId('create-servings').fill('6');
      writes.length=0;
      await replace.getByTestId('save-replaceRecipe').click();
      await page.getByText('Cambios guardados correctamente.').waitFor();
      assert.deepEqual(writes.map(w=>w.split(' ').slice(0,2).join(' ')),['PUT /api/recipes/'+pie.id]);
      assert.deepEqual(JSON.parse(writes[0].split(' ').slice(2).join(' ')),{title:'Screen pie v2',cuisine:'italian',servings:6,vegetarian:false});
      writes.length=0;
      await page.getByTestId('transition-publishRecipe').click();
      await page.getByTestId('transition-unpublishRecipe').waitFor();
      assert.deepEqual(writes,['PUT /api/recipes/'+pie.id+'/publish ']);
      assert.equal(sql('SELECT title||\'|\'||servings||\'|\'||published FROM recipe WHERE id='+pie.id),'Screen pie v2|6|true');
      await page.keyboard.press('Escape');
      // Someone else's recipe is shown, with no change offered.
      await page.getByTestId('open-detail-'+stew.id).click();
      await page.getByText('Ben stew').first().waitFor();
      for(const id of ['generic-edit-changeRecipe','generic-edit-replaceRecipe','transition-publishRecipe'])
        assert.equal(await page.getByTestId(id).count(),0,id);
      assert.equal(await page.getByRole('button',{name:'Eliminar',exact:true}).count(),0);
      await page.keyboard.press('Escape');
      // The author of a recipe may remove a review of it, but not edit it.
      await page.getByRole('button',{name:'Reseñas',exact:true}).click();
      await page.getByTestId('open-detail-'+note.id).click();
      await page.getByRole('button',{name:'Eliminar',exact:true}).waitFor();
      assert.equal(await page.getByTestId('generic-edit-changeReview').count(),0);
      writes.length=0;
      await page.getByRole('button',{name:'Eliminar',exact:true}).click();
      await page.getByText('Registro eliminado correctamente.').waitFor();
      assert.deepEqual(writes,['DELETE /api/recipes/'+pie.id+'/reviews/'+note.id+' ']);
      assert.equal(count('review','id='+note.id),0);
      assert.deepEqual(errors,[]);
      console.log('RECIPE_SHARE_BROWSER_PASS '+target);
    }finally{await browser.close();}
  }
  console.log('RECIPE_SHARE_OPENAPI_CHECKED '+conformant.n);
  console.log('RECIPE_SHARE_OWNERSHIP_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

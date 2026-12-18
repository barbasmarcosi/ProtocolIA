// GEN-6 structured-values witness (a venue directory, a domain outside the
// known evaluation systems): an embedded contact three levels deep, ordered
// enum and integer lists, an ordered set of features created on first use by
// writers allowed to create them, and an ordered set of organizers that must
// exist, all composed with GEN-5 ownership (host or curator). Checked against
// the generated OpenAPI 3.1 document and PostgreSQL: the canonical stored JSON
// (identical on both targets), validation paths, grants, a late failure rolled
// back with its links, target removal refused while linked, cascades, races,
// and the database's own checks.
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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-venue-directory-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'VenueDirectory');
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_venue_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-venue-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'venue_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'venue_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  const conformant={n:0};
  async function call(method,template,status,{values={},query,body,token,checkRequest=true}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    if(checkRequest)spec.request(method,template,{query,body});
    const r=await send(method,path,body,token?{Authorization:'Bearer '+token}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,400));
    spec.response(method,template,status,r.text);conformant.n++;
    return r.text?JSON.parse(r.text):null;
  }
  const raw=(method,template,values,body,token)=>send(method,template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k])),body,token?{Authorization:'Bearer '+token}:{});
  const count=(t,where='')=>Number(sql('SELECT count(*) FROM '+t+(where?' WHERE '+where:'')));
  const V='/api/venues',ONE='/api/venues/{id}';
  const linked=(field,key,id)=>sql('SELECT coalesce(string_agg(t.'+key+'::text,\',\' ORDER BY l.position),\'\') FROM venue__'+field+' l JOIN '+(field==='features'?'feature':'organizer')+' t ON t.'+key+'=l.target_id WHERE l.owner_id='+id);
  const positions=(field,id)=>sql('SELECT coalesce(string_agg(position::text,\',\' ORDER BY position),\'\') FROM venue__'+field+' WHERE owner_id='+id);
  const snapshot=id=>sql("SELECT name||'|'||coalesce(contact::text,'null')||'|'||amenities::text||'|'||capacities::text FROM venue WHERE id="+id)+'|'+linked('features','code',id)+'|'+linked('organizers','handle',id);

  // Hosts join and sign in; the operator names a curator and a scout.
  const hosts={};
  for(const [name,email] of [['ana','ana@venue.test'],['ben','ben@venue.test'],['sky','sky@venue.test'],['cura','cura@venue.test']]){
    assert.deepEqual(await call('POST','/api/hosts',201,{body:{email,displayName:name,password:'pass-'+name+'-1234'}}),{joined:true});
    hosts[name]={token:(await call('POST','/api/hosts/session',200,{body:{email,password:'pass-'+name+'-1234'}})).token,
      id:sql("SELECT id FROM host WHERE email='"+email+"'")};
  }
  sql("UPDATE host SET role='curator' WHERE email='cura@venue.test'");
  sql("UPDATE host SET role='scout' WHERE email='sky@venue.test'");
  const {ana,ben,sky,cura}=Object.fromEntries(Object.entries(hosts).map(([k,v])=>[k,v.token]));

  // The curator keeps the organizer list and the first feature.
  for(const [handle,name] of [['river_club','River Club'],['sun_events','Sun Events'],['spare_org','Spare']])
    await call('POST','/api/organizers',201,{body:{handle,name},token:cura});
  await call('POST','/api/organizers',403,{body:{handle:'own_org',name:'Own'},token:ana});
  await call('POST','/api/features',201,{body:{code:'stage-lights'},token:cura});
  await call('POST','/api/features',403,{body:{code:'host-made'},token:ana});

  // Create: the contact is stored in declared order whatever order it was sent in;
  // lists keep the client's order; organizers keep theirs, not the key order.
  const contact={listed:true,address:{position:{longitudeE6:-60650000,latitudeE6:-32950000},country:'ar',city:'Rosario',street:'Av. Belgrano 100'},email:'hola@norte.test'};
  const norte=await call('POST',V,201,{body:{name:'Casa Norte',contact,amenities:['wifi','stage'],capacities:[120,40],features:['stage-lights'],organizers:['sun_events','river_club']},token:ana});
  assert.deepEqual(norte,{id:norte.id,host:hosts.ana.id,name:'Casa Norte',contact,amenities:['wifi','stage'],capacities:[120,40],features:['stage-lights'],organizers:['sun_events','river_club']});
  assert.deepEqual(Object.keys(norte.contact),['email','address','listed']);
  assert.deepEqual(Object.keys(norte.contact.address),['street','city','country','position']);
  assert.deepEqual(Object.keys(norte.contact.address.position),['latitudeE6','longitudeE6']);
  const canonical='{"email":"hola@norte.test","address":{"street":"Av. Belgrano 100","city":"Rosario","country":"ar","position":{"latitudeE6":-32950000,"longitudeE6":-60650000}},"listed":true}';
  assert.equal(sql('SELECT contact::text FROM venue WHERE id='+norte.id),canonical);
  assert.equal(sql('SELECT amenities::text||capacities::text FROM venue WHERE id='+norte.id),'["wifi","stage"][120,40]');
  assert.equal(linked('organizers','handle',norte.id),'sun_events,river_club');
  assert.equal(positions('organizers',norte.id),'0,1');
  assert.deepEqual(await call('GET',ONE,200,{values:{id:norte.id},token:ben}),norte);
  // Optional and nullable parts: no contact, an empty amenity list, no organizers.
  const bare=await call('POST',V,201,{body:{name:'Bare hall',contact:null,amenities:[],capacities:[10],features:[]},token:ben});
  assert.deepEqual(bare,{id:bare.id,host:hosts.ben.id,name:'Bare hall',contact:null,amenities:[],capacities:[10],features:[],organizers:[]});
  const noContact=await call('POST',V,201,{body:{name:'Quiet room',amenities:['garden'],capacities:[5,5,5],features:[]},token:ben});
  assert.equal(noContact.contact,null);assert.deepEqual(noContact.capacities,[5,5,5]);
  const nullPosition={email:'x@y.test',address:{street:'S',city:'C',country:'uy',position:null},listed:false,phone:'+598 1234'};
  const sur=await call('POST',V,201,{body:{name:'Sala Sur',contact:nullPosition,amenities:[],capacities:[50],features:[]},token:ben});
  assert.deepEqual(Object.keys(sur.contact),['email','phone','address','listed']);
  assert.equal(sur.contact.address.position,null);

  // Every invalid value is refused with its path, and nothing is written.
  const ok={name:'Bad',contact:null,amenities:[],capacities:[10],features:[]};
  const c=contact;
  const cases=[
    [{contact:'x'},'contact','invalid_type'],
    [{contact:[]},'contact','invalid_type'],
    [{contact:{...c,email:undefined}},'contact.email','required'],
    [{contact:{...c,fax:'1'}},'contact.fax','unknown_field'],
    [{contact:{...c,phone:null}},'contact.phone','required'],
    [{contact:{...c,phone:'12'}},'contact.phone','invalid_format'],
    [{contact:{...c,listed:'yes'}},'contact.listed','invalid_type'],
    [{contact:{...c,address:{...c.address,city:''}}},'contact.address.city','invalid_format'],
    [{contact:{...c,address:{...c.address,city:'   '}}},'contact.address.city','invalid_format'],
    [{contact:{...c,address:{...c.address,country:'pe'}}},'contact.address.country','invalid_choice'],
    [{contact:{...c,address:{...c.address,zip:'2000'}}},'contact.address.zip','unknown_field'],
    [{contact:{...c,address:{...c.address,position:{latitudeE6:100000000,longitudeE6:0}}}},'contact.address.position.latitudeE6','out_of_range'],
    [{contact:{...c,address:{...c.address,position:{latitudeE6:'1',longitudeE6:0}}}},'contact.address.position.latitudeE6','invalid_type'],
    [{contact:{...c,address:{...c.address,position:{latitudeE6:1}}}},'contact.address.position.longitudeE6','required'],
    [{contact:{...c,address:null}},'contact.address','required'],
    [{amenities:'wifi'},'amenities','invalid_type'],
    [{amenities:['wifi','wifi']},'amenities','duplicate_item'],
    [{amenities:['pool']},'amenities[0]','invalid_choice'],
    [{amenities:['wifi',null]},'amenities[1]','invalid_type'],
    [{amenities:['wifi','stage','kitchen','parking','garden','accessible','wifi']},'amenities','out_of_range'],
    [{capacities:[]},'capacities','out_of_range'],
    [{capacities:[0]},'capacities[0]','out_of_range'],
    [{capacities:[10,5001]},'capacities[1]','out_of_range'],
    [{capacities:[10,'20']},'capacities[1]','invalid_type'],
    [{capacities:[1.5]},'capacities[0]','invalid_type'],
    [{capacities:Array(13).fill(1)},'capacities','out_of_range'],
    [{capacities:null},'capacities','required'],
    [{features:['Bad']},'features[0]','invalid_format'],
    [{features:['stage-lights','stage-lights']},'features','duplicate_item'],
    [{features:Array.from({length:11},(_,i)=>'f'+i+'x')},'features','out_of_range'],
    [{organizers:null},'organizers','required'],
    [{organizers:['river_club','river_club']},'organizers','duplicate_item'],
    [{organizers:['ghost_org']},'organizers[0]','reference'],
  ];
  const venues=count('venue'),features=count('feature');
  for(const [patch,field,code] of cases){
    const body=JSON.parse(JSON.stringify({...ok,...patch}));
    const r=await call('POST',V,400,{body,token:cura,checkRequest:false});
    assert.deepEqual(r.issues?.map(i=>[i.field,i.code]),[[field,code]],JSON.stringify(patch));
  }
  await call('POST',V,400,{body:{...ok,host:hosts.ben.id},token:ana,checkRequest:false});
  await call('POST',V,400,{body:{...ok,extra:1},token:ana,checkRequest:false});
  await call('POST',V,401,{body:ok});
  assert.equal(count('venue'),venues);assert.equal(count('feature'),features);

  // Grants: naming organizers needs their read grant; a missing feature is
  // created only for a writer that may create features, inside the same write.
  await call('POST',V,403,{body:{...ok,organizers:['river_club']},token:sky});
  const scouted=await call('POST',V,201,{body:{...ok,name:'Scout hall'},token:sky});
  assert.deepEqual(scouted.organizers,[]);
  await call('POST',V,403,{body:{...ok,name:'New feature by host',features:['stage-lights','garden-bar']},token:ana});
  assert.equal(count('feature',"code='garden-bar'"),0);assert.equal(count('venue',"name='New feature by host'"),0);
  const garden=await call('POST',V,201,{body:{...ok,name:'Jardín',features:['garden-bar','stage-lights']},token:cura});
  assert.deepEqual(garden.features,['garden-bar','stage-lights']);
  assert.equal(count('feature',"code='garden-bar'"),1);
  // A host names the feature once it exists.
  const pergola=await call('POST',V,201,{body:{...ok,name:'Pérgola',features:['garden-bar']},token:ana});
  assert.deepEqual(pergola.features,['garden-bar']);

  // Reads: the page carries the structured values of each row.
  const page=await call('GET',V,200,{token:sky,query:{limit:50}});
  assert.equal(page.total,count('venue'));
  assert.deepEqual(page.items.find(v=>v.id===norte.id),norte);
  await call('GET',ONE,401,{values:{id:norte.id}});

  // Replacement (PUT) by the host or a curator, never by another host.
  const replacement={name:'Casa Norte II',contact:null,amenities:['parking'],capacities:[300],features:['stage-lights','garden-bar'],organizers:['river_club']};
  const replaced=await call('PUT',ONE,200,{values:{id:norte.id},body:replacement,token:ana});
  assert.deepEqual(replaced,{id:norte.id,host:hosts.ana.id,...replacement});
  assert.equal(linked('organizers','handle',norte.id),'river_club');assert.equal(positions('organizers',norte.id),'0');
  assert.equal(linked('features','code',norte.id),'stage-lights,garden-bar');assert.equal(positions('features',norte.id),'0,1');
  const before=snapshot(norte.id);
  await call('PUT',ONE,403,{values:{id:norte.id},body:{...replacement,name:'Ben was here'},token:ben});
  await call('PUT',ONE,401,{values:{id:norte.id},body:replacement});
  const {organizers:_o,...partial}=replacement;
  await call('PUT',ONE,400,{values:{id:norte.id},body:partial,token:ana,checkRequest:false});
  await call('PUT',ONE,400,{values:{id:norte.id},body:{...replacement,host:hosts.ben.id},token:ana,checkRequest:false});
  // A late failure (an organizer that does not exist, after the features and the
  // row were written) is reported on its item and undoes everything, links included.
  const late=await call('PUT',ONE,400,{values:{id:norte.id},body:{name:'Should not stay',contact,amenities:[],capacities:[1],features:['garden-bar'],organizers:['river_club','ghost_org']},token:ana});
  assert.deepEqual(late.issues?.map(i=>[i.field,i.code]),[['organizers[1]','reference']]);
  assert.equal(snapshot(norte.id),before);
  // A host may not create a feature through a replacement either.
  await call('PUT',ONE,403,{values:{id:norte.id},body:{...replacement,features:['brand-new']},token:ana});
  assert.equal(snapshot(norte.id),before);assert.equal(count('feature',"code='brand-new'"),0);
  await call('PUT',ONE,403,{values:{id:scouted.id},body:{...replacement,organizers:['river_club']},token:sky});
  await call('PUT',ONE,404,{values:{id:999999},body:replacement,token:ana});
  // The curator may replace another host's venue; the host stays.
  const curated=await call('PUT',ONE,200,{values:{id:bare.id},body:{...replacement,name:'Bare hall (curated)',features:['curated-pick']},token:cura});
  assert.equal(curated.host,hosts.ben.id);assert.deepEqual(curated.features,['curated-pick']);

  // Partial edit (PATCH): only the named values change.
  const patched=await call('PATCH',ONE,200,{values:{id:norte.id},body:{contact},token:ana});
  assert.deepEqual(patched,{...replaced,contact});
  assert.equal(sql('SELECT contact::text FROM venue WHERE id='+norte.id),canonical);
  assert.deepEqual((await call('PATCH',ONE,200,{values:{id:norte.id},body:{features:[]},token:ana})).features,[]);
  assert.equal(count('venue__features','owner_id='+norte.id),0);
  assert.deepEqual((await call('PATCH',ONE,200,{values:{id:norte.id},body:{features:['garden-bar']},token:ana})).organizers,['river_club']);
  await call('PATCH',ONE,400,{values:{id:norte.id},body:{},token:ana,checkRequest:false});
  const notEditable=await call('PATCH',ONE,400,{values:{id:norte.id},body:{name:'x'},token:ana,checkRequest:false});
  assert.deepEqual(notEditable.issues?.map(i=>[i.field,i.code]),[['name','not_editable']]);
  const badPatch=await call('PATCH',ONE,400,{values:{id:norte.id},body:{contact:{...contact,listed:1}},token:ana,checkRequest:false});
  assert.deepEqual(badPatch.issues?.map(i=>[i.field,i.code]),[['contact.listed','invalid_type']]);
  await call('PATCH',ONE,403,{values:{id:norte.id},body:{features:[]},token:ben});

  // The database checks the kind and bounds of stored values on its own.
  for(const q of ["UPDATE venue SET contact='[1]' WHERE id="+norte.id,"UPDATE venue SET capacities='[]' WHERE id="+norte.id,
    "UPDATE venue SET capacities='{\"a\":1}' WHERE id="+norte.id,"UPDATE venue SET amenities=NULL WHERE id="+norte.id,
    "UPDATE venue SET capacities='["+Array(13).fill(1).join(',')+"]' WHERE id="+norte.id,
    "INSERT INTO venue__organizers (owner_id,target_id,position) VALUES ("+norte.id+",'river_club',5)",
    "INSERT INTO venue__organizers (owner_id,target_id,position) VALUES ("+norte.id+",'sun_events',0)"])
    assert.notEqual(psql(q).status,0,q);

  // A linked feature or organizer cannot be removed; an unlinked one can.
  await call('DELETE','/api/features/{code}',409,{values:{code:'garden-bar'},token:cura});
  await call('DELETE','/api/organizers/{handle}',409,{values:{handle:'river_club'},token:cura});
  await call('DELETE','/api/organizers/{handle}',204,{values:{handle:'spare_org'},token:cura});
  assert.equal(count('feature',"code='garden-bar'"),1);
  // Removing a venue removes its links (not the targets).
  await call('DELETE',ONE,403,{values:{id:pergola.id},token:ben});
  await call('DELETE',ONE,204,{values:{id:pergola.id},token:ana});
  assert.equal(count('venue__features','owner_id='+pergola.id),0);
  assert.equal(count('feature',"code='garden-bar'"),1);
  await call('DELETE',ONE,204,{values:{id:garden.id},token:cura});
  await call('PATCH',ONE,200,{values:{id:norte.id},body:{features:[]},token:ana});
  await call('DELETE','/api/features/{code}',204,{values:{code:'garden-bar'},token:cura});

  // Races. Two replacements of one venue serialize: the links are exactly one
  // of the two lists, with contiguous positions.
  for(let i=0;i<4;i++){
    const a={...replacement,name:'Race A',organizers:['river_club','sun_events'],features:['stage-lights']};
    const b={...replacement,name:'Race B',organizers:['sun_events'],features:[]};
    const [ra,rb]=await Promise.all([raw('PUT',ONE,{id:norte.id},a,ana),raw('PUT',ONE,{id:norte.id},b,cura)]);
    assert.equal(ra.status,200,ra.text);assert.equal(rb.status,200,rb.text);
    const name=sql('SELECT name FROM venue WHERE id='+norte.id),orgs=linked('organizers','handle',norte.id),feats=linked('features','code',norte.id);
    assert.ok(name==='Race A'&&orgs==='river_club,sun_events'&&feats==='stage-lights'||name==='Race B'&&orgs==='sun_events'&&feats==='',name+' '+orgs+' '+feats);
    assert.equal(positions('organizers',norte.id),orgs.split(',').map((_,i)=>String(i)).join(','));
  }
  // Two writes creating the same new feature: one feature row, both linked.
  const [x,y]=await Promise.all([raw('POST',V,{},{...ok,name:'Twin 1',features:['twin-new']},cura),raw('POST',V,{},{...ok,name:'Twin 2',features:['twin-new']},cura)]);
  assert.equal(x.status,201,x.text);assert.equal(y.status,201,y.text);
  assert.equal(count('feature',"code='twin-new'"),1);
  assert.deepEqual([JSON.parse(x.text).features,JSON.parse(y.text).features],[['twin-new'],['twin-new']]);
  // An organizer removed while a venue names it: never a dangling link.
  await call('POST','/api/organizers',201,{body:{handle:'brief_org',name:'Brief'},token:cura});
  const [named,removed]=await Promise.all([raw('PUT',ONE,{id:sur.id},{...replacement,features:['stage-lights'],organizers:['brief_org']},ben),raw('DELETE','/api/organizers/{handle}',{handle:'brief_org'},undefined,cura)]);
  assert.ok([[200,409],[400,204]].some(([a,b])=>named.status===a&&removed.status===b),named.status+'/'+removed.status+' '+named.text+' '+removed.text);
  assert.equal(count('venue__organizers l','NOT EXISTS (SELECT 1 FROM organizer o WHERE o.handle=l.target_id)'),0);

  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    // The generated screen edits an embedded value as a fieldset and a list as
    // comma-separated items, shows a refused item on its field with its path,
    // and sends typed JSON: the stored value is the canonical one.
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage(),errors=[],writes=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/api/venues')&&r.method()!=='GET')writes.push([r.method()+' '+u.pathname,r.postData()?JSON.parse(r.postData()):null]);});
      page.on('dialog',d=>d.accept());
      await page.goto('http://127.0.0.1:'+port+'/');
      await page.getByTestId('account-login').waitFor();
      await page.getByTestId('username').fill('ana@venue.test');
      await page.getByTestId('password').fill('pass-ana-1234');
      await page.getByTestId('login-submit').click();
      await page.getByRole('button',{name:'Cerrar sesión'}).waitFor();
      await page.getByRole('button',{name:'Salones',exact:true}).click();
      await page.getByTestId('open-create').click();
      const form=page.getByTestId('create-form-Venue');
      await form.getByTestId('create-name').fill('Casa Pantalla');
      assert.equal(await form.getByTestId('create-host').count(),0);
      await form.getByTestId('include-contact').check();
      await form.getByTestId('create-contact.email').fill('pantalla@venue.test');
      await form.getByTestId('create-contact.address.street').fill('Calle 1');
      await form.getByTestId('create-contact.address.city').fill('Rosario');
      await form.getByTestId('create-contact.address.country').selectOption('ar');
      await form.getByTestId('include-contact.address.position').check();
      await form.getByTestId('create-contact.address.position.latitudeE6').fill('-32950000');
      await form.getByTestId('create-contact.address.position.longitudeE6').fill('-60650000');
      await form.getByTestId('create-contact.listed').check();
      await form.getByTestId('create-amenities').fill('wifi, garden');
      await form.getByTestId('create-capacities').fill('ochenta');
      await form.getByTestId('create-features').fill('stage-lights');
      await form.getByTestId('create-organizers').fill('ghost_org');
      // Refused in the browser: nothing is sent.
      await form.getByRole('button',{name:'Crear',exact:true}).click();
      await form.getByText('Ingresá números enteros separados por comas.').waitFor();
      assert.deepEqual(writes,[]);
      // Refused by the server: the item's path is shown on its field and nothing is kept.
      await form.getByTestId('create-capacities').fill('80, 20');
      await form.getByRole('button',{name:'Crear',exact:true}).click();
      await form.getByText('El elemento indicado no existe. (organizers[0])').waitFor();
      assert.equal(count('venue',"name='Casa Pantalla'"),0);
      await form.getByTestId('create-organizers').fill('river_club');
      writes.length=0;
      await form.getByRole('button',{name:'Crear',exact:true}).click();
      await page.getByText('Registro creado correctamente.').waitFor();
      const sent={name:'Casa Pantalla',contact:{email:'pantalla@venue.test',address:{street:'Calle 1',city:'Rosario',country:'ar',position:{latitudeE6:-32950000,longitudeE6:-60650000}},listed:true},
        amenities:['wifi','garden'],capacities:[80,20],features:['stage-lights'],organizers:['river_club']};
      assert.deepEqual(writes,[['POST /api/venues',sent]]);
      const id=sql("SELECT id FROM venue WHERE name='Casa Pantalla'");
      assert.equal(sql('SELECT contact::text FROM venue WHERE id='+id),JSON.stringify(sent.contact));
      assert.equal(linked('organizers','handle',id),'river_club');
      // The detail shows the values as text, not as raw objects.
      await page.getByTestId('open-detail-'+id).click();
      const change=page.getByTestId('generic-edit-changeVenue');await change.waitFor();
      await page.getByText('wifi, garden').first().waitFor();
      await page.getByText('Email: pantalla@venue.test',{exact:false}).first().waitFor();
      assert.equal(await page.getByText('[object Object]').count(),0);
      // PATCH sends only the changed value: the position is cleared, the features stay.
      await change.getByTestId('include-contact.address.position').uncheck();
      writes.length=0;
      await change.getByTestId('save-changeVenue').click();
      await page.getByText('Cambios guardados correctamente.').waitFor();
      const cleared={...sent.contact,address:{...sent.contact.address,position:null}};
      assert.deepEqual(writes,[['PATCH /api/venues/'+id,{contact:cleared}]]);
      assert.deepEqual(JSON.parse(sql('SELECT contact::text FROM venue WHERE id='+id)),cleared);
      // PUT sends every named field.
      const replace=page.getByTestId('generic-edit-replaceVenue');
      await replace.getByTestId('create-capacities').fill('100');
      writes.length=0;
      await replace.getByTestId('save-replaceVenue').click();
      await page.getByText('Cambios guardados correctamente.').waitFor();
      assert.deepEqual(writes,[['PUT /api/venues/'+id,{...sent,contact:cleared,capacities:[100]}]]);
      assert.equal(sql('SELECT capacities::text FROM venue WHERE id='+id),'[100]');
      assert.deepEqual(errors,[]);
      console.log('VENUE_DIRECTORY_BROWSER_PASS '+target);
    }finally{await browser.close();}
  }
  console.log('VENUE_DIRECTORY_OPENAPI_CHECKED '+conformant.n);
  console.log('VENUE_DIRECTORY_STRUCTURED_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}

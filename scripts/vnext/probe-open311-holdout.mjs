import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
const [root,project,envFile]=process.argv.slice(2);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,codes=[200],credential=auth){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(credential?{authorization:credential}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const text=await r.text();assert.ok(codes.includes(r.status),method+' '+path+' '+r.status+' '+text.slice(0,250));return {status:r.status,body:r.ok&&text?JSON.parse(text):null};
}
const get=async p=>(await req('GET',p)).body;
const post=async(p,b,c=[201],credential=auth)=>req('POST',p,b,c,credential);
const services='/api/service-types',requests='/api/civic-requests';
const input=(requestId,serviceCode='POTHOLE')=>({requestId,serviceCode,address:'Fictional test street 123',description:'Synthetic non-emergency report'});
const close=(id,codes=[200],credential=auth)=>post(requests+'/'+id+'/resolve',undefined,codes,credential);
const search=async params=>get(requests+'/search?'+new URLSearchParams(params));
for(const [serviceCode,name] of [['POTHOLE','Pothole'],['LIGHT','Streetlight']]){assert.deepEqual((await post(services,{serviceCode,name})).body,{serviceCode,name});assert.deepEqual(await get(services+'/'+serviceCode),{serviceCode,name});}
assert.equal((await get(services)).total,2);
console.log('G01_PASS');
for(const [id,svc] of [['A','POTHOLE'],['B','POTHOLE'],['C','LIGHT']]){const body=input(id,svc);assert.deepEqual((await post(requests,body)).body,{...body,status:'open'});assert.deepEqual(await get(requests+'/'+id),{...body,status:'open'});}
console.log('G02_PASS');
const before=await get(requests);
await post(requests,input('UNKNOWN','ABSENT'),[400,409]);await post(requests,{...input('MISSING'),address:''},[400]);
await post(requests,input('A'),[409]);await post(requests,{...input('FORGED'),status:'closed'},[400]);
assert.deepEqual(await get(requests),before);
console.log('G03_PASS');
const first=await search({serviceCode:'POTHOLE',status:'open',limit:'1',offset:'0'}),second=await search({serviceCode:'POTHOLE',status:'open',limit:'1',offset:'1'});
assert.equal(first.total,2);assert.equal(second.total,2);assert.deepEqual([first.items[0].requestId,second.items[0].requestId],['A','B']);
assert.equal((await search({serviceCode:'LIGHT',status:'closed'})).total,0);
console.log('G04_PASS');
const race=await Promise.all([close('A',[200,409]),close('A',[200,409])]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
assert.equal((await get(requests+'/A')).status,'closed');await close('A',[409]);assert.equal((await search({serviceCode:'POTHOLE',status:'open'})).total,1);
assert.deepEqual((await search({serviceCode:'POTHOLE',status:'closed'})).items.map(x=>x.requestId),['A']);
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE entity_name='CivicRequest' AND resource_id='A' AND operation_name='resolveRequest' AND actor='cocome_manager';"),'1');
console.log('G05_PASS');
await post(requests,input('READER'),[403],reader);await close('B',[403],reader);await req('GET',requests,undefined,[401],'');await post(requests,input('ANON'),[401],'');
assert.equal((await req('GET',requests+'/B',undefined,[200],reader)).body.status,'open');
console.log('G06_PASS');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential){const p=await browser.newPage({viewport:{width:390,height:844}});p.on('pageerror',e=>errors.push(e.message));const [u,pw]=Buffer.from(credential.slice(6),'base64').toString().split(':');await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'Solicitudes vecinales',exact:true}).click();await p.getByRole('heading',{name:/Registros/}).waitFor();return p;}
 const p=await login(auth),t=n=>p.getByTestId(n);
 await t('open-create').click();await t('create-requestId').fill('UI-001');await t('create-serviceCode').click();
 await p.getByRole('option').filter({hasText:'Pothole'}).click();await t('create-address').fill('Fictional UI street 42');await t('create-description').fill('Synthetic UI report');
 await t('create-form-CivicRequest').getByRole('button',{name:'Crear',exact:true}).click();await t('create-dialog').waitFor({state:'hidden'});await t('open-detail-UI-001').click();
 assert.equal((await get(requests+'/UI-001')).status,'open');
 await t('transition-resolveRequest').click();await t('transition-resolveRequest').waitFor({state:'hidden'});
 assert.equal((await get(requests+'/UI-001')).status,'closed');
 assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE entity_name='CivicRequest' AND resource_id='UI-001' AND operation_name='resolveRequest';"),'1');
 const rp=await login(reader);assert.equal(await rp.getByTestId('open-create').count(),0);await rp.getByTestId('open-detail-B').click();assert.equal(await rp.getByTestId('transition-resolveRequest').count(),0);assert.deepEqual(errors,[]);
 console.log('G07_PASS');
}finally{await browser.close();}
console.log('OPEN311_HOLDOUT_FUNCTIONAL_PASS G01-G07');

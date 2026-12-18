// F3 gate: regeneration and evolution keep the owner's code and the
// persisted data (examples/vnext/product-labels). V1 is built and seeded on
// PostgreSQL; the owner keeps a note of their own in extensions/. V2 adds an
// optional field natively and evolves the same application in place: the
// rows, the note and the implementation stay byte for byte, the extension
// still answers, and the new field works. Refused without touching the
// application: a contract whose extension declaration changed while the
// registry still names the old one (incompatible), and an implementation
// edited only in the application (the project's copy is the source).
// Usage: node probe-product-labels-evolution.mjs TARGET
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync,appendFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
import {request as httpRequest} from 'node:http';

const target=process.argv[2];
if(process.argv.length!==3||!['nestjs','modular-spring'].includes(target))throw Error('Usage: node probe-product-labels-evolution.mjs TARGET');
const repo=resolve('.'),source='examples/vnext/product-labels';
const work=mkdtempSync(join(tmpdir(),'pia-f3-evolve-'));
const app=join(work,'app');
const projects=[];
const project=(name,edit)=>{
  const dir=mkdtempSync(join(repo,'examples','vnext','.f3-'+name+'-'));projects.push(dir);
  cpSync(join(source,'tspconfig.yaml'),join(dir,'tspconfig.yaml'));
  cpSync(join(source,'contracts'),join(dir,'contracts'),{recursive:true});
  cpSync(join(source,'extensions'),join(dir,'extensions'),{recursive:true});
  const main=join(dir,'contracts','main.tsp');writeFileSync(main,edit(readFileSync(main,'utf8')));
  return dir;
};
const cli=(...args)=>spawnSync(process.execPath,[join(repo,'packages/cli/protocolia.mjs'),...args],{cwd:repo,encoding:'utf8',timeout:1800000,maxBuffer:32*1024*1024});
const ok=(r,what)=>{if(r.status!==0)throw Error(what+' failed: '+((r.stdout??'')+(r.stderr??'')).slice(-3000));return r.stdout;};
const tree=dir=>{const out={};const walk=rel=>{for(const e of readdirSync(join(dir,rel),{withFileTypes:true})){const p=rel?rel+'/'+e.name:e.name;
  if(e.isDirectory())walk(p);else out[p]=createHash('sha256').update(readFileSync(join(dir,p))).digest('hex');}};walk('');return out;};
const name='pia_f3evo_'+randomBytes(6).toString('hex');
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'f3_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'f3_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const run=(...args)=>spawnSync('docker',['compose','--project-name',name,'--env-file',join(work,'env'),...args],{cwd:app,env:{...process.env,...env},encoding:'utf8',timeout:900000,maxBuffer:8*1024*1024});
const docker=(...args)=>{const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));};
const sql=q=>{const r=run('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q);if(r.status!==0)throw Error(r.stderr);return r.stdout.trim();};
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  ok(cli('build',source,'--target',target,'--out',app,'--passport'),'V1 build');
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(work,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  const port=Number(env.PROTOCOLIA_HOST_PORT);
  const send=(method,path,body,token)=>new Promise((res,rej)=>{const payload=body===undefined?undefined:JSON.stringify(body);
    const r=httpRequest({host:'127.0.0.1',port,path,method,agent:false,headers:{Connection:'close',...(token?{Authorization:'Bearer '+token}:{}),...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},
      x=>{let t='';x.setEncoding('utf8');x.on('data',c=>t+=c);x.on('end',()=>res({status:x.statusCode,body:t?JSON.parse(t):null}));});
    r.on('error',rej);if(payload)r.write(payload);r.end();});
  const healthy=async()=>{for(let i=0;;i++){try{if((await send('GET','/health')).status===200)return;}catch{}if(i>300)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}};
  const expect=async(status,...a)=>{const r=await send(...a);assert.equal(r.status,status,a.slice(0,2).join(' ')+' -> '+JSON.stringify(r.body));return r.body;};
  started=true;docker('up','--detach','--build');await healthy();
  await expect(201,'POST','/api/clerks',{email:'cleo@labels.test',displayName:'cleo',password:'pass-cleo-1234'});
  sql("UPDATE clerk SET role='clerk'");
  const login=async()=>(await expect(200,'POST','/api/clerks/session',{email:'cleo@labels.test',password:'pass-cleo-1234'})).token;
  let token=await login();
  for(const [n,code] of [['Rye bread','4006381333931'],['Oat milk','5901234123457']])await expect(201,'POST','/api/labels',{name:n,code},token);
  const rows=()=>sql('SELECT id,name,code FROM label ORDER BY id');
  const before=rows();
  docker('stop','app');
  writeFileSync(join(app,'extensions','owner-notes.txt'),'Kept by the owner, never generated.\n');
  const kept=tree(join(app,'extensions'));
  const appTree=()=>JSON.stringify(tree(app));
  // Refused, with the application untouched: the declaration changed but the registry did not.
  const incompatible=project('incompatible',s=>s.replace('@minValue(0) @maxValue(9) checkDigit: int32;','@minValue(0) @maxValue(10) checkDigit: int32;'));
  let snapshot=appTree();
  let r=cli('evolve',incompatible,app);
  assert.notEqual(r.status,0);assert.match((r.stdout??"")+(r.stderr??""),/Breaking evolution forbidden: Operation\/routing\/capability changed: checkDigit|registered for another declaration/);
  assert.equal(appTree(),snapshot);
  // Refused: an implementation edited only in the application.
  const v2=project('v2',s=>s.replace('    @unique @minLength(13) @maxLength(13) @pattern("^[0-9]{13}$") code: string;\n  }',
    '    @unique @minLength(13) @maxLength(13) @pattern("^[0-9]{13}$") code: string;\n    @maxLength(200) note?: string | null;\n  }')
    .replace('@pattern("^[0-9]{13}$") code: string; }','@pattern("^[0-9]{13}$") code: string; @maxLength(200) note?: string | null; }'));
  const impl=Object.keys(kept).find(p=>p.startsWith(target+'/'));
  appendFileSync(join(app,'extensions',impl),'\n// edited in the application only\n');
  snapshot=appTree();
  r=cli('evolve',v2,app);
  assert.notEqual(r.status,0);assert.match((r.stdout??'')+(r.stderr??''),/differs from the contract project/);
  assert.equal(appTree(),snapshot);
  writeFileSync(join(app,'extensions',impl),readFileSync(join(source,'extensions',impl)));
  assert.deepEqual(tree(join(app,'extensions')),kept);
  // Evolved in place: same database, same owner files, the extension still answers.
  ok(cli('evolve',v2,app),'V2 evolve');
  assert.deepEqual(tree(join(app,'extensions')),kept);
  assert.equal(JSON.parse(readFileSync(join(app,'protocolia-build.json'),'utf8')).extensions[0].sha256,kept[impl]);
  docker('up','--detach','--build');await healthy();
  assert.equal(rows(),before);
  token=await login();
  assert.deepEqual(await expect(200,'POST','/api/labels/check-digit',{digits:'400638133393'},token),{code:'4006381333931',checkDigit:1});
  await expect(422,'POST','/api/labels/check-digit',{digits:'000000000000'},token);
  const fresh=await expect(201,'POST','/api/labels',{name:'Honey',code:'0012345678905',note:'new field'},token);
  assert.equal(fresh.note,'new field');
  assert.equal(sql('SELECT count(*) FROM label WHERE note IS NULL'),'2');
  console.log('PRODUCT_LABELS_EVOLUTION_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  for(const dir of projects)rmSync(dir,{recursive:true,force:true});
  rmSync(work,{recursive:true,force:true});
}

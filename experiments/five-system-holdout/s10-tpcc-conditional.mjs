import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);
assert.ok(outArg&&reportArg);
const apps=resolve(outArg),reports=resolve(reportArg),candidate='examples/vnext/tpcc-conditional-stock-s10';
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const exec=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const report={system:'tpcc',scope:'Selected clause 2.4 local stock-line update, not New-Order or benchmark',contractSha256:hash(candidate+'/contracts/main.tsp'),oracleSha256:hash('experiments/five-system-holdout/tpcc_oracle.py'),fullSystem:'NOT_APPROVED',results:[]};
const save=()=>writeFileSync(join(reports,'s10-tpcc-conditional.json'),JSON.stringify(report,null,2)+'\n');
const pairs=Array.from({length:10},(_,i)=>[0,i+10,i+11,100].map(q=>[q,i+1])).flat();
const py=exec('python',['-c','import json,sys; from tpcc_oracle import stock_after; print(json.dumps([stock_after(q,d) for q,d in json.loads(sys.argv[1])]))',JSON.stringify(pairs)],{cwd:resolve('experiments/five-system-holdout')});
assert.equal(py.status,0,py.stderr);const expected=JSON.parse(py.stdout);
const port=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
for(const target of ['nestjs','modular-spring']){
 const root=join(apps,target),row={target,build:'NOT_RUN',checks:[],fullSystem:'NOT_APPROVED'};report.results.push(row);save();
 const build=exec('npm',['run','app:build','--',candidate,'--target',target,'--out',root,'--passport']);
 const log=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s10-tpcc-'+target+'-build.log'),log);row.buildExit=build.status;
 assert.equal(build.status,0,'Generated stock candidate blocked: '+log.slice(-1500));
 row.build='GENERATED';row.irSha256=hash(join(root,'protocolia-contract-ir.json'));save();
 const portable=exec(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root});
 assert.equal(portable.status,0,portable.stderr);assert.match(portable.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 assert.equal(hash(join(root,'protocolia-passport-runtime/integer-expression.mjs')),hash('packages/adapters/integer-expression.mjs'));
 row.passport='PASS_PORTABLE_INTEGRITY_ONLY';save();
 const project='pia_stock_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-stock-')),envFile=join(scratch,'env');
 const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'stock_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'stock_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_TEST_TENANT_MANAGER:'b1',PROTOCOLIA_TEST_TENANT_READER:'b1',PROTOCOLIA_HOST_PORT:String(await port())};
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 const docker=(...args)=>{const p=exec('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},timeout:600000});assert.equal(p.status,0,'Compose '+args[0]+' failed');return p.stdout.trim();};
 const sql=statement=>{const p=exec('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',timeout:30000});assert.equal(p.status,0,p.stderr);return p.stdout.trim();};
 const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
 const input=(command,ordered,stock_id,item_id='I1')=>({command,stock_id,item_id,ordered:String(ordered)});
 const call=async(body,status=200,auth=basic('MANAGER'))=>{const p=await fetch(base+'/api/apply-stock-line',{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:auth}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const raw=await p.text();assert.equal(p.status,status,raw.slice(0,300));return p.ok?JSON.parse(raw):null;};
 const ready=async()=>{for(let i=0;i<120;i++){try{const x=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});if(x.ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error('Health not ready');};
 const check=async(id,fn)=>{try{await fn();row.checks.push({id,status:'PASS'});}catch(e){row.checks.push({id,status:'FAIL',reason:String(e.message).slice(0,400)});throw e;}finally{save();}};
 let started=false;
 try{
  started=true;docker('up','--detach','--build');await ready();
  sql("INSERT INTO warehouse_scope(id,name) VALUES ('b1','Local'),('b2','Remote'); INSERT INTO stock_item(id,warehouse_scope_id,price_cents) VALUES ('I1','b1',100),('I2','b1',200),('I3','b2',100); INSERT INTO stock(id,warehouse_scope_id,item_id,quantity,ytd_units,order_count) VALUES "+pairs.map(([q],i)=>"('S"+i+"','b1','I1',"+q+",0,0)").join(",")+",('RACE','b1','I1',19,0,0),('LIMIT','b1','I1',19,0,2147483647),('REMOTE','b2','I3',19,0,0);");
  const state=id=>JSON.parse(sql("SELECT json_build_array(quantity,ytd_units,order_count) FROM stock WHERE id='"+id+"'"));
  const snap=()=>sql("SELECT jsonb_build_object('stock',(SELECT jsonb_agg(t ORDER BY id) FROM stock t),'outcomes',(SELECT coalesce(jsonb_agg(t ORDER BY scope_key,command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t))::text;");
  await check('40_oracle_pairs_both_branches_threshold',async()=>{
   for(let i=0;i<pairs.length;i++){
    const [q,d]=pairs[i],r=await call(input('CASE-'+i,d,'S'+i));
    assert.deepEqual(r.effects.stock,{quantity:String(expected[i]),ytd_units:String(d),order_count:'1'});
    assert.deepEqual(state('S'+i),[expected[i],d,1]);
   }
  });
  await check('invalid_input_authority_scope_link_and_late_bound',async()=>{
   const before=snap();
   await call(input('LOW',0,'RACE'),400);await call(input('HIGH',11,'RACE'),400);
   await call(input('FORGED',1,'RACE','I2'),409);
   await call(input('REMOTE',1,'REMOTE','I3'),404);
   await call(input('ANON',1,'RACE'),401,'');await call(input('READER',1,'RACE'),403,basic('READER'));
   await call(input('OVERFLOW',10,'LIMIT'),409);
   assert.equal(snap(),before);
  });
  await check('concurrent_commands_choose_branch_from_locked_state',async()=>{
   const rs=await Promise.all(Array.from({length:4},(_,i)=>call(input('RACE-'+i,10,'RACE'))));
   const rpy=exec('python',['-c','import json; from tpcc_oracle import stock_after; q=19; xs=[]\nfor _ in range(4):\n q=stock_after(q,10); xs.append(q)\nprint(json.dumps(xs))'],{cwd:resolve('experiments/five-system-holdout')});
   assert.equal(rpy.status,0,rpy.stderr);const quantities=JSON.parse(rpy.stdout);
   assert.deepEqual(rs.map(r=>Number(r.effects.stock.quantity)).sort((a,b)=>a-b),[...quantities].sort((a,b)=>a-b));
   assert.deepEqual(state('RACE'),[quantities.at(-1),40,4]);
   assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key LIKE 'RACE-%'"),'4');
  });
  await check('idempotent_replay_and_restart',async()=>{
   const body=input('CASE-0',1,'S0'),before=snap();const replay=await call(body);
   assert.equal(replay.effects.stock.quantity,String(expected[0]));
   await call(input('CASE-0',2,'S0'),409);docker('restart','app');await ready();
   assert.deepEqual(await call(body),replay);assert.equal(snap(),before);
  });
  row.selectedWitness='PASS';row.oracleCases=pairs.length;save();console.log('S10_CONDITIONAL_STOCK_PASS '+JSON.stringify(row));
 }finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
}
assert.equal(report.results[0].irSha256,report.results[1].irSha256,'Backend IR drift');

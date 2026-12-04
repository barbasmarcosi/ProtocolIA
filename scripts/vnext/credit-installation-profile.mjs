// Bounded installation of the synthetic reference fixture, not a production
// identity provider or a general administrative API. No financial writes here.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {verifyApp} from '../../packages/cli/ownership.mjs';
const profileUrl=new URL('../../experiments/fineract-credit-grand-challenge/installation-profile.json',import.meta.url);
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(x);
const safeName=x=>typeof x==='string'&&/^[A-Za-z0-9 _-]{1,120}$/.test(x);
function keys(obj,expected){assert.ok(obj&&typeof obj==='object'&&!Array.isArray(obj));assert.deepEqual(Object.keys(obj).sort(),[...expected].sort());}
export function validateProfile(profile,ir){
 keys(profile,['version','institution','currency','accounts','branches','actors']);
 assert.equal(profile.version,1);
 keys(profile.institution,['id','name']);assert.ok(safeId(profile.institution.id)&&safeName(profile.institution.name));
 // XTS is the ISO testing currency. This is a single-currency minor-unit
 // profile; no runtime currency conversion or configurable chart is claimed.
 assert.deepEqual(profile.currency,{code:'XTS',minorUnits:2});
 assert.deepEqual(profile.accounts,['CASH','RECEIVABLE','INTEREST','FEES','EQUITY'].map((name,i)=>({code:i+1,name})));
 assert.ok(Array.isArray(profile.branches)&&profile.branches.length>=2&&profile.branches.length<=20);
 for(const branch of profile.branches){keys(branch,['id','name']);assert.ok(safeId(branch.id)&&safeName(branch.name));}
 const branchIds=new Set(profile.branches.map(b=>b.id));assert.equal(branchIds.size,profile.branches.length);
 const a=profile.actors;keys(a,['manager','reader','scoped','maker']);
 for(const role of ['manager','reader','scoped','maker']){
  const item=a[role];keys(item,role==='maker'?['branch','capabilities']:role==='scoped'?['username','branch','capabilities']:['username','branch']);
  assert.ok(branchIds.has(item.branch));if(role!=='maker')assert.ok(safeId(item.username));
 }
 assert.equal(new Set([a.manager.username,a.reader.username,a.scoped.username]).size,3);
 assert.equal(a.manager.branch,a.reader.branch);assert.equal(a.manager.branch,a.maker.branch);assert.notEqual(a.manager.branch,a.scoped.branch);
 const capabilities=new Set(ir.operations.map(o=>o.capability));
 const reads=['branches.read','cases.read','pools.read','customers.read','products.read'];
 assert.deepEqual([...a.maker.capabilities].sort(),[...reads,'submit.command'].sort());
 assert.deepEqual([...a.scoped.capabilities].sort(),[...reads,'credit.command','opening.command','pool.command','registry.command','product.command'].sort());
 for(const cap of [...a.maker.capabilities,...a.scoped.capabilities])assert.ok(capabilities.has(cap),'Unknown capability: '+cap);
 // Check the normalized ledger chart against the compiled opening profile.
 const opening=ir.operations.find(o=>o.name==='openCash')?.behavior?.atomicCommand?.spec?.opening;
 assert.ok(opening);
 assert.deepEqual(Object.fromEntries(opening.sources.map(s=>[s.operation,s.accounts])),{open_cash:[1,5],disburse_credit:[2,1],repay_credit:[1,2,3,4],reverse_credit:[1,2,3,4]});
 return profile;
}
export function loadProfile(root){
 verifyApp(root);
 const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
 const profile=validateProfile(JSON.parse(readFileSync(profileUrl,'utf8')),ir);
 // Executable negative controls; a changed chart, scope, or privilege cannot
 // silently alter the frozen fixture.
 for(const mutate of [p=>p.currency.minorUnits=3,p=>p.accounts[0].name='OTHER',p=>p.branches.push(p.branches[0]),p=>p.actors.maker.capabilities.push('decide.command'),p=>p.actors.scoped.branch=p.actors.manager.branch,p=>p.branches[0].name="x'; DROP TABLE branch;"]){
  const invalid=structuredClone(profile);mutate(invalid);assert.throws(()=>validateProfile(invalid,ir));
 }
 return profile;
}
export function installBranches(root,project,envFile,profile){
 // Only the explicit randomly named disposable Compose stack. All literal
 // values have already been restricted to an ASCII identifier/name grammar.
 assert.match(project,/^pia_cocome_[a-f0-9]{16}$/);
 const checked=loadProfile(root);assert.deepEqual(profile,checked);
 const rows=profile.branches.map(b=>"('"+b.id+"','"+b.name+"')").join(',');
 const sql="BEGIN; LOCK TABLE branch IN SHARE ROW EXCLUSIVE MODE; "+
 "CREATE TEMP TABLE install_expected (id text PRIMARY KEY,name text NOT NULL) ON COMMIT DROP; "+
 "INSERT INTO install_expected VALUES "+rows+"; "+
 "DO $$ BEGIN IF EXISTS(SELECT 1 FROM branch) AND (EXISTS(SELECT id,name FROM branch EXCEPT SELECT id,name FROM install_expected) OR EXISTS(SELECT id,name FROM install_expected EXCEPT SELECT id,name FROM branch)) THEN RAISE EXCEPTION 'installation scope differs'; END IF; END $$; "+
 "INSERT INTO branch(id,name) SELECT id,name FROM install_expected ON CONFLICT(id) DO NOTHING; COMMIT;";
 const args=['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'];
 function run(statement,expected=0){const p=spawnSync('docker',args,{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(p.status,expected,p.stderr);return p.stdout.trim();}
 run(sql);run(sql); // exact retry, never rewrite an existing branch
 const actual=JSON.parse(run("SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY id) FROM branch;"));
 assert.deepEqual(actual,[...profile.branches].sort((a,b)=>a.id.localeCompare(b.id)));
 // Catalog proof of all scoped/restrictive references; no arbitrary writes.
 const fk=JSON.parse(run("SELECT COALESCE(jsonb_agg(jsonb_build_object('table',conrelid::regclass::text,'target',confrelid::regclass::text,'action',confdeltype)),'[]'::jsonb) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace;"));
 for(const [table,target] of [['cash_pool','branch'],['customer','branch'],['product_version','branch'],['credit_case','branch'],['credit_case','cash_pool'],['credit_case','customer'],['credit_case','product_version']])
  assert.ok(fk.some(x=>x.table===table&&x.target===target&&['r','a'].includes(x.action)),'Missing restrictive FK '+table+' -> '+target);
 console.log('CREDIT_INSTALLATION_PROFILE_PASS '+JSON.stringify({institution:profile.institution.id,currency:profile.currency.code,branches:profile.branches.length,chart:profile.accounts.length,sha256:createHash('sha256').update(JSON.stringify(profile)).digest('hex')}));
}
export async function verifyInstalledScopes(base,profile,basic){
 for(const [role,actor] of [['MANAGER',profile.actors.manager],['READER',profile.actors.reader],['SCOPED',profile.actors.scoped]]){
  const headers={authorization:basic(role)};
  const res=await fetch(base+'/api/branches/'+actor.branch,{headers,signal:AbortSignal.timeout(10000)});
  assert.equal(res.status,200);assert.equal((await res.json()).id,actor.branch);
  const foreign=profile.branches.find(b=>b.id!==actor.branch);
  const denied=await fetch(base+'/api/branches/'+foreign.id,{headers,signal:AbortSignal.timeout(10000)});
  assert.equal(denied.status,404);
 }
 console.log('CREDIT_INSTALLATION_SCOPE_ISOLATION_PASS');
}

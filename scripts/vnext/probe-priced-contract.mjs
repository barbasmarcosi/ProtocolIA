import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { generate as nest } from '../../packages/adapters/nest/generate.mjs';
import { generate as spring } from '../../packages/adapters/modular/generate.mjs';
import { planPricedDocument, pricedDocumentCandidateSql } from '../../packages/adapters/priced-document-candidate.mjs';
const project=resolve('examples/vnext/priced-document-candidate');
const source=readFileSync(join(project,'contracts/main.tsp'),'utf8');
const config=readFileSync(join(project,'tspconfig.yaml'),'utf8');
const temp=mkdtempSync(resolve('examples/vnext/.priced-contract-'));
function compile(name,code,valid){
 const dir=join(temp,name);
 mkdirSync(join(dir,'contracts'),{recursive:true});
 writeFileSync(join(dir,'contracts/main.tsp'),code);
 writeFileSync(join(dir,'tspconfig.yaml'),config);
 const r=spawnSync(resolve('node_modules/.bin/tsp'),['compile',dir],{encoding:'utf8',timeout:60000});
 if(r.error)throw r.error;
 const logs=r.stdout+r.stderr;
 assert.equal(r.status===0,valid,name+' '+logs);
 const out=join(dir,'tsp-output','@protocolia','compiler','ir.json');
 if(!valid){
   assert.match(logs,/invalid-priced-document|public-write|unsupported-behavior/,name+' unexpected diagnostic');
   assert.equal(existsSync(out),false);
   return;
 }
 const ir=JSON.parse(readFileSync(out,'utf8'));
 const op=ir.operations.find(o=>o.behavior.kind==='commitPricedDocument');
 assert.ok(op);
 assert.equal(op.behavior.pricedDocument.profile,'local-int32-v0');
 assert.equal(op.behavior.pricedDocument.maxRows,20);
 assert.equal(op.capability,'documents.commit');
 assert.deepEqual(op.statuses,[201,400,401,403,409]);
 for(const [name,generate] of [['nest',nest],['spring',spring]]){
   const target=join(dir,name);
   assert.throws(()=>generate(ir,{},target),/UNSUPPORTED_PRICED_DOCUMENT_RUNTIME/);
   assert.equal(existsSync(target),false);
 }
 return {ir,api:JSON.parse(readFileSync(join(dir,'tsp-output','@typespec','openapi3','openapi.json'),'utf8')),op};
}
// Independently construct disposable relational fixture from emitted fields;
// not the application's normal DDL generator. This is intentionally a lab.
const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
const q=x=>'"'+snake(x)+'"';
function runSql(sql,ok=true){
 const container=process.env.PRICED_PROBE_CONTAINER;
 assert.match(container??'',/^pia-priced-[a-z0-9]+$/);
 const r=spawnSync('docker',['exec','-i',container,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:sql,encoding:'utf8',timeout:20000});
 if(r.error)throw r.error;
 assert.equal(r.status===0,ok,r.stderr);
 return r.stdout.trim();
}
const literal=x=>"'"+x.replaceAll("'","''")+"'";
function sqlFixture(plan){
 const {doc,cat,line,config:c}=plan;
 const table=e=>'priced_candidate.'+q(e.name);
 const ddl=[doc,cat,line].map(e=>{
   const cols=e.fields.map(f=>q(f.name)+' '+(f.type==='int32'?'integer':'varchar(40)')+' NOT NULL'+(f.unique?' UNIQUE':'')+(f.type==='int32'?' CHECK ('+q(f.name)+' BETWEEN '+f.min+' AND '+f.max+')':' CHECK (char_length(btrim('+q(f.name)+'))>0)')+(f.name===e.publicIdentity?' PRIMARY KEY':''));
   if(e.uniqueTogether)cols.push('UNIQUE ('+e.uniqueTogether.map(q).join(',')+')');
   for(const f of e.fields.filter(f=>f.reference)){
     const parent=[doc,cat,line].find(p=>p.name===f.reference.target);
     cols.push('FOREIGN KEY ('+q(f.name)+') REFERENCES '+table(parent)+'('+q(parent.publicIdentity)+')');
   }
   return 'CREATE TABLE '+table(e)+' ('+cols.join(',')+');';
 });
 return 'CREATE SCHEMA priced_candidate;\n'+ddl.join('\n');
}
function exercise(bundle){
 const {ir,api,op}=bundle;
 const plan=planPricedDocument(ir,api,op.name);
 const {doc,cat,line,config:c}=plan;
 const emitted=pricedDocumentCandidateSql(plan);
 assert.deepEqual(emitted,pricedDocumentCandidateSql(planPricedDocument(structuredClone(ir),structuredClone(api),op.name)));
 const badIr=[
  ir=>{ir.operations.find(o=>o.name===op.name).behavior.pricedDocument.catalogPrice='missing';},
  ir=>{ir.operations.find(o=>o.name===op.name).capability='public';},
  ir=>{ir.operations.find(o=>o.name===op.name).behavior.pricedDocument.rows='bad; DROP TABLE';},
  ir=>{ir.entities.find(e=>e.name===line.name).uniqueTogether=[];},
  ir=>{ir.operations.push({name:'bypass',entity:line.name,behavior:{kind:'create'}});},
  ir=>{ir.operations.push({name:'cross',entity:'Other',behavior:{kind:'create',reserve:{stockEntity:cat.name}}});}
 ];
 for(const mutate of badIr){const bad=structuredClone(ir);mutate(bad);assert.throws(()=>planPricedDocument(bad,api,op.name),/Invalid priced-document/);}
 const badApi=[
  a=>{delete a.paths[op.path].post.responses['409'];},
  a=>{a.paths[op.path].post.requestBody={required:true,content:{'application/json':{schema:{type:'object',properties:{},required:[]}}}};},
  a=>{a.paths[op.path].post.responses['201']={description:'drift',content:{'application/json':{schema:{type:'string'}}}};}
 ];
 for(const mutate of badApi){const bad=structuredClone(api);mutate(bad);assert.throws(()=>planPricedDocument(ir,bad,op.name),/Invalid priced-document/);}
 console.log('PRICED_DOCUMENT_IR_OPENAPI_PLAN_PASS 9 drift cases');
 const table=e=>'priced_candidate.'+q(e.name);
 const catCols=[cat.publicIdentity,c.catalogScope,c.catalogUnits,c.catalogPrice].map(q).join(',');
 const commit=(id,scope,tender,rows)=>'SELECT '+emitted.functionName+'('+[literal(id),literal(scope),tender,literal(JSON.stringify(rows))+'::jsonb'].join(',')+');';
 const row=(id,units)=>({[c.catalogRef]:id,[c.lineUnits]:units});
 const snapshot=()=>runSql('SELECT jsonb_build_array('+[doc,cat,line].map(e=>'(SELECT jsonb_agg(to_jsonb(t) ORDER BY '+q(e.publicIdentity)+') FROM '+table(e)+' t)').join(',')+');');
 runSql(sqlFixture(plan));
 runSql(emitted.sql);
 runSql('INSERT INTO '+table(cat)+'('+catCols+") VALUES ('A-P','A',10,125),('A-Q','A',8,230),('B-P','B',10,150);");
 const result=JSON.parse(runSql(commit('SALE','A',500,[row('A-P',1),row('A-P',1),row('A-Q',1)])));
 assert.deepEqual(result,{[doc.publicIdentity]:'SALE',[c.documentScope]:'A',[c.tender]:500,[c.total]:480,[c.change]:20});
 assert.equal(runSql('SELECT '+q(cat.publicIdentity)+','+q(c.catalogUnits)+' FROM '+table(cat)+' ORDER BY 1;'),'A-P|8\nA-Q|7\nB-P|10');
 assert.equal(runSql('SELECT '+[c.catalogRef,c.lineUnits,c.linePrice,c.subtotal].map(q).join(',')+' FROM '+table(line)+' ORDER BY 1;'),'A-P|2|125|250\nA-Q|1|230|230');
 const old=snapshot();
 for(const [id,rows,tender] of [['SPOOF',[{...row('A-P',1),[c.linePrice]:1}],500],['SCOPE',[row('B-P',1)],500],['SHORT',[row('A-P',1),row('A-Q',9)],5000],['TENDER',[row('A-P',1)],1],['SALE',[row('A-P',1)],500]]){
   runSql(commit(id,'A',tender,rows),false);assert.equal(snapshot(),old,id+' mutated state');
 }
 runSql('UPDATE '+table(cat)+' SET '+q(c.catalogPrice)+"=175 WHERE "+q(cat.publicIdentity)+"='A-P';");
 assert.equal(JSON.parse(runSql(commit('NEW','A',200,[row('A-P',1)])))[c.total],175);
 assert.equal(runSql('SELECT '+q(c.linePrice)+' FROM '+table(line)+' WHERE '+q(c.parentRef)+"='SALE' AND "+q(c.catalogRef)+"='A-P';"),'125');
 assert.equal(runSql("SELECT count(*) FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl WHERE p.oid="+literal(emitted.functionName+'(text,text,integer,jsonb)')+"::regprocedure AND acl.grantee=0 AND acl.privilege_type='EXECUTE';"),'0');
 console.log('PRICED_DOCUMENT_CONTRACT_DERIVED_SQL_PASS (isolated fixture; not HTTP)');
 runSql('DROP SCHEMA priced_candidate CASCADE;');
}
try{
 const bundle=compile('valid',source,true);
 exercise(bundle);
 const variants=[
  ['public',s=>s.replace('documents.commit','public')],
  ['unknown-reference',s=>s.replace('"CatalogEntry","PricedLine"','"Unknown","PricedLine"')],
  ['unknown-field',s=>s.replace('scopeCode,available,priceMinor','scopeCode,unknown,priceMinor')],
  ['extra-client-total',s=>s.replace('lines:LineInput[];','lines:LineInput[]; totalMinor:int32;')],
  ['extra-client-price',s=>s.replace('model LineInput {','model LineInput { snapshotPrice:int32;')],
  ['rows-bound',s=>s.replace('@maxItems(20)','@maxItems(21)')],
  ['quantity-bound',s=>s.replace('model LineInput {','model LineInput {').replace(/(model LineInput \{[\s\S]*?)@maxValue\(1000\)/,'$1@maxValue(999)')],
  ['missing-optin',s=>s.split('\n').filter(l=>!l.includes('@pricedDocument(')).join('\n')],
  ['missing-conflict',s=>s.replace(' | Conflict;',';')],
  ['wrong-verb',s=>s.replace('@post','@put')],
  ['missing-unique',s=>s.replace('@uniqueTogether("documentNumber,catalogCode")','')],
  ['direct-write',s=>s.replace('  @error model Invalid', '  @route("/api/direct") @post @behavior("create","PricedLine") @capability("lines.write") op direct(@body input:PricedLine): { @statusCode _:201; @body record:PricedLine; } | Invalid | Unauthorized | Forbidden | Conflict;\n  @error model Invalid')]
 ];
 for(const [name,mutate] of variants){const changed=mutate(source);assert.notEqual(changed,source,name);compile(name,changed,false);}
 console.log('PRICED_DOCUMENT_CONTRACT_CANDIDATE_PASS 12 negative cases; both adapters fail closed');
}finally{rmSync(temp,{recursive:true,force:true});}

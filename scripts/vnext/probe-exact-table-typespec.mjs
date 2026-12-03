import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {compileExactTableOperations} from '../../packages/adapters/exact-table.mjs';
import {validateIr} from '../research/project-passport.mjs';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';

const fixture=resolve('examples/vnext/credit-exact-preview');
const source=readFileSync(join(fixture,'contracts/main.tsp'),'utf8'),cfg=readFileSync(join(fixture,'tspconfig.yaml'),'utf8');
function compile(src,expected){
 const dir=mkdtempSync(resolve('examples/vnext/.exact-native-'));
 try{
  mkdirSync(join(dir,'contracts'));writeFileSync(join(dir,'contracts/main.tsp'),src);writeFileSync(join(dir,'tspconfig.yaml'),cfg);
  const r=spawnSync(resolve('node_modules/.bin/tsp'),['compile',dir],{encoding:'utf8',timeout:60000});
  if(r.error)throw r.error;
  const log=(r.stdout??'')+(r.stderr??'');
  if(expected){assert.notEqual(r.status,0,log);assert.ok(log.includes(expected),log);return;}
  assert.equal(r.status,0,log);
  const out=join(dir,'tsp-output');
  return {ir:JSON.parse(readFileSync(join(out,'@protocolia/compiler/ir.json'),'utf8')),api:JSON.parse(readFileSync(join(out,'@typespec/openapi3/openapi.json'),'utf8')),jhipster:JSON.parse(readFileSync(join(out,'@protocolia/compiler/jhipster-capability-report.json'),'utf8'))};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
const {ir,api,jhipster}=compile(source);
validateIr(ir);
const op=ir.operations.find(x=>x.name==='previewSchedule');
assert.equal(op.behavior.kind,'exactTablePreview');
assert.equal(op.behavior.exactTable.profile,'exact-table-v1');
assert.ok(jhipster.blockers.some(x=>x.operation===op.name&&x.code==='BEHAVIOR_UNVERIFIED'));
const plans=compileExactTableOperations(ir,api),plan=plans.get(op.name);
assert.equal(plans.size,1);
assert.deepEqual(plan.parameterNames,['principal','count','period','rate','fee','day']);
const renamed=compile(source.replaceAll('previewSchedule','previewTerms').replaceAll('/api/schedule-preview','/api/terms-preview'));
assert.equal(compileExactTableOperations(renamed.ir,renamed.api).get('previewTerms').sql,plan.sql);
const originalDecorator=source.match(/@exactTable\(("(?:[^"\\]|\\.)*")\)/)?.[0];assert.ok(originalDecorator);
const spec=op.behavior.exactTable.spec;
function mutatePlan(fn){const p=structuredClone(spec);fn(p);const mutant=source.replace(originalDecorator,'@exactTable('+JSON.stringify(JSON.stringify(p))+')');assert.notEqual(mutant,source);compile(mutant,'protocolia-invalid-exact-table');}
mutatePlan(x=>x.parameters[1].min='0');
mutatePlan(x=>x.guards[0].a={op:'index'});
mutatePlan(x=>x.columns[0].expression={op:'raw',value:'select 1'});
mutatePlan(x=>x.columns[0].min='61');
mutatePlan(x=>x.columns[0].name='unknown');
mutatePlan(x=>x.columns[0].expression={op:'div',a:{op:'literal',value:'1'},b:{op:'param',name:'rate'}});
function mutateSource(a,b,diag='protocolia-invalid-exact-table'){assert.ok(source.includes(a));compile(source.replace(a,b),diag);}
mutateSource('@capability("policies.read")\n @exactTable','@capability("policies.write")\n @exactTable');
mutateSource('@capability("policies.read")\n @exactTable','@capability("public")\n @exactTable','protocolia-public-write');
mutateSource('@maxLength(32) principal:string;','@maxLength(31) principal:string;');
mutateSource('@minItems(1) @maxItems(256) items:SchedulePreviewRow[];','@minItems(1) @maxItems(255) items:SchedulePreviewRow[];');
mutateSource(originalDecorator,'');
mutateSource('@route("/api/schedule-preview") @post','@route("/api/schedule-preview") @get');
function mutateIR(fn){const copy=structuredClone(ir);fn(copy.operations.find(x=>x.name===op.name),copy);assert.throws(()=>compileExactTableOperations(copy,api));}
mutateIR(o=>{o.behavior.exactTable.spec.guards[0].a={op:'index'};});
mutateIR(o=>{o.capability='policies.write';});
mutateIR(o=>{o.behavior.extra='x';});
mutateIR(o=>{o.statuses=[200,400,401,403,409];});
function mutateAPI(fn){const copy=structuredClone(api);fn(copy);assert.throws(()=>compileExactTableOperations(ir,copy));}
mutateAPI(a=>{a.components.schemas.SchedulePreviewInput.properties.principal.maxLength=31;});
mutateAPI(a=>{a.components.schemas.SchedulePreviewRow.properties.interest.type='number';});
mutateAPI(a=>{a.components.schemas.SchedulePreviewResult.properties.items.maxItems=257;});
mutateAPI(a=>{a.paths[op.path].post.responses['409']={description:'conflict'};});
// Both generators independently revalidate the wire before emitting sources.
// Unsupported live regeneration must fail closed even for an unchanged IR.
const dir=mkdtempSync(resolve('examples/vnext/.exact-runtime-denial-'));
try{
 assert.throws(()=>diffContracts(ir,ir));
 for(const [name,generate] of [['nest',nest],['spring',spring]]){
  const invalid=structuredClone(api);invalid.components.schemas.SchedulePreviewRow.properties.interest.type='number';
  assert.throws(()=>generate(ir,invalid,join(dir,name+'-invalid')));
  generate(ir,api,join(dir,name));
 }
}finally{rmSync(dir,{recursive:true,force:true});}

// Actual emitted TypeSpec-derived plan with full date domain, no narrowed range.
const cases=[
 {principal:'10001',count:'3',period:'30',rate:'100',fee:'50',day:'100'},
 {principal:'1',count:'60',period:'90',rate:'1000',fee:'0',day:'94600'},
 {principal:'1000000000000',count:'1',period:'1',rate:'1000',fee:'100000000',day:'99999'},
 {principal:'10001',count:'3',period:'30',rate:'100',fee:'50',day:'99911'}
];
const py=spawnSync('python',['-c',[
'import json,sys',
'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
'from credit_oracle import Terms,schedule,PRIORITIES',
'out=[]',
'for a in json.load(sys.stdin):',
' try: out.append([{k:str(v) for k,v in r.items()} for r in schedule(Terms(*[int(a[k]) for k in ["principal","count","period","rate","fee"]],PRIORITIES[0],int(a["day"])))])',
' except ValueError: out.append([])',
'print(json.dumps(out))'
].join('\n')],{input:JSON.stringify(cases),encoding:'utf8',timeout:30000});
assert.equal(py.status,0,py.stderr);
const sql='PREPARE projection('+plan.parameterNames.map(()=> 'numeric').join(',')+') AS SELECT COALESCE(jsonb_agg(t),\'[]\'::jsonb)::text FROM ('+plan.sql+') t;\n'+cases.map(c=>'EXECUTE projection('+plan.bind(c).join(',')+');').join('\n')+'\n';
const pg=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:30000});
assert.equal(pg.status,0,pg.stderr);
assert.deepEqual(pg.stdout.trim().split('\n').map(JSON.parse),JSON.parse(py.stdout));
console.log('EXACT_TABLE_NATIVE_TYPESPEC_PASS (real TypeSpec/IR/OpenAPI, 12 compiler rejections, 8 IR/OpenAPI rejections, full date guard, both generators emitted, rejected mutated wire and unsupported evolution; HTTP separate)');

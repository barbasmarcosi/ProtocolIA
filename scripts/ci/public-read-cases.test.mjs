import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync} from 'node:fs';
import {cases,representative,selectPublicReads,routingPaths,registryPath,looksLikeCase} from './public-read-cases.mjs';
import {select,selectPublicReadExecution} from './select-suites.mjs';
const ids=r=>r.selected.map(c=>c.id);
test("all previously serial public-read witnesses are registered and retained",()=>{
 assert.ok(cases.length>=11);
 assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
 for(const c of cases){assert.ok(existsSync(c.script),c.script);assert.ok(existsSync(c.fixture+"contracts/main.tsp"),c.fixture);}
 for(const name of readdirSync('experiments/five-system-holdout')){const path='experiments/five-system-holdout/'+name;if(looksLikeCase(path))assert.ok(cases.some(c=>c.script===path),path);}
 for(const name of readdirSync('examples/vnext')){const path='examples/vnext/'+name+'/contracts/main.tsp';if(looksLikeCase(path)&&existsSync(path))assert.ok(cases.some(c=>path.startsWith(c.fixture)),path);}
 assert.deepEqual(ids(selectPublicReads([],{full:true})),cases.map(c=>c.id));
});
test("fast always covers public isolation, reverse collection, object junction and latest composed context",()=>{
 assert.deepEqual(ids(selectPublicReads(["packages/compiler/src/index.ts"])),representative);
 assert.deepEqual(ids(selectPublicReads([],{force:true})),representative);
 for(const c of cases)for(const p of [c.script,c.fixture+"contracts/main.tsp",...(c.test?[c.test]:[])]){
  const selected=ids(selectPublicReads([p]));
  assert.ok(selected.includes(c.id),p);
  for(const id of representative)assert.ok(selected.includes(id),p);
  assert.ok(selected.length<=representative.length+1);
  assert.equal(select([p]).credit,"none",p);
 }
});
test("CI changes exercise full matrix; no credit or unrelated domain suites",()=>{
 for(const p of routingPaths){
  assert.equal(selectPublicReads([p]).mode,"full");
  assert.ok(Object.values(select([p])).every(v=>v==="none"),p);
 }
 assert.ok(Object.values(select([".github/workflows/research.yml"])).every(v=>v==="none"));
 assert.equal(selectPublicReads(["docs/s11-related-principal.md"]).mode,"none");
 assert.equal(selectPublicReads(["examples/vnext/credit-example/contracts/main.tsp"]).mode,"none");
 assert.equal(selectPublicReads(["package-lock.json"]).mode,"fast");
 assert.equal(selectPublicReads([registryPath,cases[1].script]).mode,"fast");
});
test("unregistered witness never silently passes, even on explicit full",()=>{
 for(const p of ["examples/vnext/read-new-s12/contracts/main.tsp","experiments/five-system-holdout/s12-read-new.mjs"])for(const full of [false,true])
  assert.throws(()=>selectPublicReads([p],{full}),/Unregistered/);
});

test('isolated transaction-log changes skip unrelated research; explicit and uncertain scope never do',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-transaction-log.test.mjs"];
 assert.deepEqual(selectPublicReadExecution(paths),{mode:"none",selected:[]});
 assert.deepEqual(ids(selectPublicReadExecution(paths,{force:true})),representative);
 assert.deepEqual(ids(selectPublicReadExecution(paths,{full:true})),cases.map(c=>c.id));
 assert.deepEqual(ids(selectPublicReadExecution([...paths,"packages/compiler/src/index.ts"])),representative);
 assert.deepEqual(ids(selectPublicReadExecution([...paths,"unknown.mjs"])),representative);
 assert.equal(selectPublicReadExecution([...paths,"scripts/ci/select-public-read.mjs"]).mode,"full");
 const direct=cases.find(c=>!representative.includes(c.id));
 assert.ok(ids(selectPublicReadExecution([...paths,direct.script])).includes(direct.id));
 assert.throws(()=>selectPublicReadExecution([...paths,"experiments/five-system-holdout/s99-read-new.mjs"]),/Unregistered/);
});

test('regeneration selects its native evolution witness, not historical public-read campaigns',()=>{
 const paths=["packages/cli/regeneration.mjs","scripts/vnext/probe-workshop-itemized.mjs","tests/vnext/regeneration.test.mjs"];
 assert.deepEqual(selectPublicReadExecution(paths),{mode:'none',selected:[]});
 assert.deepEqual(ids(selectPublicReadExecution(paths,{force:true})),representative);
 assert.deepEqual(ids(selectPublicReadExecution(paths,{full:true})),cases.map(c=>c.id));
 assert.deepEqual(ids(selectPublicReadExecution([...paths,'packages/compiler/src/index.ts'])),representative);
 assert.equal(selectPublicReadExecution([...paths,'scripts/ci/select-public-read.mjs']).mode,'full');
});

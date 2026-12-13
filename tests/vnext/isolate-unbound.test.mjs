import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {isolateUnbound} from '../../experiments/five-system-holdout/isolate-unbound.mjs';

const error=name=>({code:'protocolia-missing-behavior',reason:name+' has no @behavior'});
test('diagnostic isolation only blanks matching operation spans, retaining source positions',()=>{
  const text='namespace Demo {\n // op hidden(): string;\n @route("/pending")\n @post op pending(\n body: string): string; @get op keep(): string;\n}';
  const {source,omitted}=isolateUnbound(text,[error('pending')]);
  assert.deepEqual(omitted,[{operation:'pending',line:3}]);
  assert.equal(source.indexOf('@get'),text.indexOf('@get'));
  assert.equal(source.split('\n').length,text.split('\n').length);
  assert.match(source,/op hidden/);assert.doesNotMatch(source,/pending/);
});
test('ambiguous, bound, malformed and unrelated declarations cannot be bypassed',()=>{
  const plain='op pending(): string;';
  for(const text of ['@behavior("get","Item") '+plain,'@Foo.behavior("get","Item") '+plain,
    'namespace A {'+plain+'} namespace B {'+plain+'}','op other(): string;','op pending(:']){
    assert.throws(()=>isolateUnbound(text,[error('pending')]));
  }
  for(const errors of [[],[error('pending'),error('pending')],[error('pending'),{code:'other'}]])
    assert.throws(()=>isolateUnbound(plain,errors));
});
test('WolfScheduler reduced output can never override its actual blocked result',()=>{
  const path='examples/vnext/wolf-holdout-full-interval/contracts/main.tsp';
  const before=readFileSync(path);
  const env={...process.env,FORCE_COLOR:'1'};delete env.NO_COLOR;
  const result=spawnSync(process.execPath,['experiments/five-system-holdout/s18-transfer.mjs',
    '--isolate','wolf-holdout-full-interval'],{encoding:'utf8',timeout:60000,env});
  assert.equal(result.status,0,result.stderr);
  const [row]=JSON.parse(result.stdout).results;
  assert.equal(row.status,'UNBOUND');assert.equal(row.acceptance,'NOT_RUN');
  assert.deepEqual(row.targets,{});
  assert.equal(row.isolation.acceptance,'EXCLUDED');
  assert.equal(row.isolation.boundOperations.length,15);
  assert.deepEqual(row.isolation.omitted.map(o=>o.operation),['importCatalog','reset','finalSchedule','exportSchedule']);
  assert.deepEqual(row.isolation.targets,{nest:'GENERATED',spring:'GENERATED'});
  assert.deepEqual(readFileSync(path),before);
});

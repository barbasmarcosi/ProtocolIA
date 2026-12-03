import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, cpSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import ts from 'typescript';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';

test('inclusive contract generates both targets and rejects ambiguous comparisons', () => {
  const dir = mkdtempSync('examples/vnext/.inclusive-');
  try {
    cpSync('examples/vnext/date-ordering/contracts', join(dir, 'contracts'), {recursive:true});
    cpSync('examples/vnext/date-ordering/tspconfig.yaml', join(dir, 'tspconfig.yaml'));
    const file = join(dir, 'contracts/main.tsp');
    const original = readFileSync(file, 'utf8');
    const compile = () => spawnSync('node_modules/.bin/tsp', ['compile', dir], {encoding:'utf8', timeout:30000});
    writeFileSync(file, original.replace('@greaterThanField("reading")', '@atLeastField("reading")'));
    let run = compile();
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const ir = JSON.parse(readFileSync(join(dir, 'tsp-output/@protocolia/compiler/ir.json')));
    const api = JSON.parse(readFileSync(join(dir, 'tsp-output/@typespec/openapi3/openapi.json')));
    const field = ir.entities[0].fields.find(f => f.name === 'readingCeiling');
    assert.equal(field.comparisonInclusive, true);
    for (const [generate, target, sql] of [
      [nest, 'nest', 'src/schema.sql'],
      [spring, 'spring', 'src/main/resources/db/migration/V1__contract_baseline.sql']
    ]) {
      generate(ir, api, join(dir, target));
      assert.match(readFileSync(join(dir, target, sql), 'utf8'), /reading_ceiling >= reading/);
      const malformed = structuredClone(ir);
      malformed.entities[0].fields.find(f => f.name === 'readingCeiling').comparisonInclusive = 'true';
      assert.throws(() => generate(malformed, api, join(dir, 'bad')), /Invalid inclusive comparison/);
      delete malformed.entities[0].fields.find(f => f.name === 'readingCeiling').greaterThanField;
      malformed.entities[0].fields.find(f => f.name === 'readingCeiling').comparisonInclusive = true;
      assert.throws(() => generate(malformed, api, join(dir, 'bad')), /Invalid inclusive comparison/);
    }
    const strict = structuredClone(ir);
    delete strict.entities[0].fields.find(f => f.name === 'readingCeiling').comparisonInclusive;
    assert.equal(diffContracts(strict, ir).compatible, false, 'constraint changes need reviewed migration');
    for (const replacement of [
      '@atLeastField("reading") @greaterThanField("reading")',
      '@greaterThanField("reading") @atLeastField("reading")',
      '@atLeastField("readingCeiling")',
      '@atLeastField("missing")'
    ]) {
      writeFileSync(file, original.replace('@greaterThanField("reading")', replacement));
      run = compile();
      assert.notEqual(run.status, 0);
      assert.match(run.stdout + run.stderr, /invalid-greater-than-field/);
    }
  } finally { rmSync(dir, {recursive:true, force:true}); }
});

test('Nest runtime accepts equality only when declared, including exact decimals', () => {
  const source = readFileSync('packages/adapters/nest/templates/main.ts', 'utf8');
  const functions = source.slice(source.indexOf('class Problem'), source.indexOf('function equalSecrets'));
  const compiled = ts.transpileModule(functions, {compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const validate = vm.runInNewContext(compiled + '\nvalidateInput');
  for (const type of ['int32', 'decimal']) for (const inclusive of [false, true]) {
    const left = {name:'start', type, required:true, nullable:false,
      ...(type==='decimal'?{decimal:{precision:24,scale:2}}:{})};
    const right = {...left, name:'end', greaterThanField:'start', comparisonInclusive:inclusive};
    const entity = {fields:[left,right]};
    const check = (start, end) => validate(entity, {start,end}, ['start','end'], true);
    const values = type==='decimal'?['9007199254740993.00','9007199254740993.01']: [600,601];
    assert.doesNotThrow(() => check(values[0],values[1]));
    assert.throws(() => check(values[1],values[0]), /Validation failed/);
    if (inclusive) assert.doesNotThrow(() => check(values[0],values[0]));
    else assert.throws(() => check(values[0],values[0]), /Validation failed/);
  }
});

test('Spring numeric validation loop preserves strict and inclusive boundaries', () => {
  const source = readFileSync('packages/adapters/modular/templates/DomainRuntime.java', 'utf8');
  const start = source.indexOf('    if(create)for(var field : e.fields()){\n      if(field.greaterThanField()');
  assert.ok(start >= 0);
  let depth=0, end=source.indexOf('{',start);
  for (;end<source.length;end++) {
    if(source[end]==='{') depth++;
    if(source[end]==='}'&&--depth===0) {end++;break;}
  }
  const loop = source.slice(start,end);
  const dir=mkdtempSync(join(tmpdir(),'inclusive-java-'));
  try {
    const file=join(dir,'BoundaryCheck.java');
    writeFileSync(file, `import java.util.*; import java.math.BigDecimal;
class BoundaryCheck {
 record Field(String name,String type,String greaterThanField,boolean comparisonInclusive) {}
 record Entity(List<Field> fields) {}
 static class InvalidInputField extends RuntimeException { InvalidInputField(String f,String c) {super(f+":"+c);} }
 static void validate(Entity e,Map<String,Object> body,boolean create) { ${loop} }
 public static void main(String[] args) {
  for(String type:List.of("int32","decimal")) for(boolean inclusive:new boolean[]{false,true}) {
   Entity e=new Entity(List.of(new Field("end",type,"start",inclusive)));
   Object low=type.equals("int32")?600:"9007199254740993.00";
   Object high=type.equals("int32")?601:"9007199254740993.01";
   validate(e,Map.of("start",low,"end",high),true);
   boolean rejected=false; try {validate(e,Map.of("start",high,"end",low),true);} catch(InvalidInputField x) {rejected=true;}
   if(!rejected) throw new AssertionError("reversed bounds");
   rejected=false; try {validate(e,Map.of("start",low,"end",low),true);} catch(InvalidInputField x) {rejected=true;}
   if(rejected==inclusive) throw new AssertionError("equality");
  }
 }
}`);
    const run=spawnSync('java',[file],{encoding:'utf8',timeout:30000});
    assert.equal(run.status,0,run.stdout+run.stderr);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('shared React form accepts the same inclusive boundaries', () => {
  const source=readFileSync('packages/adapters/modular/templates/web/src/App.jsx','utf8');
  const functions=source.slice(source.indexOf('function route('),source.indexOf('function createEmpty('));
  const js=ts.transpileModule(functions,{fileName:'helpers.tsx',compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
  const validate=vm.runInNewContext(js+'\nvalidateCreate');
  for(const type of ['int32','decimal']) for(const inclusive of [false,true]) {
    const left={name:'start',type,required:true,...(type==='decimal'?{decimal:{precision:24,scale:2}}:{})};
    const right={...left,name:'end',greaterThanField:'start',comparisonInclusive:inclusive};
    const low=type==='decimal'?'9007199254740993.00':'600';
    const high=type==='decimal'?'9007199254740993.01':'601';
    assert.equal(Object.keys(validate([left,right],{start:low,end:high})).length,0);
    assert.ok(validate([left,right],{start:high,end:low}).end);
    assert.equal(Boolean(validate([left,right],{start:low,end:low}).end),!inclusive);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cli=resolve("packages/cli/protocolia.mjs");
function invoke(...args){
  return spawnSync(process.execPath,[cli,...args],{
    cwd:process.cwd(),encoding:"utf8",timeout:5000
  });
}
test("CLI fails closed for missing project or target",()=>{
  const r=invoke("build");
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Usage:/);
});
test("CLI cannot silently choose a new target",()=>{
  const r=invoke("build","examples/vnext/taller","--target","jhipster-spring","--out","dist/example");
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Only explicit --target modular-spring/);
});
test("CLI refuses to overwrite its TypeSpec source tree",()=>{
  const r=invoke("build","examples/vnext/taller","--target","modular-spring","--out",
    "examples/vnext/taller/dist/generated");
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Refusing to write generated application inside/);
});
test("CLI rejects unknown flags before touching a workspace",()=>{
  const r=invoke("build","examples/vnext/taller","--target","modular-spring","--out","dist/taller","--unsafe","1");
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Unexpected or missing option/);
});

test("test and run commands require a generated project argument without starting Docker",()=>{
  for(const mode of ["run","test"]){
    const r=invoke(mode);
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/Usage: protocolia/);
  }
});
test("test rejects arbitrary unbuilt directories before Docker access",()=>{
  const r=invoke("test","examples/vnext/taller");
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Expected a completed ProtocolIA generated app/);
});

test("A5 evolution commands require an explicit project and application",()=>{
  for(const mode of ["plan","evolve"]){
    const r=invoke(mode);
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/Usage: protocolia/);
  }
});
test("A5 refuses to plan evolution of a directory without an ownership seal",()=>{
  const r=invoke("plan","examples/vnext/taller","examples/vnext/taller");
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/Unsealed output/);
});

test("Spring build reports missing Maven before compiling or creating output",t=>{
  const dir=mkdtempSync(join(tmpdir(),"protocolia-cli-toolchain-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,"java"),`#!/bin/sh
echo 'openjdk version "21.0.1"'
`,{mode:0o755});
  const out=join(dir,"app");
  const result=spawnSync(process.execPath,[cli,"build","examples/vnext/taller",
    "--target","modular-spring","--out",out],{encoding:"utf8",env:{...process.env,PATH:dir}});
  assert.equal(result.status,1);
  assert.match(result.stderr,/Maven is required.*mvn --version/);
  assert.doesNotMatch(result.stdout,/PROTOCOLIA_EXEC/);
  assert.equal(existsSync(out),false);
});

test("Invalid Passport declarations fail before generating an application",t=>{
  const dir=mkdtempSync(join(tmpdir(),"protocolia-cli-passport-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const requirements=join(dir,"requirements.json");
  writeFileSync(requirements,JSON.stringify({
    schemaVersion:"protocolia-requirements/v1",
    requirements:[{id:"REQ-1",text:"Unmapped requirement",origin:"explicit_owner",
      evidenceRefs:[],operations:["nonexistentOperation"]}]
  }));
  // check:vnext already builds the workspace before parallel tests. Avoid a
  // second tsc rewriting shared dist files while other tests import the emitter.
  // Reject any install/build in generated output: invalid Passport must stop first.
  writeFileSync(join(dir,"npm"),`#!/bin/sh
if [ "$1" = "run" ] && [ "$2" = "build:vnext" ]; then exit 0; fi
exit 97
`,{mode:0o755});
  const out=join(dir,"app");
  const result=spawnSync(process.execPath,[cli,"build","examples/vnext/taller",
    "--target","nestjs","--out",out,"--passport","--passport-requirements",requirements],
    {encoding:"utf8",timeout:120000,env:{...process.env,PATH:dir+":"+process.env.PATH}});
  assert.equal(result.status,1,result.stderr);
  assert.match(result.stderr,/unknown mapped operation/);
  assert.doesNotMatch(result.stdout,/PROJECT_GENERATED|npm install/);
  assert.equal(existsSync(out),false);
});

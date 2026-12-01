import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { diagnose } from "../../packages/cli/doctor.mjs";

const good=()=>({status:0,stdout:'openjdk version "21.0.1"',stderr:""});
test("Nest doctor checks only its toolchain and uses bounded read-only probes",()=>{
  const calls=[];
  const report=diagnose("nestjs",{nodeVersion:"24.0.0",execute:(cmd,args,options)=>{
    calls.push([cmd,args]);
    assert.equal(options.timeout,10000);
    assert.equal(options.shell,undefined);
    return good();
  }});
  assert.equal(report.pass,true);
  assert.deepEqual(calls,[["npm",["--version"]],["docker",["compose","version"]],
    ["docker",["info","--format","{{.ServerVersion}}"]]]);
});
test("Spring doctor checks Java 21 and Maven in addition to shared tools",()=>{
  const report=diagnose("modular-spring",{nodeVersion:"24.0.0",execute:good});
  assert.equal(report.pass,true);
  assert.deepEqual(report.checks.map(c=>c.name),["node","npm","docker-compose","docker-daemon","java","maven"]);
});
test("doctor aggregates missing executables, timeouts and old Node without aborting",()=>{
  const report=diagnose("modular-spring",{nodeVersion:"22.0.0",execute:(cmd)=>{
    if(cmd==="npm")throw Error("missing");
    return {status:null,error:Object.assign(Error("timeout"),{code:"ETIMEDOUT"})};
  }});
  assert.equal(report.pass,false);
  assert.equal(report.checks.length,6);
  assert.ok(report.checks.every(c=>!c.pass&&c.remedy));
});
test("available Docker CLI does not imply a reachable daemon",()=>{
  const report=diagnose("nestjs",{execute:(_cmd,args)=>args[0]==="info"?{status:1}:good()});
  assert.equal(report.pass,false);
  assert.equal(report.checks.find(c=>c.name==="docker-compose").pass,true);
  assert.equal(report.checks.find(c=>c.name==="docker-daemon").pass,false);
});
test("Spring doctor rejects the wrong Java major",()=>{
  const report=diagnose("modular-spring",{execute:()=>({status:0,stderr:'openjdk version "17.0.1"'})});
  assert.equal(report.checks.find(c=>c.name==="java").pass,false);
});
test("doctor requires an explicit supported target and rejects extra flags",()=>{
  for(const args of [[],["--target","other"],["--target","nestjs","--install"]]){
    const r=spawnSync(process.execPath,["packages/cli/protocolia.mjs","doctor",...args],{encoding:"utf8"});
    assert.equal(r.status,1);
    assert.match(r.stderr,/Usage: protocolia doctor/);
    assert.doesNotMatch(r.stdout,/PASS|FAIL/);
  }
});

test("CLI doctor succeeds for both targets and reports actionable failures without files",t=>{
  const dir=mkdtempSync(join(tmpdir(),"protocolia-doctor-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const cmd of ["npm","docker","java","mvn"])
    writeFileSync(join(dir,cmd),`#!/bin/sh\necho 'openjdk version "21.0.1"'\n`,{mode:0o755});
  function invoke(target){return spawnSync(process.execPath,["packages/cli/protocolia.mjs","doctor","--target",target],
    {encoding:"utf8",env:{...process.env,PATH:dir}});}
  for(const target of ["nestjs","modular-spring"]){
    const r=invoke(target);
    assert.equal(r.status,0,r.stderr);
    assert.match(r.stdout,/PROTOCOLIA_DOCTOR_SUCCESS/);
  }
  rmSync(join(dir,"docker"));
  const before=readdirSync(dir);
  const r=invoke("nestjs");
  assert.equal(r.status,1);
  assert.match(r.stdout,/FAIL docker-compose:.*docker compose version/);
  assert.match(r.stdout,/FAIL docker-daemon:.*docker info/);
  assert.doesNotMatch(r.stdout,/PROTOCOLIA_DOCTOR_SUCCESS/);
  assert.deepEqual(readdirSync(dir),before);
});

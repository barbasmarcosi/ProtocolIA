/** Rerun frozen R0 acceptance without changing any record() scenario.
 * Only harness bindings are replaced; original file remains unchanged. */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {spawnSync} from "node:child_process";
const [outArg,reportArg,target]=process.argv.slice(2);
assert.ok(outArg&&reportArg&&["nestjs","modular-spring"].includes(target));
const original=readFileSync("experiments/five-system-holdout/probe-coffee-complete.mjs","utf8");
let harness=original;
function replace(a,b){assert.equal(harness.split(a).length,2,a);harness=harness.replace(a,b);}
replace("root='examples/vnext/coffee-holdout-full-attempt'","root='examples/vnext/coffee-round1'");
replace("'--target','nestjs'","'--target','"+target+"'");
replace(".namespace,'CoffeeFullAttempt'",".namespace,'CoffeePartial'");
replace("headers:{authorization:auth,","headers:{connection:'close',authorization:auth,");
const first=" await record('UC7.add'",last=" // Browser criteria intentionally";
assert.equal(harness.slice(harness.indexOf(first),harness.indexOf(last)),original.slice(original.indexOf(first),original.indexOf(last)),"Frozen business scenarios must remain byte-identical");
const r=spawnSync(process.execPath,["--input-type=module","-",resolve(outArg),resolve(reportArg)],{input:harness,encoding:"utf8",timeout:900000,maxBuffer:16*1024*1024});
process.stdout.write(r.stdout??"");process.stderr.write(r.stderr??"");
assert.equal(r.status,0,String(r.error??"R0 harness failed"));
const result=JSON.parse(readFileSync(join(reportArg,"coffee-complete.json"),"utf8"));
const counts=Object.fromEntries(["PASS","FAIL","NOT_RUN","BLOCKED_BUILD"].map(s=>[s,result.criteria.filter(c=>c.status===s).length]));
console.log("COFFEE_ROUND1 "+JSON.stringify({target,counts,fullSystem:result.fullSystem,unchangedBusinessScenarios:true}));
assert.equal(counts.PASS,23,JSON.stringify(result.criteria.filter(c=>c.status!=="PASS"&&c.status!=="NOT_RUN")));
assert.equal(counts.NOT_RUN,7);assert.equal(counts.FAIL,0);assert.equal(counts.BLOCKED_BUILD,0);
assert.equal(result.fullSystem,"NOT_APPROVED");

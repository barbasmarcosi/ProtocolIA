// F2: a moment the server records when a boolean of the same row turns true
// (@stampedWhen). PostgreSQL keeps it on every path that writes the row; the
// HTTP checks on both targets are in scripts/vnext/probe-errand-board-http.mjs
// (owned rows, batches) and scripts/vnext/probe-team-projects-http.mjs (rows
// reached through shared projects, also cleared when the task is reopened).
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {stampedFieldPlans,stampedFieldSchema} from "../../packages/adapters/stamped-field.mjs";

const source=readFileSync("examples/vnext/errand-board/contracts/main.tsp","utf8");
async function build(text){
 const root=mkdtempSync(resolve("tests/vnext/.f2s-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  return {ir,codes:program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code)};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};

test("the stamp follows its boolean on every write, in PostgreSQL",async()=>{
 const {ir,codes}=await build(source);
 assert.deepEqual(codes,[]);
 assert.deepEqual(stampedFieldPlans(ir).map(p=>[p.entity,p.field,p.when]),[["Errand","finishedAt","done"]]);
 const sql=stampedFieldSchema(ir).join("\n");
 assert.match(sql,/BEFORE INSERT OR UPDATE ON "errand"/);
 assert.match(sql,/IF TG_OP = 'UPDATE' AND OLD\."done" THEN NEW\."finished_at" := OLD\."finished_at"; ELSE NEW\."finished_at" := now\(\); END IF;/);
 assert.match(sql,/NEW\."finished_at" := NULL;/);
});

test("a stamp that is not a server moment of one boolean is refused",async()=>{
 const field='@stampedWhen("done") finishedAt?: utcDateTime | null;';
 for(const replacement of [
  '@stampedWhen("title") finishedAt?: utcDateTime | null;',
  '@stampedWhen("missing") finishedAt?: utcDateTime | null;',
  '@stampedWhen("done") finishedAt: utcDateTime;',
  '@stampedWhen("done") finishedAt?: string | null;',
  '@stampedWhen("done") finishedAt?: utcDateTime | null; @stampedWhen("done") closedAt?: utcDateTime | null;',
 ]){
  const {codes}=await build(variant([field,replacement]));
  assert.ok(codes.includes("protocolia-invalid-stamped-field"),replacement+" "+codes);
 }
 // A client can neither send it on create nor edit it.
 let r=await build(variant(["model ErrandInput { @minLength(1)","model ErrandInput { finishedAt?: utcDateTime | null; @minLength(1)"]));
 assert.ok(r.codes.includes("protocolia-invalid-stamped-field"),JSON.stringify(r.codes));
 r=await build(variant(['@editFields("title,priority")','@editFields("title,priority,finishedAt")']));
 assert.ok(r.codes.includes("protocolia-invalid-stamped-field"),JSON.stringify(r.codes));
});

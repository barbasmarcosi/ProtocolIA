import test from "node:test";
import assert from "node:assert/strict";
import {bindRankedCommand} from "../../packages/adapters/ranked-command-candidate.mjs";
import {executeRankedCommand} from "../../packages/adapters/ranked-transaction-runtime.mjs";
import {bindRankedCommandWire,normalizeRankedWire} from "../../packages/adapters/ranked-command-wire.mjs";
import {rankedCommandSql} from "../../packages/adapters/ranked-command-sql.mjs";
import {fixture} from "./ranked-transaction-plan.test.mjs";
function command(){
 const {ir,spec}=fixture();
 const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",minLength:1,maxLength:40,...extra});
 ir.entities.push({name:"History",publicIdentity:"code",fields:[text("code"),
 text("customer",{reference:{target:"Customer",onDelete:"restrict"}}),text("district",{reference:{target:"District",onDelete:"restrict"}}),
 {name:"at",type:"utcDateTime",required:true,nullable:false},{name:"amount",type:"decimal",required:true,nullable:false,decimal:{precision:6,scale:2,min:"1.00",max:"5000.00"}}]});
 ir.operations.push({entity:"History",method:"GET",behavior:{kind:"get"},capability:"history.read"});
 for(const e of ir.entities)ir.operations.push({entity:e.name,method:"POST",behavior:{kind:"create"},capability:e.name.toLowerCase()+".write"});
 ir.operations.push({name:"payment",entity:"Customer",method:"POST",path:"/api/payment",request:"PaymentInput",capability:"payment.command",statuses:[200,400,401,403,404,409],behavior:{kind:"rankedTransaction",spec:{selection:spec,
 create:{entity:"History",fields:[{field:"code",value:{kind:"uuid"}},{field:"customer",value:{kind:"role",role:"customer"}},{field:"district",value:{kind:"role",role:"payingDistrict"}},{field:"at",value:{kind:"transactionTime"}},{field:"amount",value:{kind:"parameter",parameter:"amount"}}]},
 result:{role:"customer",roleKey:"customer",createdKey:"history"}}}});
 return ir;
}
test("authored history and mandatory write grants bind to real entity fields",()=>{
 const ir=command(),p=bindRankedCommand(ir,"payment");
 assert.deepEqual(p.requiredWrites,["customer.write","district.write","history.write","warehouse.write"]);
 assert.match(p.create.nest,/gen_random_uuid\(\)::text/);
 assert.match(p.create.nest,/transaction_timestamp\(\)/);
 assert.match(p.create.nest,/RETURNING jsonb_build_object/);
 assert.deepEqual(p.create.bindings,[{kind:"role",role:"customer"},{kind:"role",role:"payingDistrict"},{kind:"parameter",parameter:"amount"}]);
 for(const mutate of [i=>i.operations.find(o=>o.entity==="History"&&o.behavior.kind==="create").capability="public",
 i=>i.operations.at(-1).behavior.spec.create.fields[1].value.role="payingDistrict",
 i=>i.operations.at(-1).behavior.spec.create.fields.pop(),
 i=>i.operations.at(-1).capability="customer.read",
 i=>i.entities.find(e=>e.name==="History").fields[0].maxLength=20]){
  const invalid=command();mutate(invalid);assert.throws(()=>bindRankedCommand(invalid,"payment"),/Unsupported/);
 }
});
test("candidate executor uses one connection, ordered locks, exact inputs, rollback and whole retries",async()=>{
 const ir=command(),p=bindRankedCommand(ir,"payment"),calls=[];
 const input={roles:{payingDistrict:{warehouse:"W1",district:1},customer:{warehouse:"W2",district:2,last:"SMITH"}},amounts:{amount:"25.5"}};
 const grants=new Set(p.requiredCapabilities),principal={grants};
 let sessions=0,failAt="",failed=false;
 const pool={connect:async()=>{const session=++sessions;return {release:()=>calls.push([session,"release"]),query:async(sql,args)=>{
  calls.push([session,sql,args]);
  if(failAt&&sql===failAt&&!failed){failed=true;throw Object.assign(Error("serialization"),{code:"40001"});}
  if(sql.startsWith("BEGIN")||["COMMIT","ROLLBACK"].includes(sql))return {rows:[]};
  for(const r of p.roles){
   if(r.alternatives?.some(a=>a.nest===sql))return {rows:[{identity:r.alias==="customer"?"C2":"D1",matched:"1"}]};
   if(r.resolveSql?.nest===sql)return {rows:[{identity:args[0]==="D1"?"W1":args[0]==="C2"?"D2":"W2"}]};
  }
  if(p.locks.some(l=>l.nest===sql))return {rows:args[0].map(identity=>({identity}))};
  if(p.updates.some(u=>u.nest===sql))return {rows:[{}]};
  if(sql===p.create.nest)return {rows:[{result:{code:"H1",amount:args[2]}}]};
  if(sql===p.result.nest)return {rows:[{result:{code:"C2"}}]};
  throw Error(sql);
 }}}};
 await assert.rejects(()=>executeRankedCommand(pool,ir,"payment",input,{grants:new Set(["payment.command"])}),e=>e.status===403);
 assert.equal(sessions,0);
 await assert.rejects(()=>executeRankedCommand(pool,ir,"payment",{...input,amounts:{amount:"25.555"}},principal),e=>e.status===400);
 assert.equal(sessions,0);
 failAt=p.create.nest;
 const result=await executeRankedCommand(pool,ir,"payment",input,principal);
 assert.deepEqual(result,{customer:{code:"C2"},history:{code:"H1",amount:"25.50"}});
 assert.equal(sessions,2);
 assert.equal(calls.filter(x=>x[1]==="ROLLBACK").length,1);
 assert.equal(calls.filter(x=>x[1]==="COMMIT").length,1);
 assert.equal(calls.filter(x=>x[1]===p.create.nest).length,2);
 assert.deepEqual(calls.find(x=>x[1]===p.create.nest)[2],["C2","D1","25.50"]);
 assert.deepEqual(calls.filter(x=>x[0]===2&&p.locks.some(l=>l.nest===x[1])).map(x=>x[2][0]),[["C2"],["D1","D2"],["W1","W2"]]);
});

test("late write rejection and ambiguous COMMIT never replay a command",async()=>{
 const ir=command(),p=bindRankedCommand(ir,"payment"),input={roles:{payingDistrict:{warehouse:"W1",district:1},customer:{warehouse:"W1",district:1,number:2}},amounts:{amount:"1.00"}},principal={grants:new Set(p.requiredCapabilities)};
 for(const mode of ["guard","commit","rollback"]){
  const calls=[];let sessions=0,discarded;
  const pool={connect:async()=>{sessions++;return {release:arg=>{discarded=arg;},query:async(sql,args)=>{
   calls.push(sql);
   if(sql==="ROLLBACK"&&mode==="rollback")throw Error("connection lost during rollback");
   if(sql==="COMMIT"&&mode==="commit")throw Error("connection lost after commit request");
   if(sql===p.create.nest&&mode==="rollback")throw Object.assign(Error("serialization"),{code:"40001"});
   if(sql.startsWith("BEGIN")||["ROLLBACK","COMMIT"].includes(sql))return {rows:[]};
   for(const r of p.roles){
    if(r.alternatives?.some(a=>a.nest===sql))return {rows:[{identity:r.alias==="customer"?"C2":"D1",matched:"1"}]};
    if(r.resolveSql?.nest===sql)return {rows:[{identity:args[0]==="C2"?"D1":"W1"}]};
   }
   if(p.locks.some(l=>l.nest===sql))return {rows:args[0].map(identity=>({identity}))};
   if(p.updates.some(u=>u.nest===sql))return {rows:mode==="guard"&&sql===p.updates.at(-1).nest?[]:[{}]};
   if(sql===p.create.nest||sql===p.result.nest)return {rows:[{result:{code:"X"}}]};
   throw Error(sql);
  }}}};
  await assert.rejects(()=>executeRankedCommand(pool,ir,"payment",input,principal),e=>mode==="guard"?e.status===409:mode==="commit"?/connection lost/.test(e.message):e.code==="40001");
  assert.equal(sessions,1);
  assert.equal(calls.filter(x=>x==="ROLLBACK").length,1);
  assert.equal(calls.filter(x=>x==="COMMIT").length,mode==="commit"?1:0);
  if(mode==="guard")assert.ok(!calls.includes(p.create.nest));
  else assert.equal(discarded,true);
 }
});

test("original nested request mapping, closed input and exact response projection",()=>{
 const ir=command(),op=ir.operations.at(-1);
 op.behavior.spec.wire={roles:{payingDistrict:{warehouse:["payingWarehouse"],district:["payingDistrict"]},customer:{warehouse:["customer","warehouse"],district:["customer","district"],number:["customer","customerNumber"],last:["customer","lastName"]}},amounts:{amount:["amount"]}};
 op.behavior.spec.result.fields=["code","district","number","first","last","balance"];
 const str={type:"string"},int={type:"integer",format:"int32"},dec={type:"string",format:"decimal"},date={type:"string",format:"date-time"};
 const object=(properties,required=Object.keys(properties))=>({type:"object",properties,required});
 const body=object({payingWarehouse:str,payingDistrict:int,customer:object({warehouse:str,district:int,customerNumber:int,lastName:str},["warehouse","district"]),amount:dec});
 const result=object({customer:object({code:str,district:str,number:int,first:str,last:str,balance:dec}),history:object({code:str,customer:str,district:str,at:date,amount:dec})});
 const api={paths:{"/api/payment":{post:{requestBody:{required:true,content:{"application/json":{schema:body}}},responses:Object.fromEntries(op.statuses.map(n=>[n,n===200?{content:{"application/json":{schema:result}}}:{}]))}}}};
 const w=bindRankedCommandWire(ir,"payment",api);
 const sql=rankedCommandSql(ir,"payment",api);
 assert.match(sql.ddl,/SECURITY INVOKER/);
 assert.match(sql.ddl,/REVOKE ALL ON FUNCTION/);
 assert.match(sql.ddl,/current_setting\('transaction_isolation'\) = 'serializable'/);
 assert.match(sql.ddl,/row_number\(\) OVER/);
 assert.match(sql.ddl,/::numeric::integer/);
 assert.match(sql.ddl,/FOR v_locked IN SELECT .*FOR UPDATE/);
 assert.match(sql.ddl,/WITH changed AS \(UPDATE/);
 assert.match(sql.ddl,/WITH created AS \(INSERT INTO "history"/);
 assert.doesNotMatch(sql.ddl,/SECURITY DEFINER|\$[1-9][0-9]*\b/);
 assert.deepEqual(sql.errors,{P0400:400,P0404:404,P0409:409});
 assert.equal(sql.retry.unknownCommit,"do-not-retry");
 assert.deepEqual(normalizeRankedWire(w,{payingWarehouse:"W1",payingDistrict:1,customer:{warehouse:"W2",district:2,lastName:"SMITH"},amount:"1.00"}),{roles:{payingDistrict:{warehouse:"W1",district:1},customer:{warehouse:"W2",district:2,last:"SMITH"}},amounts:{amount:"1.00"}});
 assert.doesNotMatch(w.plan.result.nest,/'paid'|'count'/);
 assert.throws(()=>normalizeRankedWire(w,{payingWarehouse:"W1",payingDistrict:1,customer:{warehouse:"W2",district:2,lastName:"SMITH",extra:true},amount:"1.00"}),/unknown input/);
 const bad=JSON.parse(JSON.stringify(api));bad.paths["/api/payment"].post.requestBody.content["application/json"].schema.properties.amount={type:"number"};
 assert.throws(()=>bindRankedCommandWire(ir,"payment",bad),/scalar type/);
 const wrong=JSON.parse(JSON.stringify(api));wrong.paths["/api/payment"].post.responses[200].content["application/json"].schema.properties.customer.properties.paid=dec;
 assert.throws(()=>bindRankedCommandWire(ir,"payment",wrong),/object shape/);
 op.behavior.spec.wire.roles.customer.last=["payingWarehouse"];
 assert.throws(()=>bindRankedCommandWire(ir,"payment",api),/path collision/);
});

test("server-authored rows have no standalone or indirect mutation path",()=>{
 const ir=command(),op=ir.operations.at(-1);
 op.behavior.spec.create.serverOwned=true;
 assert.throws(()=>bindRankedCommand(ir,"payment"),/server-owned history authority/);
 ir.operations=ir.operations.filter(o=>!(o.entity==="History"&&o.behavior.kind==="create"));
 const p=bindRankedCommand(ir,"payment");
 assert.equal(p.create.serverOwned,true);
 assert.deepEqual(p.requiredWrites,["customer.write","district.write","warehouse.write"]);
 assert.ok(p.requiredCapabilities.includes("payment.command"));
 assert.ok(!p.requiredCapabilities.includes("history.write"));
 for(const o of [
  {entity:"History",method:"DELETE",behavior:{kind:"delete"},capability:"history.write"},
  {entity:"Customer",method:"POST",behavior:{kind:"ownedCollectionReplace"},capability:"customer.write"},
  {entity:"Warehouse",method:"POST",behavior:{kind:"create",createDetails:{childEntity:"History"}},capability:"warehouse.write"},
  {entity:"History",method:"PATCH",behavior:{kind:"patchFields"},capability:"history.write"}
 ]){
  ir.operations.push(o);assert.throws(()=>bindRankedCommand(ir,"payment"),/server-owned history authority/);ir.operations.pop();
 }
});

import test from "node:test";
import {rankedAuthoredCollectionSql} from "../../packages/adapters/ranked-collection-command.mjs";
import assert from "node:assert/strict";
import {rankedCollectionPlan,rankedSequenceCollectionPlan,assertRankedSequenceCollectionRequest,rankedAuthoredCollectionPlan} from "../../packages/adapters/ranked-collection-plan.mjs";
const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,minLength:1,maxLength:40,unique:name==="code",...extra});
const ref=(name,target)=>text(name,{reference:{target,onDelete:"restrict"}});
const number=(name,min,max)=>({name,type:"int32",required:true,nullable:false,min,max});
const entity=(name,fields,uniqueTogether)=>({name,publicIdentity:"code",fields:[text("code"),...fields],...(uniqueTogether?{uniqueTogether}:{})});
export function fixture(){
 const entities=[entity("Depot",[]),entity("Product",[]),entity("Inventory",[ref("depot","Depot"),ref("product","Product"),number("quantity",0,100)],["depot","product"])];
 const operations=entities.flatMap(e=>[
  {entity:e.name,method:"GET",behavior:{kind:"get"},capability:e.name+".read"},
  {entity:e.name,method:"POST",behavior:{kind:"create"},capability:e.name+".write"}
 ]);
 return {ir:{entities,operations},spec:{rowsField:"lines",minRows:5,maxRows:15,
  parameters:[{name:"units",type:"int32",min:1,max:10}],
  selections:[{alias:"product",entity:"Product",criteria:[{parameter:"item",field:"code"}]},
   {alias:"stock",entity:"Inventory",criteria:[{parameter:"item",field:"product"},{parameter:"location",field:"depot"}]}],
  adjustments:[{role:"stock",field:"quantity",amount:"units",whenBelow:{minimum:10,add:91}}]}};
}
test("ordered compound lookups and guarded effects; structural checks do not resolve rows",()=>{
 const {ir,spec}=fixture(),p=rankedCollectionPlan(ir,spec);
 assert.deepEqual(p.requiredReads,["Inventory.read","Product.read"]);
 assert.deepEqual(p.requiredWrites,["Inventory.write"]);
 assert.equal(p.parameters.length,3);
 assert.match(p.structureSql,/BETWEEN 5 AND 15/);
 assert.doesNotMatch(p.structureSql,/FROM "inventory"|FROM "product"|UPDATE/);
 assert.match(p.loopStart,/WITH ORDINALITY ORDER BY ordinality/);
 assert.match(p.resolutionSql,/s\."product" = \(v_row->>'item'\)/);
 assert.match(p.resolutionSql,/s\."depot" = \(v_row->>'location'\)/);
 assert.match(p.updates[0].sql,/UPDATE "inventory" SET "quantity" = \(CASE WHEN/);
 assert.match(p.updates[0].sql,/BETWEEN 0 AND 100/);
 assert.match(p.updates[0].sql,/IF NOT COALESCE\(\(FOUND\)/);
 assert.deepEqual(p.updates[0].effect.invariant,{min:"0",max:"100"});
 assert.equal(p.transaction.repeatedKeys,"sequential");
 assert.equal(p.transaction.onFailure,"rollback-all");
});
test("fail closed on ambiguous selection, incompatible wire, unproven effects and authority",()=>{
 for(const mutate of [
  (i,s)=>s.selections[1].criteria.pop(),
  (i,s)=>s.selections[1].criteria[0].parameter="location",
  (i,s)=>s.parameters.push({name:"item",type:"int32",min:1,max:10}),
  (i,s)=>s.parameters.push({name:"unused",type:"int32",min:1,max:10}),
  (i,s)=>s.maxRows=101,(i,s)=>s.minRows=0,
  (i,s)=>s.adjustments[0].whenBelow.add=0,
  (i,s)=>s.adjustments[0].whenBelow.sql="unsafe",
  (i,s)=>s.adjustments[0].field="depot",
  (i,s)=>s.adjustments.push({...s.adjustments[0]}),
  (i,s)=>i.operations.find(o=>o.capability==="Inventory.write").capability="public",
  (i,s)=>i.operations.find(o=>o.capability==="Inventory.write").capability="Inventory.read",
  (i,s)=>i.entities[2].fields.find(f=>f.name==="quantity").ownerManaged=true
 ]){
  const {ir,spec}=fixture();mutate(ir,spec);assert.throws(()=>rankedCollectionPlan(ir,spec),/Unsupported/);
 }
});

function composedFixture(){
 const {ir,spec}=fixture();
 ir.entities.push(entity("Counter",[ref("depot","Depot"),number("partition",1,10),number("nextNumber",1,2147483647)],["depot","partition"]));
 ir.operations.push({entity:"Counter",method:"GET",behavior:{kind:"get"},capability:"Counter.read"},
  {entity:"Counter",method:"POST",behavior:{kind:"create"},capability:"Counter.write"});
 const descriptor={sequence:{entity:"Counter",criteria:[{parameter:"home",field:"depot"},{parameter:"partition",field:"partition"}],field:"nextNumber"},collection:spec};
 const str={type:"string",minLength:1,maxLength:40},integer=(minimum,maximum)=>({type:"integer",format:"int32",minimum,maximum});
 const obj=properties=>({type:"object",properties,required:Object.keys(properties)});
 const request=obj({home:str,partition:integer(1,10),lines:{type:"array",minItems:5,maxItems:15,items:obj({item:str,location:str,units:integer(1,10)})}});
 return {ir,descriptor,request};
}
test("allocate previous root sequence with a single guarded increment before ordered collection effects",()=>{
 const {ir,descriptor,request}=composedFixture(),p=rankedSequenceCollectionPlan(ir,descriptor);
 assert.deepEqual(p.requiredReads,["Counter.read","Inventory.read","Product.read"]);
 assert.deepEqual(p.requiredWrites,["Counter.write","Inventory.write"]);
 assert.deepEqual(p.sequence.allocated,{type:"int32",min:1,max:2147483646,variable:"v_sequence"});
 assert.match(p.rootSql,/UPDATE "counter" SET "next_number"/);
 assert.match(p.rootSql,/BETWEEN 1 AND 2147483646 RETURNING "next_number" - 1 INTO v_sequence/);
 assert.match(p.structureSql,/jsonb_object_keys\(p_input\)/);
 assert.doesNotMatch(p.structureSql,/UPDATE|FROM "counter"/);
 assert.match(p.perRowSql,/UPDATE "inventory"/);
 assert.equal(p.transaction.ordering,"root-then-input-ordinality");
 assert.equal(assertRankedSequenceCollectionRequest(p,request),p);
});
test("sequence and request shape reject drift rather than silently narrowing",()=>{
 for(const mutate of [
  (i,s)=>s.sequence.criteria.pop(),(i,s)=>s.sequence.criteria[0].parameter="lines",
  (i,s)=>s.sequence.field="partition",(i,s)=>i.entities.at(-1).fields.at(-1).max=1,
  (i,s)=>i.operations.at(-1).capability="Inventory.read"
 ]){
  const {ir,descriptor}=composedFixture();mutate(ir,descriptor);assert.throws(()=>rankedSequenceCollectionPlan(ir,descriptor),/Unsupported/);
 }
 for(const mutate of [
  s=>delete s.properties.home.maxLength,s=>s.properties.lines.maxItems=16,
  s=>s.properties.lines.items.required.pop(),s=>s.properties.lines.items.properties.units.maximum=11,
  s=>s.properties.lines.uniqueItems=true,s=>s.additionalProperties=true,
  s=>s.properties.lines.items.properties.extra={type:"string"}
 ]){
  const {ir,descriptor,request}=composedFixture();mutate(request);assert.throws(()=>assertRankedSequenceCollectionRequest(rankedSequenceCollectionPlan(ir,descriptor),request),/Unsupported/);
 }
});

function authoredFixture(){
 const {ir,descriptor}=composedFixture();
 const clock=name=>({name,type:"utcDateTime",required:true,nullable:false});
 ir.entities.push(entity("Document",[ref("counter","Counter"),number("number",1,2147483646),number("count",5,15),clock("at")],["counter","number"]),
  entity("Pending",[ref("document","Document")]),entity("Detail",[ref("document","Document"),ref("product","Product"),ref("inventory","Inventory"),number("ordinal",1,15),number("units",1,10)],["document","ordinal"]));
 for(const name of ["Document","Pending","Detail"])ir.operations.push({entity:name,method:"GET",behavior:{kind:"get"},capability:name+".read"});
 const v=(field,kind,extra={})=>({field,value:{kind,...extra}});
 const spec={transaction:descriptor,create:[
  {alias:"doc",entity:"Document",phase:"header",fields:[v("code","uuid"),v("counter","root"),v("number","sequence"),v("count","rowCount"),v("at","transactionTime")]},
  {alias:"pending",entity:"Pending",phase:"header",fields:[v("code","uuid"),v("document","created",{alias:"doc"})]},
  {alias:"detail",entity:"Detail",phase:"detail",fields:[v("code","uuid"),v("document","created",{alias:"doc"}),v("product","rowRole",{alias:"product"}),v("inventory","rowRole",{alias:"stock"}),v("ordinal","ordinal"),v("units","rowParameter",{name:"units"})]}
 ]};
 return {ir,spec};
}
test("server-authored multi-row graph binds sequence, generated FKs and row ordinal",()=>{
 const {ir,spec}=authoredFixture(),p=rankedAuthoredCollectionPlan(ir,spec);
 assert.deepEqual(p.serverOwnedEntities,["Document","Pending","Detail"]);
 assert.deepEqual(p.requiredReads,["Counter.read","Detail.read","Document.read","Inventory.read","Pending.read","Product.read"]);
 assert.deepEqual(p.requiredWrites,["Counter.write","Inventory.write"]);
 assert.match(p.headerSql,/INSERT INTO "document"/);
 assert.ok(p.headerSql.indexOf('INSERT INTO "document"')<p.headerSql.indexOf('INSERT INTO "pending"'));
 assert.match(p.headerSql,/gen_random_uuid\(\)::text/);
 assert.match(p.headerSql,/v_sequence_root,v_sequence,jsonb_array_length/);
 assert.match(p.headerSql,/transaction_timestamp\(\)/);
 assert.match(p.perRowSql,/INSERT INTO "detail"/);
 assert.ok(p.perRowSql.indexOf('UPDATE "inventory"')<p.perRowSql.indexOf('INSERT INTO "detail"'));
 assert.match(p.perRowSql,/v_authored_0,v_collection_role_0,v_collection_role_1,v_ordinal/);
 assert.equal(p.created.find(r=>r.alias==="detail").effect.maxRows,15);
 assert.doesNotMatch(p.structureSql,/INSERT|UPDATE/);
});
test("authored rows reject bypass routes, forward refs and unsafe field derivation",()=>{
 for(const mutate of [
  (i,s)=>i.operations.push({entity:"Document",method:"POST",behavior:{kind:"create"},capability:"Document.write"}),
  (i,s)=>s.create[0].fields.pop(),
  (i,s)=>s.create[0].fields[1].value={kind:"rowRole",alias:"stock"},
  (i,s)=>s.create[1].fields[1].value={kind:"created",alias:"detail"},
  (i,s)=>s.create[2].fields[1].value={kind:"created",alias:"pending"},
  (i,s)=>s.create[2].fields[4].value={kind:"integer",value:16},
  (i,s)=>s.create[2].fields[5].value={kind:"rowParameter",name:"item"},
  (i,s)=>s.create[0].fields[0].value={kind:"integer",value:1},
  (i,s)=>i.entities.find(e=>e.name==="Detail").fields.find(f=>f.name==="units").max=9,
  (i,s)=>i.operations.find(o=>o.entity==="Detail").capability="Inventory.write",
  (i,s)=>s.create[2].fields[0].value={kind:"uuid",sql:"evil"}
 ]){
  const {ir,spec}=authoredFixture();mutate(ir,spec);assert.throws(()=>rankedAuthoredCollectionPlan(ir,spec),/Unsupported/);
 }
});

function pricedFixture(){
 const {ir,spec}=authoredFixture();
 const decimal=(name,precision,scale,min,max)=>({name,type:"decimal",required:true,nullable:false,decimal:{precision,scale,min,max}});
 ir.entities.push(entity("Buyer",[ref("counter","Counter"),number("number",1,3000)],["counter","number"]));
 ir.operations.push({entity:"Buyer",method:"GET",behavior:{kind:"get"},capability:"Buyer.read"});
 ir.entities.find(e=>e.name==="Document").fields.push(ref("buyer","Buyer"));
 ir.entities.find(e=>e.name==="Product").fields.push(decimal("price",5,2,"1.00","100.00"));
 ir.entities.find(e=>e.name==="Detail").fields.push(decimal("amount",6,2,"0.00","1000.00"));
 spec.transaction.roots=[
  {alias:"homeDepot",entity:"Depot",from:{role:"sequence",field:"depot"}},
  {alias:"buyer",entity:"Buyer",criteria:[{field:"counter",source:{kind:"identity",role:"sequence"}},{field:"number",source:{kind:"input",name:"buyerNumber"}}]}
 ];
 spec.create[0].fields.push({field:"buyer",value:{kind:"rootRole",alias:"buyer"}});
 spec.create[2].fields.push({field:"amount",value:{kind:"rowProduct",role:"product",field:"price",parameter:"units"}});
 return {ir,spec};
}
test("select additional roots with proven parent identity, author exact row price from stored catalog",()=>{
 const {ir,spec}=pricedFixture(),p=rankedAuthoredCollectionPlan(ir,spec);
 assert.deepEqual(p.transaction.rootParameters.map(x=>x.name),["home","partition","buyerNumber"]);
 assert.match(p.rootSql,/JOIN "counter" src ON src\."depot" = t\."code"/);
 assert.match(p.rootSql,/s\."counter" = v_sequence_root/);
 assert.match(p.rootSql,/FOR SHARE OF t/);
 assert.match(p.headerSql,/v_extra_root_1/);
 assert.match(p.perRowSql,/SELECT "price" FROM "product" WHERE "code" = v_collection_role_0/);
 assert.match(p.perRowSql,/BETWEEN 0.00 AND 1000.00/);
 assert.ok(p.requiredReads.includes("Buyer.read"));
 assert.ok(p.requiredReads.includes("Depot.read"));
 assert.doesNotMatch(p.structureSql,/SELECT "price"|FROM "buyer"/);
});
test("additional roots and exact derivation reject cross-parent, overflow and wire drift",()=>{
 for(const mutate of [
  (i,s)=>s.transaction.roots[1].criteria.pop(),
  (i,s)=>s.transaction.roots[1].criteria[0].source.role="homeDepot",
  (i,s)=>s.transaction.roots[1].criteria[1].source.name="home",
  (i,s)=>s.transaction.roots[0].from.field="partition",
  (i,s)=>s.create[2].fields.at(-1).value.field="code",
  (i,s)=>s.create[2].fields.at(-1).value.parameter="item",
  (i,s)=>i.entities.find(e=>e.name==="Detail").fields.at(-1).decimal.max="999.99",
  (i,s)=>i.entities.find(e=>e.name==="Detail").fields.at(-1).decimal.scale=1
 ]){
  const {ir,spec}=pricedFixture();mutate(ir,spec);assert.throws(()=>rankedAuthoredCollectionPlan(ir,spec),/Unsupported/);
 }
 const {ir,spec}=pricedFixture(),p=rankedAuthoredCollectionPlan(ir,spec);
 const {request}=composedFixture();
 assert.throws(()=>assertRankedSequenceCollectionRequest(p.transaction,request),/Unsupported/);
 request.properties.buyerNumber={type:"integer",format:"int32",minimum:1,maximum:3000};request.required.push("buyerNumber");
 assert.equal(assertRankedSequenceCollectionRequest(p.transaction,request),p.transaction);
});

function counterFixture(){
 const {ir,spec}=pricedFixture();
 const stock=ir.entities.find(e=>e.name==="Inventory");
 stock.fields.push(number("yearUnits",0,2147483647),number("orderCount",0,2147483647),number("remoteCount",0,2147483647));
 spec.transaction.collection.adjustments.push(
  {role:"stock",field:"yearUnits",amount:"units",direction:"add"},
  {role:"stock",field:"orderCount",amount:{one:true},direction:"add"},
  {role:"stock",field:"remoteCount",amount:{one:true},direction:"add",whenDifferent:{rowParameter:"location",rootParameter:"home"}});
 ir.entities.find(e=>e.name==="Document").fields.push(number("allLocal",0,1));
 spec.create[0].fields.push({field:"allLocal",value:{kind:"allEqual",rowParameter:"location",rootParameter:"home"}});
 return {ir,spec};
}
test("compose quantity, units, count and conditional remote count plus server-derived locality",()=>{
 const {ir,spec}=counterFixture(),p=rankedAuthoredCollectionPlan(ir,spec),u=p.transaction.collection.updates;
 assert.equal(u.length,4);
 assert.deepEqual(u.map(x=>x.effect.destination.field),["quantity","yearUnits","orderCount","remoteCount"]);
 assert.match(u[1].sql,/"year_units".*\+/);
 assert.match(u[2].sql,/"order_count".*1::numeric/);
 assert.match(u[3].sql,/CASE WHEN \(v_row->>'location'\) = \(p_input->>'home'\) THEN 0 ELSE 1 END/);
 assert.match(p.headerSql,/CASE WHEN NOT EXISTS \(SELECT 1 FROM jsonb_array_elements/);
 assert.match(p.headerSql,/IS DISTINCT FROM \(p_input->>'home'\)/);
 assert.equal(p.requiredWrites.filter(x=>x==="Inventory.write").length,1);
});
test("reject duplicate physical counter fields, invalid condition and caller-controlled locality",()=>{
 for(const mutate of [
  (i,s)=>s.transaction.collection.adjustments[1].field="quantity",
  (i,s)=>s.transaction.collection.adjustments[3].whenDifferent.rootParameter="partition",
  (i,s)=>s.transaction.collection.adjustments[3].direction="sub",
  (i,s)=>s.transaction.collection.adjustments[2].amount={one:false},
  (i,s)=>s.transaction.collection.adjustments[0].direction="add",
  (i,s)=>s.create[0].fields.at(-1).value={kind:"rowParameter",name:"location"},
  (i,s)=>s.create[0].fields.at(-1).value.rootParameter="partition"
 ]){
  const {ir,spec}=counterFixture();mutate(ir,spec);assert.throws(()=>rankedAuthoredCollectionPlan(ir,spec),/Unsupported/);
 }
});

function totalFixture(){
 const {ir,spec}=counterFixture();
 const decimal=(name,precision,scale,min,max)=>({name,type:"decimal",required:true,nullable:false,decimal:{precision,scale,min,max}});
 ir.entities.find(e=>e.name==="Counter").fields.push(decimal("tax",4,4,"0.0000","0.2000"));
 ir.entities.find(e=>e.name==="Depot").fields.push(decimal("tax",4,4,"0.0000","0.2000"));
 ir.entities.find(e=>e.name==="Buyer").fields.push(decimal("discount",4,4,"0.0000","0.5000"));
 spec.result={header:{alias:"doc",key:"order",fields:["code","number","count","at","buyer"]},
  detail:{alias:"detail",key:"lines",parent:"document",order:"ordinal",fields:["code","product","ordinal","units","amount"]},
  total:{key:"total",field:"amount",precision:8,scale:2,min:"0.00",max:"21000.00",
   adjustment:{discount:{role:"buyer",field:"discount"},taxes:[{role:"sequence",field:"tax"},{role:"homeDepot",field:"tax"}]}}};
 return {ir,spec};
}
test("derive ordered result and adjusted exact total from persisted lines and checked roots",()=>{
 const {ir,spec}=totalFixture(),p=rankedAuthoredCollectionPlan(ir,spec);
 assert.deepEqual(p.result.totalRange,{minMinorUnits:"0",maxMinorUnits:"2100000"});
 assert.match(p.resultSql,/jsonb_agg\(.*ORDER BY d\."ordinal"\),sum\(d\."amount"\),count\(\*\)/);
 assert.match(p.resultSql,/WHERE d\."document" = v_authored_0/);
 assert.match(p.resultSql,/v_result_count = jsonb_array_length/);
 assert.match(p.resultSql,/round\(v_result_sum \* \(1 - \(SELECT "discount" FROM "buyer"/);
 assert.match(p.resultSql,/SELECT "tax" FROM "counter"/);
 assert.match(p.resultSql,/SELECT "tax" FROM "depot"/);
 assert.match(p.resultSql,/v_result_total::numeric\(8,2\)::text/);
 assert.equal(p.result.response.lines.maxItems,15);
 assert.ok(p.declarations.includes("v_result jsonb"));
});
test("result refuses unrelated collection, unsafe rates, insufficient bounds or forged projection",()=>{
 for(const mutate of [
  (i,s)=>s.result.detail.parent="product",(i,s)=>s.result.detail.order="units",
  (i,s)=>s.result.header.fields.push("secret"),(i,s)=>s.result.total.max="20999.99",
  (i,s)=>s.result.total.scale=3,(i,s)=>s.result.total.adjustment.discount.role="stock",
  (i,s)=>s.result.total.adjustment.taxes.push({...s.result.total.adjustment.taxes[0]}),
  (i,s)=>i.entities.find(e=>e.name==="Buyer").fields.at(-1).decimal.max="1.5000"
 ]){
  const {ir,spec}=totalFixture();mutate(ir,spec);assert.throws(()=>rankedAuthoredCollectionPlan(ir,spec),/Unsupported/);
 }
 const {ir,spec}=totalFixture();delete spec.result.total.adjustment;spec.result.total.max="15000.00";
 const p=rankedAuthoredCollectionPlan(ir,spec);assert.deepEqual(p.result.totalRange,{minMinorUnits:"0",maxMinorUnits:"1500000"});
 assert.match(p.resultSql,/v_result_total := v_result_sum;/);
});

function commandFixture(){
 const {ir,spec}=totalFixture(),{request}=composedFixture();
 request.properties.buyerNumber={type:"integer",format:"int32",minimum:1,maximum:3000};request.required.push("buyerNumber");
 const op={name:"submitDocument",entity:"Document",method:"POST",path:"/api/submit",request:"Submit",capability:"document.command",statuses:[200,400,401,403,409],behavior:{kind:"rankedCollectionTransaction",spec}};
 ir.operations.push(op);
 const obj=properties=>({type:"object",properties,required:Object.keys(properties)});
 const scalar=f=>f.type==="int32"?{type:"integer",format:"int32"}:f.type==="utcDateTime"?{type:"string",format:"date-time"}:{type:"string"};
 const response=obj({order:obj(Object.fromEntries(spec.result.header.fields.map(n=>[n,scalar(ir.entities.find(e=>e.name==="Document").fields.find(f=>f.name===n))]))),
  lines:{type:"array",items:obj(Object.fromEntries(spec.result.detail.fields.map(n=>[n,scalar(ir.entities.find(e=>e.name==="Detail").fields.find(f=>f.name===n))])))},total:{type:"string"}});
 const ep={requestBody:{required:true,content:{"application/json":{schema:request}}},responses:Object.fromEntries(op.statuses.map(s=>[s,s===200?{content:{"application/json":{schema:response}}}:{}]))};
 const api={paths:{"/api/submit":{post:ep}}};
 return {ir,op,api,ep,response};
}
test("checked command lowers one serializable function and independent capability set",()=>{
 const {ir,api}=commandFixture(),p=rankedAuthoredCollectionSql(ir,"submitDocument",api);
 assert.deepEqual(p.serverOwnedEntities,["Document","Pending","Detail"]);
 assert.ok(p.requiredCapabilities.includes("document.command"));
 assert.ok(p.requiredCapabilities.includes("Inventory.write"));
 assert.match(p.ddl,/SECURITY INVOKER/);assert.match(p.ddl,/REVOKE ALL ON FUNCTION/);
 assert.match(p.ddl,/current_setting\('transaction_isolation'\) <> 'serializable'/);
 const start=p.ddl.indexOf('UPDATE "counter"'),header=p.ddl.indexOf('INSERT INTO "document"'),loop=p.ddl.indexOf('WITH ORDINALITY ORDER BY ordinality'),update=p.ddl.indexOf('UPDATE "inventory"'),detail=p.ddl.indexOf('INSERT INTO "detail"'),result=p.ddl.indexOf('RETURN v_result;');
 assert.ok(start>=0&&start<header&&header<loop&&loop<update&&update<detail&&detail<result);
 assert.equal(p.retry.unknownCommit,"do-not-retry");assert.match(p.nest,/\$1::jsonb/);assert.match(p.spring,/CAST\(:input AS jsonb\)/);
});
test("command rejects authority bypass, schema drift and other unreviewed operations",()=>{
 for(const mutate of [
  x=>x.op.capability="Inventory.write",x=>x.op.entity="Pending",x=>x.op.statuses.push(404),
  x=>x.response.properties.total.type="number",x=>x.response.properties.lines.items.required.pop(),
  x=>x.ep.requestBody.content["application/json"].schema.properties.lines.maxItems=16,
  x=>x.ir.operations.push({...x.op,name:"otherCommand",path:"/api/other"})
 ]){
  const f=commandFixture();mutate(f);assert.throws(()=>rankedAuthoredCollectionSql(f.ir,"submitDocument",f.api),/Unsupported/);
 }
});

test("stored values, indexed text and marker classification bind only checked role fields",()=>{
 const {ir,spec}=totalFixture();
 const f=(name,minLength,maxLength)=>({name,type:"string",required:true,nullable:false,minLength,maxLength});
 const stock=ir.entities.find(e=>e.name==="Inventory"),product=ir.entities.find(e=>e.name==="Product"),detail=ir.entities.find(e=>e.name==="Detail");
 stock.fields.push(f("data",1,50),...Array.from({length:10},(_,i)=>f("dist"+(i+1),24,24)));
 product.fields.push(f("data",1,50));
 detail.fields.push(f("distribution",24,24),f("brand",1,1),number("remaining",0,100));
 spec.create[2].fields.push({field:"distribution",value:{kind:"indexedText",role:"stock",parameter:"partition",fields:Array.from({length:10},(_,i)=>"dist"+(i+1))}},
 {field:"brand",value:{kind:"allContain",marker:"ORIGINAL",present:"B",absent:"G",sources:[{role:"stock",field:"data"},{role:"product",field:"data"}]}},
 {field:"remaining",value:{kind:"stored",role:"stock",field:"quantity"}});
 const p=rankedAuthoredCollectionPlan(ir,spec);
 assert.match(p.perRowSql,/CASE \(p_input->>'partition'\)::integer WHEN 1 THEN/);
 assert.match(p.perRowSql,/WHEN 10 THEN \(SELECT "dist10"/);
 assert.match(p.perRowSql,/position\('ORIGINAL' in \(SELECT "data"/);
 assert.match(p.perRowSql,/SELECT "quantity" FROM "inventory"/);
 for(const mutate of [
  x=>x[0].value.fields.pop(),x=>x[0].value.parameter="home",x=>x[0].value.fields[0]="data",
  x=>x[1].value.marker="'unsafe",x=>x[1].value.sources[1].role="missing",x=>x[2].value.field="data"
 ]){
  const fields=spec.create[2].fields.slice(-3),before=JSON.parse(JSON.stringify(fields));mutate(fields);
  assert.throws(()=>rankedAuthoredCollectionPlan(ir,spec),/Unsupported/);
  spec.create[2].fields.splice(-3,3,...before);
 }
});

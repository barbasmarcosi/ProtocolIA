import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {planDeliveryReport,compileCompletedOrderDuration} from '../../packages/adapters/completed-order-duration.mjs';
const [root,project,envFile,compiled]=process.argv.slice(2);
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&compiled&&process.env.COCOME_DISPOSABLE==='yes');
const ir=JSON.parse(readFileSync(join(compiled,'@protocolia/compiler/ir.json'),'utf8')),api=JSON.parse(readFileSync(join(compiled,'@typespec/openapi3/openapi.json'),'utf8'));
const plan=planDeliveryReport(ir,api);assert.deepEqual(plan.requiredRead,['enterprises.read','stores.read','suppliers.read','placements.read','receipts.read']);
for(const change of [
 x=>{x.entities.find(e=>e.name==='GoodsReceipt').fields.find(f=>f.name==='orderCode').unique=false;},
 x=>{x.operations.find(o=>o.name==='receiveGoods').behavior.frozenReceipt.receivedAt='orderCode';},
 x=>{x.operations.find(o=>o.name==='placeOrders').behavior.groupedPlacement.orderedAt='batchCode';},
 x=>{x.operations.find(o=>o.name==='getSupplier').capability='public';}
]){const c=structuredClone(ir);change(c);assert.throws(()=>planDeliveryReport(c,api));}

 // Future declarative wire shape: assembled independently of the planner.
 // Not emitted by TypeSpec yet; this exercises the candidate adapter boundary.
 const enterprise=ir.entities.find(e=>e.name==='Enterprise');
 const candidate=structuredClone(ir),spec=structuredClone(api);
 const route='/api/enterprises/{'+enterprise.publicIdentity+'}/completed-order-duration';
 const reportOp={name:'completedDuration',entity:enterprise.name,method:'GET',path:route,
  behavior:{kind:'completedOrderDurationPage',durationReport:{profile:'local-completed-order-duration-v0',placement:'placeOrders',receipt:'receiveGoods'}},
  capability:'reports.read',statuses:[200,400,401,403,404,409]};
 candidate.operations.push(reportOp);
 const str={type:'string'},int={type:'integer',format:'int32'};
 const obj=properties=>({type:'object',properties,required:Object.keys(properties)});
 const row=obj({supplier:str,sampleCount:str,elapsedMicroseconds:str,averageSeconds:str});
 const body=obj({items:{type:'array',items:row},total:str,limit:int,offset:int});
 spec.paths[route]={get:{parameters:[
  {in:'path',name:enterprise.publicIdentity,required:true,schema:str},
  {in:'query',name:'limit',schema:{...int,minimum:1,maximum:50,default:25}},
  {in:'query',name:'offset',schema:{...int,minimum:0,maximum:1000000,default:0}}
 ],responses:Object.fromEntries(reportOp.statuses.map(n=>[String(n),n===200?{content:{'application/json':{schema:body}}}:{description:'error'}]))}};
 assert.equal(compileCompletedOrderDuration(ir,api).size,0);
 const compiledPlan=compileCompletedOrderDuration(candidate,spec).get(reportOp.name);
 assert.equal(compiledPlan.sqlNest,plan.sql.replace(/;$/,''));
 assert.equal(compiledPlan.sqlSpring,compiledPlan.sqlNest.replaceAll('$1',':identity').replaceAll('$2',':limit').replaceAll('$3',':offset'));
 assert.deepEqual(compiledPlan.requiredRead,plan.requiredRead);
 assert.equal(compiledPlan.capability,'reports.read');
 assert.equal(compiledPlan.invalidChronologyStatus,409);
 // Different report operation name and route, unchanged semantic source.
 const renamed=structuredClone(candidate),renamedSpec=structuredClone(spec);
 const newRoute=route.replace('completed-order-duration','elapsed');
 renamed.operations.at(-1).name='elapsedBySupplier';
 renamed.operations.at(-1).path=newRoute;
 renamedSpec.paths[newRoute]=renamedSpec.paths[route];delete renamedSpec.paths[route];
 assert.equal(compileCompletedOrderDuration(renamed,renamedSpec).get('elapsedBySupplier').sqlNest,compiledPlan.sqlNest);
 for(const mutate of [
  (x,y)=>{x.operations.at(-1).behavior.durationReport.receipt='getReceipt';},
  (x,y)=>{x.operations.at(-1).behavior.durationReport.placement='getPlacedOrder';},
  (x,y)=>{x.operations.at(-1).behavior.durationReport.extra=true;},
  (x,y)=>{x.operations.at(-1).capability='public';},
  (x,y)=>{x.operations.at(-1).capability='reports.tenant';},
  (x,y)=>{x.operations.at(-1).entity='Store';},
  (x,y)=>{x.operations.at(-1).statuses.pop();},
  (x,y)=>{x.operations.push(structuredClone(x.operations.at(-1)));},
  (x,y)=>{x.operations.find(o=>o.name==='getSupplier').capability='public';},
  (x,y)=>{y.paths[route].get.parameters[1].schema.maximum=100;},
  (x,y)=>{y.paths[route].get.parameters[0].required=false;},
  (x,y)=>{delete y.paths[route].get.responses['409'];},
  (x,y)=>{y.paths[route].get.responses['200'].content['application/json'].schema.properties.items.items.properties.elapsedMicroseconds={type:'number'};},
  (x,y)=>{y.paths[route].get.requestBody={required:true};}
 ]){
  const x=structuredClone(candidate),y=structuredClone(spec);mutate(x,y);
  assert.throws(()=>compileCompletedOrderDuration(x,y));
 }
 console.log('COMPLETED_ORDER_DURATION_ADAPTER_PREFLIGHT_PASS (synthetic IR/OpenAPI, exact wire, source bindings, grants, 14 negative mutations)');

function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function report(code,limit=25,offset=0){
 assert.match(code,/^[A-Z0-9-]+$/);assert.ok(Number.isInteger(limit)&&limit>=1&&limit<=50&&Number.isInteger(offset)&&offset>=0);
 const out=sql("BEGIN READ ONLY; PREPARE delivery(text,integer,integer) AS "+plan.sql+" EXECUTE delivery('"+code+"',"+limit+","+offset+"); COMMIT;");return out?JSON.parse(out):null;
}
const native=process.env.COCOME_DURATION_HTTP==='yes';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
if(native)assert.ok(base&&auth&&reader&&scoped&&new URL(base).hostname==='127.0.0.1');
const url=(id,query='')=>'/api/enterprises/'+encodeURIComponent(id)+'/completed-order-duration'+query;
async function http(path,status=200,credential=auth){
 const r=await fetch(new URL(path,base),{headers:credential?{authorization:credential}:{},redirect:'error',signal:AbortSignal.timeout(15000)});
 const text=await r.text();assert.equal(r.status,status,path+' '+text.slice(0,300));
 return r.ok?JSON.parse(text):null;
}
async function sameReport(id,limit=25,offset=0,credential=auth){
 const expected=report(id,limit,offset);
 assert.equal(expected.status,'ready');const {status,...wire}=expected;
 assert.deepEqual(await http(url(id,'?limit='+limit+'&offset='+offset),200,credential),wire);
}
if(native){
 await http(url('E1'),401,'');
 await http(url('E1'),403,scoped); // report grant alone is insufficient
 for(const query of ['?limit=0','?limit=51','?offset=-1','?offset=1000001','?limit=1.5','?limit=1&limit=2','?limit=%2B1','?offset=abc','?unexpected=1'])
   await http(url('E1',query),400);
 await http(url('X'.repeat(41)),400);
 await sameReport('E1');await sameReport('E1',25,0,reader);await sameReport('E2');
 const {status,...wire}=report('E1');assert.deepEqual(await http(url('E1')),wire);
}
// First observe actual HTTP placements and receipts already created by the
// preceding tests. Pending orders must not count as completed samples.
const live=report('E1');assert.equal(live.status,'ready');assert.equal(live.total,'2');
assert.deepEqual(live.items.map(x=>[x.supplier,x.sampleCount]),[['S1','2'],['S2','1']]);
assert.ok(live.items.every(x=>/^\d+$/.test(x.elapsedMicroseconds)&&/^\d+\.\d{6}$/.test(x.averageSeconds)));
assert.deepEqual(report('E2').items,[]);
// Synthetic fixtures in a new company only; no alteration of real HTTP data.
// Durations include sub-second and timezone-offset timestamps.
sql("INSERT INTO enterprise(code,name) VALUES ('D1','Synthetic'),('D2','Synthetic'),('D3','Empty'); INSERT INTO store(code,name,enterprise_code) VALUES ('D-A','A','D1'),('D-B','B','D1'),('D-C','C','D2'); INSERT INTO placed_order(code,batch_code,store_code,supplier_code,ordered_at) VALUES ('D-O1','D-B1','D-A','S1','2020-01-01T00:00:00Z'),('D-O2','D-B2','D-B','S1','2020-01-01T00:00:00Z'),('D-O3','D-B3','D-A','S2','2020-01-01T00:00:00Z'),('D-O4','D-B4','D-C','S1','2020-01-01T00:00:00Z'),('D-O5','D-B5','D-A','S1','2020-01-01T00:00:00Z'),('D-O6','D-B6','D-B','S2','2020-01-01T00:00:00Z'); INSERT INTO goods_receipt(receipt_code,order_code,received_at) VALUES ('D-R1','D-O1','2019-12-31T21:00:01.000001-03:00'),('D-R2','D-O2','2020-01-01T00:00:02.000002Z'),('D-R3','D-O3','2020-01-01T00:01:00Z'),('D-R4','D-O4','2020-01-02T00:00:00Z'),('D-R6','D-O6','2020-01-01T00:00:00Z');");
const r1={supplier:'S1',sampleCount:'2',elapsedMicroseconds:'3000003',averageSeconds:'1.500002'},r2={supplier:'S2',sampleCount:'2',elapsedMicroseconds:'60000000',averageSeconds:'30.000000'};
assert.deepEqual(report('D1'),{status:'ready',items:[r1,r2],total:'2',limit:25,offset:0});
assert.deepEqual(report('D1',1,0).items,[r1]);assert.deepEqual(report('D1',1,1).items,[r2]);assert.deepEqual(report('D1',1,2).items,[]);
assert.deepEqual(report('D2').items,[{supplier:'S1',sampleCount:'1',elapsedMicroseconds:'86400000000',averageSeconds:'86400.000000'}]);
assert.deepEqual(report('D3').items,[]);assert.equal(report('ABSENT'),null);
if(native){
 for(const [id,limit,offset] of [['D1',25,0],['D1',1,0],['D1',1,1],['D1',1,2],['D2',25,0],['D3',25,0]])await sameReport(id,limit,offset);
 const result=await http(url('D1'));assert.deepEqual(result.items,[r1,r2]);assert.deepEqual(Object.keys(result).sort(),['items','limit','offset','total']);
 await http(url('ABSENT'),404);
}
sql("INSERT INTO placed_order(code,batch_code,store_code,supplier_code,ordered_at) VALUES ('D-BAD','D-BAD','D-A','S2','2020-01-02T00:00:00Z'); INSERT INTO goods_receipt(receipt_code,order_code,received_at) VALUES ('D-BAD-R','D-BAD','2020-01-01T00:00:00Z');");
assert.deepEqual(report('D1'),{status:'invalid-chronology'});assert.equal(report('D2').status,'ready');
console.log('COCOME_DELIVERY_REPORT_CANDIDATE_SQL_PASS (actual completed orders plus exact synthetic durations, pending excluded, chronology fail closed)');

if(native){
 // Independent clean scope retained for exact browser rendering after chronology failure.
 sql("INSERT INTO enterprise(code,name) VALUES ('D4','Browser precision'); INSERT INTO store(code,name,enterprise_code) VALUES ('D-D','D','D4'); INSERT INTO placed_order(code,batch_code,store_code,supplier_code,ordered_at) VALUES ('D-O7','D-B7','D-D','S1','2020-01-01T00:00:00Z'); INSERT INTO goods_receipt(receipt_code,order_code,received_at) VALUES ('D-R7','D-O7','2020-01-01T00:00:01.000001Z');");
 await sameReport('D4');await http(url('D1'),409);await http(url('D1','?limit=1&offset=100'),409);await sameReport('D2');console.log('COCOME_COMPLETED_ORDER_DURATION_HTTP_PASS (real HTTP sources, precision, exact wire, pagination, authorization, invalid chronology)');}

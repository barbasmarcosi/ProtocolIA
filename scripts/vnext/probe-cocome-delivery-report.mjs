import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {planDeliveryReport} from '../../experiments/cocome-delivery-report/plan.mjs';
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
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function report(code,limit=25,offset=0){
 assert.match(code,/^[A-Z0-9-]+$/);assert.ok(Number.isInteger(limit)&&limit>=1&&limit<=50&&Number.isInteger(offset)&&offset>=0);
 const out=sql("BEGIN READ ONLY; PREPARE delivery(text,integer,integer) AS "+plan.sql+" EXECUTE delivery('"+code+"',"+limit+","+offset+"); COMMIT;");return out?JSON.parse(out):null;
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
sql("INSERT INTO placed_order(code,batch_code,store_code,supplier_code,ordered_at) VALUES ('D-BAD','D-BAD','D-A','S2','2020-01-02T00:00:00Z'); INSERT INTO goods_receipt(receipt_code,order_code,received_at) VALUES ('D-BAD-R','D-BAD','2020-01-01T00:00:00Z');");
assert.deepEqual(report('D1'),{status:'invalid-chronology'});assert.equal(report('D2').status,'ready');
console.log('COCOME_DELIVERY_REPORT_CANDIDATE_SQL_PASS (actual completed orders plus exact synthetic durations, pending excluded, chronology fail closed)');

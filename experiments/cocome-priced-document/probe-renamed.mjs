import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { emitPricedDocument } from './emit-priced-document.mjs';
const binding={schema:'factory_lab',catalogTable:'component',documentTable:'consumption',lineTable:'consumption_detail',idField:'key_code',scopeField:'plant_code',unitsField:'amount',priceField:'cost_minor',tenderField:'budget_minor',totalField:'used_minor',changeField:'remaining_minor',parentField:'consumption_key',referenceField:'component_key',subtotalField:'line_cost',functionName:'record_consumption'};
const sql=emitPricedDocument(binding);
assert.equal(sql,emitPricedDocument({...binding}));
for(const bad of [
 {...binding,unexpected:'x'},
 {...binding,catalogTable:'x; DROP TABLE public.users'},
 {...binding,scopeField:'key_code'},
 {...binding,schema:'pg_catalog'},
 {...binding,schema:'public'},
 {...binding,lineTable:'component'},
 {...binding,functionName:'a'.repeat(49)},
 Object.fromEntries(Object.entries(binding).filter(([k])=>k!=='totalField'))
])assert.throws(()=>emitPricedDocument(bad));
const container=process.env.PRICED_PROBE_CONTAINER;
assert.match(container??'',/^pia-priced-[a-z0-9]+$/);
function run(sql,ok=true){
 const r=spawnSync('docker',['exec','-i',container,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],{input:sql,encoding:'utf8',timeout:20000});
 if(r.error)throw r.error;
 assert.equal(r.status===0,ok,r.stderr);
 return r.stdout.trim();
}
run(sql);
run("INSERT INTO factory_lab.component VALUES ('BOLT','PLANT',20,37),('PLATE','PLANT',4,410),('BOLT-OTHER','OTHER',20,50);");
assert.equal(run(`SELECT * FROM factory_lab.record_consumption('JOB','PLANT',1000,'[{"catalogId":"BOLT","units":3},{"catalogId":"PLATE","units":2}]');`),'931|69');
assert.equal(run("SELECT key_code,amount FROM factory_lab.component ORDER BY key_code;"),'BOLT|17\nBOLT-OTHER|20\nPLATE|2');
assert.equal(run("SELECT used_minor,remaining_minor FROM factory_lab.consumption WHERE key_code='JOB';"),'931|69');
assert.equal(run("SELECT component_key,amount,cost_minor,line_cost FROM factory_lab.consumption_detail ORDER BY component_key;"),'BOLT|3|37|111\nPLATE|2|410|820');
run(`SELECT * FROM factory_lab.record_consumption('WRONG','PLANT',1000,'[{"catalogId":"BOLT-OTHER","units":1}]');`,false);
run(`SELECT * FROM factory_lab.record_consumption('JOB','PLANT',1000,'[{"catalogId":"BOLT","units":1}]');`,false);
assert.equal(run("SELECT count(*) FROM factory_lab.consumption;"),'1');
assert.equal(run("SELECT amount FROM factory_lab.component WHERE key_code='BOLT';"),'17');
console.log('PRICED_DOCUMENT_RENAMED_BINDING_PASS (experimental emitter, not integrated compiler)');

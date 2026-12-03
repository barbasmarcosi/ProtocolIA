import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const container=process.env.PRICED_PROBE_CONTAINER;
if (!container || !/^pia-priced-[a-z0-9]+$/.test(container)) throw Error('Explicit disposable container required');
const args=['exec','-i',container,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'];
function run(sql,ok=true){
  const r=spawnSync('docker',args,{input:sql,encoding:'utf8',timeout:20000});
  if(r.error)throw r.error;
  assert.equal(r.status===0,ok,r.stderr);
  return r.stdout.trim();
}
function parallel(sql){
  return new Promise((resolve,reject)=>{
    const p=spawn('docker',args,{stdio:['pipe','pipe','pipe']});
    let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
    p.on('error',reject);p.on('close',status=>resolve({status,out:out.trim(),err}));
    const timeout=setTimeout(()=>{p.kill('SIGKILL');reject(Error('Concurrent psql timeout'));},20000);
    p.once('close',()=>clearTimeout(timeout));
    p.once('error',()=>clearTimeout(timeout));
    p.stdin.end(sql);
  });
}
const q=s=>"'"+s.replaceAll("'","''")+"'";
const commit=(id,scope,tender,lines)=>`SELECT * FROM priced_probe.commit_priced_document(${q(id)},${q(scope)},${tender},${q(JSON.stringify(lines))}::jsonb);`;
const line=(catalogId,units)=>({catalogId,units});
const counts=()=>run("SELECT jsonb_build_array((SELECT jsonb_agg(to_jsonb(d) ORDER BY id) FROM priced_probe.document d),(SELECT jsonb_agg(to_jsonb(l) ORDER BY document_id,catalog_id) FROM priced_probe.document_line l),(SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM priced_probe.catalog c));");
run(readFileSync(new URL('./priced-document.sql',import.meta.url),'utf8'));
run("INSERT INTO priced_probe.catalog VALUES ('A-P','A',10,125),('A-Q','A',8,230),('B-P','B',10,150),('R-P','R',10,125),('R-Q','R',10,230),('L-P','L',1,125);");
assert.equal(run(commit('SALE-1','A',500,[line('A-P',1),line('A-P',1),line('A-Q',1)])),'480|20');
assert.equal(run("SELECT id,units FROM priced_probe.catalog WHERE scope_id IN ('A','B') ORDER BY id;"),'A-P|8\nA-Q|7\nB-P|10');
assert.equal(run("SELECT catalog_id,units,unit_price,subtotal FROM priced_probe.document_line WHERE document_id='SALE-1' ORDER BY catalog_id;"),'A-P|2|125|250\nA-Q|1|230|230');
console.log('PRICED_DOCUMENT_EXACT_CASH_PASS');
const prior=counts();
for(const [id,scope,tender,lines] of [
 ['BAD-PRICE','A',500,[{...line('A-P',1),unitPrice:1}]],
 ['BAD-TOTAL','A',500,[{...line('A-P',1),subtotal:1}]],
 ['BAD-SCOPE','A',500,[line('B-P',1)]],
 ['BAD-UNKNOWN','A',500,[line('A-P',1),line('unknown',1)]],
 ['BAD-TENDER','A',100,[line('A-P',1)]],
 ['BAD-UNITS','A',500,[line('A-P',0)]],
 ['BAD-NEGATIVE','A',500,[line('A-P',-1)]],
 ['BAD-LIMIT','A',500,[line('A-P',10001)]],
 ['BAD-ROW-COUNT','A',500,Array.from({length:21},()=>line('A-P',1))],
 ['BAD-NULL','A',500,[line(null,1)]],
 ['BAD-NEGATIVE-TENDER','A',-1,[line('A-P',1)]],
 ['BAD-FRACTION','A',500,[line('A-P',1.5)]],
 ['BAD-STRING','A',500,[line('A-P','1')]],
 ['BAD-EMPTY','A',500,[]],
 ['BAD-STOCK','A',5000,[line('A-P',1),line('A-Q',99)]],
 ['SALE-1','A',500,[line('A-P',1)]]
]){
  run(commit(id,scope,tender,lines),false);assert.equal(counts(),prior,id+' changed persistent state');
}
console.log('PRICED_DOCUMENT_NEGATIVE_ATOMICITY_PASS 16 cases');
run("UPDATE priced_probe.catalog SET unit_price=175 WHERE id='A-P';");
assert.equal(run(commit('SALE-2','A',200,[line('A-P',1)])),'175|25');
assert.equal(run("SELECT unit_price FROM priced_probe.document_line WHERE document_id='SALE-1' AND catalog_id='A-P';"),'125');
console.log('PRICED_DOCUMENT_SNAPSHOT_PASS');
// A later insert failure (not just validation) must undo preceding row updates.
run("CREATE FUNCTION priced_probe.fail_line() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.catalog_id='A-Q' THEN RAISE EXCEPTION 'injected line failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_line BEFORE INSERT ON priced_probe.document_line FOR EACH ROW EXECUTE FUNCTION priced_probe.fail_line();");
const beforeFailure=counts();
run(commit('FAIL-INSERT','A',500,[line('A-P',1),line('A-Q',1)]),false);
assert.equal(counts(),beforeFailure);
run("DROP TRIGGER fail_line ON priced_probe.document_line; DROP FUNCTION priced_probe.fail_line();");
console.log('PRICED_DOCUMENT_LATE_ROLLBACK_PASS');
const both=await Promise.all([parallel(commit('R-1','R',500,[line('R-P',1),line('R-Q',1)])),parallel(commit('R-2','R',500,[line('R-Q',1),line('R-P',1)]))]);
assert.ok(both.every(r=>r.status===0&&r.out==='355|145'),JSON.stringify(both));
assert.equal(run("SELECT id,units FROM priced_probe.catalog WHERE scope_id='R' ORDER BY id;"),'R-P|8\nR-Q|8');
const last=await Promise.all([parallel(commit('L-1','L',200,[line('L-P',1)])),parallel(commit('L-2','L',200,[line('L-P',1)]))]);
assert.deepEqual(last.map(x=>x.status===0).sort(),[false,true]);
assert.equal(run("SELECT units FROM priced_probe.catalog WHERE id='L-P';"),'0');
assert.equal(run("SELECT count(*) FROM priced_probe.document WHERE scope_id='L';"),'1');
const dupe=await Promise.all([parallel(commit('SAME-ID','R',200,[line('R-P',1)])),parallel(commit('SAME-ID','R',200,[line('R-P',1)]))]);
assert.deepEqual(dupe.map(x=>x.status===0).sort(),[false,true]);
assert.equal(run("SELECT units FROM priced_probe.catalog WHERE id='R-P';"),'7');
assert.equal(run("SELECT count(*) FROM priced_probe.document WHERE id='SAME-ID';"),'1');
console.log('PRICED_DOCUMENT_CONCURRENCY_PASS 3 races');
console.log('PRICED_DOCUMENT_KERNEL_PASS (experimental SQL only)');

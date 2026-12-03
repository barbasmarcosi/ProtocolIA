import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {PGlite} from '@electric-sql/pglite';
import {compileAdmissionPolicy} from '../../packages/adapters/admission-policy.mjs';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';
import {admissionArguments} from '../../packages/adapters/admission-request.mjs';

const fixture='examples/vnext/packscheduler-admission-kernel';
const compiled=spawnSync('node_modules/.bin/tsp',['compile',fixture],{encoding:'utf8',timeout:30000});
assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
const load=file=>JSON.parse(readFileSync(join(fixture,'tsp-output',file)));
const ir=load('@protocolia/compiler/ir.json');
const api=load('@typespec/openapi3/openapi.json');
const policy=ir.entities.find(e=>e.name==='Course').admissionPolicy;
const plan=compileAdmissionPolicy(ir,policy);

for(const [name,generate,schema] of [
  ['Nest',nest,'src/schema.sql'],
  ['Spring',spring,'src/main/resources/db/migration/V1__contract_baseline.sql']
]) test(name+' generated admission SQL: capacity, reserved limits, FIFO and atomic rollback',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'admission-'));
  const db=new PGlite();
  try {
    generate(ir,api,dir);
    await db.exec(readFileSync(join(dir,schema),'utf8'));
    await db.exec(`INSERT INTO student(id,max_credits) SELECT 's'||n,CASE WHEN n=11 THEN 3 ELSE 18 END FROM generate_series(1,25) n;
      INSERT INTO course(code,name,section,capacity,credits,days,start_minute,end_minute) VALUES
      ('a','CSC101','001',10,3,1,600,660),
      ('b','CSC101','002',10,3,2,700,760),
      ('c','CSC102','001',10,3,1,660,720),
      ('d','CSC103','001',10,3,2,600,660),
      ('e','CSC104','001',10,1,0,0,0);`);
    const enroll=async(actor,group='CSC101',section='001')=>(await db.query(plan.admitSql,admissionArguments(actor,{name:group,section}))).rows[0].state;
    const drop=(actor,group='CSC101',section='001')=>db.query(plan.withdrawSql,admissionArguments(actor,{name:group,section}));
    const snapshot=async()=>({
      live:(await db.query(`SELECT * FROM ${plan.membershipTable} ORDER BY ticket`)).rows,
      events:(await db.query(`SELECT * FROM ${plan.eventTable} ORDER BY sequence`)).rows
    });
    const rejected=async(fn,message)=>{
      const before=await snapshot();
      await assert.rejects(fn,new RegExp(message));
      assert.deepEqual(await snapshot(),before,'rejection must leave memberships and events unchanged');
    };
    for(let n=1;n<=20;n++)assert.equal(await enroll('s'+n),n<=10?'enrolled':'waitlisted');
    await rejected(()=>enroll('s21'),'capacity_exhausted');
    await rejected(()=>enroll('s1','CSC101','002'),'duplicate_course');
    await rejected(()=>enroll('s1','CSC102'),'schedule_conflict'); // Same minute is a conflict.
    await rejected(()=>enroll('s11','CSC103'),'credits_exceeded'); // Waiting credits already reserved.
    await rejected(()=>enroll('missing'),'participant_not_found');
    await rejected(()=>enroll('s21','CSC999'),'resource_not_found');
    assert.equal(await enroll('s3','CSC103'),'enrolled'); // Different day.
    assert.equal(await enroll('s3','CSC104'),'enrolled'); // Arranged, no conflicting slot.
    await drop('s15'); // Leaving the queue cannot release an occupied seat.
    let rows=(await db.query(`SELECT actor,state FROM ${plan.membershipTable} WHERE resource='a' ORDER BY ticket`)).rows;
    assert.equal(rows.filter(r=>r.state==='enrolled').length,10);
    assert.equal(rows.find(r=>r.actor==='s11').state,'waitlisted');
    await drop('s1');
    rows=(await db.query(`SELECT actor,state FROM ${plan.membershipTable} WHERE resource='a' ORDER BY ticket`)).rows;
    assert.equal(rows.find(r=>r.actor==='s11').state,'enrolled');
    assert.equal(rows.find(r=>r.actor==='s12').state,'waitlisted');
    await rejected(()=>drop('s1'),'membership_not_found');
    await rejected(()=>drop('s21'),'membership_not_found');
    await rejected(()=>enroll('s11','CSC103'),'credits_exceeded'); // Promotion doesn't duplicate or release credits.
    assert.equal(await enroll('s15'),'waitlisted');
    rows=(await db.query(`SELECT actor FROM ${plan.membershipTable} WHERE resource='a' AND state='waitlisted' ORDER BY ticket`)).rows;
    assert.equal(rows.at(-1).actor,'s15'); // Rejoining goes to the tail.
    const before=await snapshot();
    await db.exec(`CREATE FUNCTION test_fail_promotion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.action='promoted' THEN RAISE EXCEPTION 'injected_promotion_failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER test_failure BEFORE INSERT ON ${plan.eventTable} FOR EACH ROW EXECUTE FUNCTION test_fail_promotion();`);
    await assert.rejects(()=>drop('s2'),/injected_promotion_failure/);
    assert.deepEqual(await snapshot(),before,'withdrawal, promotion and events roll back together');
    await db.exec(`DROP TRIGGER test_failure ON ${plan.eventTable}; DROP FUNCTION test_fail_promotion();`);
    await drop('s2');
    assert.equal((await db.query(`SELECT state FROM ${plan.membershipTable} WHERE actor='s12'`)).rows[0].state,'enrolled');
    const beforeRollback=await snapshot();
    await db.exec('BEGIN');
    await enroll('s22');
    await db.exec('ROLLBACK');
    assert.deepEqual(await snapshot(),beforeRollback);
  } finally {await db.close();rmSync(dir,{recursive:true,force:true});}
});

test('admission policy rejects unsafe mappings, mutation bypasses and unreviewed evolution',()=>{
  for(const mutate of [
    p=>p.capacityField='capacity; DROP TABLE student',
    p=>p.costField=p.capacityField,
    p=>p.waitlistCapacity=0,
    p=>p.waitlistCapacity=1.5,
    p=>p.participantEntity='Missing'
  ]) {
    const changed=structuredClone(policy);mutate(changed);
    assert.throws(()=>compileAdmissionPolicy(ir,changed));
  }
  const mutable=structuredClone(ir);
  mutable.operations.push({entity:'Student',behavior:{kind:'patchFields'}});
  assert.throws(()=>compileAdmissionPolicy(mutable,policy),/immutable/);
  const old=structuredClone(ir);
  delete old.entities.find(e=>e.name==='Course').admissionPolicy;
  assert.equal(diffContracts(old,ir).compatible,false);
  assert.equal(diffContracts(ir,old).compatible,false);
});

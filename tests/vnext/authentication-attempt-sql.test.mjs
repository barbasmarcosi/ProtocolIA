import test from "node:test";
import assert from "node:assert/strict";
import {authenticationAttemptSql} from "../../packages/adapters/authentication-attempt-sql.mjs";
const spec={accountFailures:3,originFailures:6,lockSeconds:3600,lockoutsToBan:3,banWindowSeconds:86400};
test("attempt persistence uses bounded state, private invoker functions and ordered durable locks",()=>{
 const p=authenticationAttemptSql(spec),ddl=p.schema.join("\n");
 assert.deepEqual(p.lockOrder,["account","origin"]);
 assert.match(ddl,/PRIMARY KEY\(subject_kind,subject_key\)/);
 assert.match(ddl,/subject_kind='account' AND failures<3/);
 assert.match(ddl,/subject_kind='origin' AND failures<6/);
 assert.ok(ddl.indexOf("subject_key=p_account FOR UPDATE")<ddl.indexOf("subject_key=p_origin FOR UPDATE"));
 assert.ok(ddl.indexOf("subject_key=p_origin FOR UPDATE")<ddl.indexOf("clock_timestamp()"));
 assert.match(ddl,/t>now_s-86400/);assert.match(ddl,/now_s\+3600/);
 assert.match(ddl,/cardinality\(row_state.lockouts\)>=3/);
 assert.match(ddl,/REVOKE ALL ON FUNCTION public\.pia_auth_attempt_decide/);
 assert.match(ddl,/REVOKE ALL ON FUNCTION public\.pia_auth_attempt_release/);
 assert.doesNotMatch(ddl,/SECURITY DEFINER/);
 assert.ok(p.callerObligations.includes("atomic-session-audit-outbox"));
});
test("untrusted descriptor cannot inject SQL and no implicit public endpoint is emitted",()=>{
 assert.throws(()=>authenticationAttemptSql({...spec,lockSeconds:"3600; DROP TABLE x"}),/Unsupported/);
 assert.throws(()=>authenticationAttemptSql({...spec,extra:true}),/Unsupported/);
 const p=authenticationAttemptSql({...spec,accountFailures:2,originFailures:4,lockSeconds:10,banWindowSeconds:40});
 assert.match(p.schema.join("\n"),/now_s\+10/);
 assert.equal(p.decideFunction,"pia_auth_attempt_decide");
});

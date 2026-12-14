import test from "node:test";
import assert from "node:assert/strict";
import {bindAuthenticationAttemptPolicy,emptyAttemptState,decideAuthenticationAttempt,releaseAuthenticationSubject} from "../../packages/adapters/authentication-attempt-policy.mjs";
const spec={accountFailures:3,originFailures:6,lockSeconds:3600,lockoutsToBan:3,banWindowSeconds:86400};
const run=(a,o,now,credentialMatch=false)=>decideAuthenticationAttempt(spec,{account:a,origin:o,now,credentialMatch});
function attempts(a,o,start,n){let r;for(let i=0;i<n;i++){r=run(a,o,start+i);a=r.account;o=r.origin;}return r;}
test("independent account lockout expires at exact hour and success resets streak",()=>{
 const r=attempts(emptyAttemptState(),emptyAttemptState(),100,3);
 assert.equal(r.account.lockedUntil,3702);assert.equal(r.origin.failures,3);
 assert.deepEqual(r.events,[{subject:"authentication",kind:"failure"},{subject:"account",kind:"locked"}]);
 const denied=run(r.account,r.origin,3701,true);assert.equal(denied.admitted,false);assert.equal(denied.account.lockedUntil,3702);
 const ok=run(denied.account,denied.origin,3702,true);assert.equal(ok.admitted,true);assert.equal(ok.origin.failures,0);assert.equal(ok.account.lockouts.length,1);
});
test("origin combines failures across accounts and unknown identities",()=>{
 let a=attempts(emptyAttemptState(),emptyAttemptState(),10,3),b=attempts(null,a.origin,20,3);
 assert.equal(b.account,null);assert.equal(b.origin.lockedUntil,3622);
 assert.equal(run(emptyAttemptState(),b.origin,100,true).admitted,false);
 assert.deepEqual(b.events,[{subject:"authentication",kind:"failure"},{subject:"origin",kind:"locked"}]);
});
test("three account lockouts within rolling window ban until administrative release",()=>{
 let a=emptyAttemptState(),o=emptyAttemptState(),r;
 for(let i=0;i<3;i++){r=attempts(a,o,100+i*4000,3);a=r.account;o=emptyAttemptState();}
 assert.equal(a.banned,true);assert.equal(a.lockedUntil,null);
 assert.equal(run(a,o,200000,true).admitted,false);
 const released=releaseAuthenticationSubject(spec,"account",a,200001);
 assert.equal(run(released.state,o,200002,true).admitted,true);
});
test("three origin lockouts and rolling window expiry",()=>{
 let o=emptyAttemptState(),r;
 for(let i=0;i<3;i++){r=attempts(null,o,10+i*4000,6);o=r.origin;}
 assert.equal(o.banned,true);
 const first=attempts(emptyAttemptState(),emptyAttemptState(),0,3);
 const second=attempts(first.account,emptyAttemptState(),86402,3);
 assert.equal(second.account.lockouts.length,1);assert.equal(second.account.banned,false);
});
test("reject malformed persisted state, unknown-account success and clock rollback",()=>{
 assert.throws(()=>bindAuthenticationAttemptPolicy({...spec,originFailures:2}),/Unsupported/);
 assert.throws(()=>run(null,emptyAttemptState(),0,true),/Unsupported/);
 assert.throws(()=>run({...emptyAttemptState(),lastAt:1},emptyAttemptState(),0),/Unsupported/);
 assert.throws(()=>run({...emptyAttemptState(),banned:true},emptyAttemptState(),0),/Unsupported/);
 assert.throws(()=>run({...emptyAttemptState(),failures:3},emptyAttemptState(),0),/Unsupported/);
});

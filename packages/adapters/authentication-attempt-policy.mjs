/** Pure, closed policy for authentication attempts on two independently
 * identified subjects (account and trusted network origin).
 * No credential verification, persistence, HTTP response, clock, IP parsing
 * or authorization is implied. A caller must lock both durable subject rows
 * in deterministic order and commit the decision, audit and session together.
 */
const fail=m=>{throw Error("Unsupported authentication attempt policy: "+m);};
const shape=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===k;
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const time=x=>integer(x,0,Number.MAX_SAFE_INTEGER);
const add=(a,b)=>{const n=a+b;if(!time(n))fail("clock overflow");return n;};
export function bindAuthenticationAttemptPolicy(spec){
 if(!shape(spec,"accountFailures,banWindowSeconds,lockSeconds,lockoutsToBan,originFailures")||
    !integer(spec.accountFailures,1,20)||!integer(spec.originFailures,spec.accountFailures,100)||
    !integer(spec.lockSeconds,1,86400)||!integer(spec.banWindowSeconds,spec.lockSeconds,604800)||
    !integer(spec.lockoutsToBan,2,20))fail("policy bounds");
 return Object.freeze({...spec});
}
export function emptyAttemptState(){return {failures:0,lockedUntil:null,lockouts:[],banned:false,lastAt:null};}
function checkedState(policy,state,threshold,now){
 if(!shape(state,"banned,failures,lastAt,lockedUntil,lockouts")||!integer(state.failures,0,threshold-1)||
    typeof state.banned!=="boolean"||state.lastAt!==null&&(!time(state.lastAt)||state.lastAt>now)||
    state.lockedUntil!==null&&(!time(state.lockedUntil)||state.lastAt===null||state.lockedUntil<state.lastAt)||
    !Array.isArray(state.lockouts)||state.lockouts.length>policy.lockoutsToBan||
    state.lockouts.some((x,i)=>!time(x)||state.lastAt===null||x>state.lastAt||i>0&&x<=state.lockouts[i-1])||
    state.banned&&(state.lockedUntil!==null||state.lockouts.length!==policy.lockoutsToBan||state.failures!==0)||
    !state.banned&&state.lockouts.length>=policy.lockoutsToBan||
    state.lockedUntil!==null&&(!state.lockouts.length||state.lockedUntil!==add(state.lockouts.at(-1),policy.lockSeconds)||state.failures!==0)||
    state.lastAt===null&&(state.failures||state.lockouts.length||state.banned||state.lockedUntil!==null))fail("durable state or nonmonotonic clock");
 return {...state,lockouts:[...state.lockouts]};
}
function normalize(policy,state,threshold,now){
 const s=checkedState(policy,state,threshold,now);
 if(s.banned)return s;
 s.lockouts=s.lockouts.filter(t=>t>now-policy.banWindowSeconds);
 if(s.lockedUntil!==null&&s.lockedUntil<=now)s.lockedUntil=null;
 return s;
}
const blocked=s=>s.banned?"banned":s.lockedUntil!==null?"locked":null;
function failure(policy,s,threshold,now){
 const next={...s,lastAt:now,failures:s.failures+1};
 if(next.failures<threshold)return {state:next,event:"failure"};
 next.failures=0;next.lockouts=[...s.lockouts,now];
 if(next.lockouts.length>=policy.lockoutsToBan){
  next.banned=true;next.lockedUntil=null;return {state:next,event:"banned"};
 }
 next.lockedUntil=add(now,policy.lockSeconds);
 return {state:next,event:"locked"};
}
/** now is trusted transaction time in integer UTC seconds.
 * credentialMatch is the already verified password result; account is null
 * for an unknown identity. Raw names, addresses and secrets are not inputs.
 * Blocked requests do not extend a penalty or consume another failure.
 * A successful admitted login clears consecutive failures on both axes,
 * while preserving recent lockouts; a banned axis needs explicit release.
 */
export function decideAuthenticationAttempt(spec,input){
 const policy=bindAuthenticationAttemptPolicy(spec);
 if(!shape(input,"account,credentialMatch,now,origin")||!time(input.now)||typeof input.credentialMatch!=="boolean"||
    input.account===null&&input.credentialMatch)fail("attempt descriptor");
 const {now}=input;
 const account=input.account===null?null:normalize(policy,input.account,policy.accountFailures,now);
 const origin=normalize(policy,input.origin,policy.originFailures,now);
 const reasons=[...(account&&blocked(account)?[{subject:"account",kind:blocked(account)}]:[]),...(blocked(origin)?[{subject:"origin",kind:blocked(origin)}]:[])];
 if(reasons.length)return {admitted:false,account,origin,events:[],blocked:reasons};
 if(input.credentialMatch){
  return {admitted:true,account:{...account,failures:0,lastAt:now},origin:{...origin,failures:0,lastAt:now},events:[{subject:"authentication",kind:"success"}],blocked:[]};
 }
 const a=account?failure(policy,account,policy.accountFailures,now):null,o=failure(policy,origin,policy.originFailures,now);
 return {admitted:false,account:a?.state??null,origin:o.state,events:[{subject:"authentication",kind:"failure"},
  ...(a&&a.event!=="failure"?[{subject:"account",kind:a.event}]:[]),...(o.event!=="failure"?[{subject:"origin",kind:o.event}]:[])],blocked:[]};
}
// Called only after an independently authorized administrative release;
// audit, persistence and identity selection remain caller obligations.
export function releaseAuthenticationSubject(spec,subject,state,now){
 const policy=bindAuthenticationAttemptPolicy(spec);
 if(!["account","origin"].includes(subject)||!time(now))fail("release descriptor");
 checkedState(policy,state,subject==="account"?policy.accountFailures:policy.originFailures,now);
 return {state:{...emptyAttemptState(),lastAt:now},event:{subject,kind:"released"}};
}

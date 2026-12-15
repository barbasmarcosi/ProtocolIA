/** A fail-closed managed identity candidate. It deliberately does not reuse
 * the legacy self-registration / uniform-capability account runtime.
 */
import {authenticationSessionSql} from "./authentication-session-sql.mjs";
import {supportsDomainPattern} from "./domain-pattern.mjs";
const adminKinds={managedAdminView:"200,400,401,403,404",managedAdminList:"200,400,401,403",managedAdminUpdate:"204,400,401,403,404,409",managedAdminDelete:"204,400,401,403,404,409"};
const administrative=k=>Object.hasOwn(adminKinds,k);
const managedOperation=k=>["managedProvision","managedLogout","managedPasswordChange","managedPasswordResetRequest","managedPasswordResetComplete","managedTransactionLog"].includes(k)||administrative(k);
export const PASSWORD_CHANGE_FIELDS=Object.freeze(["currentPassword","newPassword","confirmPassword"]);
// A reset by email: a temporary password valid for one hour and three wrong tries.
export const PASSWORD_RESET=Object.freeze({ttlSeconds:3600,attempts:3,secretLength:16});
const fail=m=>{throw Error("Unsupported managed identity: "+m);};
const shape=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===k;
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const grant=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(x)&&x!=="public"&&!/\.(tenant|checked)$/.test(x);
const roleName=x=>typeof x==="string"&&/^[a-z][a-z0-9_-]{0,39}$/.test(x);
const unique=x=>new Set(x).size===x.length;
const q=x=>{if(!id(x))fail("identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const lit=x=>"'"+x.replaceAll("'","''")+"'";
const clean=f=>f&&!f.nullable&&f.required&&!f.reference&&!f.ownerManaged&&!f.readCapability&&!f.initial&&!f.fixedInitial&&!f.serverTimestamp&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
export function bindManagedIdentity(ir){
 const managed=ir.entities.filter(e=>e.managedIdentity!==undefined);
 if(!managed.length){if(ir.operations.some(o=>managedOperation(o.behavior?.kind)))fail("orphan managed operation");return null;}
 if(managed.length!==1||ir.entities.filter(e=>e.account).length!==1)fail("one managed local account");
 const e=managed[0],a=e.account,s=e.managedIdentity;
 if(!a||a.identityMode!=="generated"||a.scheme!=="Bearer"||!Array.isArray(a.capabilities)||!a.capabilities.length||!unique(a.capabilities)||!a.capabilities.every(grant)||
    !shape(s,"administration,enabledField,roleField,roles,session")||!id(e.name)||!id(e.publicIdentity)||!id(a.login)||!id(s.roleField)||!id(s.enabledField)||
    !unique([e.publicIdentity,a.login,s.roleField,s.enabledField])||!grant(s.administration)||!a.capabilities.includes(s.administration))fail("descriptor");
 if(e.fields.length!==4||e.deferred||e.versioned||e.referenceTogether||e.uniqueTogether||e.uniqueWhen||e.nonOverlapping||e.maxCardinality||
    e.fields.some(f=>!clean(f)||!id(f.name))||!unique(e.fields.map(f=>q(f.name))))fail("identity fields");
 const f=n=>e.fields.find(f=>f.name===n),pk=f(e.publicIdentity),login=f(a.login),role=f(s.roleField),enabled=f(s.enabledField);
 if(!pk||pk.type!=="string"||!pk.unique||pk.minLength!==36||pk.maxLength!==36||pk.pattern||pk.choices||
    !login||login.type!=="string"||!login.unique||!Number.isInteger(login.minLength)||!Number.isInteger(login.maxLength)||login.minLength<1||login.maxLength>120||login.maxLength<login.minLength||login.choices||login.pattern!==undefined&&!supportsDomainPattern(login)||
    !role||role.type!=="string"||role.unique||role.pattern||!Array.isArray(role.choices)||!role.choices.length||!role.choices.every(x=>roleName(x.value))||!unique(role.choices.map(x=>x.value))||
    !enabled||enabled.type!=="int32"||enabled.min!==0||enabled.max!==1||enabled.unique||enabled.pattern||enabled.choices)fail("closed identity field types");
 if(!Array.isArray(s.roles)||!s.roles.length||s.roles.length>20||s.roles.some(r=>!shape(r,"capabilities,role")||!roleName(r.role)||!Array.isArray(r.capabilities)||!r.capabilities.length||!unique(r.capabilities)||!r.capabilities.every(x=>grant(x)&&a.capabilities.includes(x)))||
    !unique(s.roles.map(r=>r.role))||s.roles.map(r=>r.role).sort().join(",")!==role.choices.map(r=>r.value).sort().join(",")||
    s.roles.filter(r=>r.capabilities.includes(s.administration)).length!==1||
    [...new Set(s.roles.flatMap(r=>r.capabilities))].sort().join(",")!==[...a.capabilities].sort().join(","))fail("role coverage and separate administrator authority");
 const ops=ir.operations.filter(o=>o.entity===e.name),signIn=ops.filter(o=>o.behavior?.kind==="login");
 // Only authentication and health at this stage. No anonymous signup,
 // generic identity directory, token-issuing currentAccount or patch path.
 const provisions=ops.filter(o=>o.behavior?.kind==="managedProvision"),logouts=ops.filter(o=>o.behavior?.kind==="managedLogout"),changes=ops.filter(o=>o.behavior?.kind==="managedPasswordChange");
 const resetRequests=ops.filter(o=>o.behavior?.kind==="managedPasswordResetRequest"),resetCompletes=ops.filter(o=>o.behavior?.kind==="managedPasswordResetComplete");
 if(signIn.length!==1||provisions.length!==logouts.length||provisions.length>1||ops.some(o=>!["login","health"].includes(o.behavior?.kind)&&!managedOperation(o.behavior?.kind))||
    ir.operations.some(o=>o.entity!==e.name&&managedOperation(o.behavior?.kind)))fail("identity operation bypass");
 if(provisions.length){
  const provision=provisions[0],logout=logouts[0];
  const route=(o,statuses)=>o.method==="POST"&&typeof o.path==="string"&&/^\/api\/[A-Za-z0-9_/-]+$/.test(o.path)&&!o.path.startsWith("/api/_protocolia/")&&shape(o.behavior,"kind")&&
    !o.password&&!o.issueToken&&!o.requestEnvelope&&!o.responseEnvelope&&!o.responseMapping&&Array.isArray(o.statuses)&&[...o.statuses].sort((a,b)=>a-b).join(",")===statuses;
  if(!route(provision,"204,400,401,403,409")||!route(logout,"204,400,401,403")||
     provision.capability!==s.administration||logout.capability==="public"||!s.roles.every(r=>r.capabilities.includes(logout.capability))||
     !unique([a.login,s.roleField,s.enabledField,"password","confirmPassword"])||new Set([provision.path,logout.path,signIn[0].path]).size!==3)fail("managed operation authority");
  // A signed-in account changes its own password; every role holds the gate,
  // which is neither public nor the administrator's.
  const change=changes[0];
  if(changes.length>1||change&&(!route(change,"204,400,401,403")||change.capability==="public"||change.capability===s.administration||!s.roles.every(r=>r.capabilities.includes(change.capability))||
     new Set([provision.path,logout.path,signIn[0].path,change.path]).size!==4))fail("managed password change authority");
 // A forgotten password is reset without a session: a public request mails a temporary password,
  // and a public completion takes it in place of the current one. Both or neither, next to the own change.
  if(resetRequests.length>1||resetCompletes.length>1||resetRequests.length!==resetCompletes.length)fail("managed password reset authority");
  if(resetRequests.length){
   const request=resetRequests[0],complete=resetCompletes[0];
   if(!change||!route(request,"204,400,404,409")||!route(complete,"204,400,401,410")||request.capability!=="public"||complete.capability!=="public"||
      new Set([provision.path,logout.path,signIn[0].path,change.path,request.path,complete.path]).size!==6)fail("managed password reset authority");
   // The temporary password reaches the account only through a declared notification on the reset event.
   // The transaction log binding enforces it too; a partial view without the log is checked there.
   const log=ir.operations.find(o=>o.behavior?.kind==="managedTransactionLog")?.managedTransactionLog;
   if(log!==undefined&&(!Array.isArray(log?.identity)||!log.identity.some(x=>x?.event==="credential.reset")||!Array.isArray(log?.notifications?.rules)||!log.notifications.rules.some(r=>Array.isArray(r?.on)&&r.on.includes("credential.reset"))))
    fail("managed password reset requires a logged and notified credential.reset event");
  }
 }else if(changes.length||resetRequests.length||resetCompletes.length)fail("managed password change requires managed provisioning");
 const admin=ops.filter(o=>administrative(o.behavior?.kind));
 if(admin.length){
  if(provisions.length!==1||admin.length!==4||!unique(admin.map(o=>o.behavior.kind))||!unique(ops.map(o=>o.path))||
     admin.some(o=>o.capability!==s.administration||o.method!=="POST"||typeof o.path!=="string"||!o.path.startsWith("/api/")||!(/^[A-Za-z0-9_\/-]+$/).test(o.path)||o.path.startsWith("/api/_protocolia/")||
       !shape(o.behavior,"kind")||o.password||o.issueToken||o.requestEnvelope||o.responseEnvelope||o.responseMapping||!Array.isArray(o.statuses)||[...o.statuses].sort((a,b)=>a-b).join(",")!==adminKinds[o.behavior.kind]))fail("managed administration authority");
 }
 const op=signIn[0];
 if(op.method!=="POST"||op.capability!=="public"||typeof op.path!=="string"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||!id(op.password)||!id(op.issueToken)||
    op.password===a.login||[e.publicIdentity,a.login,s.roleField,s.enabledField].includes(op.issueToken)||op.responseMapping||op.requestEnvelope||op.responseEnvelope||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="200,400,401"||!shape(op.behavior,"kind"))fail("closed login operation");
 // No other issuer or mutation profile can coexist before contextual
 // policy binding is implemented. Fail closed rather than granting union.
 if(ir.operations.some(o=>o.entity!==e.name&&o.capability!=="public"&&!a.capabilities.includes(o.capability)))fail("undeclared application grant");
 const session=authenticationSessionSql(s.session);
 const roles=s.roles.map(r=>({role:r.role,capabilities:[...r.capabilities].sort()})).sort((a,b)=>a.role.localeCompare(b.role));
 return {profile:"managed-identity-candidate/v1",entity:e.name,identity:e.publicIdentity,login:a.login,roleField:s.roleField,enabledField:s.enabledField,
  administration:s.administration,roles,loginOperation:op.name,tokenField:op.issueToken,session,...(provisions.length?{provisionOperation:provisions[0].name,logoutOperation:logouts[0].name}:{}),...(changes.length?{passwordChangeOperation:changes[0].name}:{}),...(resetRequests.length?{passwordResetRequestOperation:resetRequests[0].name,passwordResetCompleteOperation:resetCompletes[0].name,passwordReset:{...PASSWORD_RESET}}:{}),
  ...(admin.length?{adminOperations:Object.fromEntries(admin.map(o=>[o.behavior.kind,o.name]))}:{}),
  readiness:"candidate-only",pending:["administrative-provisioning","runtime-credential-verification","trusted-origin","session-dispatch","source-audit","native-acceptance"]};
}
export function assertManagedIdentityLoginSchema(ir,api){
 const plan=bindManagedIdentity(ir);if(!plan)return null;
 const op=ir.operations.find(o=>o.name===plan.loginOperation),entity=ir.entities.find(e=>e.name===plan.entity),ep=api.paths?.[op.path]?.post;
 const resolve=v=>{if(!v?.$ref)return v;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(v.$ref);if(!m||!shape(v,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const object=(v,keys,required=keys)=>{const x=resolve(v);if(x?.type!=="object"||Object.keys(x.properties??{}).sort().join(",")!==[...keys].sort().join(",")||!Array.isArray(x.required)||[...x.required].sort().join(",")!==[...required].sort().join(",")||x.additionalProperties!==undefined&&x.additionalProperties!==false)fail("closed wire object");return x.properties;};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!=="200,400,401")fail("login HTTP schema");
 const input=object(ep.requestBody.content?.["application/json"]?.schema,[plan.login,op.password]);
 const output=object(ep.responses["200"]?.content?.["application/json"]?.schema,[plan.tokenField]);
 const lf=entity.fields.find(f=>f.name===plan.login),ls=resolve(input[plan.login]),ps=resolve(input[op.password]),ts=resolve(output[plan.tokenField]);
 if(ls?.type!=="string"||ls.minLength!==lf.minLength||ls.maxLength!==lf.maxLength||ls.pattern!==lf.pattern||
    ps?.type!=="string"||!Number.isInteger(ps.minLength)||!Number.isInteger(ps.maxLength)||ps.minLength<6||ps.maxLength>256||ps.maxLength<ps.minLength||
    ts?.type!=="string"||ts.minLength!==43||ts.maxLength!==43)fail("login field bounds");
 if(plan.provisionOperation){
  const pr=ir.operations.find(o=>o.name===plan.provisionOperation),lo=ir.operations.find(o=>o.name===plan.logoutOperation);
  const provision=api.paths?.[pr.path]?.post,logout=api.paths?.[lo.path]?.post;
  if(!provision||provision.parameters?.length||provision.requestBody?.required!==true||Object.keys(provision.responses??{}).sort().join(",")!=="204,400,401,403,409"||provision.responses["204"]?.content||
     !logout||logout.parameters?.length||logout.requestBody!==undefined||Object.keys(logout.responses??{}).sort().join(",")!=="204,400,401,403"||logout.responses["204"]?.content)fail("managed mutation HTTP schema");
  const props=object(provision.requestBody.content?.["application/json"]?.schema,[plan.login,plan.roleField,plan.enabledField,"password","confirmPassword"]);
  const l=resolve(props[plan.login]),r=resolve(props[plan.roleField]),enabled=resolve(props[plan.enabledField]);
  if(l?.type!=="string"||l.minLength!==lf.minLength||l.maxLength!==lf.maxLength||l.pattern!==lf.pattern||
     r?.type!=="string"||!Array.isArray(r.enum)||[...r.enum].sort().join(",")!==plan.roles.map(r=>r.role).sort().join(",")||
     enabled?.type!=="integer"||enabled.minimum!==0||enabled.maximum!==1||
     ["password","confirmPassword"].some(n=>{const s=resolve(props[n]);return s?.type!=="string"||s.minLength!==ps.minLength||s.maxLength!==ps.maxLength;}))fail("managed provision field bounds");
 }
 if(plan.passwordChangeOperation){
  const ch=api.paths?.[ir.operations.find(o=>o.name===plan.passwordChangeOperation).path]?.post;
  if(!ch||ch.parameters?.length||ch.requestBody?.required!==true||Object.keys(ch.responses??{}).sort().join(",")!=="204,400,401,403"||ch.responses["204"]?.content)fail("managed password change HTTP schema");
  const props=object(ch.requestBody.content?.["application/json"]?.schema,PASSWORD_CHANGE_FIELDS);
  if(PASSWORD_CHANGE_FIELDS.some(n=>{const s=resolve(props[n]);return s?.type!=="string"||s.minLength!==ps.minLength||s.maxLength!==ps.maxLength;}))fail("managed password change field bounds");
 }
 if(plan.passwordResetRequestOperation){
  const rq=api.paths?.[ir.operations.find(o=>o.name===plan.passwordResetRequestOperation).path]?.post,cp=api.paths?.[ir.operations.find(o=>o.name===plan.passwordResetCompleteOperation).path]?.post;
  if(!rq||rq.parameters?.length||rq.requestBody?.required!==true||Object.keys(rq.responses??{}).sort().join(",")!=="204,400,404,409"||rq.responses["204"]?.content||
     !cp||cp.parameters?.length||cp.requestBody?.required!==true||Object.keys(cp.responses??{}).sort().join(",")!=="204,400,401,410"||cp.responses["204"]?.content)fail("managed password reset HTTP schema");
  const loginBounds=v=>{const l=resolve(v);return l?.type==="string"&&l.minLength===lf.minLength&&l.maxLength===lf.maxLength&&l.pattern===lf.pattern;};
  const a=object(rq.requestBody.content?.["application/json"]?.schema,[plan.login]),b=object(cp.requestBody.content?.["application/json"]?.schema,[plan.login,...PASSWORD_CHANGE_FIELDS]);
  if(!loginBounds(a[plan.login])||!loginBounds(b[plan.login])||PASSWORD_CHANGE_FIELDS.some(n=>{const s=resolve(b[n]);return s?.type!=="string"||s.minLength!==ps.minLength||s.maxLength!==ps.maxLength;})||
     PASSWORD_RESET.secretLength<ps.minLength||PASSWORD_RESET.secretLength>ps.maxLength)fail("managed password reset field bounds");
 }
 if(plan.adminOperations){
  const identity=v=>{const x=resolve(v);return x?.type==="string"&&x.minLength===36&&x.maxLength===36&&x.pattern==="^[0-9a-f-]+$";};
  const role=v=>{const x=resolve(v);return x?.type==="string"&&Array.isArray(x.enum)&&[...x.enum].sort().join(",")===plan.roles.map(r=>r.role).sort().join(",");};
  const enabled=v=>{const x=resolve(v);return x?.type==="integer"&&x.minimum===0&&x.maximum===1;};
  const record=v=>{const r=object(v,[plan.identity,plan.login,plan.roleField,plan.enabledField]),l=resolve(r[plan.login]);
    if(!identity(r[plan.identity])||l?.type!=="string"||l.minLength!==lf.minLength||l.maxLength!==lf.maxLength||l.pattern!==lf.pattern||!role(r[plan.roleField])||!enabled(r[plan.enabledField]))fail("managed directory projection");};
  for(const [kind,name] of Object.entries(plan.adminOperations)){
   const op=ir.operations.find(o=>o.name===name),ep=api.paths?.[op.path]?.post;
   if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!==adminKinds[kind])fail("managed administration HTTP schema");
   const input=ep.requestBody.content?.["application/json"]?.schema;
   if(kind==="managedAdminList"){
    const p=object(input,["after","limit"],["limit"]),limit=resolve(p.limit);
    if(!identity(p.after)||limit?.type!=="integer"||limit.minimum!==1||limit.maximum!==100)fail("managed directory bounds");
    const r=object(ep.responses["200"]?.content?.["application/json"]?.schema,["records","next"],["records"]),items=resolve(r.records);
    if(items?.type!=="array"||items.maxItems!==100||!identity(r.next))fail("managed directory window");
    record(items.items);
   }else{
    const p=object(input,kind==="managedAdminUpdate"?["target",plan.roleField,plan.enabledField]:["target"]);
    if(!identity(p.target)||kind==="managedAdminUpdate"&&(!role(p[plan.roleField])||!enabled(p[plan.enabledField])))fail("managed administration input");
    if(kind==="managedAdminView")record(ep.responses["200"]?.content?.["application/json"]?.schema);
    else if(ep.responses["204"]?.content)fail("managed administration mutation response");
   }
  }
 }
 return {...plan,passwordBounds:{min:ps.minLength,max:ps.maxLength}};
}

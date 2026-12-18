// S29b: presentation metadata for the generated entry screen of a contract
// that declares @account. Everything here comes from the reviewed contract:
// the account entity, its login field, the grants of its sessions and the
// token scheme, plus the login, sign-up and current-account operations with
// their envelopes and password/token property names. The runtime stays the
// only authority for credentials, tokens and grants.
import {uiMethod} from "./transport-wire.mjs";
const writable=(field)=>!field.ownerManaged&&!field.serverDerived&&
  !field.computedSum&&!field.computedProduct&&!field.computedRoundedProduct&&
  !field.computedDiscountedTotal&&field.serverTimestamp===undefined&&
  field.initial===undefined;

function wire(op){
  return {
    name:op.name,...uiMethod(op),path:op.path,
    ...(op.requestEnvelope?{requestEnvelope:op.requestEnvelope}:{}),
    ...(op.responseEnvelope?{responseEnvelope:op.responseEnvelope}:{}),
    ...(op.password?{password:op.password}:{}),
    ...(op.loginLookup?{loginInput:op.loginLookup.input}:{}),
    ...(op.issueToken?{token:op.issueToken}:{}),
    ...(op.passwordBounds?{passwordBounds:op.passwordBounds}:{})
  };
}

export function accountUiManifest(ir){
  const entity=ir.entities.find(e=>e.account);
  if(!entity)return null;
  const ops=ir.operations.filter(op=>op.entity===entity.name);
  const login=ops.find(op=>op.behavior.kind==="login");
  // Sign-up is the public create that carries the account password.
  const signUp=ops.find(op=>op.behavior.kind==="create"&&op.password);
  const current=ops.find(op=>op.behavior.kind==="currentAccount");
  return {
    entity:entity.name,
    loginField:entity.account.login,
    scheme:entity.account.scheme,
    capabilities:[...entity.account.capabilities],
    // A declared account role is never chosen at sign-up.
    fields:entity.fields.filter(f=>writable(f)&&f.name!==entity.account.roles?.field&&!(entity.account.identityMode==="generated"&&f.name===entity.publicIdentity)).map(field=>({
      name:field.name,type:field.type,required:field.required,nullable:field.nullable,
      ...(field.min!==undefined?{min:field.min}:{}),
      ...(field.max!==undefined?{max:field.max}:{}),
      ...(field.minLength!==undefined?{minLength:field.minLength}:{}),
      ...(field.maxLength!==undefined?{maxLength:field.maxLength}:{}),
      ...(field.pattern?{pattern:field.pattern}:{}),
      ...(field.choices?{choices:field.choices}:{}),
      ...(field.decimal?{decimal:field.decimal}:{}),
      ...(field.uiLabel?{uiLabel:field.uiLabel}:{}),
      ...(field.uiHelp?{uiHelp:field.uiHelp}:{}),
      ...(field.uiControl?{uiControl:field.uiControl}:{}),
      ...(field.uiPlaceholder?{uiPlaceholder:field.uiPlaceholder}:{})
    })),
    ...(login?{login:wire(login)}:{}),
    ...(signUp?{signUp:wire(signUp)}:{}),
    ...(current?{current:wire(current)}:{})
  };
}

// Format only explicitly declared projection paths. Do not infer formats
// from response key names: different entities may use the same key differently.
function taskResultFormats(ir,op){
  const result={};
  const isClock=f=>f&&["clockMinute","clockInclusiveEnd"].includes(f.uiControl);
  const entity=name=>ir.entities.find(e=>e.name===name);
  function lookup(host,path){
    let e=entity(host);
    const pieces=path.split(".");
    for(let i=0;i<pieces.length;i++){
      const f=e?.fields.find(x=>x.name===pieces[i]);
      if(i===pieces.length-1)return f;
      e=entity(f?.reference?.target);
    }
  }
  function fields(host,paths,prefix){
    for(const path of paths??[]){
      const f=lookup(host,path);
      if(isClock(f))result[[...prefix,path.split(".").at(-1)].join(".")]=f.uiControl;
    }
  }
  const mapping=op.responseMapping;
  if(mapping&&!mapping.root&&!mapping.nested?.length){
    const prefix=[mapping.envelope];
    fields(op.entity,mapping.fields,prefix);
    for(const col of mapping.collections??[])fields(col.child,col.fields,[...prefix,col.name]);
  }
  return result;
}

// S29b: the manifest entry of a menu task keeps the declarative data the
// generic runner needs (delimited text import/export, related answer).
export function uiTaskManifest(ir){
  return ir.operations.filter(op=>op.uiTask).map(op=>({
    name:op.name,label:op.uiTask.label,order:op.uiTask.order,entity:op.entity,
    ...(op.uiTask.mode?{mode:op.uiTask.mode}:{}),
    kind:op.behavior.kind,capability:op.capability,...uiMethod(op),path:op.path,
    behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{}),
    ...(op.textRecords?{textRecords:op.textRecords}:{}),
    ...(op.textExport?{textExport:{sections:op.textExport.length}}:{}),
    ...(op.respondWith?{respondWith:op.respondWith}:{}),
    ...(Object.keys(taskResultFormats(ir,op)).length?{resultFormats:taskResultFormats(ir,op)}:{})
  })).sort((a,b)=>a.order-b.order||(a.label<b.label?-1:a.label>b.label?1:0));
}

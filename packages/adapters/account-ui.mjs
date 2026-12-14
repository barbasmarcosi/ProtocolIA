// S29b: presentation metadata for the generated entry screen of a contract
// that declares @account. Everything here comes from the reviewed contract:
// the account entity, its login field, the grants of its sessions and the
// token scheme, plus the login, sign-up and current-account operations with
// their envelopes and password/token property names. The runtime stays the
// only authority for credentials, tokens and grants.
const writable=(field)=>!field.ownerManaged&&!field.serverDerived&&
  !field.computedSum&&!field.computedProduct&&!field.computedRoundedProduct&&
  !field.computedDiscountedTotal&&field.serverTimestamp===undefined&&
  field.initial===undefined;

function wire(op){
  return {
    name:op.name,method:op.method,path:op.path,
    ...(op.requestEnvelope?{requestEnvelope:op.requestEnvelope}:{}),
    ...(op.responseEnvelope?{responseEnvelope:op.responseEnvelope}:{}),
    ...(op.password?{password:op.password}:{}),
    ...(op.issueToken?{token:op.issueToken}:{})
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
    fields:entity.fields.filter(writable).map(field=>({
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

// S29b: the manifest entry of a menu task keeps the declarative data the
// generic runner needs (delimited text import/export, related answer).
export function uiTaskManifest(ir){
  return ir.operations.filter(op=>op.uiTask).map(op=>({
    name:op.name,label:op.uiTask.label,order:op.uiTask.order,entity:op.entity,
    kind:op.behavior.kind,capability:op.capability,method:op.method,path:op.path,
    behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{}),
    ...(op.textRecords?{textRecords:op.textRecords}:{}),
    ...(op.textExport?{textExport:{sections:op.textExport.length}}:{}),
    ...(op.respondWith?{respondWith:op.respondWith}:{})
  })).sort((a,b)=>a.order-b.order||(a.label<b.label?-1:a.label>b.label?1:0));
}

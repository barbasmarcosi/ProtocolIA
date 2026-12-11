/** Closed row-existence effects, independent of SQL.
 * Only already-bound resources and source field names are admitted here.
 * Existing callers must independently prove ownership, identity, field
 * types, authorization, bounds and transaction locking. No cascade inference.
 */
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const shape=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===keys;
const cardinality=n=>Number.isInteger(n)&&n>=1&&n<=100;
export function bindRowCreate(spec){
 if(!shape(spec,"fields,maxRows,resource,source")||!id(spec.resource)||!cardinality(spec.maxRows)||
    !["bound-values","input-rows"].includes(spec.source)||spec.source==="bound-values"&&spec.maxRows!==1||
    !Array.isArray(spec.fields)||spec.fields.length<1||spec.fields.length>32||
    !spec.fields.every(id)||new Set(spec.fields).size!==spec.fields.length)
  throw Error("Invalid bound row creation effect");
 return {kind:"create",destination:{resource:spec.resource},fields:[...spec.fields],
  source:spec.source,maxRows:spec.maxRows,evaluation:"locked-state",onViolation:"reject-transaction"};
}
export function bindRowDelete(spec){
 if(!shape(spec,"field,maxRows,resource,selector")||!id(spec.resource)||!id(spec.field)||!cardinality(spec.maxRows)||
    !["identity","owned-reference"].includes(spec.selector)||spec.selector==="identity"&&spec.maxRows!==1)
  throw Error("Invalid bound row deletion effect");
 return {kind:"delete",destination:{resource:spec.resource},
  selection:{kind:spec.selector,field:spec.field},maxRows:spec.maxRows,
  evaluation:"locked-state",onViolation:"reject-transaction"};
}

/** A single row's simultaneous assignments; per-field values and types are
 * checked by the existing binder before this write group is admitted. */
export function bindRowAssignment(spec){
 if(!shape(spec,"fields,resource,source")||!id(spec.resource)||
    !["bound-values","input-fields"].includes(spec.source)||
    !Array.isArray(spec.fields)||spec.fields.length<1||spec.fields.length>32||
    !spec.fields.every(id)||new Set(spec.fields).size!==spec.fields.length)
  throw Error("Invalid bound row assignment effect");
 return {kind:"assign",destination:{resource:spec.resource},fields:[...spec.fields],
  source:spec.source,maxRows:1,evaluation:"locked-state",onViolation:"reject-transaction"};
}

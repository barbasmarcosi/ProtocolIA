// Explicit availability of one unique string key. The contract names the
// entity, the key, the query parameter, the boolean answer and its grant; the
// runtime never infers a permission from the existence of a unique column.
// For a key that is one of an account's declared login fields, the answer also
// counts the other login fields, because sign-up would refuse that value too.
export function keyAvailabilityPlans(ir){
 const plans=new Map();
 const fail=(op,why)=>{throw Error("Key availability: "+why+" ("+op.name+")");};
 const safe=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(s)&&!["constructor","prototype","__proto__"].includes(s);
 const snake=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 for(const op of (ir.operations??[]).filter(o=>o.behavior?.kind==="keyAvailable")){
  const e=ir.entities.find(x=>x.name===op.entity),b=op.behavior,k=op.keyAvailability;
  const f=e?.fields.find(x=>x.name===b.field);
  if(!e||!f||Object.keys(b).sort().join()!=="field,input,kind"||!safe(b.field)||!safe(b.input)||!k||Object.keys(k).sort().join()!=="response"||!safe(k.response)||k.response===b.input)fail(op,"closed descriptor");
  if(f.type!=="string"||!f.unique||f.ownerManaged||f.serverDerived||f.readCapability||f.reference||f.choices||f.name===e.publicIdentity)fail(op,"requires a unique, client-supplied string");
  if(e.fields.some(x=>x.ownerManaged)||e.managedIdentity||e.deferred)fail(op,"owner-scoped or managed entities do not disclose keys");
  if(op.method!=="GET"||typeof op.capability!=="string"||op.request!==undefined||op.responseMapping||op.requestEnvelope||op.responseEnvelope||op.password||op.issueToken||op.loginLookup||op.precondition||!op.statuses?.includes(200)||!(op.statuses.includes(400)||op.statuses.includes(422)))fail(op,"bodyless GET with a declared 200 and 400");
  if(op.capability!=="public"&&!(ir.entities.some(x=>x.account?.capabilities.includes(op.capability))||ir.entities.some(x=>x.managedIdentity)))fail(op,"undeclared grant");
  const login=new Set();
  for(const l of ir.operations.filter(o=>o.entity===e.name&&o.loginLookup))if(l.loginLookup.fields.includes(f.name))for(const n of l.loginLookup.fields)login.add(n);
  const columns=[...(login.size?login:new Set([f.name]))].map(snake).sort();
  if(columns.some(c=>c.length>63))fail(op,"column name too long");
  const table=snake(e.name);
  const sql=p=>"SELECT NOT EXISTS (SELECT 1 FROM public."+table+" WHERE "+columns.map(c=>'"'+c+'"='+p).join(" OR ")+") AS available";
  plans.set(op.name,{parameter:b.input,response:k.response,minLength:f.minLength??1,maxLength:f.maxLength??255,nest:sql("$1"),spring:sql(":value")});
 }
 return plans;
}

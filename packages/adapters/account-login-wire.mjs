// Closed, opt-in login transport. Does not change grants or identity.
export function accountLoginWire(ir,op,api){
 const lookup=op.loginLookup,response=op.tokenResponse;
 if(lookup===undefined&&response===undefined)return null;
 const fail=why=>{throw Error("Account login wire: "+why+" ("+op.name+")");};
 const safe=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(s)&&!["constructor","prototype","__proto__"].includes(s);
 const snake=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 const e=ir.entities.find(x=>x.name===op.entity);
 if(op.behavior?.kind!=="login"||op.method!=="POST"||op.capability!=="public"||e?.account?.identityMode!=="generated"||e.managedIdentity||!safe(op.password)||!safe(op.issueToken)||!["Bearer","Token"].includes(e.account.scheme))fail("requires a generated local account login");
 const plan={};
 if(lookup!==undefined){
  if(!lookup||Object.keys(lookup).sort().join()!=="fields,input"||!safe(lookup.input)||lookup.input===op.password||!Array.isArray(lookup.fields)||lookup.fields.length<2||lookup.fields.length>4||new Set(lookup.fields).size!==lookup.fields.length||!lookup.fields.includes(e.account.login))fail("requires 2–4 distinct login fields including the primary login");
  if(lookup.fields.some(n=>!safe(n)||n===e.publicIdentity||!e.fields.some(f=>f.name===n&&f.type==="string"&&f.required&&!f.nullable&&f.unique&&!f.ownerManaged&&!f.serverDerived&&!f.reference&&!f.readCapability&&!f.choices&&f.initial===undefined)))fail("lookup must use required unique account strings");
  const columns=lookup.fields.map(snake);
  if(new Set(columns).size!==columns.length||columns.some(c=>c.length>63))fail("ambiguous SQL columns");
  plan.loginInput=lookup.input;plan.loginColumns=columns;
 }
 if(response!==undefined){
  if(!response||typeof response!=="object"||Array.isArray(response)||Object.keys(response).some(k=>k!=="schemeField")||e.fields.some(f=>f.name===op.issueToken)||
     (response.schemeField!==undefined&&(!safe(response.schemeField)||response.schemeField===op.issueToken||e.fields.some(f=>f.name===response.schemeField))))fail("invalid token-only projection");
  plan.tokenOnly=true;if(response.schemeField!==undefined)plan.schemeField=response.schemeField;
 }
 if(api){
  const resolve=s=>{
   if(!s?.$ref)return s;
   const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(s.$ref);
   if(!m||Object.keys(s).length!==1)fail("unsupported schema reference");
   const v=api.components?.schemas?.[m[1]];
   if(!v||v.$ref)fail("unresolved schema reference");return v;
  };
  const object=(s,keys)=>{
   const v=resolve(s);
   if(v?.type!=="object"||v.nullable||v.oneOf||v.anyOf||v.allOf||v.additionalProperties===true||Object.keys(v.properties??{}).sort().join()!==[...keys].sort().join()||[...(v.required??[])].sort().join()!==[...keys].sort().join())fail("closed wire shape");
   return v.properties;
  };
  const string=s=>{const v=resolve(s);if(v?.type!=="string"||v.nullable||v.enum||v.const!==undefined||v.oneOf||v.anyOf||v.allOf)fail("required string wire field");return v;};
  const endpoint=api.paths?.[op.path]?.post;
  if(!endpoint)fail("missing login endpoint");
  if(lookup){
   const body=endpoint.requestBody;if(body?.required!==true)fail("required login body");
   let schema=body.content?.["application/json"]?.schema;
   if(op.requestEnvelope)schema=object(schema,[op.requestEnvelope])[op.requestEnvelope];
   const props=object(schema,[lookup.input,op.password]),input=string(props[lookup.input]);string(props[op.password]);
   if(input.pattern!==undefined||input.format!==undefined||input.minLength!==undefined&&input.minLength!==1||input.maxLength!==undefined&&input.maxLength!==255)fail("lookup wire constraints exceed supported validation");
  }
  if(response){
   let schema=endpoint.responses?.["200"]?.content?.["application/json"]?.schema;
   if(op.responseEnvelope)schema=object(schema,[op.responseEnvelope])[op.responseEnvelope];
   const keys=[op.issueToken,...(response.schemeField?[response.schemeField]:[])],props=object(schema,keys);
   for(const k of keys){const v=string(props[k]);if(v.pattern!==undefined||v.minLength!==undefined||v.maxLength!==undefined||v.format!==undefined)fail("token response requires unconstrained strings");}
  }
 }
 return plan;
}

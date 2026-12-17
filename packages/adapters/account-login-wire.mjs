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
// Two accounts must never answer the same login value through different
// declared lookup fields: B's username equal to A's e-mail would make A's
// sign-in ambiguous (and refused). Reject such a write in PostgreSQL, under a
// per-value transaction lock so concurrent writers cannot both pass, with the
// same SQLSTATE/constraint name as the column's own unique key.
export function accountLoginKeySql(ir){
 const snake=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 const columns=new Map();
 for(const op of ir.operations??[]){if(!op.loginLookup)continue;
  const e=ir.entities.find(x=>x.name===op.entity);
  const list=columns.get(e.name)??new Set();for(const f of op.loginLookup.fields)list.add(snake(f));columns.set(e.name,list);}
 const out=[];
 for(const [name,set] of columns){
  const e=ir.entities.find(x=>x.name===name),table=snake(name),id=snake(e.publicIdentity),cols=[...set].sort();
  if(cols.length<2)continue;
  const fn="pia_login_keys_"+table;
  if(fn.length>63)throw Error("Account login wire: table name too long for login key guard");
  const checks=cols.map(c=>' IF NEW."'+c+'" IS NOT NULL AND EXISTS (SELECT 1 FROM public.'+table+' a WHERE a."'+id+'" IS DISTINCT FROM NEW."'+id+'" AND NEW."'+c+'" IN ('+cols.filter(x=>x!==c).map(x=>'a."'+x+'"').join(",")+')) THEN\n'+
   "  RAISE EXCEPTION 'login value already identifies another account' USING ERRCODE='23505', CONSTRAINT='"+table+"_"+c+"_key';\n END IF;").join("\n");
  out.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql AS $pia$\nDECLARE v text;\nBEGIN\n"+
   " FOR v IN SELECT DISTINCT x FROM unnest(ARRAY["+cols.map(c=>'NEW."'+c+'"::text').join(",")+"]) AS t(x) WHERE x IS NOT NULL ORDER BY 1 LOOP\n"+
   "  PERFORM pg_advisory_xact_lock(hashtextextended('protocolia_login_key:"+table+":'||v,0));\n END LOOP;\n"+checks+"\n RETURN NEW;\nEND;\n$pia$;",
   "CREATE TRIGGER "+fn+" BEFORE INSERT OR UPDATE OF "+cols.map(c=>'"'+c+'"').join(",")+" ON public."+table+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
 }
 return out;
}

// Served HTTP verb (same as transport-wire.mjs wireMethod); inlined because this module is sealed into the Passport runtime without imports.
const wireMethod=op=>op.wire?.method??op.method;
import {accountLoginWire} from './account-login-wire.mjs';
import {accountRolePlan,accountAdminPlans} from './account-roles.mjs';
// A local account can expose just its three session endpoints. Do not invent
// a directory of private e-mail addresses or require a public CRUD surface.
export function selfOnlyAccount(ir,entity){
 if(!entity.account)return false;
 // GEN-1: roles and administration are checked by their own closed plans.
 accountRolePlan(ir);accountAdminPlans(ir);
 const ops=ir.operations.filter(o=>o.entity===entity.name&&!["health","accountProfile","accountRelate","accountUnrelate","keyAvailable","accountRole","accountDelete"].includes(o.behavior.kind));
 if(ops.some(o=>["get","listPage"].includes(o.behavior.kind))){if(entity.account.identityMode)throw Error("Generated account identity requires self-only profile");return false;}
 // F1: sign-up and sign-in are required; the own-profile read and edit are
 // separate operations a contract may leave out.
 const kinds=["create","login",...["currentAccount","updateAccount"].filter(k=>ops.some(o=>o.behavior.kind===k))];
 if(ops.length!==kinds.length||kinds.some(k=>ops.filter(o=>o.behavior.kind===k).length!==1)||
    ops.some(o=>!kinds.includes(o.behavior.kind)||Object.keys(o.behavior).length!==1||o.responseMapping||!(o.issueToken||o.accountReply&&["create","currentAccount"].includes(o.behavior.kind)))||
    ops.filter(o=>["create","login"].includes(o.behavior.kind)).some(o=>o.capability!=="public"||!o.password)||
    ops.some(o=>o.behavior.kind==="updateAccount"&&(entity.account.identityMode!=="generated"||!entity.account.capabilities.includes(o.capability)||o.method!=="PUT"))||
    ops.some(o=>o.behavior.kind==="currentAccount"&&!entity.account.capabilities.includes(o.capability)))
  throw Error("Invalid self-only account profile "+entity.name);
 return true;
}

// Validate the published request schema at generation time; only the DTO's
// own fields are writable, not every optional column in the account table.
export function accountSignUpShape(ir,op,api){
 const update=op.behavior.kind==="updateAccount";
 if(!update&&(op.behavior.kind!=="create"||!op.password))return null;
 const entity=ir.entities.find(e=>e.name===op.entity);
 if(!entity?.account)throw Error("Account signup requires account entity");
 function resolve(s){
  if(!s?.$ref)return s;
  const key=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(s.$ref)?.[1];
  if(!key||Object.keys(s).length!==1)throw Error("Invalid signup schema reference");
  const found=api.components?.schemas?.[key];
  if(!found||found.$ref)throw Error("Unresolved signup schema");
  return found;
 }
 const body=api.paths?.[op.path]?.[update?"put":"post"]?.requestBody;
 let schema=resolve(body?.content?.["application/json"]?.schema);
 if(op.requestEnvelope){
  if(Object.keys(schema?.properties??{}).join()!==op.requestEnvelope||
     !schema?.required?.includes(op.requestEnvelope))throw Error("Invalid signup envelope");
  schema=resolve(schema.properties[op.requestEnvelope]);
 }
 const fields=Object.keys(schema?.properties??{}).sort(),required=[...(schema?.required??[])].sort();
 if(body?.required!==true||schema?.type!=="object"||!fields.length||(!update&&(!fields.includes(op.password)||!required.includes(op.password)))||
    (update&&(required.length||entity.account.identityMode!=="generated"))||
    fields.some(k=>k!==op.password&&!entity.fields.some(f=>f.name===k&&!f.ownerManaged&&!f.reference&&(!update||f.type==="string"&&f.initial===undefined&&f.serverTimestamp===undefined)))||
    (entity.account.identityMode==="generated"&&fields.includes(entity.publicIdentity))||
    (entity.account.roles!==undefined&&fields.includes(entity.account.roles.field))||
    required.some(k=>!fields.includes(k))||(!update&&entity.fields.some(f=>f.required&&f.initial===undefined&&!(entity.account.identityMode==="generated"&&f.name===entity.publicIdentity)&&f.name!==entity.account.roles?.field&&!fields.includes(f.name))))
  throw Error("Invalid account signup DTO "+op.name);
 const emptyToNull=op.emptyToNull??[];
 if(!Array.isArray(emptyToNull)||emptyToNull.length>8||new Set(emptyToNull).size!==emptyToNull.length||emptyToNull.some(n=>!update||!fields.includes(n)||!entity.fields.some(f=>f.name===n&&f.type==="string"&&f.nullable&&!f.unique&&!f.reference&&!f.ownerManaged&&f.initial===undefined)))throw Error("Invalid account empty normalization "+op.name);
 return {fields,required,...(emptyToNull.length?{emptyToNull}:{})};
}

 // A generated identity is deliberately not published in the user DTO.
export function assertAccountResponse(ir,op,api){
 const entity=ir.entities.find(e=>e.name===op.entity);
 if(entity?.account?.identityMode!=="generated"||!["create","login","currentAccount","updateAccount"].includes(op.behavior.kind))return;
 const resolve=s=>s?.$ref?api.components?.schemas?.[s.$ref.split("/").at(-1)]:s;
 let shape=resolve(api.paths?.[op.path]?.[wireMethod(op).toLowerCase()]?.responses?.[op.behavior.kind==="create"?String(op.wire?.success??201):"200"]?.content?.["application/json"]?.schema);
 if(op.tokenResponse!==undefined){accountLoginWire(ir,op,api);return;}
 if(op.responseEnvelope)shape=resolve(shape?.properties?.[op.responseEnvelope]);
 if(op.accountReply!==undefined){
  const {fields,acknowledgment}=op.accountReply,ack=acknowledgment!==undefined;
  const profile=entity.fields.filter(f=>f.name!==entity.publicIdentity&&!f.ownerManaged).map(f=>f.name);
  const keys=ack?Object.keys(acknowledgment).sort():[...fields,...(op.issueToken?[op.issueToken]:[])].sort();
  if(!["create","currentAccount"].includes(op.behavior.kind)||ack===(fields!==undefined)||(ack&&(op.behavior.kind!=="create"||op.issueToken||!keys.length||keys.length>8||
     Object.values(acknowledgment).some(v=>!["string","number","boolean"].includes(typeof v))))||
     (!ack&&(!Array.isArray(fields)||new Set(fields).size!==fields.length||fields.some(f=>!profile.includes(f))||(!fields.length&&!op.issueToken)))||
     shape?.type!=="object"||Object.keys(shape.properties??{}).sort().join()!==keys.join()||[...(shape.required??[])].sort().join()!==keys.join())
   throw Error("Generated account reply must be a closed profile subset or a constant acknowledgment");
  return;
 }
 const keys=[...entity.fields.filter(f=>f.name!==entity.publicIdentity).map(f=>f.name),op.issueToken].sort();
 if(!op.issueToken||entity.fields.some(f=>f.name===op.issueToken)||shape?.type!=="object"||
   Object.keys(shape.properties??{}).sort().join()!==keys.join()||[...(shape.required??[])].sort().join()!==keys.join())
  throw Error("Generated account response must omit internal identity and include declared profile/token fields");
}

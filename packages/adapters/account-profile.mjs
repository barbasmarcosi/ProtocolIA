// A local account can expose just its three session endpoints. Do not invent
// a directory of private e-mail addresses or require a public CRUD surface.
export function selfOnlyAccount(ir,entity){
 if(!entity.account)return false;
 const ops=ir.operations.filter(o=>o.entity===entity.name&&o.behavior.kind!=="health");
 if(ops.some(o=>["get","listPage"].includes(o.behavior.kind)))return false;
 const kinds=["create","login","currentAccount"];
 if(ops.length!==3||kinds.some(k=>ops.filter(o=>o.behavior.kind===k).length!==1)||
    ops.some(o=>!kinds.includes(o.behavior.kind)||Object.keys(o.behavior).length!==1||o.responseMapping||!o.issueToken)||
    ops.filter(o=>o.behavior.kind!=="currentAccount").some(o=>o.capability!=="public"||!o.password)||
    !entity.account.capabilities.includes(ops.find(o=>o.behavior.kind==="currentAccount").capability))
  throw Error("Invalid self-only account profile "+entity.name);
 return true;
}

// Validate the published request schema at generation time; only the DTO's
// own fields are writable, not every optional column in the account table.
export function accountSignUpShape(ir,op,api){
 if(op.behavior.kind!=="create"||!op.password)return null;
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
 const body=api.paths?.[op.path]?.post?.requestBody;
 let schema=resolve(body?.content?.["application/json"]?.schema);
 if(op.requestEnvelope){
  if(Object.keys(schema?.properties??{}).join()!==op.requestEnvelope||
     !schema?.required?.includes(op.requestEnvelope))throw Error("Invalid signup envelope");
  schema=resolve(schema.properties[op.requestEnvelope]);
 }
 const fields=Object.keys(schema?.properties??{}).sort(),required=[...(schema?.required??[])].sort();
 if(body?.required!==true||schema?.type!=="object"||!fields.includes(op.password)||!required.includes(op.password)||
    fields.some(k=>k!==op.password&&!entity.fields.some(f=>f.name===k&&!f.ownerManaged&&!f.reference))||
    required.some(k=>!fields.includes(k))||entity.fields.some(f=>f.required&&f.initial===undefined&&!fields.includes(f.name)))
  throw Error("Invalid account signup DTO "+op.name);
 return {fields,required};
}

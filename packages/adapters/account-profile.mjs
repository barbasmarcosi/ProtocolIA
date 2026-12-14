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

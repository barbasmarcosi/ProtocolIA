// GEN-3: declared transport forms shared by both generators. A form changes
// only the successful wire of an ordinary operation; the behaviour, its
// guards, authorization and error responses are those of the canonical form.
//
// - page: page/size query parameters and a renamed page envelope over the
//   canonical {items,total,limit,offset} page (offset=(index-base)*size).
// - acknowledgment: a delete that answers 200 with a constant literal body.
// - replacement: a patchFields/patchTogether declared PUT because its body
//   requires every edited field.
// - a transition may be declared PUT or PATCH; it still takes no body.
// - body envelopes: a closed one-property {"<name>":{...}} wrapper around the
//   request payload of a create or edit, or the success payload of a create,
//   get, edit or transition (account operations keep their own profile).
// - pathIdentity: the one path parameter of a plain read, edit, transition or
//   delete, named otherwise than the public identity it is bound to.
// - parent (GEN-4): a path parameter naming the parent row; see parent-path.mjs.
// - method/success (F1): a create served by PUT and/or answering 200, or an
//   edit served by POST. op.method and op.statuses stay the canonical
//   behaviour (create: POST, 201; edit: PUT/PATCH) that every planner reads;
//   only the route and the success status on the wire change.
import {assertParentPaths} from "./parent-path.mjs";
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const PAGE_KINDS=new Set(["listPage","queryPage"]);
const REQUEST_ENVELOPE_KINDS=new Set(["create","patchFields","patchTogether","login","updateAccount","resourceChildCreate"]);
const RESPONSE_ENVELOPE_KINDS=new Set(["create","get","patchFields","patchTogether","transition","login","currentAccount","updateAccount","resourceChildCreate"]);
const PATH_IDENTITY_KINDS=new Set(["get","patchFields","patchTogether","transition","delete"]);
const envelopeName=v=>typeof v==="string"&&NAME.test(v)&&!["constructor","prototype","__proto__"].includes(v);

/** The body envelopes an operation declares, as the shared UI manifest carries them. */
export function bodyEnvelopes(op){
  return {...(op.requestEnvelope!==undefined?{requestEnvelope:op.requestEnvelope}:{}),...(op.responseEnvelope!==undefined?{responseEnvelope:op.responseEnvelope}:{})};
}

/** The declared name of the path parameter bound to the row identity, and that identity. */
export function pathIdentity(ir,op){
  const name=op.wire?.pathIdentity;if(name===undefined)return undefined;
  const e=(ir.entities??[]).find(x=>x.name===op.entity);
  return {parameter:name,key:e.publicIdentity};
}
export function assertTransportWire(ir){
  assertParentPaths(ir);
  for(const op of ir.operations??[]){
    const w=op.wire,kind=op.behavior?.kind;
    if(kind==="transition"&&!["POST","PUT","PATCH"].includes(op.method))throw Error("Transition method must be POST, PUT or PATCH "+op.name);
    if((op.requestEnvelope!==undefined&&(!REQUEST_ENVELOPE_KINDS.has(kind)||!envelopeName(op.requestEnvelope)))||
       (op.responseEnvelope!==undefined&&(!RESPONSE_ENVELOPE_KINDS.has(kind)||!envelopeName(op.responseEnvelope)))||
       ((op.requestEnvelope!==undefined||op.responseEnvelope!==undefined)&&(w?.page||w?.acknowledgment!==undefined)))
      throw Error("Unsupported body envelope "+op.name);
    if(!w)continue;
    if(typeof w!=="object"||Object.keys(w).some(k=>!["page","acknowledgment","replacement","pathIdentity","parent","method","success"].includes(k)))throw Error("Unsupported transport form "+op.name);
    if(w.page){
      const p=w.page,names=[p.index,p.size,p.items,p.number,p.sizeField,p.total,p.pages,p.first,p.last].filter(x=>x!==undefined);
      if(!PAGE_KINDS.has(kind)||op.method!=="GET"||op.responseMapping||typeof p.total!=="string"||names.some(n=>typeof n!=="string"||!NAME.test(n)||["constructor","prototype","__proto__"].includes(n))||
         p.index===p.size||new Set(names.slice(2)).size!==names.length-2||
         ![0,1].includes(p.base)||!Number.isInteger(p.indexMax)||p.indexMax<p.base||
         !Number.isInteger(p.sizeMin)||!Number.isInteger(p.sizeMax)||p.sizeMin<1||p.sizeMax>100||p.sizeMin>p.sizeMax||
         !Number.isInteger(p.sizeDefault)||p.sizeDefault<p.sizeMin||p.sizeDefault>p.sizeMax||
         (p.indexMax-p.base)*p.sizeMax>1000000)
        throw Error("Invalid page transport "+op.name);
    }
    if(w.acknowledgment!==undefined){
      const a=w.acknowledgment,keys=a&&typeof a==="object"?Object.keys(a):[];
      if(kind!=="delete"||op.method!=="DELETE"||!op.statuses?.includes(200)||op.statuses.includes(204)||keys.length<1||keys.length>8||
         keys.some(k=>!NAME.test(k)||!["string","number","boolean"].includes(typeof a[k])))
        throw Error("Invalid delete acknowledgment "+op.name);
    }
    if(w.method!==undefined&&!(kind==="create"&&op.method==="POST"&&w.method==="PUT"||
       ["patchFields","patchTogether"].includes(kind)&&["PUT","PATCH"].includes(op.method)&&w.method==="POST"&&!w.page))
      throw Error("Invalid declared method "+op.name);
    if(w.success!==undefined&&(w.success!==200||kind!=="create"||!op.statuses?.includes(201)||op.statuses.includes(200)))
      throw Error("Invalid declared success status "+op.name);
    if(w.replacement!==undefined&&(w.replacement!==true||!["patchFields","patchTogether"].includes(kind)||op.method!=="PUT"))
      throw Error("Invalid replacement "+op.name);
    if(w.pathIdentity!==undefined){
      const e=(ir.entities??[]).find(x=>x.name===op.entity),names=[...String(op.path).matchAll(/\{([^}]+)\}/g)].map(m=>m[1]).slice(w.parent?1:0);
      if(!envelopeName(w.pathIdentity)||!PATH_IDENTITY_KINDS.has(kind)||!e||e.account||e.resourceAlias||
         names.length!==1||names[0]!==w.pathIdentity||w.pathIdentity===e.publicIdentity||
         !["string","int32"].includes(e.fields?.find(f=>f.name===e.publicIdentity)?.type))
        throw Error("Invalid path identity binding "+op.name);
    }
  }
}
/** The method an operation must declare: its canonical one unless a declared form allows another. */
export function transportMethod(op,canonical){
  const kind=op.behavior?.kind;
  if(kind==="transition"&&["POST","PUT","PATCH"].includes(op.method))return op.method;
  if(op.wire?.replacement===true&&["patchFields","patchTogether"].includes(kind))return "PUT";
  return canonical;
}
/** The success status an operation must declare. */
export function transportStatus(op,canonical){
  return op.wire?.acknowledgment?200:canonical;
}
/** The verb an operation is served with (F1: a declared binding, else its canonical method). */
export function wireMethod(op){return op.wire?.method??op.method;}
/** What the runtime manifests carry of a declared binding. */
export function wireBinding(op){
  return {...(op.wire?.method?{wireMethod:op.wire.method}:{}),...(op.wire?.success?{createdStatus:op.wire.success}:{})};
}
/** The method fields of a UI manifest entry: the served verb, and the
 *  canonical one when they differ (the UI reads replace-vs-patch from it). */
export function uiMethod(op){
  return {method:wireMethod(op),...(op.wire?.method?{canonicalMethod:op.method}:{})};
}
/** Canonical page bounds of a page/size operation (limit=size, offset=(index-base)*size). */
export function pageBounds(op){
  const p=op.wire?.page;if(!p)return undefined;
  return {limitMin:p.sizeMin,limitMax:p.sizeMax,limitDefault:p.sizeDefault,offsetDefault:0,offsetMax:(p.indexMax-p.base)*p.sizeMax};
}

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
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const PAGE_KINDS=new Set(["listPage","queryPage"]);
const REQUEST_ENVELOPE_KINDS=new Set(["create","patchFields","patchTogether","login","updateAccount","resourceChildCreate"]);
const RESPONSE_ENVELOPE_KINDS=new Set(["create","get","patchFields","patchTogether","transition","login","currentAccount","updateAccount","resourceChildCreate"]);
const envelopeName=v=>typeof v==="string"&&NAME.test(v)&&!["constructor","prototype","__proto__"].includes(v);

/** The body envelopes an operation declares, as the shared UI manifest carries them. */
export function bodyEnvelopes(op){
  return {...(op.requestEnvelope!==undefined?{requestEnvelope:op.requestEnvelope}:{}),...(op.responseEnvelope!==undefined?{responseEnvelope:op.responseEnvelope}:{})};
}

export function assertTransportWire(ir){
  for(const op of ir.operations??[]){
    const w=op.wire,kind=op.behavior?.kind;
    if(kind==="transition"&&!["POST","PUT","PATCH"].includes(op.method))throw Error("Transition method must be POST, PUT or PATCH "+op.name);
    if((op.requestEnvelope!==undefined&&(!REQUEST_ENVELOPE_KINDS.has(kind)||!envelopeName(op.requestEnvelope)))||
       (op.responseEnvelope!==undefined&&(!RESPONSE_ENVELOPE_KINDS.has(kind)||!envelopeName(op.responseEnvelope)))||
       ((op.requestEnvelope!==undefined||op.responseEnvelope!==undefined)&&(w?.page||w?.acknowledgment!==undefined)))
      throw Error("Unsupported body envelope "+op.name);
    if(!w)continue;
    if(typeof w!=="object"||Object.keys(w).some(k=>!["page","acknowledgment","replacement"].includes(k)))throw Error("Unsupported transport form "+op.name);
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
    if(w.replacement!==undefined&&(w.replacement!==true||!["patchFields","patchTogether"].includes(kind)||op.method!=="PUT"))
      throw Error("Invalid replacement "+op.name);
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
/** Canonical page bounds of a page/size operation (limit=size, offset=(index-base)*size). */
export function pageBounds(op){
  const p=op.wire?.page;if(!p)return undefined;
  return {limitMin:p.sizeMin,limitMax:p.sizeMax,limitDefault:p.sizeDefault,offsetDefault:0,offsetMax:(p.indexMax-p.base)*p.sizeMax};
}

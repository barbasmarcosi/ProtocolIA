// F3: controlled extensibility. A contract declares a pure typed calculation
// (@behavior("compute") @extension(name, major.minor)); the owner provides a
// trusted implementation per target, outside the generated tree, in the
// contract project's extensions/ folder:
//   extensions/protocolia-extensions.json
//     {"version":1,"extensions":[{"name":"...","version":"1.0","signature":"<sha256>"}]}
//   extensions/nestjs/<name>.mjs              exports name, version, compute(input)
//   extensions/modular-spring/<Pascal>.java   package protocolia.extensions; public final class
//     with public static final String NAME, VERSION and
//     public static java.util.Map<String,Object> compute(java.util.Map<String,Object> input)
// The signature is the SHA-256 of the canonical declaration (name, version,
// input and output), so any change to the declared shape needs the owner to
// review the implementation and register the new signature. Nothing is
// discovered or run automatically: the build refuses a declared extension
// without a registered, compatible implementation for its target, and an
// implementation registered for nothing.
import {createHash} from "node:crypto";
import {existsSync,lstatSync,readFileSync} from "node:fs";
import {join} from "node:path";

export const EXTENSION_TARGETS=Object.freeze(["nestjs","modular-spring"]);
const canonical=v=>Array.isArray(v)?"["+v.map(canonical).join(",")+"]":v&&typeof v==="object"?
  "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}":JSON.stringify(v);
export function extensionSignature(ext){
  const {name,version,input,output}=ext;
  return createHash("sha256").update(canonical({name,version,input,output})).digest("hex");
}
export const pascal=name=>name.split("-").map(w=>w[0].toUpperCase()+w.slice(1)).join("");
export function implementationPath(name,target){
  if(target==="nestjs")return "nestjs/"+name+".mjs";
  if(target==="modular-spring")return "modular-spring/"+pascal(name)+".java";
  throw Error("Unknown extension target "+target);
}
export function computeOperations(ir){
  return (ir.operations??[]).filter(o=>o.behavior?.kind==="compute");
}
const FIELD=/^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
// Re-checks the declaration so a tampered IR cannot reach a generator.
export function assertComputeOperation(op){
  const x=op.behavior?.extension,where="Unsupported extension "+op.name+": ";
  const fields=(list,answer)=>Array.isArray(list)&&list.length>=1&&list.length<=8&&new Set(list.map(f=>f?.name)).size===list.length&&list.every(f=>
    f&&FIELD.test(f.name)&&["string","int32","boolean"].includes(f.type)&&typeof f.required==="boolean"&&(!answer||f.required)&&
    (f.type!=="string"||(f.choices?Array.isArray(f.choices)&&f.choices.length>0&&f.choices.every(c=>typeof c==="string"):Number.isInteger(f.maxLength)&&f.maxLength>=0&&f.maxLength<=4000))&&
    (f.type!=="int32"||(Number.isInteger(f.min)&&Number.isInteger(f.max)&&f.min<=f.max&&f.min>=-2147483648&&f.max<=2147483647))&&
    (f.pattern===undefined||typeof f.pattern==="string")&&
    Object.keys(f).every(k=>["name","type","required","min","max","minLength","maxLength","pattern","choices"].includes(k)));
  if(!x||typeof x.name!=="string"||!/^[a-z][a-z0-9-]{1,47}$/.test(x.name)||/--|-$/.test(x.name)||typeof x.version!=="string"||!/^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.test(x.version)||
     !fields(x.input,false)||!fields(x.output,true)||op.method!=="POST"||String(op.path).includes("{")||op.capability==="public"||
     Object.keys(x).some(k=>!["name","version","input","output"].includes(k)))
    throw Error(where+"declaration outside the supported shape");
  return x;
}
function regularFile(path){
  const info=lstatSync(path,{throwIfNoEntry:false});
  return !!info&&info.isFile()&&!info.isSymbolicLink();
}
// The owner's registry, checked against the declarations for one target.
export function resolveExtensions(project,ir,target){
  const ops=computeOperations(ir);
  const folder=join(project,"extensions"),registryPath=join(folder,"protocolia-extensions.json");
  if(!ops.length){
    if(existsSync(registryPath))throw Error("Extension registry without any declared extension: "+registryPath);
    return [];
  }
  if(!regularFile(registryPath))throw Error("Missing extension registry "+registryPath+" for "+ops.map(o=>o.behavior.extension.name).join(", "));
  let registry;
  try{registry=JSON.parse(readFileSync(registryPath,"utf8"));}catch{throw Error("Unreadable extension registry "+registryPath);}
  if(!registry||registry.version!==1||!Array.isArray(registry.extensions)||Object.keys(registry).some(k=>!["version","extensions"].includes(k)))
    throw Error("Invalid extension registry "+registryPath);
  const declared=new Map();
  for(const op of ops){
    const x=assertComputeOperation(op);
    if(declared.has(x.name))throw Error("Extension "+x.name+" declared twice");
    declared.set(x.name,x);
  }
  const registered=new Map();
  for(const r of registry.extensions){
    if(!r||typeof r.name!=="string"||typeof r.version!=="string"||typeof r.signature!=="string"||!/^[0-9a-f]{64}$/.test(r.signature)||
       Object.keys(r).some(k=>!["name","version","signature"].includes(k))||registered.has(r.name))throw Error("Invalid extension registry entry");
    if(!declared.has(r.name))throw Error("Extension "+r.name+" is registered but no operation declares it");
    registered.set(r.name,r);
  }
  return [...declared.values()].map(x=>{
    const r=registered.get(x.name);
    if(!r)throw Error("Extension "+x.name+" "+x.version+" has no registered implementation");
    if(r.version!==x.version)throw Error("Extension "+x.name+" is registered at "+r.version+" but declared at "+x.version);
    const signature=extensionSignature(x);
    if(r.signature!==signature)throw Error("Extension "+x.name+" "+x.version+" is registered for another declaration (signature "+signature+")");
    const file=implementationPath(x.name,target);
    if(!regularFile(join(folder,file)))throw Error("Extension "+x.name+" has no "+target+" implementation at extensions/"+file);
    const text=readFileSync(join(folder,file),"utf8");
    if(target==="modular-spring"&&!/^\s*package\s+protocolia\.extensions\s*;/m.test(text))throw Error("Extension "+x.name+" must be in package protocolia.extensions");
    return {name:x.name,version:x.version,signature,file};
  });
}

// Closed, explicitly declared read response shape; never derives authority from wire names.
const safe=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
const fail=reason=>{throw Error("Unsupported read response mapping: "+reason);};
const own=(o,k)=>Object.hasOwn(o??{},k);
function resolve(api,s){
 if(!s?.$ref)return s;
 const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(s.$ref);
 if(!m||Object.keys(s).length!==1||!own(api.components?.schemas,m[1]))fail("schema reference");
 const v=api.components.schemas[m[1]];
 if(v?.$ref)fail("nested schema reference");
 return v;
}
function shape(api,s,keys){
 const v=resolve(api,s);
 const allowed=new Set(["type","required","properties","description","title","additionalProperties"]);
 if(v?.type!=="object"||Object.keys(v).some(k=>!allowed.has(k))||(v.additionalProperties!==undefined&&v.additionalProperties!==false)||
    !Array.isArray(v.required)||JSON.stringify([...v.required].sort())!==JSON.stringify([...keys].sort())||
    JSON.stringify(Object.keys(v.properties??{}).sort())!==JSON.stringify([...keys].sort()))fail("object shape");
 return v.properties;
}
function scalar(api,s,type){
 const v=resolve(api,s);
 const allowed=new Set(["type","format","description","title","examples","example"]);
 if(v?.type!==type||Object.keys(v).some(k=>!allowed.has(k))||
    (v.format!==undefined&&(type!=="integer"||v.format!=="int32")))fail("scalar shape");
}
export function assertReadResponseMappings(ir,api){
 for(const op of ir.operations){
  if(op.responseMapping===undefined)continue;
  const m=op.responseMapping,e=ir.entities.find(x=>x.name===op.entity),page=op.behavior?.kind==="listPage";
  if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).some(k=>!["envelope","fields","count"].includes(k))||
     op.method!=="GET"||!["get","listPage"].includes(op.behavior?.kind)||op.request!==undefined||
     !op.statuses?.includes(200)||!safe(m.envelope)||!Array.isArray(m.fields)||m.fields.length<1||m.fields.length>32||
     new Set(m.fields).size!==m.fields.length||(page?(!safe(m.count)||m.count===m.envelope):m.count!==undefined)||
     !e||Object.keys(e).some(k=>!["name","publicIdentity","fields"].includes(k))||
     ir.operations.some(x=>!["get","listPage","create","delete","health"].includes(x.behavior?.kind)||
       Object.keys(x.behavior).some(k=>k!=="kind")||/\.(tenant|checked)$/.test(x.capability??""))||
     e.fields.some(f=>!["string","int32"].includes(f.type)||!f.required||f.nullable||f.ownerManaged||f.readCapability||f.reference||
       Object.keys(f).some(k=>!["name","type","required","nullable","unique","min","max","minLength","maxLength","pattern","uiLabel","uiHelp","uiPlaceholder","uiSection"].includes(k)))||
     ir.entities.some(x=>x.fields.some(f=>f.reference?.target===e.name)))fail("operation or entity profile");
  for(const n of m.fields)if(!safe(n)||!e.fields.some(f=>f.name===n))fail("unbound field");
  const ep=api?.paths?.[op.path]?.get, result=ep?.responses?.["200"]?.content?.["application/json"]?.schema;
  if(!result||ep.requestBody)fail("missing GET response");
  const params=ep.parameters??[];
  if(page?(params.length!==2||params.some(p=>p.in!=="query"||!["limit","offset"].includes(p.name))||new Set(params.map(p=>p.name)).size!==2):
      (params.length!==1||params[0].in!=="path"||params[0].name!==e.publicIdentity||params[0].required!==true))fail("parameters");
  const envelope=shape(api,result,page?[m.envelope,m.count]:[m.envelope]);
  let record=envelope[m.envelope];
  if(page){
   scalar(api,envelope[m.count],"integer");
   const arr=resolve(api,record);
   if(arr?.type!=="array"||Object.keys(arr).some(k=>!["type","items","description","title"].includes(k)))fail("array shape");
   record=arr.items;
  }
  const fields=shape(api,record,m.fields);
  for(const n of m.fields)scalar(api,fields[n],e.fields.find(f=>f.name===n).type==="int32"?"integer":"string");
 }
}

// Served HTTP verb (same as transport-wire.mjs wireMethod); inlined because this module is sealed into the Passport runtime without imports.
const wireMethod=op=>op.wire?.method??op.method;
/** Canonical create integer refinements, cross-checked against the OpenAPI body.
 * Keep persistence constraints independent: stock can reach zero after creation.
 * Deliberately limited to direct integer properties of ordinary create requests;
 * specialized and nested request semantics retain their existing checked plans.
 */
const int=n=>Number.isInteger(n)&&n>=-2147483648&&n<=2147483647;
const order=(a,b)=>a.field.localeCompare(b.field,"en");
export function validateCreateIntegerBounds(op,entity){
 const bounds=op.createIntegerBounds;
 if(bounds===undefined)return [];
 const fail=()=>{throw Error("Invalid create integer bounds: "+op.name);};
 if(op.behavior?.kind!=="create"||op.method!=="POST"||typeof op.request!=="string"||
    !Array.isArray(bounds)||!bounds.length||bounds.length>entity.fields.length)fail();
 const seen=new Set();
 for(const b of bounds){
  if(!b||Object.keys(b).sort().join(",")!=="field,max,min"||typeof b.field!=="string"||seen.has(b.field))fail();
  seen.add(b.field);
  const f=entity.fields.find(x=>x.name===b.field);
  if(!f||f.type!=="int32"||f.nullable||!int(b.min)||!int(b.max)||b.min>b.max)fail();
  const min=f.min??-2147483648,max=f.max??2147483647;
  if(b.min<min||b.max>max||(b.min===min&&b.max===max))fail();
 }
 if(bounds.some((b,i)=>i>0&&order(bounds[i-1],b)>=0))fail();
 return bounds;
}
export function createIntegerBounds(spec,op,entity){
 const declared=validateCreateIntegerBounds(op,entity);
 if(op.behavior.kind!=="create")return [];
 const deref=value=>{
  if(!value?.$ref)return value;
  if(!value.$ref.startsWith("#/"))return undefined;
  return value.$ref.slice(2).split("/").reduce((o,k)=>o?.[k.replace(/~1/g,"/").replace(/~0/g,"~")],spec);
 };
 const endpoint=spec.paths?.[op.path]?.[wireMethod(op).toLowerCase()];
 const body=deref(endpoint?.requestBody);
 const schema=deref(body?.content?.["application/json"]?.schema);
 const bounds=[];
 for(const f of entity.fields){
  if(f.type!=="int32"||f.nullable)continue;
  const property=deref(schema?.properties?.[f.name]);
  if(property?.type!=="integer")continue;
  const min=f.min??-2147483648,max=f.max??2147483647;
  const inputMin=property.minimum??min,inputMax=property.maximum??max;
  if(!Number.isInteger(inputMin)||!Number.isInteger(inputMax)||inputMin>inputMax)
   throw Error("Invalid create integer bounds: "+op.name+"."+f.name);
  const lower=Math.max(min,inputMin),upper=Math.min(max,inputMax);
  if(lower>upper)throw Error("Disjoint create integer bounds: "+op.name+"."+f.name);
  if(lower!==min||upper!==max)bounds.push({field:f.name,min:lower,max:upper});
 }
 bounds.sort(order);
 if(JSON.stringify(bounds.map(b=>[b.field,b.min,b.max]))!==JSON.stringify(declared.map(b=>[b.field,b.min,b.max])))
  throw Error("OpenAPI create integer bounds mismatch: "+op.name);
 return declared;
}

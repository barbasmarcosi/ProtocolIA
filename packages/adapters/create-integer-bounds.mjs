/** Additional direct integer bounds declared by a create operation's JSON body.
 * Keep persistence constraints independent: stock can reach zero after creation.
 * Deliberately limited to direct integer properties of ordinary create requests;
 * specialized and nested request semantics retain their existing checked plans.
 */
export function createIntegerBounds(spec,op,entity){
 if(op.behavior.kind!=="create")return [];
 const deref=value=>{
  if(!value?.$ref)return value;
  if(!value.$ref.startsWith("#/"))return undefined;
  return value.$ref.slice(2).split("/").reduce((o,k)=>o?.[k.replace(/~1/g,"/").replace(/~0/g,"~")],spec);
 };
 const endpoint=spec.paths?.[op.path]?.[op.method.toLowerCase()];
 const body=deref(endpoint?.requestBody);
 const schema=deref(body?.content?.["application/json"]?.schema);
 const bounds=[];
 for(const f of entity.fields){
  if(f.type!=="int32")continue;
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
 return bounds;
}

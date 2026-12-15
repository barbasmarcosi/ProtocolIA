/** Typed scalar values accepted by contextual commands (create inputs, edit fields).
 * One reviewed grammar: bounded string (optionally with a portable pattern),
 * bounded int32, or a declared enum. Validation is lowered to SQL on the JSON
 * input so the database function stays the single authority.
 */
import {supportsDomainPattern} from "./domain-pattern.mjs";
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const INT_MIN=-2147483648,INT_MAX=2147483647;
// A field's value descriptor, or null when the field is not a plain required scalar.
// `textMaximum` bounds stored text; contextual records keep 500, and an administered
// catalog may pass a larger reviewed bound for reference descriptions.
export function contextualValue(f,textMaximum=500){
 if(!f||f.reference||f.unique||f.nullable||!f.required||f.ownerManaged||f.readCapability)return null;
 if(f.type==="string"&&f.choices?.length){
  if(f.pattern!==undefined||f.choices.some(c=>typeof c.value!=="string"))return null;
  return {name:f.name,type:"enum",values:f.choices.map(c=>c.value)};
 }
 if(f.type==="string"&&Number.isInteger(f.minLength)&&Number.isInteger(f.maxLength)&&f.minLength>=0&&f.maxLength>=f.minLength&&f.maxLength<=textMaximum){
  if(f.pattern===undefined)return {name:f.name,type:"string",min:f.minLength,max:f.maxLength};
  return supportsDomainPattern(f)?{name:f.name,type:"string",min:f.minLength,max:f.maxLength,pattern:f.pattern}:null;
 }
 if(f.type==="int32"&&Number.isInteger(f.min)&&Number.isInteger(f.max)&&f.min<=f.max&&f.min>=INT_MIN&&f.max<=INT_MAX)
  return {name:f.name,type:"int32",min:f.min,max:f.max};
 return null;
}
// JSON type of the value at `path` (a jsonb expression).
export function contextualValueTyped(v,path){
 return v.type==="int32"
  ?"(jsonb_typeof("+path+")='number' AND ("+path+")::text ~ '^-?[0-9]{1,10}$')"
  :"jsonb_typeof("+path+")='string'";
}
// Bounds, enum membership and pattern, evaluated only after contextualValueTyped.
export function contextualValueBounded(v,path){
 if(v.type==="int32")return "(("+path+")::text)::numeric BETWEEN "+v.min+" AND "+v.max;
 if(v.type==="enum")return "("+path+"#>>'{}') IN ("+v.values.map(lit).join(",")+")";
 const length="char_length("+path+"#>>'{}') BETWEEN "+v.min+" AND "+v.max;
 // The portable grammar excludes backslashes and control characters; apostrophes are escaped.
 return v.pattern===undefined?length:"("+length+" AND ("+path+"#>>'{}') COLLATE \"C\" ~ "+lit(v.pattern)+")";
}
// SQL expression storing the validated value `object`->name.
export function contextualValueStored(v,object){
 const text=object+"->>"+lit(v.name);
 return v.type==="int32"?"("+text+")::integer":text;
}
// The column as jsonb, comparable with the JSON input.
export function contextualValueCurrent(v,column){
 return v.type==="int32"?"to_jsonb("+column+")":"to_jsonb("+column+"::text)";
}
// Exact OpenAPI property for the value; returns false when it does not match.
export function contextualValueSchemaMatches(v,s){
 const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
 if(v.type==="int32")return s?.type==="integer"&&s.minimum===v.min&&s.maximum===v.max&&s.enum===undefined&&s.pattern===undefined;
 if(v.type==="enum")return s?.type==="string"&&same(s.enum,v.values)&&s.pattern===undefined;
 return s?.type==="string"&&s.minLength===v.min&&s.maxLength===v.max&&s.enum===undefined&&s.pattern===v.pattern;
}

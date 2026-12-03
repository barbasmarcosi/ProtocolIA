import { readFileSync } from 'node:fs';
// Reviewed static template only; this prototype does not accept arbitrary SQL or expressions.
const template=readFileSync(new URL('./priced-document.sql.in',import.meta.url),'utf8');
export const keys=Object.freeze(["schema","catalogTable","documentTable","lineTable","idField","scopeField","unitsField","priceField","tenderField","totalField","changeField","parentField","referenceField","subtotalField","functionName"]);
const tableKeys=['catalogTable','documentTable','lineTable'];
const fieldKeys=['idField','scopeField','unitsField','priceField','tenderField','totalField','changeField','parentField','referenceField','subtotalField'];
export function emitPricedDocument(binding){
  if(!binding||Object.getPrototypeOf(binding)!==Object.prototype||
     Object.keys(binding).length!==keys.length||
     keys.some(k=>!Object.hasOwn(binding,k)||typeof binding[k]!=='string'||!/^[a-z][a-z0-9_]{0,47}$/.test(binding[k])))throw Error('Invalid priced-document binding');
  // Distinct identifiers avoid ambiguous columns, object collisions and schema shadowing.
  if(new Set(tableKeys.map(k=>binding[k])).size!==tableKeys.length||
     new Set(fieldKeys.map(k=>binding[k])).size!==fieldKeys.length||
     binding.schema==='public'||binding.schema==='information_schema'||binding.schema.startsWith('pg_')||
     [...tableKeys,'functionName'].some(k=>binding[k]===binding.schema))throw Error('Conflicting priced-document binding');
  const seen=new Set();
  const output=template.replace(/\{\{([A-Za-z]+)\}\}/g,(_,key)=>{
    if(!keys.includes(key))throw Error('Unknown template token');
    seen.add(key);return '"'+binding[key]+'"';
  });
  if(seen.size!==keys.length||output.includes('{{'))throw Error('Incomplete template binding');
  return output;
}

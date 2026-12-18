// GEN-3: request/response conformance against the OpenAPI 3.1 document that
// TypeSpec emitted for a generated app. JSON Schema 2020-12 via the Ajv that
// the pinned TypeSpec compiler already depends on (no new dependency).
// Successful (2xx) bodies are checked closed-world: a property the contract
// does not declare is a nonconformance, so no internal field can leak.
import {createRequire} from 'node:module';
const typespec=createRequire(createRequire(import.meta.url).resolve('@typespec/compiler/package.json'));
const Ajv2020=typespec('ajv/dist/2020').default;

const clone=value=>JSON.parse(JSON.stringify(value));
function rewrite(schema,closed){
  if(Array.isArray(schema))return schema.map(x=>rewrite(x,closed));
  if(!schema||typeof schema!=='object')return schema;
  const out={};
  for(const [k,v] of Object.entries(schema))out[k]=k==='$ref'&&typeof v==='string'&&v.startsWith('#/')?'spec'+v:rewrite(v,closed);
  if(closed&&out.properties&&out.additionalProperties===undefined&&out.type==='object')out.additionalProperties=false;
  return out;
}
export function openApiConformance(spec){
  if(!/^3\.1\./.test(String(spec?.openapi)))throw Error('OpenAPI 3.1 required');
  const make=closed=>{
    const ajv=new Ajv2020({strict:false,allErrors:true});
    ajv.addFormat('int32',{type:'number',validate:x=>Number.isInteger(x)&&x>=-(2**31)&&x<2**31});
    ajv.addFormat('int64',{type:'number',validate:x=>Number.isInteger(x)});
    ajv.addFormat('date-time',{type:'string',validate:x=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(x)});
    ajv.addFormat('date',{type:'string',validate:x=>/^\d{4}-\d{2}-\d{2}$/.test(x)});
    ajv.addFormat('decimal',{type:'string',validate:()=>true});
    ajv.addSchema({$id:'spec',components:rewrite(clone(spec.components??{}),closed)});
    return ajv;
  };
  const open=make(false),closed=make(true);
  const endpoint=(method,template)=>{
    const e=spec.paths?.[template]?.[method.toLowerCase()];
    if(!e)throw Error('OpenAPI has no '+method+' '+template);
    return e;
  };
  const check=(ajv,schema,value,where,isClosed)=>{
    const validate=ajv.compile({$id:'check-'+Math.random().toString(36).slice(2),...rewrite(clone(schema),isClosed)});
    if(!validate(value))throw Error('OpenAPI nonconformance at '+where+': '+ajv.errorsText(validate.errors)+' in '+JSON.stringify(value).slice(0,300));
  };
  return {
    /** query: object of raw strings; body: parsed JSON or undefined. */
    request(method,template,{query={},body}={}){
      const e=endpoint(method,template);
      const params=(e.parameters??[]).filter(p=>p.in==='query');
      for(const [name,raw] of Object.entries(query)){
        const p=params.find(x=>x.name===name);
        if(!p)throw Error('Undeclared query parameter '+name+' for '+method+' '+template);
        // Query text becomes the declared scalar; a form array (explode false) is comma-separated.
        const ref=x=>x?.$ref?x.$ref.split('/').slice(1).reduce((o,k)=>o?.[k],spec):x;
        const scalar=(schema,text)=>['integer','number'].includes(ref(schema)?.type)&&/^-?[0-9]+(\.[0-9]+)?$/.test(text)?Number(text):
          ref(schema)?.type==='boolean'&&(text==='true'||text==='false')?text==='true':text;
        const value=p.schema?.type==='array'&&p.explode===false?String(raw).split(',').map(x=>scalar(p.schema.items,x)):scalar(p.schema,raw);
        check(open,p.schema,value,'query '+name,false);
      }
      for(const p of params)if(p.required&&!(p.name in query))throw Error('Missing required query '+p.name);
      const schema=e.requestBody?.content?.['application/json']?.schema;
      if(body===undefined){if(e.requestBody?.required)throw Error('Missing request body');}
      else{if(!schema)throw Error('Undeclared request body for '+method+' '+template);check(open,schema,body,'request body',false);}
    },
    /** Returns the status's declared response for chaining. */
    response(method,template,status,text){
      const e=endpoint(method,template);
      const declared=e.responses?.[String(status)];
      if(!declared)throw Error('Undeclared status '+status+' for '+method+' '+template);
      const schema=declared.content?.['application/json']?.schema;
      if(!schema){if(text!=='')throw Error('Body on bodiless '+status+' '+method+' '+template);return;}
      const ok=status>=200&&status<300;
      check(ok?closed:open,schema,JSON.parse(text),status+' '+method+' '+template,ok);
    }
  };
}

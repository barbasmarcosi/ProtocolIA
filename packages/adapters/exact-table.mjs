// Generic bounded exact-integer projection. Pure, read-only SQL; no business-specific formulas.
// Closed expression grammar. Numeric operations use PostgreSQL numeric, not JS Number.
// Identifier validation, structural bounds and nonzero denominators are checked before SQL.
const LIMIT=10n**30n, MAX_ROWS=256, MAX_NODES=512, MAX_DEPTH=32;
const identifier=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(x)&&!/[^a-z0-9_]/.test(x)&&!['i','args','rows','__proto__','constructor','prototype'].includes(x);
function object(x,keys){
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.getPrototypeOf(x)!==Object.prototype||
    Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error('Invalid shape');
}
function integer(s){
 if(typeof s!=='string'||s.length>32||!/^(0|-?[1-9][0-9]*)$/.test(s))throw Error('Noncanonical integer');
 const n=BigInt(s);if(n.toString()!==s||n>LIMIT||n< -LIMIT)throw Error('Integer bound');return n;
}
const lit=n=>'('+n.toString()+'::numeric)';
const min=(...x)=>x.reduce((a,b)=>a<b?a:b);
const max=(...x)=>x.reduce((a,b)=>a>b?a:b);
const quoted=s=>'"'+s+'"';
export function compileExactTable(spec){
 object(spec,['version','parameters','count','guards','columns']);
 const derived=spec.version==='exact-table/v2';
 if(!derived&&spec.version!=='exact-table/v1')throw Error('Unknown version');
 if(!Array.isArray(spec.parameters)||spec.parameters.length<1||spec.parameters.length>16||
    !Array.isArray(spec.columns)||spec.columns.length<1||spec.columns.length>16)throw Error('Bounds');
 const params=new Map(),columns=new Map();
 for(const p of spec.parameters){
  object(p,['name','min','max']);
  if(!identifier(p.name)||params.has(p.name))throw Error('Invalid parameter');
  const lo=integer(p.min),hi=integer(p.max);
  if(lo>hi)throw Error('Inverted bound');
  params.set(p.name,{lo,hi,sql:'args.'+quoted(p.name)});
 }
 if(!Array.isArray(spec.guards)||spec.guards.length>8)throw Error('Guard bounds');
 if(!params.has(spec.count))throw Error('Unknown count');
 const count=params.get(spec.count);
 if(count.lo<1n||count.hi>BigInt(MAX_ROWS))throw Error('Unbounded rows');
 let nodes=0;
 function node(x,depth=0,allowIndex=true){
  if(depth>MAX_DEPTH||++nodes>MAX_NODES)throw Error('Expression complexity');
  if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid expression');
  let lo,hi,sql;
  if(x.op==='literal'){
   object(x,['op','value']);lo=hi=integer(x.value);sql=lit(lo);
  }else if(x.op==='param'){
   object(x,['op','name']);if(!params.has(x.name))throw Error('Unknown parameter');
   ({lo,hi,sql}=params.get(x.name));
  }else if(x.op==='index'){
   object(x,['op']);if(!allowIndex)throw Error('Index in argument guard');lo=0n;hi=count.hi-1n;sql='rows.i::numeric';
  }else if(derived&&['column','prior_sum'].includes(x.op)){
   object(x,['op','name']);
   if(!allowIndex||!columns.has(x.name))throw Error('Unknown or forward derived column');
   const c=columns.get(x.name),ref='rows.'+quoted(x.name);
   if(x.op==='column'){lo=c.lo;hi=c.hi;sql=ref;}
   else {lo=min(0n,c.lo*(count.hi-1n));hi=max(0n,c.hi*(count.hi-1n));sql='COALESCE(sum('+ref+') OVER (ORDER BY rows.i ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)';}
  }else{
   object(x,['op','a','b']);
   const a=node(x.a,depth+1,allowIndex),b=node(x.b,depth+1,allowIndex),A='('+a.sql+')',B='('+b.sql+')';
   switch(x.op){
   case 'add':lo=a.lo+b.lo;hi=a.hi+b.hi;sql=A+'+'+B;break;
   case 'sub':lo=a.lo-b.hi;hi=a.hi-b.lo;sql=A+'-'+B;break;
   case 'mul':{const v=[a.lo*b.lo,a.lo*b.hi,a.hi*b.lo,a.hi*b.hi];lo=min(...v);hi=max(...v);sql=A+'*'+B;break;}
   case 'min':lo=min(a.lo,b.lo);hi=min(a.hi,b.hi);sql='least('+A+','+B+')';break;
   case 'max':lo=max(a.lo,b.lo);hi=max(a.hi,b.hi);sql='greatest('+A+','+B+')';break;
   case 'div':case 'rem':case 'half_up':{
    if(b.lo<=0n)throw Error('Unproven positive denominator');
    // div truncates toward zero. half_up uses magnitude, then sign, so
    // negative ties round away from zero. No approximate numeric division.
    const m=max(-a.lo,a.hi,0n);
    if(x.op==='div'){lo=-(m/b.lo);hi=m/b.lo;sql='div('+A+','+B+')';}
    else if(x.op==='rem'){const v=min(m,b.hi-1n);lo=-v;hi=v;sql='mod('+A+','+B+')';}
    else{const v=(2n*m+b.lo)/(2n*b.lo);lo=-v;hi=v;
     if(2n*m+b.hi>LIMIT||2n*b.hi>LIMIT)throw Error('Rounding intermediate bound');
     sql='(sign('+A+')*div(2*abs('+A+')+'+B+',2*'+B+'))';}
    // Tighten nonnegative operands to avoid unnecessary pessimism.
    if(a.lo>=0n)lo=0n;
    break;
   }
   default:throw Error('Unknown operation');
   }
  }
  if(lo< -LIMIT||hi>LIMIT)throw Error('Intermediate bound');
  if(sql.length>100000)throw Error('Expanded expression bound');
  return {lo,hi,sql};
 }
 const guards=spec.guards.map(g=>{
  object(g,['op','a','b']);
  if(!['eq','lte','gte'].includes(g.op))throw Error('Unknown guard');
  const a=node(g.a,0,false),b=node(g.b,0,false);
  const operator={eq:'=',lte:'<=',gte:'>='}[g.op];
  return '('+a.sql+') '+operator+' ('+b.sql+')';
 });
 for(const c of spec.columns){
  object(c,['name','min','max','expression']);
  if(!identifier(c.name)||columns.has(c.name))throw Error('Invalid column');
  const lo=integer(c.min),hi=integer(c.max);
  if(lo>hi)throw Error('Inverted output bound');
  columns.set(c.name,{...node(c.expression),min:lo,max:hi});
 }
 const names=[...params.keys()];
 const head='WITH args AS (SELECT '+names.map((n,i)=>'$'+(i+1)+'::numeric AS '+quoted(n)).join(', ')+
 '), rows AS (SELECT generate_series(0,('+count.sql+')::integer-1) AS i FROM args'+(guards.length?' WHERE '+guards.join(' AND '):'')+
 ')';
 const computed=derived?[...columns].map(([name,x],i)=>', derived_'+i+' AS (SELECT rows.*, ('+x.sql+') AS '+quoted(name)+' FROM args CROSS JOIN '+(i?'derived_'+(i-1):'rows')+' AS rows)').join(''):
 ', computed AS (SELECT rows.i AS i, '+[...columns].map(([name,x])=>'('+x.sql+') AS '+quoted(name)).join(', ')+' FROM args CROSS JOIN rows)';
 const sql=head+computed+' SELECT '+
 [...columns].map(([name,x])=>'CASE WHEN '+quoted(name)+' BETWEEN '+lit(x.min)+' AND '+lit(x.max)+' THEN '+quoted(name)+'::text ELSE NULL END AS '+quoted(name)).join(', ')+
 ' FROM '+(derived?'derived_'+(columns.size-1):'computed')+' ORDER BY i';
 if(sql.length>32000)throw Error('Expanded plan bound');
 const parameters=Object.freeze(names.map(name=>Object.freeze({name,min:params.get(name).lo.toString(),max:params.get(name).hi.toString()})));
 const output=Object.freeze([...columns].map(([name,c])=>Object.freeze({name,min:c.min.toString(),max:c.max.toString()})));
 // Copy scalar bounds into closure; caller mutation of source cannot change plan.
 // Empty result or a null column is a checked input/output-domain rejection;
 // consumers MUST validate all rows before returning any result.
 return Object.freeze({sql,sqlSpring:sql.replace(/\$([1-9][0-9]*)/g,(_,i)=>':p'+i),parameterNames:Object.freeze(names),parameters,columns:output,count:spec.count,bind(values){
  object(values,names);
  return names.map(n=>{const v=integer(values[n]),p=params.get(n);if(v<p.lo||v>p.hi)throw Error('Input bound '+n);return v.toString();});
 }});
}

export const INTEGER_WIRE_PATTERN='^(0|-?[1-9][0-9]*)$';
export const INTEGER_WIRE_MAX=32;

// Independently check canonical IR and actual OpenAPI. No trust in SQL strings
// supplied by contracts or IR; the only SQL authority is the closed planner.
function deref(api,x){
 if(!x?.$ref)return x;
 if(typeof x.$ref!=='string'||!/^#\/components\/schemas\/[A-Za-z0-9_.-]+$/.test(x.$ref))throw Error('Unsafe schema reference');
 const name=x.$ref.split('/').at(-1);
 const y=api?.components?.schemas?.[name];
 if(!y||y.$ref)throw Error('Unresolved schema reference');return y;
}
function shape(api,x,keys){
 const y=deref(api,x);
 if(y?.type!=='object'||!y.properties||!Array.isArray(y.required)||y.required.length!==keys.length||
    Object.keys(y.properties).length!==keys.length||keys.some(k=>!Object.hasOwn(y.properties,k)||!y.required.includes(k))||
    y.additionalProperties===true)throw Error('Exact table object wire');
 return y.properties;
}
function scalar(api,x){
 const y=deref(api,x);
 if(y?.type!=='string'||y.pattern!==INTEGER_WIRE_PATTERN||y.minLength!==1||y.maxLength!==INTEGER_WIRE_MAX||
    y.nullable||y.anyOf||y.oneOf||y.allOf||y.enum||y.default!==undefined)throw Error('Exact table integer wire');
}
export function compileExactTableOperations(ir,api){
 if(ir?.irVersion!=='vnext-a0.1'||!Array.isArray(ir.operations)||!Array.isArray(ir.entities))throw Error('Invalid IR');
 const out=new Map();
 const operations=ir.operations.filter(o=>o.behavior?.kind==='exactTablePreview'||o.behavior?.exactTable!==undefined);
 if(operations.length>8||new Set(operations.map(o=>o.entity)).size!==operations.length)throw Error('Too many projections or multiple previews per entity');
 for(const op of operations){
  const b=op.behavior;
  object(b,['kind','exactTable']);object(b.exactTable,['profile','spec']);
  if(b.kind!=='exactTablePreview'||b.exactTable.profile!=='exact-table-v1'||op.method!=='POST'||
     !/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(op.name)||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||/\s/.test(op.path)||op.path.startsWith('/api/_protocolia')||op.path.startsWith('/api/auth')||op.path==='/api/session'||
     op.statuses?.join(',')!=='200,400,401,403'||typeof op.capability!=='string'||op.capability==='public'||
     op.capability.endsWith('.tenant')||op.capability.endsWith('.decide.checked')||
     ir.operations.some(o=>o!==op&&(o.name===op.name||(o.method===op.method&&o.path===op.path))))throw Error('Invalid exact table operation');
  const e=ir.entities.find(x=>x.name===op.entity);
  const reads=ir.operations.filter(x=>x.entity===op.entity&&x.behavior?.kind==='get');
  if(!e||e.fields.some(f=>f.ownerManaged||f.readCapability)||reads.length!==1||reads[0].capability!==op.capability)throw Error('Missing exact table authority');
  const plan=compileExactTable(b.exactTable.spec),ep=api?.paths?.[op.path]?.post;
  if(!ep||ep.parameters?.length||!ep.requestBody?.required||
     Object.keys(ep.requestBody.content??{}).join(',')!=='application/json'||
     Object.keys(ep.responses??{}).sort().join(',')!=='200,400,401,403')throw Error('Exact table HTTP wire');
  const fields=shape(api,ep.requestBody.content['application/json'].schema,plan.parameterNames);
  for(const x of Object.values(fields))scalar(api,x);
  const response=ep.responses['200'];
  if(Object.keys(response?.content??{}).join(',')!=='application/json')throw Error('Exact table response content');
  const result=shape(api,response.content['application/json'].schema,['items']);
  const items=deref(api,result.items);
  if(items?.type!=='array'||items.minItems!==1||items.maxItems!==256)throw Error('Exact table array bounds');
  const row=shape(api,items.items,plan.columns.map(c=>c.name));
  for(const x of Object.values(row))scalar(api,x);
  out.set(op.name,plan);
 }
 return out;
}

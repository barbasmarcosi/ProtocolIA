import {compileExactTable} from "./exact-table.mjs";
// Internal generic guarded command SQL planner. Native contract boundary only; no runtime exposure.
// No arbitrary SQL, no domain-specific conditions, no production grant.
// Caller scope/actor must eventually come from independently verified authority.
const LIMIT=10n**30n;
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,30}$/.test(x)&&!/[^a-z0-9_]/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const symbol=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(x)&&!/[^A-Za-z0-9_-]/.test(x);
const q=x=>{if(!id(x))throw Error('Unsafe identifier');return '"'+x+'"';};
const text=x=>{if(!symbol(x))throw Error('Unsafe literal');return "'"+x+"'";};
const num=x=>{if(typeof x!=='string'||x.length>32||!/^(0|-?[1-9][0-9]*)$/.test(x))throw Error('Integer syntax');const n=BigInt(x);if(n.toString()!==x||n>LIMIT||n< -LIMIT)throw Error('Integer bound');return n;};
const literal=n=>'('+n.toString()+'::numeric)';
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
function shape(x,keys){if(!x||typeof x!=='object'||Array.isArray(x)||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error('Invalid shape');}
function array(x,lo,hi){if(!Array.isArray(x)||x.length<lo||x.length>hi)throw Error('Array bound');}
const fail=code=>"RAISE EXCEPTION USING ERRCODE='"+({INVALID_INPUT:"PZ400",ROW_NOT_FOUND:"PZ404",GUARD_FAILED:"PZ409",IDEMPOTENCY_CONFLICT:"PZ409",EFFECT_BOUND:"PZ409",PROJECTION_INPUT_BOUND:"PZ409",PROJECTION_ROW_COUNT:"PZ409",PROJECTION_OUTPUT_BOUND:"PZ409",PROJECTION_INVARIANT:"PZ409"}[code]??"P0001")+"', MESSAGE='"+code+"';";
const unless=(sql,code)=>'IF ('+sql+') IS DISTINCT FROM TRUE THEN '+fail(code)+' END IF;';
function integerRange(x){
 shape(x,['name','type','min','max']);
 const lo=num(x.min),hi=num(x.max);
 if(lo>hi)throw Error('Inverted bound');
 return {type:'int',lo,hi};
}
function type(x,allowId){
 if(x.type==='int')return integerRange(x);
 if(x.type==='id'){shape(x,['name','type']);return {type:'text',id:true};}
 if(x.type==='enum'&&!allowId){
  shape(x,['name','type','values']);array(x.values,2,16);
  if(new Set(x.values).size!==x.values.length||!x.values.every(symbol))throw Error('Invalid enum');
  return {type:'text',values:[...x.values]};
 }
 throw Error('Unknown field type');
}
function validValue(sql,t){
 const x='('+sql+')';
 if(t.type==='int')return x+' IS NOT NULL AND trunc('+x+'::numeric)='+x+'::numeric AND '+x+'::numeric BETWEEN '+literal(t.lo)+' AND '+literal(t.hi);
 if(t.id)return x+" IS NOT NULL AND length("+x+") BETWEEN 1 AND 40 AND "+x+" !~ '[^A-Za-z0-9_-]'";
 return x+' IS NOT NULL AND '+x+' IN ('+t.values.map(text).join(',')+')';
}
export function compileAtomicCommand(spec){
 const appended=spec?.version==='atomic-append/v0';
 shape(spec,['version','name','parameters','resources','guards','effects',...(appended?['appends']:[])]);
 if(appended)array(spec.appends,1,4);
 if((!appended&&spec.version!=='atomic-command/v0')||!id(spec.name))throw Error('Invalid command');
 array(spec.parameters,1,12);array(spec.resources,1,8);array(spec.guards,1,24);array(spec.effects,1,24);
 const params=new Map(),resources=new Map(),tables=new Set(),effects=new Map();
 for(const p of spec.parameters){
  if(!id(p.name)||params.has(p.name))throw Error('Invalid parameter');
  params.set(p.name,{...type(p,true),sql:'v_'+p.name});
 }
 for(const row of spec.resources){
  shape(row,['alias','table','key','scope','parameter','fields']);
  if(![row.alias,row.table,row.key,row.scope,row.parameter].every(id)||resources.has(row.alias)||tables.has(row.table)||
     row.key===row.scope||row.table.startsWith('pia_atomic_')||!params.get(row.parameter)?.id)throw Error('Unsafe resource binding');
  array(row.fields,1,24);
  const fields=new Map();
  for(const f of row.fields){
   if(!id(f.name)||fields.has(f.name)||[row.key,row.scope].includes(f.name))throw Error('Invalid field binding');
   const t=type(f,false);fields.set(f.name,{...t,sql:'r_'+row.alias+'.'+q(f.name)});
  }
  tables.add(row.table);resources.set(row.alias,{...row,fields});
 }
 let nodes=0;
 function expression(x,depth=0){
  if(depth>20||++nodes>256||!x||typeof x!=='object'||Array.isArray(x))throw Error('Expression bound');
  if(x.op==='param'){shape(x,['op','name']);const p=params.get(x.name);if(!p)throw Error('Unknown parameter');return p;}
  if(x.op==='field'){shape(x,['op','row','field']);const f=resources.get(x.row)?.fields.get(x.field);if(!f)throw Error('Unknown field');return f;}
  if(x.op==='integer'){shape(x,['op','value']);const n=num(x.value);return {type:'int',lo:n,hi:n,sql:literal(n)};}
  if(x.op==='text'){shape(x,['op','value']);return {type:'text',sql:text(x.value)};}
  shape(x,['op','a','b']);const a=expression(x.a,depth+1),b=expression(x.b,depth+1);
  if(a.type!=='int'||b.type!=='int')throw Error('Numeric expression type');
  const A='('+a.sql+'::numeric)',B='('+b.sql+'::numeric)';
  let lo,hi,sql;
  switch(x.op){
   case 'add':lo=a.lo+b.lo;hi=a.hi+b.hi;sql=A+'+'+B;break;
   case 'sub':lo=a.lo-b.hi;hi=a.hi-b.lo;sql=A+'-'+B;break;
   case 'min':lo=min(a.lo,b.lo);hi=min(a.hi,b.hi);sql='least('+A+','+B+')';break;
   case 'max':lo=max(a.lo,b.lo);hi=max(a.hi,b.hi);sql='greatest('+A+','+B+')';break;
   default:throw Error('Unknown expression');
  }
  if(lo< -LIMIT||hi>LIMIT)throw Error('Intermediate bound');
  return {type:'int',lo,hi,sql};
 }
 const guards=spec.guards.map(g=>{
  shape(g,['op','a','b']);
  const a=expression(g.a),b=expression(g.b);
  if(a.type!==b.type||!['eq','ne','lte','gte'].includes(g.op)||(['lte','gte'].includes(g.op)&&a.type!=='int'))throw Error('Guard type');
  const cmp={eq:'=',ne:'<>',lte:'<=',gte:'>='}[g.op];
  return unless('('+a.sql+') '+cmp+' ('+b.sql+')','GUARD_FAILED');
 });
 for(const e of spec.effects){
  shape(e,['row','field','value']);
  const f=resources.get(e.row)?.fields.get(e.field);
  const key=e.row+'.'+e.field;
  if(!f||f.id||effects.has(key))throw Error('Invalid or repeated effect');
  const x=expression(e.value);
  if(x.type!==f.type)throw Error('Effect type');
  effects.set(key,{row:e.row,field:e.field,target:f,value:x,variable:'next_'+effects.size});
 }
 // Every output relation is a new immutable collection keyed by scope,
 // command and ordinal. This candidate has no arbitrary INSERT or SQL input.
 const appends=[],appendTables=new Set();
 for(const a of spec.appends??[]){
  shape(a,['table','projection','bindings','invariants']);
  if(!id(a.table)||!a.table.startsWith('pia_append_')||tables.has(a.table)||appendTables.has(a.table)||a.table.startsWith('pia_atomic_'))throw Error('Unsafe append table');
  appendTables.add(a.table);
  const projection=compileExactTable(a.projection);
  shape(a.bindings,[...projection.parameterNames]);
  if(projection.columns.some(c=>['scope_key','command_key','ordinal','actor_key'].includes(c.name)))throw Error('Reserved output column');
  const bindings=projection.parameters.map(p=>{
   const x=expression(a.bindings[p.name]);
   if(x.type!=='int')throw Error('Noninteger projection binding');
   return {sql:x.sql,min:p.min,max:p.max,name:p.name};
  });
  array(a.invariants,1,8);
  const invariants=a.invariants.map(i=>{
   shape(i,['column','equals']);
   if(!projection.columns.some(c=>c.name===i.column))throw Error('Unknown aggregate column');
   const x=expression(i.equals);
   if(x.type!=='int')throw Error('Noninteger aggregate invariant');
   return {column:i.column,sql:x.sql};
  });
  if(new Set(invariants.map(i=>i.column)).size!==invariants.length)throw Error('Repeated aggregate invariant');
  const countIndex=projection.parameterNames.indexOf(projection.count);
  appends.push({table:a.table,projection,bindings,invariants,countIndex});
 }
 const ordered=[...resources.values()].sort((a,b)=>a.table<b.table?-1:a.table>b.table?1:0);
 const fn='pia_cmd_'+spec.name;
 const declarations=[
  'prior public.pia_atomic_command_outcome%ROWTYPE','outcome jsonb',
  ...[...params].map(([n,p])=>'v_'+n+' '+(p.type==='int'?'numeric':'text')),
  ...ordered.map(r=>'r_'+r.alias+' public.'+q(r.table)+'%ROWTYPE'),
  ...[...effects.values()].map(e=>e.variable+' '+(e.target.type==='int'?'numeric':'text')),
  ...appends.flatMap((a,i)=>['projected_'+i+' jsonb','inserted_'+i+' bigint',...a.bindings.map((_,j)=>'arg_'+i+'_'+j+' numeric')])
 ];
 const lines=[
  ...['p_scope','p_actor','p_command'].map(n=>unless(n+" IS NOT NULL AND length("+n+") BETWEEN 1 AND 40 AND "+n+" !~ '[^A-Za-z0-9_-]'","INVALID_CONTEXT")),
  unless("jsonb_typeof(p_payload)='object'","INVALID_INPUT"),
  unless('(SELECT count(*) FROM jsonb_object_keys(p_payload))='+params.size,'INVALID_INPUT')
 ];
 for(const [n,p] of params){
  const v="(p_payload->>"+text(n)+")";
  lines.push(unless("jsonb_typeof(p_payload->"+text(n)+")='string'",'INVALID_INPUT'));
  if(p.type==='int'){
   lines.push(unless('length('+v+") BETWEEN 1 AND 32 AND "+v+" ~ '^(0|-?[1-9][0-9]*)$' AND "+v+" !~ '[^0-9-]'",'INVALID_INPUT'));
   lines.push(p.sql+':='+v+'::numeric;');
   lines.push(unless(p.sql+'::text='+v+' AND '+validValue(p.sql,p),'INVALID_INPUT'));
  }else{lines.push(p.sql+':='+v+';');lines.push(unless(validValue(p.sql,p),'INVALID_INPUT'));}
 }
 // One scope/command identity across all operation types. Advisory hash
 // collisions only serialize additional commands, not change identity.
 lines.push("PERFORM pg_advisory_xact_lock(745293001, hashtext(p_scope||':'||p_command));");
 lines.push('SELECT * INTO prior FROM public.pia_atomic_command_outcome WHERE scope_key=p_scope AND command_key=p_command;');
 lines.push("IF FOUND THEN "+unless("prior.actor_key=p_actor AND prior.operation="+text(spec.name)+" AND prior.payload=p_payload",'IDEMPOTENCY_CONFLICT')+" RETURN prior.result; END IF;");
 // A globally stable table order, one locked row per table in this profile.
 for(const r of ordered){
  lines.push('SELECT * INTO r_'+r.alias+' FROM public.'+q(r.table)+' WHERE '+q(r.key)+'=v_'+r.parameter+' AND '+q(r.scope)+'=p_scope FOR UPDATE;');
  lines.push('IF NOT FOUND THEN '+fail('ROW_NOT_FOUND')+' END IF;');
  for(const f of r.fields.values())lines.push(unless(validValue(f.sql,f),'INVALID_PERSISTED_STATE'));
 }
 lines.push(...guards);
 // All expressions use original locked snapshots, not sequential mutations.
 for(const e of effects.values()){
  lines.push(e.variable+':=('+e.value.sql+');');
  lines.push(unless(validValue(e.variable,e.target),'EFFECT_BOUND'));
 }
 // Evaluate projection inputs and all derived rows from the ORIGINAL locked
 // snapshots. Row-count, null output, sum invariants must pass before writes.
 for(const [i,a] of appends.entries()){
  const vars=a.bindings.map((b,j)=>{
   const v='arg_'+i+'_'+j;
   lines.push(v+':=('+b.sql+');');
   lines.push(unless(v+' BETWEEN '+literal(num(b.min))+' AND '+literal(num(b.max)),'PROJECTION_INPUT_BOUND'));
   return v;
  });
  const rows='projected_'+i;
  const cols=a.projection.columns.map(c=>c.name);
  lines.push("EXECUTE $projection$SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM ("+a.projection.sql+") t$projection$ INTO "+rows+" USING "+vars.join(", ")+";");
  lines.push(unless('jsonb_array_length('+rows+')='+vars[a.countIndex],'PROJECTION_ROW_COUNT'));
  for(const c of cols)lines.push(unless('NOT EXISTS (SELECT 1 FROM jsonb_array_elements('+rows+') r WHERE r->>'+text(c)+' IS NULL)','PROJECTION_OUTPUT_BOUND'));
  for(const j of a.invariants)lines.push(unless('(SELECT COALESCE(sum((r->>'+text(j.column)+')::numeric),0) FROM jsonb_array_elements('+rows+') r)=('+j.sql+')','PROJECTION_INVARIANT'));
 }
 for(const r of ordered){
  const list=[...effects.values()].filter(e=>e.row===r.alias);
  if(!list.length)continue;
  lines.push('UPDATE public.'+q(r.table)+' SET '+list.map(e=>q(e.field)+'='+e.variable).join(', ')+' WHERE '+q(r.key)+'=v_'+r.parameter+' AND '+q(r.scope)+'=p_scope RETURNING * INTO r_'+r.alias+';');
  lines.push('IF NOT FOUND THEN '+fail('EFFECT_MISSING')+' END IF;');
  for(const e of list)lines.push(unless('r_'+r.alias+'.'+q(e.field)+'='+e.variable,'EFFECT_MISMATCH'));
 }
 // Writes are in the same PostgreSQL transaction as the state and outcome.
 // Candidate schema must constrain uniqueness and disallow UPDATE/DELETE.
 for(const [i,a] of appends.entries()){
  const cols=a.projection.columns.map(c=>c.name),rows='projected_'+i;
  lines.push('INSERT INTO public.'+q(a.table)+' (scope_key,command_key,actor_key,ordinal,'+cols.map(q).join(',')+') SELECT p_scope,p_command,p_actor,idx,'+cols.map(c=>'(r->>'+text(c)+')::numeric').join(',')+' FROM jsonb_array_elements('+rows+') WITH ORDINALITY AS data(r,idx);');
  lines.push('GET DIAGNOSTICS inserted_'+i+'=ROW_COUNT;');
  lines.push(unless('inserted_'+i+'=jsonb_array_length('+rows+')','APPEND_COUNT'));
  // Verify stored values, including scope, actor and canonical row ordinal.
  const actual="(SELECT COALESCE(jsonb_agg(jsonb_build_object("+cols.map(c=>text(c)+","+q(c)+"::text").join(",")+") ORDER BY ordinal),'[]'::jsonb) FROM public."+q(a.table)+" WHERE scope_key=p_scope AND command_key=p_command AND actor_key=p_actor)";
  lines.push(unless(actual+"="+rows,'APPEND_MISMATCH'));
  lines.push(unless("(SELECT count(*) FROM public."+q(a.table)+" WHERE scope_key=p_scope AND command_key=p_command AND actor_key=p_actor AND ordinal BETWEEN 1 AND jsonb_array_length("+rows+"))=jsonb_array_length("+rows+")",'APPEND_ORDINAL'));
 }
 const result=ordered.flatMap(r=>{
  const list=[...effects.values()].filter(e=>e.row===r.alias);
  return list.length?[text(r.alias)+',jsonb_build_object('+list.map(e=>text(e.field)+',r_'+r.alias+'.'+q(e.field)+'::text').join(',')+')']:[];
 }).join(',');
 const collections=appends.map((a,i)=>text(a.table.slice('pia_append_'.length))+',projected_'+i).join(',');
 lines.push("outcome:=jsonb_build_object('command',p_command,'actor',p_actor,'effects',jsonb_build_object("+result+")"+(appended?",'collections',jsonb_build_object("+collections+")":"")+");");
 lines.push("INSERT INTO public.pia_atomic_command_outcome(scope_key,command_key,actor_key,operation,payload,result) VALUES(p_scope,p_command,p_actor,"+text(spec.name)+",p_payload,outcome);");
 lines.push('RETURN outcome;');
 const ddl='CREATE FUNCTION public.'+q(fn)+'(p_scope text,p_actor text,p_command text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nDECLARE\n'+declarations.join(';\n')+';\nBEGIN\n'+lines.join('\n')+'\nEND;\n$pia$;\nREVOKE ALL ON FUNCTION public.'+q(fn)+'(text,text,text,jsonb) FROM PUBLIC;\n';
 if(ddl.length>(appended?160000:64000))throw Error('Expanded command bound');
 return Object.freeze({functionName:fn,ddl,lockOrder:Object.freeze(ordered.map(r=>r.table)),appendCollections:Object.freeze(appends.map(a=>Object.freeze({table:a.table,columns:a.projection.columns,countMax:Number(a.projection.parameters.find(p=>p.name===a.projection.count).max)})))});
}

// Lower a closed logical binding to SQL identifiers exclusively from canonical IR.
// Deliberately excludes mixed ownership, writable registries, alternate mutators,
// generated columns, state initializers, and non-integer numeric fields.
export const COMMAND_ID_PATTERN='^[A-Za-z0-9_-]{1,40}$';
export const COMMAND_INTEGER_PATTERN='^(0|-?[1-9][0-9]*)$';
const clean=f=>f&&f.required===true&&f.nullable===false&&!f.ownerManaged&&!f.readCapability&&
 f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&
 !f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField&&!f.pattern;
const identity=(f,unique)=>clean(f)&&f.type==='string'&&f.unique===unique&&!f.choices&&f.minLength===1&&f.maxLength===40;
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
export function bindAtomicCommand(entities,spec,anchor){
 const composed=spec?.version==='atomic-command/v3';
 const appended=composed||spec?.version==='atomic-command/v2';
 shape(spec,['version','name','scopeEntity','parameters','resources','links','guards','effects',...(appended?['appends']:[]),...(composed?['composition']:[])]);
 if(appended)array(spec.appends,1,4);
 if((!appended&&spec.version!=='atomic-command/v1')||!id(spec.name)||!Array.isArray(entities))throw Error('Unsupported logical command');
 array(spec.parameters,1,12);array(spec.resources,2,8);array(spec.links,1,7);
 const em=new Map(entities.map(e=>[e.name,e])),scope=em.get(spec.scopeEntity);
 const get=(e,n)=>e?.fields.find(f=>f.name===n);
 if(!scope||!identity(get(scope,scope.publicIdentity),true)||get(scope,scope.publicIdentity).reference)throw Error('Invalid scope entity');
 const parameters=spec.parameters.map(p=>{if(p.name==='command'||p.name==='actor'||p.name==='scope')throw Error('Reserved context parameter');return p;});
 const rs=new Map(),participants=new Set([scope.name]);
 for(const x of spec.resources){
  shape(x,['alias','entity','scope','parameter','fields']);
  const e=em.get(x.entity),key=get(e,e?.publicIdentity),sf=get(e,x.scope);
  if(!e||!id(x.alias)||rs.has(x.alias)||participants.has(e.name)||!identity(key,true)||key.reference||
     !identity(sf,false)||sf.reference?.target!==scope.name||sf.reference?.onDelete!=='restrict'||
     e.uniqueWhen||e.uniqueTogether||e.overdueAlert||e.recipientIdentity||e.fields.some(f=>!clean(f)))
    throw Error('Unsupported scoped resource');
  array(x.fields,1,24);
  if(new Set(x.fields).size!==x.fields.length)throw Error('Duplicate binding field');
  const fields=new Map();
  for(const name of x.fields){
   const f=get(e,name),column=snake(name);
   if(!id(column)||!f||f.unique||name===e.publicIdentity||name===x.scope)throw Error('Unsafe bound field');
   let lowered;
   if(f.reference&&identity(f,false)&&f.reference.onDelete==='restrict')lowered={name:column,type:'id'};
   else if(f.type==='decimal'&&f.decimal?.scale===0&&f.decimal.precision<=30&&f.decimal.min!==undefined&&f.decimal.max!==undefined)
    lowered={name:column,type:'int',min:f.decimal.min,max:f.decimal.max};
   else if(f.type==='int32'&&Number.isInteger(f.min)&&Number.isInteger(f.max)&&!f.reference)
    lowered={name:column,type:'int',min:String(f.min),max:String(f.max)};
   else if(f.type==='string'&&f.choices?.length&&!f.reference)
    lowered={name:column,type:'enum',values:f.choices.map(c=>c.value)};
   else throw Error('Unsupported bound field type');
   fields.set(name,lowered);
  }
  if(new Set([...fields.values()].map(f=>f.name)).size!==fields.size)throw Error('Column collision');
  rs.set(x.alias,{entity:e,fields,parameter:x.parameter,scope:x.scope});
  participants.add(e.name);
 }
 const roots=[...rs.entries()].filter(([,r])=>r.entity.name===anchor);
 if(roots.length!==1)throw Error('Missing command anchor');
 const [root,rr]=roots[0],targets=new Set();
 const linkGuards=spec.links.map(l=>{
  shape(l,['from','field','to']);
  const to=rs.get(l.to),f=get(rr.entity,l.field);
  if(l.from!==root||l.to===root||!to||targets.has(l.to)||!rr.fields.has(l.field)||f.reference?.target!==to.entity.name)throw Error('Unproven resource relationship');
  targets.add(l.to);
  return {op:'eq',a:{op:'field',row:root,field:l.field},b:{op:'param',name:to.parameter}};
 });
 if(targets.size!==rs.size-1)throw Error('Every secondary resource must be linked from anchor');
 const resolveField=(row,name)=>{const f=rs.get(row)?.fields.get(name);if(!f)throw Error('Unknown bound field');return f;};
 function expr(x,depth=0){
  if(depth>20||!x||typeof x!=='object'||Array.isArray(x))throw Error('Logical expression');
  if(x.op==='field'){shape(x,['op','row','field']);return {...x,field:resolveField(x.row,x.field).name};}
  if(['param','integer','text'].includes(x.op))return x;
  shape(x,['op','a','b']);return {op:x.op,a:expr(x.a,depth+1),b:expr(x.b,depth+1)};
 }
 array(spec.guards,1,24);array(spec.effects,1,24);
 const effects=spec.effects.map(e=>{
  shape(e,['row','field','value']);const f=resolveField(e.row,e.field);
  if(f.type==='id')throw Error('Reference effect forbidden');
  return {row:e.row,field:f.name,value:expr(e.value)};
 });
 // Logical field names must already be portable for result properties. Do not
 // silently change a client's wire or accept two names for the same field.
 for(const r of rs.values())for(const [name,f] of r.fields)if(name!==f.name)throw Error('Nonportable result field');
 const appends=(spec.appends??[]).map(a=>{
  shape(a,['collection','projection','bindings','invariants']);
  if(!id(a.collection)||a.collection.length>19)throw Error('Invalid append collection');
  const table='pia_append_'+a.collection;
  if(entities.some(e=>snake(e.name)===table))throw Error('Append collection collides with resource');
  const projection=compileExactTable(a.projection);
  shape(a.bindings,[...projection.parameterNames]);
  array(a.invariants,1,8);
  return {table,projection:a.projection,bindings:Object.fromEntries(Object.entries(a.bindings).map(([k,v])=>[k,expr(v)])),
   invariants:a.invariants.map(i=>{shape(i,['column','equals']);return {column:i.column,equals:expr(i.equals)};})};
 });
 const lowered={version:appended?'atomic-append/v0':'atomic-command/v0',name:spec.name,parameters,resources:[...rs].map(([alias,r])=>({
  alias,table:snake(r.entity.name),key:snake(r.entity.publicIdentity),scope:snake(r.scope),parameter:r.parameter,fields:[...r.fields.values()]
 })),guards:[...linkGuards,...spec.guards].map(g=>expr(g)),effects,...(appended?{appends}:{})};
 const plan=compileAtomicCommand(lowered);
 const resultRows=Object.fromEntries([...rs.keys()].map(alias=>[alias,spec.effects.filter(e=>e.row===alias).map(e=>e.field)]).filter(([,fields])=>fields.length));
 const composition=composed?bindStreamComposition(spec,rs,root,plan,scope):null;
 return {plan,participants:[...participants],parameters:parameters.map(p=>({name:p.name,type:p.type})),resultRows,...(composition?{composition}:{})};
}

// A bounded native stream profile. This binds the future replay/clock runtime
// to a single validated atomic append command. It does NOT enable that runtime.
// Every identifier is logical contract metadata; no caller SQL or arbitrary
// mutator path. A more expressive workflow must introduce a new profile.
const canonicalShape=x=>Array.isArray(x)?x.map(canonicalShape):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonicalShape(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonicalShape(a))===JSON.stringify(canonicalShape(b));
const fieldExpr=(row,field)=>({op:'field',row,field});
const integerExpr=value=>({op:'integer',value:String(value)});
const textExpr=value=>({op:'text',value});
const binary=(op,a,b)=>({op,a,b});
const exactLiteral=value=>({op:'literal',value:String(value)});
const exactParam=name=>({op:'param',name});
const account=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{0,30}$/.test(x)&&!/[^A-Z0-9_]/.test(x);
function bindStreamComposition(spec,rs,root,plan,scope){
 const c=spec.composition;
 shape(c,['version','stream','balance','demand','journal','limits','routes']);
 if(c.version!=='stream-composition/v1'||rs.size!==2||spec.parameters.length!==2||spec.parameters.some(p=>p.type!=='id')||new Set([...rs.values()].map(r=>r.parameter)).size!==2)throw Error('Unsupported stream graph');
 const st=c.stream,bal=c.balance,d=c.demand,j=c.journal;
 shape(st,['resource','day','state','initial','active','settled','principal','allocated']);
 shape(bal,['resource','amount']);
 shape(d,['collection','ordinal','day','components','priority','principal']);
 shape(j,['collection','accountColumn','amountColumn','debitCode','creditCode','accounts','equity']);
 shape(c.limits,['maxEvents','maxStreams']);
 shape(c.routes,['payment','reversal','close']);
 if(st.resource!==root||bal.resource===root||!rs.has(bal.resource)||spec.links.length!==1||spec.links[0].to!==bal.resource)throw Error('Stream balance relationship');
 const f=(r,n)=>rs.get(r)?.fields.get(n);
 const ints=[st.day,st.principal,st.allocated].map(n=>f(root,n));
 const balance=f(bal.resource,bal.amount),state=f(root,st.state);
 if(new Set([st.day,st.state,st.principal,st.allocated]).size!==4||ints.some(x=>x?.type!=='int')||
    num(ints[0].min)!==0n||num(ints[0].max)!==100000n||num(ints[1].min)<1n||num(ints[2].min)!==0n||
    ints[1].max!==ints[2].max||balance?.type!=='int'||num(balance.min)!==0n||
    state?.type!=='enum'||new Set([st.initial,st.active,st.settled]).size!==3||
    ![st.initial,st.active,st.settled].every(x=>state.values.includes(x)))throw Error('Stream state/balance bounds');
 const principal=fieldExpr(root,st.principal),available=fieldExpr(bal.resource,bal.amount);
 const expected=[
  {row:root,field:st.state,value:textExpr(st.active)},
  {row:root,field:st.allocated,value:principal},
  {row:bal.resource,field:bal.amount,value:binary('sub',available,principal)}
 ];
 if(spec.effects.length!==expected.length||expected.some(x=>!spec.effects.some(y=>same(x,y))))throw Error('Unproven activation effects');
 const guards=[binary('eq',fieldExpr(root,st.state),textExpr(st.initial)),binary('eq',fieldExpr(root,st.allocated),integerExpr(0)),binary('gte',available,principal)];
 if(guards.some(x=>!spec.guards.some(y=>same(x,y))))throw Error('Unproven activation guards');
 if(!Array.isArray(d.components)||d.components.length<1||d.components.length>8||!d.components.every(id)||new Set(d.components).size!==d.components.length||
    !Array.isArray(d.priority)||d.priority.length!==d.components.length||new Set(d.priority).size!==d.priority.length||!d.priority.every(x=>d.components.includes(x))||
    !d.components.includes(d.principal)||new Set([d.ordinal,d.day,...d.components]).size!==d.components.length+2||d.components.includes('supply'))throw Error('Stream demand policy');
 const da=spec.appends.find(a=>a.collection===d.collection),ja=spec.appends.find(a=>a.collection===j.collection);
 if(spec.appends.length!==2||!da||!ja||da===ja)throw Error('Stream collection binding');
 const dc=plan.appendCollections.find(a=>a.table==='pia_append_'+d.collection),jc=plan.appendCollections.find(a=>a.table==='pia_append_'+j.collection);
 if(!dc||!jc||dc.columns.length!==d.components.length+2||![d.ordinal,d.day,...d.components].every(n=>dc.columns.some(x=>x.name===n))||
    dc.countMax>60||dc.columns.some(x=>num(x.min)<0n)||dc.columns.find(x=>x.name===d.ordinal).min!=='1'||
    num(dc.columns.find(x=>x.name===d.ordinal).max)<BigInt(dc.countMax)||
    !same(da.projection.columns.find(x=>x.name===d.ordinal)?.expression,binary('add',{op:'index'},exactLiteral(1)))||
    num(dc.columns.find(x=>x.name===d.day).max)>100000n||!da.invariants.some(i=>i.column===d.principal&&same(i.equals,principal)))throw Error('Unproven stream demand bounds');
 if(j.accountColumn===j.amountColumn||jc.countMax!==2||jc.columns.length!==2||![j.accountColumn,j.amountColumn].every(n=>jc.columns.some(x=>x.name===n))||
    !ja.invariants.some(i=>i.column===j.amountColumn&&same(i.equals,integerExpr(0))))throw Error('Unproven opening journal');
 // Verify the exact two-line initial movement. A zero aggregate alone
 // does not establish which accounts or amount were posted.
 if(j.debitCode!=='1'||j.creditCode!=='2')throw Error('Unsupported account code mapping');
 const jp=ja.projection,amount=jp.parameters.find(p=>same(ja.bindings[p.name],principal)),count=jp.parameters.find(p=>p.name===jp.count);
 if(!amount||!count||jp.parameters.length!==2||count.min!=='2'||count.max!=='2'||!same(ja.bindings[count.name],integerExpr(2))||
    !same(jp.columns.find(x=>x.name===j.accountColumn)?.expression,binary('add',{op:'index'},exactLiteral(1)))||
    !same(jp.columns.find(x=>x.name===j.amountColumn)?.expression,binary('mul',exactParam(amount.name),binary('sub',exactLiteral(1),binary('mul',exactLiteral(2),{op:'index'})))))throw Error('Unproven opening posting expression');
 shape(j.accounts,['supply',...d.components]);
 if(!account(j.equity)||!Object.values(j.accounts).every(account)||new Set([j.equity,...Object.values(j.accounts)]).size!==d.components.length+2)throw Error('Stream account mapping');
 if(!Number.isInteger(c.limits.maxEvents)||c.limits.maxEvents<1||c.limits.maxEvents>1024||!Number.isInteger(c.limits.maxStreams)||c.limits.maxStreams<1||c.limits.maxStreams>1000)throw Error('Stream bounds');
 for(const x of Object.values(c.routes)){shape(x,['operation','capability']);if(typeof x.operation!=='string'||!/^[A-Za-z][A-Za-z0-9]{0,63}$/.test(x.operation)||typeof x.capability!=='string'||!/^[a-z][a-z0-9.]{1,60}\.command$/.test(x.capability))throw Error('Stream route authority');}
 if(new Set(Object.values(c.routes).map(x=>x.operation)).size!==3||new Set(Object.values(c.routes).map(x=>x.capability)).size!==3)throw Error('Distinct stream authorities required');
 const physicalResource=(alias,names)=>{
  const r=rs.get(alias);
  return {table:snake(r.entity.name),key:snake(r.entity.publicIdentity),scope:snake(r.scope),parameter:r.parameter,
   columns:Object.fromEntries(names.map(n=>[n,r.fields.get(n).name]))};
 };
 const link=spec.links[0].field;
 const physical={
  scope:{table:snake(scope.name),key:snake(scope.publicIdentity)},
  stream:{...physicalResource(root,[st.day,st.state,st.principal,st.allocated,link]),balanceReference:f(root,link).name},
  balance:physicalResource(bal.resource,[bal.amount]),
  demand:{table:dc.table,ordinal:d.ordinal,day:d.day,components:[...d.components],priority:[...d.priority]},
  journal:{table:jc.table,accountColumn:j.accountColumn,amountColumn:j.amountColumn},
  activationFunction:plan.functionName
 };
 // The SQL emitter may consume these names only after rebinding the canonical
 // IR; never accept this physical plan as input from a public contract.
 for(const n of [physical.scope.table,physical.scope.key,physical.stream.table,physical.stream.key,physical.stream.scope,physical.stream.balanceReference,physical.balance.table,physical.balance.key,physical.balance.scope,...Object.values(physical.stream.columns),...Object.values(physical.balance.columns),physical.demand.table,physical.journal.table,physical.activationFunction])if(!id(n))throw Error('Nonportable composition identifier');
 return {profile:c.version,scopeEntity:spec.scopeEntity,anchor:rs.get(root).entity.name,balanceEntity:rs.get(bal.resource).entity.name,spec:c,physical};
}
export const STREAM_KINDS=['streamPayment','streamReversal','streamClose'];
export function streamWire(kind){
 const common={command:'id',day:'int'};
 if(kind==='streamPayment')return {input:{...common,stream:'id',amount:'int'},output:{command:'id',actor:'id',day:'int',sequence:'int',cash:'int',outstanding:'int',received:'int'}};
 if(kind==='streamReversal')return {input:{...common,stream:'id',target:'id'},output:{command:'id',actor:'id',day:'int',sequence:'int',cash:'int',outstanding:'int',received:'int'}};
 if(kind==='streamClose')return {input:common,output:{command:'id',actor:'id',day:'int',next_day:'int',cash:'int',outstanding:'int'}};
 throw Error('Unknown stream behavior');
}

export function validateAtomicCommandBindings(ir){
 const commands=ir.operations.filter(o=>o.behavior?.kind==='atomicCommand'||o.behavior?.atomicCommand!==undefined);
 if(commands.length>8)throw Error('Too many commands');
 const result=new Map(),names=new Set();
 const streamOps=ir.operations.filter(o=>STREAM_KINDS.includes(o.behavior?.kind));
 for(const o of commands){
  shape(o.behavior,['kind','atomicCommand']);shape(o.behavior.atomicCommand,['profile','spec']);
  if(o.behavior.kind!=='atomicCommand'||o.behavior.atomicCommand.profile!=='atomic-command-v1'||o.method!=='POST'||
   !/^\/api\/[A-Za-z0-9_/-]+$/.test(o.path)||/\s/.test(o.path)||o.path.startsWith('/api/_protocolia')||o.path.startsWith('/api/auth')||
   o.statuses.join(',')!=='200,400,401,403,404,409'||typeof o.capability!=='string'||o.capability==='public'||
   !o.capability.endsWith('.command')||ir.operations.some(x=>x!==o&&(x.name===o.name||(x.path===o.path&&x.method===o.method))))throw Error('Invalid command operation');
  const b=bindAtomicCommand(ir.entities,o.behavior.atomicCommand.spec,o.entity);
  if(names.has(b.plan.functionName))throw Error('Duplicate function name');names.add(b.plan.functionName);
  for(const entity of b.participants){
   const ops=ir.operations.filter(x=>x.entity===entity&&x.behavior.kind!=='health');
   if(ops.filter(x=>x.behavior.kind==='get').length!==1||ops.filter(x=>x.behavior.kind==='listPage').length!==1||
     ops.some(x=>!['get','listPage','atomicCommand',...(b.composition?STREAM_KINDS:[])].includes(x.behavior.kind)||x.capability==='public'||
      (['get','listPage'].includes(x.behavior.kind)&&(x.capability===o.capability||!x.capability.endsWith('.read')))))throw Error('Unreviewed competing resource mutation or authority');
  }
  // A create on another entity with a multi-resource effect may also bypass
  // the command. This first profile admits only pure read and command operations.
  if(ir.operations.some(x=>!['health','get','listPage','atomicCommand',...(b.composition?STREAM_KINDS:[])].includes(x.behavior.kind)))throw Error('Mixed mutator composition unsupported');
  result.set(o.name,b);
 }
 const composed=[...result.entries()].filter(([,b])=>b.composition);
 if(streamOps.length||composed.length){
  if(commands.length!==1||composed.length!==1||streamOps.length!==3)throw Error('Incomplete or competing stream composition');
  const [opName,b]=composed[0],anchor=ir.operations.find(x=>x.name===opName),c=b.composition;
  if(b.participants.length!==ir.entities.length||ir.operations.some(x=>x.behavior.kind==='health'&&x.capability!=='public'))throw Error('Unreviewed stream resource');
  const caps=new Set([anchor.capability,...ir.operations.filter(x=>['get','listPage'].includes(x.behavior.kind)).map(x=>x.capability)]);
  for(const [key,kind] of [['payment','streamPayment'],['reversal','streamReversal'],['close','streamClose']]){
   const route=c.spec.routes[key],op=streamOps.find(x=>x.name===route.operation);
   if(!op||op.behavior.kind!==kind||Object.keys(op.behavior).length!==1||op.entity!==(key==='close'?c.scopeEntity:c.anchor)||op.method!=='POST'||op.capability!==route.capability||caps.has(op.capability)||op.statuses.join(',')!=='200,400,401,403,404,409'||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith('/api/auth')||op.path.startsWith('/api/_protocolia')||ir.operations.some(x=>x!==op&&(x.name===op.name||(x.path===op.path&&x.method===op.method))))throw Error('Unbound stream route or authority');
   caps.add(op.capability);
  }
 }
 return result;
}

// Independent HTTP contract check. The command planner accepts no transport
// metadata or SQL from OpenAPI; the schema must match the already-bound plan.
function derefWire(api,x){
 if(!x?.$ref)return x;
 if(typeof x.$ref!=='string'||!/^#\/components\/schemas\/[A-Za-z0-9_.-]+$/.test(x.$ref))throw Error('Unsafe command wire reference');
 const name=x.$ref.split('/').at(-1),y=api?.components?.schemas?.[name];
 if(!y||y.$ref)throw Error('Unresolved command wire reference');return y;
}
function wireObject(api,x,names){
 const y=derefWire(api,x);
 if(y?.type!=='object'||!y.properties||!Array.isArray(y.required)||y.required.length!==names.length||
    Object.keys(y.properties).length!==names.length||names.some(n=>!Object.hasOwn(y.properties,n)||!y.required.includes(n))||
    y.additionalProperties===true||y.anyOf||y.oneOf||y.allOf)throw Error('Command wire object');
 return y.properties;
}
function wireScalar(api,x,kind){
 const y=derefWire(api,x),pattern=kind==='id'?COMMAND_ID_PATTERN:kind==='int'?COMMAND_INTEGER_PATTERN:undefined;
 if(y?.type!=='string'||y.minLength!==1||y.maxLength!==(kind==='int'?32:40)||y.pattern!==pattern||
    y.nullable||y.anyOf||y.oneOf||y.allOf||y.enum||y.default!==undefined)throw Error('Command wire scalar');
}
export function compileAtomicCommandOperations(ir,api){
 const bindings=validateAtomicCommandBindings(ir);
 for(const [name,b] of bindings){
  const op=ir.operations.find(x=>x.name===name),ep=api?.paths?.[op.path]?.post;
  if(!ep||ep.parameters?.length||!ep.requestBody?.required||Object.keys(ep.requestBody.content??{}).join(',')!=='application/json'||
   Object.keys(ep.responses??{}).sort().join(',')!=='200,400,401,403,404,409')throw Error('Command HTTP wire');
  const req=wireObject(api,ep.requestBody.content['application/json'].schema,['command',...b.parameters.map(x=>x.name)]);
  wireScalar(api,req.command,'id');for(const p of b.parameters)wireScalar(api,req[p.name],p.type);
  const response=ep.responses['200'];
  if(Object.keys(response?.content??{}).join(',')!=='application/json')throw Error('Command response content');
  const result=wireObject(api,response.content['application/json'].schema,['command','actor','effects',...(b.plan.appendCollections.length?['collections']:[])]);
  wireScalar(api,result.command,'id');wireScalar(api,result.actor,'id');
  const effects=wireObject(api,result.effects,Object.keys(b.resultRows));
  for(const [alias,fields] of Object.entries(b.resultRows)){
   const row=wireObject(api,effects[alias],fields);
   for(const x of Object.values(row))wireScalar(api,x,'result');
  }
  if(b.plan.appendCollections.length){
   const cs=wireObject(api,result.collections,b.plan.appendCollections.map(a=>a.table.slice('pia_append_'.length)));
   for(const a of b.plan.appendCollections){
    const items=derefWire(api,cs[a.table.slice('pia_append_'.length)]);
    if(items?.type!=='array'||items.minItems!==1||items.maxItems!==a.countMax||items.nullable||items.anyOf||items.oneOf||items.allOf)throw Error('Command collection array wire');
    const row=wireObject(api,items.items,a.columns.map(c=>c.name));
    for(const x of Object.values(row))wireScalar(api,x,'int');
   }
  }
 }
 for(const op of ir.operations.filter(o=>STREAM_KINDS.includes(o.behavior?.kind))){
  const wire=streamWire(op.behavior.kind),ep=api?.paths?.[op.path]?.post;
  if(!ep||ep.parameters?.length||!ep.requestBody?.required||Object.keys(ep.requestBody.content??{}).join(',')!=='application/json'||Object.keys(ep.responses??{}).sort().join(',')!=='200,400,401,403,404,409'||Object.keys(ep.responses['200']?.content??{}).join(',')!=='application/json')throw Error('Stream HTTP wire');
  const input=wireObject(api,ep.requestBody.content['application/json'].schema,Object.keys(wire.input)),output=wireObject(api,ep.responses['200'].content['application/json'].schema,Object.keys(wire.output));
  for(const [k,v] of Object.entries(wire.input))wireScalar(api,input[k],v);for(const [k,v] of Object.entries(wire.output))wireScalar(api,output[k],v);
 }
 return bindings;
}

// First generated runtime profile: all resources belong to one bounded
// command graph. No write route besides the command; bootstrap is operator-only.
// Authenticated subject and organization enter through existing session
// verification, never through the public DTO. This is application-level
// scoping, not a database-RLS or production IAM assertion.
export function atomicCommandRuntime(ir,api,enableComposition=false){
 const bindings=compileAtomicCommandOperations(ir,api);
 if(!bindings.size)return null;
 if(!enableComposition&&[...bindings.values()].some(b=>b.composition))throw Error('Stream composition runtime not enabled');
 if(bindings.size!==1)throw Error('Runtime supports exactly one command');
 const [name,b]=[...bindings][0],op=ir.operations.find(o=>o.name===name),spec=op.behavior.atomicCommand.spec;
 if(b.participants.length!==ir.entities.length||ir.entities.some(e=>!b.participants.includes(e.name)||
    e.name==='PiaAtomicCommandOutcome'||e.fields.some(f=>!clean(f)))||
    ir.operations.some(o=>o.capability.endsWith('.tenant')||o.capability.endsWith('.decide.checked')))
  throw Error('Unsupported isolated command runtime graph');
 const scope=ir.entities.find(e=>e.name===spec.scopeEntity);
 const scopeColumns=Object.fromEntries([[scope.name,snake(scope.publicIdentity)],...spec.resources.map(x=>[x.entity,snake(x.scope)])]);
 const requiredRead=[];
 for(const entity of b.participants){
  const read=ir.operations.find(o=>o.entity===entity&&o.behavior.kind==='get');
  const list=ir.operations.find(o=>o.entity===entity&&o.behavior.kind==='listPage');
  if(read.capability!==list.capability||read.capability===op.capability)throw Error('Inconsistent protected read authority');
  requiredRead.push(read.capability);
 }
 const ddl=[
  'CREATE TABLE public.pia_atomic_command_outcome (scope_key VARCHAR(40) NOT NULL REFERENCES public.'+q(snake(scope.name))+'('+q(snake(scope.publicIdentity))+'),command_key VARCHAR(40) NOT NULL,actor_key VARCHAR(40) NOT NULL,operation VARCHAR(40) NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key),UNIQUE(scope_key,command_key,actor_key));',
  "CREATE FUNCTION public.pia_atomic_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN RAISE EXCEPTION 'Immutable command outcome' USING ERRCODE='23514'; END; $$;",
  'CREATE TRIGGER pia_atomic_outcome_immutable BEFORE UPDATE OR DELETE ON public.pia_atomic_command_outcome FOR EACH ROW EXECUTE FUNCTION public.pia_atomic_immutable();',
  'CREATE TRIGGER pia_atomic_outcome_truncate BEFORE TRUNCATE ON public.pia_atomic_command_outcome FOR EACH STATEMENT EXECUTE FUNCTION public.pia_atomic_immutable();',
  ...atomicAppendStorage(b.plan),
  b.plan.ddl
 ];
 return {name,capability:op.capability,scopeColumns,parameters:b.parameters,requiredRead:[...new Set(requiredRead)].sort(),functionName:b.plan.functionName,ddl};
}

// Storage for private derived collections. Only the command may append;
// a deferrable FK ties each row to the immutable outcome created at commit.
// No public write/read route, no independent lifecycle, no domain entity.
export function atomicAppendStorage(plan){
 if(!Array.isArray(plan?.appendCollections)||plan.appendCollections.length>4)throw Error('Invalid append storage');
 if(!plan.appendCollections.length)return [];
 // Once an outcome is committed, its derived collection is sealed. The
 // initial append runs before the outcome insert, all in one transaction.
 const guard="CREATE FUNCTION public.pia_append_closed_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $closed$ BEGIN PERFORM pg_advisory_xact_lock(745293001,hashtext(NEW.scope_key||':'||NEW.command_key)); IF EXISTS (SELECT 1 FROM public.pia_atomic_command_outcome WHERE scope_key=NEW.scope_key AND command_key=NEW.command_key) THEN RAISE EXCEPTION 'APPEND_CLOSED' USING ERRCODE='23514'; END IF; RETURN NEW; END; $closed$;";
 return [guard,...plan.appendCollections.flatMap(a=>{
  if(!id(a.table)||!a.table.startsWith('pia_append_')||!Number.isInteger(a.countMax)||a.countMax<1||a.countMax>256)throw Error('Invalid append storage name/count');
  const cols=a.columns.map(c=>{
   const lo=num(c.min),hi=num(c.max);
   if(lo>hi||['scope_key','command_key','actor_key','ordinal'].includes(c.name))throw Error('Invalid append storage column');
   return q(c.name)+' numeric NOT NULL CHECK (trunc('+q(c.name)+')='+q(c.name)+' AND '+q(c.name)+' BETWEEN '+literal(lo)+' AND '+literal(hi)+')';
  });
  const table='public.'+q(a.table);
  return [
   'CREATE TABLE '+table+' (scope_key VARCHAR(40) NOT NULL,command_key VARCHAR(40) NOT NULL,actor_key VARCHAR(40) NOT NULL,ordinal INTEGER NOT NULL CHECK (ordinal BETWEEN 1 AND '+a.countMax+'),'+cols.join(',')+',PRIMARY KEY(scope_key,command_key,ordinal),FOREIGN KEY(scope_key,command_key,actor_key) REFERENCES public.pia_atomic_command_outcome(scope_key,command_key,actor_key) DEFERRABLE INITIALLY DEFERRED);',
   'CREATE TRIGGER pia_append_closed BEFORE INSERT ON '+table+' FOR EACH ROW EXECUTE FUNCTION public.pia_append_closed_guard();',
   'CREATE TRIGGER pia_append_immutable BEFORE UPDATE OR DELETE ON '+table+' FOR EACH ROW EXECUTE FUNCTION public.pia_atomic_immutable();',
   'CREATE TRIGGER pia_append_truncate BEFORE TRUNCATE ON '+table+' FOR EACH STATEMENT EXECUTE FUNCTION public.pia_atomic_immutable();'
  ];
 })];
}

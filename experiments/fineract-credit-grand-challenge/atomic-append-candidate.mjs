// Test-only candidate for atomic commands with bounded append-only projections.
import {compileExactTable} from '../../packages/adapters/exact-table.mjs';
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
const fail=code=>"RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='"+code+"';";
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
export function compileAtomicAppend(spec){
 shape(spec,['version','name','parameters','resources','guards','effects','appends']);
 array(spec.appends,1,4);
 if(spec.version!=='atomic-append/v0'||!id(spec.name))throw Error('Invalid command');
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
 for(const a of spec.appends){
  shape(a,['table','projection','bindings','invariants']);
  if(!id(a.table)||tables.has(a.table)||appendTables.has(a.table)||a.table.startsWith('pia_atomic_'))throw Error('Unsafe append table');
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
 lines.push("outcome:=jsonb_build_object('command',p_command,'actor',p_actor,'effects',jsonb_build_object("+result+"));");
 lines.push("INSERT INTO public.pia_atomic_command_outcome(scope_key,command_key,actor_key,operation,payload,result) VALUES(p_scope,p_command,p_actor,"+text(spec.name)+",p_payload,outcome);");
 lines.push('RETURN outcome;');
 const ddl='CREATE FUNCTION public.'+q(fn)+'(p_scope text,p_actor text,p_command text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nDECLARE\n'+declarations.join(';\n')+';\nBEGIN\n'+lines.join('\n')+'\nEND;\n$pia$;\nREVOKE ALL ON FUNCTION public.'+q(fn)+'(text,text,text,jsonb) FROM PUBLIC;\n';
 if(ddl.length>160000)throw Error('Expanded command bound');
 return Object.freeze({functionName:fn,ddl,lockOrder:Object.freeze(ordered.map(r=>r.table))});
}

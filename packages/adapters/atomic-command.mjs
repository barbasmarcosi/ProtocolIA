import {compileExactTable} from "./exact-table.mjs";
import {compileOrderedReplayPair} from "./ordered-replay.mjs";
import {compileIntegerBinary,compileIntegerConditional,INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";
import {bindIntegerAssignment} from "./integer-effect.mjs";
import {bindRowCreate,bindRowAssignment} from "./row-effect.mjs";
import {planEffectOrder} from "./effect-composition.mjs";
import {bindProjectionSum,planProjectionDataflow} from "./projection-dataflow.mjs";
// Internal generic guarded command SQL planner. Native contract boundary only; no runtime exposure.
// No arbitrary SQL, no domain-specific conditions, no production grant.
// Caller scope/actor must eventually come from independently verified authority.
const LIMIT=INTEGER_EXPRESSION_LIMIT;
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_]{0,30}$/.test(x)&&!/[^a-z0-9_]/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const symbol=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(x)&&!/[^A-Za-z0-9_-]/.test(x);
const q=x=>{if(!id(x))throw Error('Unsafe identifier');return '"'+x+'"';};
const text=x=>{if(!symbol(x))throw Error('Unsafe literal');return "'"+x+"'";};
const num=x=>{if(typeof x!=='string'||x.length>32||!/^(0|-?[1-9][0-9]*)$/.test(x))throw Error('Integer syntax');const n=BigInt(x);if(n.toString()!==x||n>LIMIT||n< -LIMIT)throw Error('Integer bound');return n;};
const literal=n=>'('+n.toString()+'::numeric)';
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
function shape(x,keys){if(!x||typeof x!=='object'||Array.isArray(x)||Object.getPrototypeOf(x)!==Object.prototype||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error('Invalid shape');}
function array(x,lo,hi){if(!Array.isArray(x)||x.length<lo||x.length>hi)throw Error('Array bound');}
const fail=code=>"RAISE EXCEPTION USING ERRCODE='"+({INVALID_INPUT:"PZ400",ROW_NOT_FOUND:"PZ404",GUARD_FAILED:"PZ409",IDEMPOTENCY_CONFLICT:"PZ409",ALREADY_COMMITTED:"PZ409",COLLECTION_INVARIANT_FAILED:"PZ409",UNSUPPORTED_ISOLATION:"PZ409",EFFECT_BOUND:"PZ409",POSTCONDITION_FAILED:"PZ409",STALE_STATE:"PZ409",REVISION_EXHAUSTED:"PZ409",PROJECTION_INPUT_BOUND:"PZ409",PROJECTION_ROW_COUNT:"PZ409",PROJECTION_OUTPUT_BOUND:"PZ409",PROJECTION_INVARIANT:"PZ409"}[code]??"P0001")+"', MESSAGE='"+code+"';";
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
// Closed contract for durable command identity. Other policies are not
// silently approximated by this implementation.
function bindIdempotency(policy){
 shape(policy,['identity','equivalence','onRepeat','onFailure']);
 if(policy.identity!=='scope-command'||policy.equivalence!=='actor-operation-payload'||
    !['replay','conflict'].includes(policy.onRepeat)||policy.onFailure!=='release')
  throw Error('Unsupported idempotency policy');
 return {identity:policy.identity,equivalence:policy.equivalence,onRepeat:policy.onRepeat,onFailure:policy.onFailure};
}
// Closed boolean tree for stable authorization state. Negation is never
// applied to actor, relationship, scope or validity checks.
function mapAuthorizationTree(node,leaf,depth=0,budget={nodes:0}){
 if(depth>6||++budget.nodes>64)throw Error('Authorization policy bound');
 if(node?.op==='and'||node?.op==='or'){
  shape(node,['op','args']);array(node.args,2,8);
  return {op:node.op,args:node.args.map(n=>mapAuthorizationTree(n,leaf,depth+1,budget))};
 }
 if(node?.op==='not'){
  shape(node,['op','arg']);return {op:'not',arg:mapAuthorizationTree(node.arg,leaf,depth+1,budget)};
 }
 shape(node,['row','field','op','value']);return leaf(node);
}
function authorizationActorFields(b){
 const hasAlternatives=Object.hasOwn(b??{},'alternatives');
 shape(b,['row','field',...(hasAlternatives?['alternatives']:[])]);
 if(hasAlternatives)array(b.alternatives,1,4);
 const fields=[b.field,...(hasAlternatives?b.alternatives:[])];
 if(!id(b.row)||!fields.every(id)||new Set(fields).size!==fields.length)throw Error('Invalid actor alternatives');
 return fields;
}
export function compileAtomicCommand(spec){
 const reporting=spec?.version==='atomic-period-report/v1';
 const opening=spec?.version==='atomic-opening/v1';
 const creating=spec?.version==='atomic-create/v1';
 const writtenFlow=spec?.version==='atomic-effect-flow/v1';
 const hasPost=writtenFlow&&Object.hasOwn(spec,'postconditions');
 const hasConcurrency=writtenFlow&&Object.hasOwn(spec,'concurrency');
 const hasIdempotency=writtenFlow&&Object.hasOwn(spec,'idempotency');
 const hasCollections=writtenFlow&&Object.hasOwn(spec,'collectionInvariants');
 const hasAuthorization=writtenFlow&&Object.hasOwn(spec,'authorization');
 const decision=spec?.version==='atomic-decision/v1';
 const replaying=spec?.version==='atomic-replay/v1';
 const dependent=replaying||spec?.version==='atomic-append/v1';
 const appended=opening||dependent||spec?.version==='atomic-append/v0';
 shape(spec,['version','name','parameters','resources','guards','effects',...(hasPost?['postconditions']:[]),...(hasConcurrency?['concurrency']:[]),...(hasIdempotency?['idempotency']:[]),...(hasCollections?['collectionInvariants']:[]),...(hasAuthorization?['authorization']:[]),...(appended?['appends']:[]),...(replaying?['replay']:[]),...(decision?['decision']:[]),...(creating?['creation']:[]),...(opening?['opening']:[]),...(reporting?['report']:[])]);
 const idempotency=hasIdempotency?bindIdempotency(spec.idempotency):null;
 if(appended)array(spec.appends,1,4);
 if((!appended&&!decision&&!creating&&!reporting&&!writtenFlow&&spec.version!=='atomic-command/v0')||!id(spec.name))throw Error('Invalid command');
 array(spec.parameters,1,12);array(spec.resources,1,8);array(spec.guards,creating?0:1,24);array(spec.effects,1,24);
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
 const creation=creating?spec.creation:null;
 if(creating){shape(creation,['anchor']);if(!resources.has(creation.anchor))throw Error('Creation anchor');}
 const previousProjections=new Map();
 let projectionReads=null;
 let effectConsumer=null,postPhase=false,finalReads=0;
 // A closed history profile over the SAME locked resources and immutable
 // outcome namespace used by the ordinary atomic command runtime.
 let replay;
 if(replaying){
  const r=spec.replay;
  shape(r,['version','kind','anchor','pool','sequenceField','receivedField','priorityField','startField','businessField','closedField','dayParam','pay','reverse','schedule','orders','bounds']);
  if(r.version!=='ordered-history/v1'||!['pay','reverse'].includes(r.kind)||r.anchor===r.pool)throw Error('Replay profile');
  const a=resources.get(r.anchor),p=resources.get(r.pool);
  const intField=(row,n)=>{const f=row?.fields.get(n);if(f?.type!=='int')throw Error('Replay integer field');return f;};
  const seq=intField(a,r.sequenceField),received=intField(a,r.receivedField),priority=intField(a,r.priorityField),start=intField(a,r.startField),business=intField(p,r.businessField),closed=intField(p,r.closedField);
  const day=params.get(r.dayParam);if(day?.type!=='int'||day.lo<0n||day.hi>100000n)throw Error('Replay day parameter');
  const distinct=[r.sequenceField,r.receivedField,r.priorityField,r.startField];if(new Set(distinct).size!==distinct.length||r.businessField===r.closedField)throw Error('Replay field alias');
  shape(r.pay,['operation','amount']);shape(r.reverse,['operation','target']);
  if(![r.pay.operation,r.reverse.operation,r.pay.amount,r.reverse.target].every(id)||r.pay.operation===r.reverse.operation||spec.name!==r[r.kind].operation)throw Error('Replay operation identity');
  const value=params.get(r.kind==='pay'?r.pay.amount:r.reverse.target);
  if(r.kind==='pay'?(value?.type!=='int'||value.lo<1n):!value?.id)throw Error('Replay event input');
  const plan=compileOrderedReplayPair(r.bounds);
  if(seq.lo!==0n||seq.hi!==BigInt(r.bounds.maxEvents)||received.lo!==0n||priority.lo!==0n||priority.hi!==BigInt(r.orders.length-1)||start.lo<0n||start.hi>100000n||business.lo<0n||business.hi>100000n||closed.lo< -1n||closed.hi>100000n)throw Error('Replay field bounds');
  shape(r.schedule,['projection','bindings']);
  const schedule=compileExactTable(r.schedule.projection);
  shape(r.schedule.bindings,schedule.parameterNames);
  const bindings=schedule.parameters.map(x=>{const n=r.schedule.bindings[x.name],f=intField(a,n);if([r.sequenceField,r.receivedField].includes(n))throw Error('Mutable schedule binding');return {sql:f.sql,min:num(x.min),max:num(x.max)};});
  const count=schedule.parameterNames.indexOf(schedule.count);
  array(r.orders,1,8);array(r.orders[0],1,8);
  const buckets=[...r.orders[0]].sort();
  if(new Set(buckets).size!==buckets.length||buckets.includes('cash')||buckets.some(n=>!id(n)))throw Error('Replay bucket identity');
  for(const order of r.orders){if(!Array.isArray(order)||JSON.stringify([...order].sort())!==JSON.stringify(buckets))throw Error('Replay bucket permutation');}
  const countMax=Number(schedule.parameters[count].max);
  if(countMax*buckets.length>r.bounds.maxSlots)throw Error('Replay slot bound');
  for(const n of buckets){const col=schedule.columns.find(c=>c.name===n);if(!col||num(col.min)<0n||num(col.max)>num(r.bounds.maxAmount))throw Error('Replay bucket column');}
  const args=bindings.map((_,i)=>'replay_arg_'+i);
  const declarations=['replay_slots jsonb','replay_rows jsonb','replay_events jsonb','replay_before jsonb','replay_after jsonb','replay_pair jsonb','replay_new jsonb','replay_count integer',...args.map(n=>n+' numeric')];
  const lines=[];
  const reject=(condition)=>unless(condition,'GUARD_FAILED');
  lines.push(reject(day.sql+'>='+start.sql+' AND '+day.sql+'<='+business.sql+' AND '+day.sql+'>'+closed.sql));
  lines.push(reject(seq.sql+'<'+r.bounds.maxEvents));
  for(let i=0;i<bindings.length;i++){const b=bindings[i];lines.push(args[i]+':='+b.sql+';');lines.push(reject(args[i]+' BETWEEN '+literal(b.min)+' AND '+literal(b.max)));}
  lines.push("EXECUTE $schedule$SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM ("+schedule.sql+") t$schedule$ INTO replay_rows USING "+args.join(',')+";");
  lines.push(reject('jsonb_array_length(replay_rows)='+args[count]));
  const caseOrder='CASE '+priority.sql+' '+r.orders.map((order,i)=>'WHEN '+i+' THEN ARRAY['+order.map(text).join(',')+']').join(' ')+' END';
  lines.push("SELECT COALESCE(jsonb_agg(jsonb_build_object('ordinal',((i-1)*"+buckets.length+"+j)::text,'bucket',bucket,'amount',item->>bucket) ORDER BY i,j),'[]'::jsonb) INTO replay_slots FROM jsonb_array_elements(replay_rows) WITH ORDINALITY AS schedule_rows(item,i) CROSS JOIN unnest("+caseOrder+") WITH ORDINALITY AS ordered(bucket,j);");
  lines.push(reject("jsonb_array_length(replay_slots)=jsonb_array_length(replay_rows)*"+buckets.length+" AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(replay_slots) s WHERE s->>'amount' IS NULL)"));
  const where="scope_key=p_scope AND operation IN ("+text(r.pay.operation)+","+text(r.reverse.operation)+") AND payload->>"+text(a.parameter)+"=v_"+a.parameter;
  const sequence="result->'effects'->"+text(a.alias)+"->>"+text(r.sequenceField);
  lines.push("SELECT count(*),COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',command_key,'day',payload->>"+text(r.dayParam)+",'sequence',"+sequence+",'kind',CASE WHEN operation="+text(r.pay.operation)+" THEN 'pay' ELSE 'reverse' END,'amount',CASE WHEN operation="+text(r.pay.operation)+" THEN payload->>"+text(r.pay.amount)+" END,'target',CASE WHEN operation="+text(r.reverse.operation)+" THEN payload->>"+text(r.reverse.target)+" END))),'[]'::jsonb) INTO replay_count,replay_events FROM public.pia_atomic_command_outcome WHERE "+where+";");
  lines.push(reject('replay_count='+seq.sql+" AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(replay_events) e WHERE e->>'sequence' IS NULL)"));
  if(r.kind==='reverse')lines.push(reject("EXISTS(SELECT 1 FROM jsonb_array_elements(replay_events) e WHERE e->>'id'="+value.sql+" AND e->>'kind'='pay' AND (e->>'day')::integer>"+closed.sql+")"));
  lines.push("replay_new:=jsonb_build_object('id',p_command,'day',"+day.sql+"::text,'sequence',("+seq.sql+"+1)::text,'kind',"+text(r.kind)+","+text(r.kind==='pay'?'amount':'target')+","+value.sql+"::text);");
  lines.push("EXECUTE $replay$"+plan.sql+"$replay$ INTO replay_pair USING replay_slots,replay_events,"+start.sql+","+business.sql+",-1,replay_events||jsonb_build_array(replay_new);");
  lines.push("replay_before:=replay_pair->'before'; replay_after:=replay_pair->'after';");
  lines.push(reject("replay_before IS NOT NULL AND replay_after IS NOT NULL AND NOT (replay_before?'error') AND NOT (replay_after?'error') AND (replay_before->>'received')::numeric="+received.sql));
  const amount="(replay_after->>'received')::numeric",prior="(replay_before->>'received')::numeric";
  const values={received:amount,sequence:'('+seq.sql+'+1)',cash_delta:'('+amount+'-'+prior+')',remaining:"(SELECT sum((v->>'remaining')::numeric) FROM jsonb_each(replay_after->'totals') t(k,v))"};
  for(const b of buckets)values['delta_'+b]="((replay_before->'totals'->"+text(b)+"->>'paid')::numeric-(replay_after->'totals'->"+text(b)+"->>'paid')::numeric)";
  replay={declarations,lines,values,r,buckets};
 }
 let report;
 if(reporting){
  const v=spec.report;
  shape(v,['pool','day','table','key','scope','link','state','states','received','allocated','count','disburse','loanParam','poolParam','schedule','due','columns']);
  array(v.columns,1,8);array(v.states,2,2);
  const pool=resources.get(v.pool),day=params.get(v.day);
  if(!pool||day?.type!=='int'||![v.table,v.key,v.scope,v.link,v.state,v.received,v.allocated,v.count,v.disburse,v.loanParam,v.poolParam,v.schedule,v.due,...v.columns].every(id)||!v.schedule.startsWith('pia_append_')||v.poolParam!==pool.parameter||new Set(v.columns).size!==v.columns.length||new Set(v.states).size!==2||!v.states.every(symbol))throw Error('Period report binding');
  const field=n=>'l.'+q(n), sum=v.columns.map(n=>'s.'+q(n)).join('+');
  const sql="WITH loans AS (SELECT "+[v.key,v.state,v.received,v.allocated,v.count].map(q).join(',')+" FROM public."+q(v.table)+" WHERE "+q(v.scope)+"=p_scope AND "+q(v.link)+"=v_"+pool.parameter+" AND "+q(v.state)+" IN ("+v.states.map(text).join(',')+")), schedules AS (SELECT o.payload->>"+text(v.loanParam)+" AS loan,count(*) AS rows,count(DISTINCT o.command_key) AS commands,COALESCE(sum("+sum+"),0) AS total,COALESCE(sum("+sum+") FILTER (WHERE s."+q(v.due)+"<"+day.sql+"),0) AS due FROM public."+q(v.schedule)+" s JOIN public.pia_atomic_command_outcome o ON o.scope_key=s.scope_key AND o.command_key=s.command_key AND o.actor_key=s.actor_key WHERE o.scope_key=p_scope AND o.operation="+text(v.disburse)+" AND o.payload->>"+text(v.poolParam)+"=v_"+pool.parameter+" GROUP BY o.payload->>"+text(v.loanParam)+"), amounts AS (SELECT "+field(v.key)+" AS loan,"+field(v.state)+" AS state,"+field(v.received)+" AS received,"+field(v.allocated)+" AS allocated,"+field(v.count)+" AS expected,s.rows,s.commands,s.total,s.due FROM loans l LEFT JOIN schedules s ON s.loan="+field(v.key)+") SELECT jsonb_build_object('invalid',count(*) FILTER (WHERE rows IS DISTINCT FROM expected OR commands IS DISTINCT FROM 1 OR received<0 OR received>total OR allocated<=0 OR (state="+text(v.states[1])+") IS DISTINCT FROM (received=total)),'arrears',COALESCE(sum(greatest(due-received,0)),0)::text,'outstanding',COALESCE(sum(total-received),0)::text,'delinquent',count(*) FILTER (WHERE due>received)::text,'active_count',count(*) FILTER (WHERE state="+text(v.states[0])+")::text) FROM amounts";
  report={sql,values:['arrears','outstanding','delinquent','active_count']};
 }
 let replayExpressions=false;
 let nodes=0;
 function expression(x,depth=0,allowProjection=false,allowConditional=false){
  if(depth>20||++nodes>256||!x||typeof x!=='object'||Array.isArray(x))throw Error('Expression bound');
  if(x.op==='param'){shape(x,['op','name']);const p=params.get(x.name);if(!p)throw Error('Unknown parameter');return p;}
  if(x.op==='field'){shape(x,['op','row','field']);const f=resources.get(x.row)?.fields.get(x.field);if(!f||(creating&&x.row===creation.anchor))throw Error('Unknown or uncreated field');return f;}
  if(x.op==='final_field'&&postPhase){
   shape(x,['op','row','field']);
   const f=resources.get(x.row)?.fields.get(x.field);
   if(f?.type!=='int')throw Error('Unknown or noninteger final field');
   finalReads++;
   return {...f,sql:'w_'+x.row+'.'+q(x.field)};
  }
  if(x.op==='effect_result'&&writtenFlow&&effectConsumer){
   shape(x,['op','row','field']);
   const prior=effects.get(x.row+'.'+x.field);
   if(!prior||prior.row===effectConsumer.row||prior.target.type!=='int')throw Error('Unknown, same-row, forward or noninteger effect result');
   effectConsumer.after.add(prior.row);
   return {type:'int',lo:prior.target.lo,hi:prior.target.hi,sql:'w_'+prior.row+'.'+q(prior.field)};
  }
  if(x.op==='integer'){shape(x,['op','value']);const n=num(x.value);return {type:'int',lo:n,hi:n,sql:literal(n)};}
  if(x.op==='text'){shape(x,['op','value']);return {type:'text',sql:text(x.value)};}
  if(reporting&&replayExpressions&&x.op==='period_value'){
   shape(x,['op','name']);if(!report.values.includes(x.name))throw Error('Unknown period report value');
   return {type:'int',lo:0n,hi:LIMIT,sql:"(period_report->>"+text(x.name)+")::numeric"};
  }
  if(replaying&&replayExpressions&&x.op==='replay_value'){
   shape(x,['op','name']);if(!Object.hasOwn(replay.values,x.name))throw Error('Unknown replay value');
   return {type:'int',lo:-1000000000000000000n,hi:1000000000000000000n,sql:replay.values[x.name]};
  }
  if(replaying&&replayExpressions&&x.op==='replay_state'){
   shape(x,['op','open','closed']);if(x.open===x.closed)throw Error('Replay state identity');
   return {type:'text',sql:'CASE WHEN '+replay.values.remaining+'=0 THEN '+text(x.closed)+' ELSE '+text(x.open)+' END'};
  }
  if(x.op==='projection_sum'&&dependent&&allowProjection){
   shape(x,['op','collection','column']);
   const prior=previousProjections.get(x.collection),c=prior?.projection.columns.find(c=>c.name===x.column);
   if(!c)throw Error('Unknown or forward projection sum');
   const source=bindProjectionSum({producer:prior.table,column:c.name,min:c.min,max:c.max,maxRows:prior.projection.parameters.find(p=>p.name===prior.projection.count).max});
   if(!projectionReads)throw Error('Unbound projection consumer');
   projectionReads.push(source);
   return {type:'int',lo:BigInt(source.min),hi:BigInt(source.max),sql:'(SELECT COALESCE(sum((r->>'+text(c.name)+')::numeric),0) FROM jsonb_array_elements(projected_'+prior.index+') r)'};
  }
  if(x.op==='if'){
   if(!allowConditional||!['atomic-command/v0','atomic-append/v0'].includes(spec.version))throw Error('Conditional effect profile');
   shape(x,['op','condition','then','else']);shape(x.condition,['op','a','b']);
   if(++nodes>256||depth>=19)throw Error('Conditional predicate bound');
   const child=z=>expression(z,depth+2,false,true);
   return compileIntegerConditional(x.condition.op,child(x.condition.a),child(x.condition.b),child(x.then),child(x.else));
  }
  shape(x,['op','a','b']);const a=expression(x.a,depth+1,allowProjection,allowConditional),b=expression(x.b,depth+1,allowProjection,allowConditional);
  return compileIntegerBinary(x.op,a,b);
 }
 // Boolean composition is deliberately bounded and opt-in to the ordinary
 // command profile; existing comparison SQL stays byte-identical.
 let guardNodes=0;
 function guardSql(g,depth=0){
  if(depth>8||++guardNodes>96)throw Error('Predicate bound');
  if(['and','or','not'].includes(g?.op)){
   if(spec.version!=='atomic-command/v0')throw Error('Boolean predicate profile');
   if(g.op==='not'){
    shape(g,['op','arg']);return 'NOT ('+guardSql(g.arg,depth+1)+')';
   }
   shape(g,['op','args']);array(g.args,2,8);
   return g.args.map(x=>'('+guardSql(x,depth+1)+')').join(g.op==='and'?' AND ':' OR ');
  }
  shape(g,['op','a','b']);
  const a=expression(g.a),b=expression(g.b);
  if(a.type!==b.type||!['eq','ne','lte','gte'].includes(g.op)||(['lte','gte'].includes(g.op)&&a.type!=='int'))throw Error('Guard type');
  const cmp={eq:'=',ne:'<>',lte:'<=',gte:'>='}[g.op];
  return '('+a.sql+') '+cmp+' ('+b.sql+')';
 }
 const guards=spec.guards.map(g=>unless(guardSql(g),'GUARD_FAILED'));
 replayExpressions=true;
 for(const e of spec.effects){
  shape(e,['row','field','value']);
  const f=resources.get(e.row)?.fields.get(e.field);
  const key=e.row+'.'+e.field;
  if(!f||(f.id&&!creating)||effects.has(key)||(creating&&e.row!==creation.anchor))throw Error('Invalid or repeated effect');
  if(writtenFlow&&f.type!=='int')throw Error('Written result flow requires integer assignments');
  effectConsumer=writtenFlow?{row:e.row,after:new Set()}:null;
  const x=expression(e.value,0,false,true);
  const after=effectConsumer?[...effectConsumer.after].sort():[];
  effectConsumer=null;
  if(x.type!==f.type)throw Error('Effect type');
  const integerEffect=f.type==='int'?bindIntegerAssignment({resource:e.row,field:e.field,target:f,value:x}):undefined;
  effects.set(key,{row:e.row,field:e.field,target:f,value:x,variable:'next_'+effects.size,integerEffect,after});
 }
 if(writtenFlow&&![...effects.values()].some(e=>e.after.length))throw Error('Written result flow requires a dependency');
 // Value-based compare-and-set: every written integer field has its own
 // exact typed expected value. This is not a monotonic revision/ABA guard.
 const expectations=[];
 const revisionMode=hasConcurrency&&spec.concurrency?.mode==='compare-state-and-revision';
 if(hasConcurrency){
  const policy=spec.concurrency;shape(policy,['mode','expectations',...(revisionMode?['revisions']:[])]);
  if(policy.mode!=='compare-state'&&!revisionMode)throw Error('Unsupported concurrency policy');
  array(policy.expectations,effects.size,effects.size);
  const seen=new Set(),usedParams=new Set();
  for(const x of policy.expectations){
   shape(x,['row','field','parameter']);
   const e=effects.get(x.row+'.'+x.field),p=params.get(x.parameter);
   if(!id(x.row)||!id(x.field)||!id(x.parameter)||!e||e.target.type!=='int'||p?.type!=='int'||p.lo!==e.target.lo||p.hi!==e.target.hi||
      seen.has(e.row+'.'+e.field)||usedParams.has(x.parameter))throw Error('Invalid concurrency expectation');
   seen.add(e.row+'.'+e.field);usedParams.add(x.parameter);
   expectations.push({row:e.row,field:e.field,parameter:x.parameter,sql:unless(e.target.sql+'='+p.sql,'STALE_STATE')});
  }
  if(revisionMode){
   // One engine-owned counter per written resource; no competing user
   // assignment. Counters never wrap and remain in the same transaction.
   const rows=new Set([...effects.values()].map(e=>e.row)),revisionRows=new Set();
   array(policy.revisions,rows.size,rows.size);
   for(const x of policy.revisions){shape(x,['row','field','parameter']);if(!id(x.row)||!id(x.field)||!id(x.parameter))throw Error('Invalid revision identifiers');}
   for(const x of [...policy.revisions].sort((a,b)=>a.row<b.row?-1:a.row>b.row?1:0)){
    const f=resources.get(x.row)?.fields.get(x.field),p=params.get(x.parameter);
    if(!id(x.row)||!id(x.field)||!id(x.parameter)||!rows.has(x.row)||revisionRows.has(x.row)||
       effects.has(x.row+'.'+x.field)||f?.type!=='int'||f.lo!==0n||f.hi!==2147483647n||
       p?.type!=='int'||p.lo!==f.lo||p.hi!==f.hi||usedParams.has(x.parameter))
     throw Error('Invalid monotonic revision binding');
    revisionRows.add(x.row);usedParams.add(x.parameter);
    expectations.push({row:x.row,field:x.field,parameter:x.parameter,sql:unless(f.sql+'='+p.sql,'STALE_STATE')+' '+unless(f.sql+'<'+literal(f.hi),'REVISION_EXHAUSTED')});
    const value=compileIntegerBinary('add',f,{type:'int',lo:1n,hi:1n,sql:literal(1n)});
    effects.set(x.row+'.'+x.field,{row:x.row,field:x.field,target:f,value,variable:'next_'+effects.size,
     integerEffect:bindIntegerAssignment({resource:x.row,field:x.field,target:f,value}),after:[]});
   }
  }
  expectations.sort((a,b)=>a.row<b.row?-1:a.row>b.row?1:a.field<b.field?-1:a.field>b.field?1:0);
 }
 // Authorization is derived from persisted actor bindings, never a client
 // actor parameter. Every resource must be covered and the relationship
 // graph must also be checked before any historical result is disclosed.
 const authorityChecks=[],readPredicates=[],readLinks=[];
 const authority=(sql,code)=>{authorityChecks.push(unless(sql,code));readPredicates.push(sql);};
 if(hasAuthorization){
  if(!idempotency)throw Error('Contextual authorization requires explicit idempotency');
  const policy=spec.authorization,hasState=Object.hasOwn(policy??{},'stateConditions'),hasTree=Object.hasOwn(policy??{},'statePolicy');
  shape(policy,['mode','bindings','links',...(hasState?['stateConditions']:[]),...(hasTree?['statePolicy']:[]),...(Object.hasOwn(spec.authorization,'reads')?['reads']:[])]);
  if(Object.hasOwn(spec.authorization,'reads')&&spec.authorization.reads!=='authorized-graph')throw Error('Unsupported contextual read policy');
  const inherited=policy.mode==='related-actor';
  if(policy.mode!=='actor-match'&&!inherited)throw Error('Unsupported authorization policy');
  if(inherited&&resources.size<2)throw Error('Related authorization requires an authority resource');
  const required=inherited?resources.size-1:resources.size;
  array(policy.bindings,required,required);array(policy.links,resources.size-1,resources.size-1);
  const covered=new Set(),linked=new Set();
  for(const b of policy.bindings){
   const names=authorizationActorFields(b),fields=names.map(name=>resources.get(b.row)?.fields.get(name));
   if(covered.has(b.row)||fields.some((f,i)=>!f?.id||effects.has(b.row+'.'+names[i])))throw Error('Unsafe actor binding');
   covered.add(b.row);
   if(names.length===1)authority(fields[0].sql+'=p_actor','ROW_NOT_FOUND');
   else{
    // All candidate identity fields must be valid, even if one matches.
    for(const f of fields)authority(validValue(f.sql,f),'ROW_NOT_FOUND');
    authority(fields.map(f=>'('+f.sql+'=p_actor)').join(' OR '),'ROW_NOT_FOUND');
   }
  }
  let anchor;
  for(const l of policy.links){
   shape(l,['from','field','to']);
   const f=resources.get(l.from)?.fields.get(l.field),target=resources.get(l.to);
   if(![l.from,l.field,l.to].every(id)||l.from===l.to||!f?.id||!target||linked.has(l.to)||
      effects.has(l.from+'.'+l.field)||(anchor!==undefined&&anchor!==l.from))throw Error('Unsafe authorization link');
   anchor=l.from;linked.add(l.to);
   authorityChecks.push(unless(f.sql+'=v_'+target.parameter,inherited?'ROW_NOT_FOUND':'GUARD_FAILED'));
   readLinks.push(f.sql+'=r_'+l.to+'.'+q(target.key));
  }
  // Every related target must grant authority, not merely any one of them.
  // The only unbound resource is the anchor and every path is a proven
  // direct reference from it. Caller-selected unrelated parents cannot grant.
  if(inherited&&(!anchor||covered.has(anchor)||[...linked].some(row=>!covered.has(row))))
   throw Error('Incomplete inherited authority coverage');
  // Stable authorization attributes are distinct from business guards.
  // Only bound persisted fields and typed contract constants are allowed.
  // A command may not write its own authorization attributes, including
  // generated revision effects. Replay rechecks the current attributes.
  function bindStateLeaf(c){
   const f=resources.get(c.row)?.fields.get(c.field),key=c.row+'.'+c.field;
   if(!id(c.row)||!id(c.field)||!f||effects.has(key))throw Error('Unsafe authorization state field');
   let rhs;
   if(f.type==='int'){
    const n=num(c.value);
    if(n<f.lo||n>f.hi||!['eq','ne','gte','lte'].includes(c.op))throw Error('Invalid integer authorization condition');
    rhs=literal(n);
   }else if(f.values){
    if(!f.values.includes(c.value)||!['eq','ne'].includes(c.op))throw Error('Invalid enum authorization condition');
    rhs=text(c.value);
   }else throw Error('Unsupported authorization state type');
   return {valid:validValue(f.sql,f),sql:f.sql+' '+({eq:'=',ne:'<>',gte:'>=',lte:'<='}[c.op])+' '+rhs};
  }
  if(hasState){
   array(policy.stateConditions,1,16);
   const seenState=new Set();
   for(const c of policy.stateConditions){
    shape(c,['row','field','op','value']);
    const key=c.row+'.'+c.field;
    if(seenState.has(key))throw Error('Unsafe authorization state field');
    seenState.add(key);
    const leaf=bindStateLeaf(c);
    authority('('+leaf.valid+') AND ('+leaf.sql+')','ROW_NOT_FOUND');
   }
  }
  if(hasTree){
   const tree=mapAuthorizationTree(policy.statePolicy,c=>{
    const leaf=bindStateLeaf(c);
    // Mandatory validity checks outside the boolean tree: NOT or OR
    // can never turn invalid persisted state into authorization.
    authority(leaf.valid,'ROW_NOT_FOUND');
    return {sql:leaf.sql};
   });
   function render(n){
    if(n.op==='not')return 'NOT ('+render(n.arg)+')';
    if(n.op==='and'||n.op==='or')return n.args.map(x=>'('+render(x)+')').join(n.op==='and'?' AND ':' OR ');
    return n.sql;
   }
   authority(render(tree),'ROW_NOT_FOUND');
  }
 }
 // Scoped sibling aggregate. The linked parent must be written and locked
 // by every admitted command; the logical binder proves the restrictive FK.
 // READ COMMITTED is required so a waiter sees committed sibling changes.
 const collectionGuards=[],collectionChecks=[];
 if(hasCollections){
  if(!idempotency)throw Error('Collection invariants require explicit idempotency');
  array(spec.collectionInvariants,1,8);
  const seen=new Set();
  for(const c of spec.collectionInvariants){
   shape(c,['kind','child','parent','reference','field','maxRows','min','max']);
   if(c.kind!=='sum'||![c.child,c.parent,c.reference,c.field].every(id)||c.child===c.parent||
      !Number.isInteger(c.maxRows)||c.maxRows<1||c.maxRows>100)throw Error('Invalid collection invariant');
   const child=resources.get(c.child),parent=resources.get(c.parent),f=child?.fields.get(c.field),link=child?.fields.get(c.reference);
   const lo=num(c.min),hi=num(c.max),key=c.child+'.'+c.parent+'.'+c.reference+'.'+c.field;
   if(!parent||!link?.id||f?.type!=='int'||lo>hi||seen.has(key)||
      !effects.has(c.child+'.'+c.field)||![...effects.values()].some(e=>e.row===c.parent)||
      effects.has(c.child+'.'+c.reference))throw Error('Unproven collection invariant');
   seen.add(key);
   collectionGuards.push(unless(link.sql+'=v_'+parent.parameter,'GUARD_FAILED'));
   const sample='SELECT '+q(c.field)+' AS amount FROM public.'+q(child.table)+' WHERE '+q(child.scope)+'=p_scope AND '+q(c.reference)+'=v_'+parent.parameter+' LIMIT '+(c.maxRows+1);
   collectionChecks.push(unless('(SELECT count(*)<='+c.maxRows+' AND count(*) FILTER (WHERE '+validValue('amount',f)+')=count(*) AND COALESCE(sum(amount::numeric),0) BETWEEN '+literal(lo)+' AND '+literal(hi)+' FROM ('+sample+') AS bounded)','COLLECTION_INVARIANT_FAILED'));
  }
 }
 // A postcondition observes the final persisted values of the already
 // locked graph, not the cached RETURNING record or an arbitrary query.
 const postconditions=[];
 if(hasPost){
  array(spec.postconditions,1,16);postPhase=true;
  for(const condition of spec.postconditions){
   shape(condition,['op','a','b']);
   const before=finalReads;
   const a=expression(condition.a),b=expression(condition.b);
   if(a.type!=='int'||b.type!=='int'||!['eq','ne','lte','gte'].includes(condition.op)||before===finalReads)
    throw Error('Invalid integer postcondition');
   postconditions.push(unless('('+a.sql+') '+({eq:'=',ne:'<>',lte:'<=',gte:'>='}[condition.op])+' ('+b.sql+')','POSTCONDITION_FAILED'));
  }
  postPhase=false;
 }
 if(creating){const target=resources.get(creation.anchor);if(effects.size!==target.fields.size||[...target.fields.keys()].some(n=>!effects.has(creation.anchor+'.'+n)))throw Error('Incomplete creation fields');}
 if(replaying){
  const r=replay.r;
  for(const [field,name] of [[r.sequenceField,'sequence'],[r.receivedField,'received']]){
   const e=effects.get(r.anchor+'.'+field);if(!e||e.value.sql!==replay.values[name])throw Error('Replay effect required');
  }
  if(effects.has(r.anchor+'.'+r.priorityField)||effects.has(r.anchor+'.'+r.startField)||Object.values(r.schedule.bindings).some(n=>effects.has(r.anchor+'.'+n)))throw Error('Replay terms immutable');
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
  const reads=[];
  const bindings=projection.parameters.map(p=>{
   projectionReads=[];
   const x=expression(a.bindings[p.name],0,true);
   if(x.type!=='int')throw Error('Noninteger projection binding');
   reads.push(...projectionReads.map(source=>({parameter:p.name,source})));
   projectionReads=null;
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
  const maxRows=projection.parameters[countIndex].max;
  const outputs=projection.columns.map(c=>({column:c.name,min:c.min,max:c.max,maxRows}));
  previousProjections.set(a.table,{table:a.table,projection,index:appends.length});
  appends.push({table:a.table,projection,bindings,invariants,countIndex,reads,outputs});
 }
 const projectionFlow=appends.length?planProjectionDataflow(appends.map(a=>({id:a.table,reads:a.reads,outputs:a.outputs}))):{steps:[]};
 const projectionsByTable=new Map(appends.map((a,i)=>[a.table,{a,i}]));
 const ordered=[...resources.values()].sort((a,b)=>a.table<b.table?-1:a.table>b.table?1:0);
 const fn='pia_cmd_'+spec.name;
 const declarations=[
  'prior public.pia_atomic_command_outcome%ROWTYPE','outcome jsonb',
  ...[...params].map(([n,p])=>'v_'+n+' '+(p.type==='int'?'numeric':'text')),
  ...ordered.map(r=>'r_'+r.alias+' public.'+q(r.table)+'%ROWTYPE'),
  ...(writtenFlow?ordered.map(r=>'w_'+r.alias+' public.'+q(r.table)+'%ROWTYPE'):[]),
  ...[...effects.values()].map(e=>e.variable+' '+(e.target.type==='int'?'numeric':'text')),
  ...(reporting?['period_report jsonb']:[]),
  ...(replay?.declarations??[]),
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
 if(hasCollections)lines.push(unless("current_setting('transaction_isolation')='read committed'",'UNSUPPORTED_ISOLATION'));
 // One scope/command identity across all operation types. Advisory hash
 // collisions only serialize additional commands, not change identity.
 lines.push("PERFORM pg_advisory_xact_lock(745293001, hashtext(p_scope||':'||p_command));");
 const lookupOutcome=()=>{
 lines.push('SELECT * INTO prior FROM public.pia_atomic_command_outcome WHERE scope_key=p_scope AND command_key=p_command;');
  lines.push("IF FOUND THEN "+unless("prior.actor_key=p_actor AND prior.operation="+text(spec.name)+" AND prior.payload=p_payload",'IDEMPOTENCY_CONFLICT')+(idempotency?.onRepeat==='conflict'?' '+fail('ALREADY_COMMITTED'):' RETURN prior.result;')+" END IF;");
 };
 if(!hasAuthorization)lookupOutcome();
 // A globally stable table order, one locked row per table in this profile.
 for(const r of ordered){
  if(creating&&r.alias===creation.anchor)continue;
  lines.push('SELECT * INTO r_'+r.alias+' FROM public.'+q(r.table)+' WHERE '+q(r.key)+'=v_'+r.parameter+' AND '+q(r.scope)+'=p_scope FOR UPDATE;');
  lines.push('IF NOT FOUND THEN '+fail('ROW_NOT_FOUND')+' END IF;');
  if(!hasAuthorization)for(const f of r.fields.values())lines.push(unless(validValue(f.sql,f),'INVALID_PERSISTED_STATE'));
 }
 if(hasAuthorization){
  lines.push(...authorityChecks);
  for(const r of ordered)for(const f of r.fields.values())lines.push(unless(validValue(f.sql,f),'INVALID_PERSISTED_STATE'));
  lookupOutcome();
 }
 lines.push(...guards,...collectionGuards);
 // All resources are locked and scoped before comparing caller expectations.
 // An exact committed replay returns before this check, by design.
 lines.push(...expectations.map(e=>e.sql));
 if(report){lines.push('SELECT report_row INTO period_report FROM ('+report.sql+') AS report_data(report_row);');lines.push(unless("(period_report->>'invalid')::numeric=0",'GUARD_FAILED'));}
 if(opening){
  const v=spec.opening;shape(v,['anchor','available','business','closed','day','amount','sources']);
  const root=resources.get(v.anchor);if(!root||!Array.isArray(v.sources)||v.sources.length!==4)throw Error('Opening profile');
  const names=v.sources.map(s=>text(s.operation));
  lines.push(unless("NOT EXISTS(SELECT 1 FROM public.pia_atomic_command_outcome WHERE scope_key=p_scope AND operation IN ("+names.join(',')+") AND payload->>"+text(root.parameter)+"=v_"+root.parameter+")",'GUARD_FAILED'));
 }
 if(decision){
  const v=spec.decision;shape(v,['kind','anchor','stateField','submit','approve','reject','draft','submitted','approved','rejected']);
  const root=resources.get(v.anchor);if(!root||!['submit','approve','reject'].includes(v.kind)||![v.submit,v.approve,v.reject].every(id)||spec.name!==v[v.kind])throw Error('Decision profile');
  const where='scope_key=p_scope AND operation='+text(v.submit)+' AND payload->>'+text(root.parameter)+'=v_'+root.parameter;
  if(v.kind==='submit')lines.push(unless('(SELECT count(*) FROM public.pia_atomic_command_outcome WHERE '+where+')=0','GUARD_FAILED'));
  else lines.push(unless('(SELECT count(*) FROM public.pia_atomic_command_outcome WHERE '+where+')=1 AND EXISTS(SELECT 1 FROM public.pia_atomic_command_outcome WHERE '+where+' AND actor_key<>p_actor)','GUARD_FAILED'));
 }
 if(replay)lines.push(...replay.lines);
 // Legacy commands evaluate all values before any write. The native-only
 // flow evaluates each row group immediately before its write, keeping r_
 // as the immutable locked snapshot and w_ as the checked returned row.
 const evaluate=e=>{
  lines.push(e.variable+':=('+e.value.sql+');');
  const target=e.integerEffect?{type:e.integerEffect.type,lo:BigInt(e.integerEffect.invariant.min),hi:BigInt(e.integerEffect.invariant.max)}:e.target;
  lines.push(unless(validValue(e.variable,target),'EFFECT_BOUND'));
 };
 if(!writtenFlow)for(const e of effects.values())evaluate(e);
 // Evaluate projection inputs and all derived rows from the ORIGINAL locked
 // snapshots. Row-count, null output, sum invariants must pass before writes.
 for(const step of projectionFlow.steps){
  const {a,i}=projectionsByTable.get(step.id);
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
 // Preserve the existing stable resource order as explicit write dependencies.
 // Values above remain bound to the original locked snapshot.
 const writes=ordered.flatMap(r=>{
  const list=[...effects.values()].filter(e=>e.row===r.alias);
  return list.length?[{r,list}]:[];
 });
 const writeByAlias=new Map(writes.map(w=>[w.r.alias,w]));
 const writePlan=planEffectOrder(writes.map(({r,list},i)=>({
  id:r.alias,after:writtenFlow?[...new Set(list.flatMap(e=>e.after))].sort():i?[writes[i-1].r.alias]:[],
  effect:creating?bindRowCreate({resource:r.table,fields:[r.key,r.scope,...list.map(e=>e.field)],source:'bound-values',maxRows:1}):
   bindRowAssignment({resource:r.table,fields:list.map(e=>e.field),source:'bound-values'})
 })));
 for(const step of writePlan.steps){
  const {r,list}=writeByAlias.get(step.id),effect=step.effect;
  if(writtenFlow)for(const e of list)evaluate(e);
  const returned=(writtenFlow?'w_':'r_')+r.alias;
  if(effect.kind==='create'){
   lines.push('BEGIN INSERT INTO public.'+q(effect.destination.resource)+' ('+effect.fields.map(q).join(', ')+') VALUES ('+['v_'+r.parameter,'p_scope',...list.map(e=>e.variable)].join(', ')+') RETURNING * INTO r_'+r.alias+'; EXCEPTION WHEN unique_violation THEN '+fail('GUARD_FAILED')+' WHEN foreign_key_violation THEN '+fail('ROW_NOT_FOUND')+' END;');
  }else lines.push('UPDATE public.'+q(effect.destination.resource)+' SET '+effect.fields.map((f,i)=>q(f)+'='+list[i].variable).join(', ')+' WHERE '+q(r.key)+'=v_'+r.parameter+' AND '+q(r.scope)+'=p_scope RETURNING * INTO '+returned+';');
  lines.push('IF NOT FOUND THEN '+fail('EFFECT_MISSING')+' END IF;');
  for(const e of list)lines.push(unless(returned+'.'+q(e.field)+'='+e.variable,'EFFECT_MISMATCH'));
  if(writtenFlow)for(const e of list)lines.push(unless(validValue(returned+'.'+q(e.field),e.target),'EFFECT_BOUND'));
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
 const verifyFinal=()=>{
  // Re-read all bound rows before sealing the outcome. Even a later write
  // that changes an earlier row through an immediate trigger cannot make
  // a stale RETURNING record look like a valid final state.
  for(const r of ordered){
   lines.push('SELECT * INTO w_'+r.alias+' FROM public.'+q(r.table)+' WHERE '+q(r.key)+'=v_'+r.parameter+' AND '+q(r.scope)+'=p_scope;');
   lines.push(unless('FOUND','POSTCONDITION_FAILED'));
   for(const [field,f] of r.fields){
    const actual='w_'+r.alias+'.'+q(field);
    const e=effects.get(r.alias+'.'+field);
    lines.push(unless(validValue(actual,f),'POSTCONDITION_FAILED'));
    lines.push(unless(actual+' IS NOT DISTINCT FROM '+(e?e.variable:f.sql),'POSTCONDITION_FAILED'));
   }
  }
  lines.push(...postconditions,...collectionChecks);
 };
 if(hasPost||revisionMode||idempotency)verifyFinal();
 const result=ordered.flatMap(r=>{
  const list=[...effects.values()].filter(e=>e.row===r.alias);
  return list.length?[text(r.alias)+',jsonb_build_object('+list.map(e=>text(e.field)+','+(writtenFlow?'w_':'r_')+r.alias+'.'+q(e.field)+'::text').join(',')+')']:[];
 }).join(',');
 const collections=appends.map((a,i)=>text(a.table.slice('pia_append_'.length))+',projected_'+i).join(',');
 lines.push("outcome:=jsonb_build_object('command',p_command,'actor',p_actor,'effects',jsonb_build_object("+result+")"+(appended?",'collections',jsonb_build_object("+collections+")":"")+");");
 lines.push("INSERT INTO public.pia_atomic_command_outcome(scope_key,command_key,actor_key,operation,payload,result) VALUES(p_scope,p_command,p_actor,"+text(spec.name)+",p_payload,outcome);");
 if(idempotency){
  // Verify the persisted seal, not the caller's cached intended result.
  lines.push('SELECT * INTO prior FROM public.pia_atomic_command_outcome WHERE scope_key=p_scope AND command_key=p_command;');
  lines.push(unless('FOUND','OUTCOME_MISMATCH'));
  lines.push(unless('prior.actor_key IS NOT DISTINCT FROM p_actor AND prior.operation IS NOT DISTINCT FROM '+text(spec.name)+' AND prior.payload IS NOT DISTINCT FROM p_payload AND prior.result IS NOT DISTINCT FROM outcome','OUTCOME_MISMATCH'));
  // An immediate outcome trigger could have modified a previously checked
  // row. Check the locked graph once more before returning to the caller.
  verifyFinal();
 }
 lines.push('RETURN outcome;');
 const ddl='CREATE FUNCTION public.'+q(fn)+'(p_scope text,p_actor text,p_command text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nDECLARE\n'+declarations.join(';\n')+';\nBEGIN\n'+lines.join('\n')+'\nEND;\n$pia$;\nREVOKE ALL ON FUNCTION public.'+q(fn)+'(text,text,text,jsonb) FROM PUBLIC;\n';
 if(ddl.length>(appended?160000:64000))throw Error('Expanded command bound');
 const readPlans=[];
 if(hasAuthorization&&spec.authorization.reads==='authorized-graph'){
  const graph=[...resources.values()];
  const from=graph.map(r=>'public.'+q(r.table)+' AS r_'+r.alias).join(', ');
  const predicates=[...graph.map(r=>'r_'+r.alias+'.'+q(r.scope)+'=p_scope'),...readLinks,...readPredicates,
   ...graph.flatMap(r=>[...r.fields.values()].map(f=>validValue(f.sql,f)))];
  for(const [i,r] of graph.entries()){
   const functionName='pia_read_graph_'+i;
   const where=[...predicates,'r_'+r.alias+'.'+q(r.key)+'=p_identity'].map(p=>'('+p+')').join(' AND ');
   const sql='CREATE FUNCTION public.'+functionName+'(p_scope text,p_actor text,p_identity text) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $read$ SELECT EXISTS (SELECT 1 FROM '+from+' WHERE '+where+') $read$;';
   if(sql.length>64000)throw Error('Expanded read policy bound');
   readPlans.push({alias:r.alias,functionName,ddl:sql});
  }
 }
 return Object.freeze({functionName:fn,ddl,...(readPlans.length?{readPlans:Object.freeze(readPlans)}:{}),...(idempotency?{idempotency:Object.freeze(idempotency)}:{}),...(writtenFlow?{writeOrder:Object.freeze(writePlan.steps.map(s=>s.id))}:{}),lockOrder:Object.freeze(ordered.map(r=>r.table)),appendCollections:Object.freeze(appends.map(a=>Object.freeze({table:a.table,columns:a.projection.columns,countMax:Number(a.projection.parameters.find(p=>p.name===a.projection.count).max)})))});
}

// Lower a closed logical binding to SQL identifiers exclusively from canonical IR.
// Deliberately excludes mixed ownership, writable registries, alternate mutators,
// generated columns, state initializers, and non-integer numeric fields.
export const COMMAND_ID_PATTERN='^[A-Za-z0-9_-]{1,40}$';
export const COMMAND_INTEGER_PATTERN='^(0|-?[1-9][0-9]*)$';
const clean=f=>f&&f.required===true&&f.nullable===false&&!f.ownerManaged&&!f.readCapability&&
 f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&
 !f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField&&!f.pattern;
// The only exception to the closed non-null atomic graph is a bounded
// plain-text optional field on the read-only scope entity. It is never
// bound as an operand, identity, reference, policy or command result.
export function isAtomicScopeMetadata(f){
 return Boolean(f&&Object.keys(f).every(k=>['name','type','required','nullable','unique','minLength','maxLength'].includes(k))&&id(f.name)&&f.type==='string'&&f.required===false&&f.nullable===true&&f.unique===false&&Number.isInteger(f.maxLength)&&f.maxLength>=1&&f.maxLength<=160&&(f.minLength===undefined||(Number.isInteger(f.minLength)&&f.minLength>=0&&f.minLength<=f.maxLength)));
}
const identity=(f,unique)=>clean(f)&&f.type==='string'&&f.unique===unique&&!f.choices&&f.minLength===1&&f.maxLength===40;
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
export function bindAtomicCommand(entities,spec,anchor){
 const reporting=spec?.version==='atomic-command/period-v1'&&spec.period?.report!==undefined;
 const opening=spec?.version==='atomic-command/opening-v1';
 const creating=spec?.version==='atomic-command/create-v1';
 const writtenFlow=spec?.version==='atomic-command/effect-flow-v1';
 const hasPost=writtenFlow&&Object.hasOwn(spec,'postconditions');
 const hasConcurrency=writtenFlow&&Object.hasOwn(spec,'concurrency');
 const hasIdempotency=writtenFlow&&Object.hasOwn(spec,'idempotency');
 const hasCollections=writtenFlow&&Object.hasOwn(spec,'collectionInvariants');
 const hasAuthorization=writtenFlow&&Object.hasOwn(spec,'authorization');
 const decision=spec?.version==='atomic-command/decision-v1';
 const period=spec?.version==='atomic-command/period-v1';
 const replaying=spec?.version==='atomic-command/v4';
 const dependent=replaying||spec?.version==='atomic-command/v3';
 const appended=opening||dependent||spec?.version==='atomic-command/v2';
 shape(spec,['version','name','scopeEntity','parameters','resources','links','guards','effects',...(hasPost?['postconditions']:[]),...(hasConcurrency?['concurrency']:[]),...(hasIdempotency?['idempotency']:[]),...(hasCollections?['collectionInvariants']:[]),...(hasAuthorization?['authorization']:[]),...(appended?['appends']:[]),...(replaying?['replay']:[]),...(period?['period']:[]),...(decision?['decision']:[]),...(creating?['creation']:[]),...(opening?['opening']:[])]);
 if(appended)array(spec.appends,1,4);
 if((!appended&&!period&&!decision&&!creating&&!writtenFlow&&spec.version!=='atomic-command/v1')||!id(spec.name)||!Array.isArray(entities))throw Error('Unsupported logical command');
 array(spec.parameters,1,12);array(spec.resources,period||creating||opening?1:2,period||opening?1:8);array(spec.links,period||creating||opening?0:1,period||opening?0:7);
 const em=new Map(entities.map(e=>[e.name,e])),scope=em.get(spec.scopeEntity);
 const get=(e,n)=>e?.fields.find(f=>f.name===n);
 if(!scope||!identity(get(scope,scope.publicIdentity),true)||get(scope,scope.publicIdentity).reference)throw Error('Invalid scope entity');
 const parameters=spec.parameters.map(p=>{if(p.name==='command'||p.name==='actor'||p.name==='scope')throw Error('Reserved context parameter');return p;});
 let actorBindings;
 if(hasAuthorization){
  const hasState=Object.hasOwn(spec.authorization??{},'stateConditions'),hasTree=Object.hasOwn(spec.authorization??{},'statePolicy');
  shape(spec.authorization,['mode','bindings',...(hasState?['stateConditions']:[]),...(hasTree?['statePolicy']:[]),...(Object.hasOwn(spec.authorization,'reads')?['reads']:[])]);
  if(Object.hasOwn(spec.authorization,'reads')&&spec.authorization.reads!=='authorized-graph')throw Error('Unsupported contextual read policy');
  if(hasState)array(spec.authorization.stateConditions,1,16);
  const inherited=spec.authorization.mode==='related-actor';
  if(spec.authorization.mode!=='actor-match'&&!inherited)throw Error('Unsupported authorization policy');
  const required=spec.resources.length-(inherited?1:0);
  if(required<1)throw Error('Missing authority resource');
  array(spec.authorization.bindings,required,required);
  actorBindings=new Map();
  for(const b of spec.authorization.bindings){
   const fields=authorizationActorFields(b);
   if(actorBindings.has(b.row))throw Error('Invalid actor binding');
   actorBindings.set(b.row,new Set(fields));
  }
 }
 const rs=new Map(),participants=new Set([scope.name]);
 for(const x of spec.resources){
  shape(x,['alias','entity','scope','parameter','fields']);
  const e=em.get(x.entity),key=get(e,e?.publicIdentity),sf=get(e,x.scope);
  if(!e||!id(x.alias)||rs.has(x.alias)||participants.has(e.name)||!identity(key,true)||key.reference||
     !identity(sf,false)||sf.reference?.target!==scope.name||sf.reference?.onDelete!=='restrict'||
     e.uniqueWhen||(!creating&&e.uniqueTogether)||e.overdueAlert||e.recipientIdentity||e.fields.some(f=>!clean(f)))
    throw Error('Unsupported scoped resource');
  array(x.fields,1,24);
  if(new Set(x.fields).size!==x.fields.length)throw Error('Duplicate binding field');
  const fields=new Map();
  for(const name of x.fields){
   const f=get(e,name),column=snake(name);
   if(!id(column)||!f||f.unique||name===e.publicIdentity||name===x.scope)throw Error('Unsafe bound field');
   let lowered;
   if(actorBindings?.get(x.alias)?.has(name)){
    if(f.reference||!identity(f,false))throw Error('Actor binding requires a bounded non-reference identity field');
    lowered={name:column,type:'id'};
   }
   else if(f.reference&&identity(f,false)&&f.reference.onDelete==='restrict')lowered={name:column,type:'id'};
   else if(creating&&!f.reference&&identity(f,false))lowered={name:column,type:'id'};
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
  if(creating){const e=spec.effects.find(x=>x.row===root&&x.field===l.field);if(e?.value?.op!=='param'||e.value.name!==to.parameter)throw Error('Creation reference binding');return null;}
  return {op:'eq',a:{op:'field',row:root,field:l.field},b:{op:'param',name:to.parameter}};
 });
 if(targets.size!==rs.size-1)throw Error('Every secondary resource must be linked from anchor');
 const resolveField=(row,name)=>{const f=rs.get(row)?.fields.get(name);if(!f)throw Error('Unknown bound field');return f;};
 function expr(x,depth=0,allowWritten=false,allowFinal=false,allowConditional=false){
  if(depth>20||!x||typeof x!=='object'||Array.isArray(x))throw Error('Logical expression');
  if(x.op==='field'||(writtenFlow&&allowWritten&&x.op==='effect_result')||(allowFinal&&x.op==='final_field')){shape(x,['op','row','field']);return {...x,field:resolveField(x.row,x.field).name};}
  if(['param','integer','text'].includes(x.op)||(replaying&&['replay_value','replay_state'].includes(x.op))||(reporting&&x.op==='period_value'))return x;
  if(dependent&&x.op==='projection_sum'){shape(x,['op','collection','column']);if(!id(x.collection)||x.collection.length>19||!id(x.column))throw Error('Invalid projection sum');return {...x,collection:'pia_append_'+x.collection};}
  if(x.op==='if'){
   if(!allowConditional||!['atomic-command/v1','atomic-command/v2'].includes(spec.version))throw Error('Conditional effect profile');
   shape(x,['op','condition','then','else']);shape(x.condition,['op','a','b']);
   const child=z=>expr(z,depth+2,false,false,true);
   return {op:'if',condition:{op:x.condition.op,a:child(x.condition.a),b:child(x.condition.b)},then:child(x.then),else:child(x.else)};
  }
  shape(x,['op','a','b']);return {op:x.op,a:expr(x.a,depth+1,allowWritten,allowFinal,allowConditional),b:expr(x.b,depth+1,allowWritten,allowFinal,allowConditional)};
 }
 // Recursively bind only predicates, never arbitrary SQL or boolean-valued
 // mutation expressions. Engine-injected link guards remain separate conjuncts.
 let logicalGuardNodes=0;
 function bindGuard(g,depth=0){
  if(depth>8||++logicalGuardNodes>96)throw Error('Predicate bound');
  if(['and','or','not'].includes(g?.op)){
   if(spec.version!=='atomic-command/v1')throw Error('Boolean predicate profile');
   if(g.op==='not'){
    shape(g,['op','arg']);return {op:g.op,arg:bindGuard(g.arg,depth+1)};
   }
   shape(g,['op','args']);array(g.args,2,8);
   return {op:g.op,args:g.args.map(x=>bindGuard(x,depth+1))};
  }
  return expr(g);
 }
 array(spec.guards,creating?0:1,24);array(spec.effects,1,24);
 const effects=spec.effects.map(e=>{
  shape(e,['row','field','value']);const f=resolveField(e.row,e.field);
  if(f.type==='id'&&!creating)throw Error('Reference effect forbidden');
  return {row:e.row,field:f.name,value:expr(e.value,0,writtenFlow,false,true)};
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
 if(creating){
  shape(spec.creation,['anchor']);
  if(spec.creation.anchor!==root||spec.effects.some(e=>e.row!==root))throw Error('Creation root');
  const expected=rr.entity.fields.filter(f=>f.name!==rr.entity.publicIdentity&&f.name!==rr.scope);
  if(expected.length!==rr.fields.size||expected.some(f=>!rr.fields.has(f.name)))throw Error('Creation requires every persisted field');
  for(const f of expected.filter(f=>f.reference))if(!spec.links.some(l=>l.from===root&&l.field===f.name))throw Error('Unbound creation reference');
 }
 if(opening){
  const v=spec.opening;shape(v,['anchor','available','business','closed','day','amount','sources']);
  if(v.anchor!==root||parameters.length!==3||spec.appends.length!==1||!id(v.day)||!id(v.amount)||new Set([rr.parameter,v.day,v.amount]).size!==3)throw Error('Opening profile');
  const cash=resolveField(root,v.available),business=resolveField(root,v.business),closed=resolveField(root,v.closed),day=parameters.find(p=>p.name===v.day),amount=parameters.find(p=>p.name===v.amount);
  if(cash.type!=='int'||cash.min!=='0'||business.type!=='int'||closed.type!=='int'||day?.type!=='int'||day.min!=='0'||day.max!=='100000'||amount?.type!=='int'||amount.min!=='1'||amount.max!==cash.max)throw Error('Opening field bounds');
  const F=field=>({op:'field',row:root,field}),P=name=>({op:'param',name}),I=value=>({op:'integer',value});
  const guards=[{op:'eq',a:F(v.available),b:I('0')},{op:'eq',a:P(v.day),b:F(v.business)},{op:'gte',a:P(v.day),b:{op:'add',a:F(v.closed),b:I('1')}}];
  const effects=[{row:root,field:v.available,value:P(v.amount)}];
  if(JSON.stringify(spec.guards)!==JSON.stringify(guards)||JSON.stringify(spec.effects)!==JSON.stringify(effects))throw Error('Opening requires zero balance and current open day');
  array(v.sources,4,4);
  for(const source of v.sources){
   shape(source,['operation','collection','poolParameter','date','accounts']);
   if(![source.operation,source.collection,source.poolParameter].every(id))throw Error('Ledger source identity');
   if(source.date?.kind==='payload'){shape(source.date,['kind','field']);if(!id(source.date.field))throw Error('Ledger date');}
   else if(source.date?.kind==='effect'){shape(source.date,['kind','row','field']);if(!id(source.date.row)||!id(source.date.field))throw Error('Ledger date');}
   else throw Error('Ledger date');
   array(source.accounts,2,5);
   if(new Set(source.accounts).size!==source.accounts.length||source.accounts.some(n=>!Number.isInteger(n)||n<1||n>5)||!source.accounts.includes(1))throw Error('Ledger account mapping');
  }
 }
 let loweredReport;
 if(period){
  const v=spec.period;shape(v,['businessField','closedField','dayParam',...(reporting?['report']:[])]);
  const business=resolveField(root,v.businessField),closed=resolveField(root,v.closedField),day=parameters.find(p=>p.name===v.dayParam);
  if(v.businessField===v.closedField||business.type!=='int'||business.min!=='0'||business.max!=='100000'||closed.type!=='int'||closed.min!=='-1'||closed.max!=='100000'||day?.type!=='int'||day.min!=='0'||day.max!=='99999'||parameters.length!==2||parameters.find(p=>p.name===rr.parameter)?.type!=='id')throw Error('Period field bounds');
  const F=field=>({op:'field',row:root,field}),P={op:'param',name:v.dayParam},I={op:'integer',value:'1'};
  const guards=[{op:'eq',a:P,b:F(v.businessField)},{op:'gte',a:P,b:{op:'add',a:F(v.closedField),b:I}}];
  const effects=[{row:root,field:v.closedField,value:P},{row:root,field:v.businessField,value:{op:'add',a:P,b:I}}];
  if(reporting){
   const z=v.report;shape(z,['loanEntity','loanScope','poolField','stateField','states','receivedField','allocatedField','countField','disburse','loanParam','schedule','due','columns','outputs']);
   const loan=em.get(z.loanEntity),scopeField=get(loan,z.loanScope),link=get(loan,z.poolField),state=get(loan,z.stateField);
   if(!loan||!identity(get(loan,loan.publicIdentity),true)||scopeField?.reference?.target!==scope.name||link?.reference?.target!==rr.entity.name||!Array.isArray(z.states)||z.states.length!==2||z.states.some(n=>!state?.choices?.some(c=>c.value===n)))throw Error('Period report scope');
   for(const n of [z.receivedField,z.allocatedField,z.countField]){const f=get(loan,n);if(!f||!['int32','decimal'].includes(f.type)||!clean(f))throw Error('Period report field');}
   const outputs=['arrears','outstanding','delinquent','active_count'];shape(z.outputs,outputs);
   if(new Set(Object.values(z.outputs)).size!==4||Object.values(z.outputs).some(n=>[v.businessField,v.closedField].includes(n)))throw Error('Period report output');
   for(const n of outputs){const f=resolveField(root,z.outputs[n]);if(f.type!=='int'||f.min!=='0')throw Error('Period report output');effects.push({row:root,field:z.outputs[n],value:{op:'period_value',name:n}});}
   loweredReport={pool:root,day:v.dayParam,table:snake(loan.name),key:snake(loan.publicIdentity),scope:snake(z.loanScope),link:snake(z.poolField),state:snake(z.stateField),states:z.states,received:snake(z.receivedField),allocated:snake(z.allocatedField),count:snake(z.countField),disburse:z.disburse,loanParam:z.loanParam,poolParam:rr.parameter,schedule:'pia_append_'+z.schedule,due:z.due,columns:z.columns};
  }
  if(JSON.stringify(spec.guards)!==JSON.stringify(guards)||JSON.stringify(spec.effects)!==JSON.stringify(effects))throw Error('Period must seal current day and advance exactly once');
 }
 if(decision){
  const v=spec.decision;shape(v,['kind','anchor','stateField','submit','approve','reject','draft','submitted','approved','rejected']);
  const state=resolveField(root,v.stateField),names=[v.submit,v.approve,v.reject],states=[v.draft,v.submitted,v.approved,v.rejected];
  if(v.anchor!==root||!['submit','approve','reject'].includes(v.kind)||!names.every(id)||new Set(names).size!==3||spec.name!==v[v.kind]||state.type!=='enum'||!states.every(symbol)||new Set(states).size!==4||states.some(s=>!state.values.includes(s))||parameters.length!==rs.size||parameters.some(p=>p.type!=='id'))throw Error('Decision profile');
  const before=v.kind==='submit'?v.draft:v.submitted,after=v.kind==='submit'?v.submitted:v.kind==='approve'?v.approved:v.rejected;
  const guards=[{op:'eq',a:{op:'field',row:root,field:v.stateField},b:{op:'text',value:before}}];
  const effects=[{row:root,field:v.stateField,value:{op:'text',value:after}}];
  if(JSON.stringify(spec.guards)!==JSON.stringify(guards)||JSON.stringify(spec.effects)!==JSON.stringify(effects))throw Error('Decision must follow fixed transition');
 }
 if(replaying&&spec.replay?.anchor!==root)throw Error('Replay history must bind the command anchor');
 const postconditions=hasPost?(array(spec.postconditions,1,16),spec.postconditions.map(g=>expr(g,0,false,true))):undefined;
 let concurrency;
 if(hasConcurrency){
  const revisionMode=spec.concurrency?.mode==='compare-state-and-revision';
  shape(spec.concurrency,['mode','expectations',...(revisionMode?['revisions']:[])]);array(spec.concurrency.expectations,1,24);
  const bindExpectation=x=>{shape(x,['row','field','parameter']);return {...x,field:resolveField(x.row,x.field).name};};
  concurrency={mode:spec.concurrency.mode,expectations:spec.concurrency.expectations.map(bindExpectation)};
  if(revisionMode){array(spec.concurrency.revisions,1,8);concurrency.revisions=spec.concurrency.revisions.map(bindExpectation);}

 }
 let collectionInvariants;
 if(hasCollections){
  array(spec.collectionInvariants,1,8);
  collectionInvariants=spec.collectionInvariants.map(c=>{
   shape(c,['kind','child','parent','reference','field','maxRows','min','max']);
   if(c.child!==root||!spec.links.some(l=>l.from===c.child&&l.to===c.parent&&l.field===c.reference))
    throw Error('Collection invariant requires canonical anchor relationship');
   return {...c,reference:resolveField(c.child,c.reference).name,field:resolveField(c.child,c.field).name};
  });
 }
 const authorization=hasAuthorization?{mode:spec.authorization.mode,
  ...(Object.hasOwn(spec.authorization,'reads')?{reads:spec.authorization.reads}:{}),
  bindings:spec.authorization.bindings.map(b=>({...b,field:resolveField(b.row,b.field).name,
   ...(Object.hasOwn(b,'alternatives')?{alternatives:b.alternatives.map(f=>resolveField(b.row,f).name)}:{})})),
  links:spec.links.map(l=>({...l,field:resolveField(l.from,l.field).name})),
  ...(Object.hasOwn(spec.authorization,'stateConditions')?{stateConditions:spec.authorization.stateConditions.map(c=>{
   shape(c,['row','field','op','value']);
   return {...c,field:resolveField(c.row,c.field).name};
  })}:{}),
  ...(Object.hasOwn(spec.authorization,'statePolicy')?{statePolicy:mapAuthorizationTree(spec.authorization.statePolicy,c=>({...c,field:resolveField(c.row,c.field).name}))}:{})}:undefined;
 const lowered={version:loweredReport?'atomic-period-report/v1':opening?'atomic-opening/v1':creating?'atomic-create/v1':decision?'atomic-decision/v1':replaying?'atomic-replay/v1':dependent?'atomic-append/v1':appended?'atomic-append/v0':writtenFlow?'atomic-effect-flow/v1':'atomic-command/v0',name:spec.name,parameters,resources:[...rs].map(([alias,r])=>({
  alias,table:snake(r.entity.name),key:snake(r.entity.publicIdentity),scope:snake(r.scope),parameter:r.parameter,fields:[...r.fields.values()]
 })),guards:[...linkGuards.filter(Boolean),...spec.guards].map(g=>bindGuard(g)),effects,...(hasPost?{postconditions}:{}),...(hasConcurrency?{concurrency}:{}),...(hasIdempotency?{idempotency:spec.idempotency}:{}),...(hasCollections?{collectionInvariants}:{}),...(hasAuthorization?{authorization}:{}),...(appended?{appends}:{}),...(replaying?{replay:spec.replay}:{}),...(decision?{decision:spec.decision}:{}),...(creating?{creation:spec.creation}:{}),...(opening?{opening:spec.opening}:{}),...(loweredReport?{report:loweredReport}:{})};
 const plan=compileAtomicCommand(lowered);
 const resultRows=Object.fromEntries([...rs.keys()].map(alias=>[alias,[...spec.effects.filter(e=>e.row===alias).map(e=>e.field),
  ...(concurrency?.revisions??[]).filter(e=>e.row===alias).map(e=>e.field)]]).filter(([,fields])=>fields.length));
 return {plan,participants:[...participants],parameters:parameters.map(p=>({name:p.name,type:p.type})),resultRows};
}
// Read a closed immutable command source, never arbitrary client SQL.
// The source operation fixes the scope, resource identity and collection.
function bindAtomicHistory(ir,op){
 shape(op.behavior,['kind','field','input']);
 const b=op.behavior,commands=ir.operations.filter(o=>o.behavior?.kind==='atomicCommand');
 const source=commands.find(o=>o.behavior.atomicCommand.spec.name===b.field),spec=source?.behavior.atomicCommand.spec;
 const entity=ir.entities.find(e=>e.name===op.entity),root=spec?.resources.find(r=>r.entity===op.entity);
 if(!source||!entity||!root||source.entity!==op.entity||op.method!=='GET'||op.statuses.join(',')!=='200,400,401,403,404'||!id(b.field)||!id(b.input)||
    !/^\/api\/[A-Za-z0-9_/-]+\/\{[A-Za-z][A-Za-z0-9_]*\}\/[A-Za-z0-9_-]+$/.test(op.path)||!op.path.includes('{'+entity.publicIdentity+'}')||
    op.capability!==ir.operations.find(o=>o.entity===op.entity&&o.behavior.kind==='get')?.capability||op.capability==='public')throw Error('Invalid atomic history source');
 const cols=['command','actor'];let data,day='0',ord='0';
 const baseWhere="o.scope_key=$1 AND o.operation="+text(b.field)+" AND o.payload->>"+text(root.parameter)+"=$2";
 const pair=(name,value)=>text(name)+','+value;
 const outcome=pair('command','o.command_key')+','+pair('actor','o.actor_key');
 if(b.input==='journal'){
  if(spec.version!=='atomic-command/opening-v1'||root.alias!==spec.opening.anchor)throw Error('Journal must bind canonical opening source');
  cols.push('operation','effective_day','account_code','signed_amount','ordinal');
  const fields=cols.slice(2).map(n=>pair(n,"CAST(j."+q(n)+" AS text)"));
  data="SELECT jsonb_build_object('command',j.command_key,'actor',j.actor_key,"+fields.join(',')+") AS item,j.effective_day AS sort_day,j.command_key AS sort_key,j.ordinal AS sort_ordinal FROM public.pia_journal j WHERE j.scope_key=$1 AND j.pool_key=$2";
 }else if(b.input==='effects'){
  if(spec.version!=='atomic-command/period-v1'||!spec.period?.report)throw Error('History effects require immutable period snapshot');
  const fields=spec.effects.filter(e=>e.row===root.alias).map(e=>e.field);
  cols.push(...fields);day="CAST(o.result->'effects'->"+text(root.alias)+"->>"+text(spec.period.closedField)+" AS integer)";
  data="SELECT jsonb_build_object("+outcome+","+fields.map(n=>pair(n,"o.result->'effects'->"+text(root.alias)+"->>"+text(n))).join(',')+") AS item,"+day+" AS sort_day,o.command_key AS sort_key,0 AS sort_ordinal FROM public.pia_atomic_command_outcome o WHERE "+baseWhere;
 }else{
  const append=spec.appends?.find(x=>x.collection===b.input);
  if(!append)throw Error('Unbound immutable history collection');
  const plan=compileExactTable(append.projection),fields=plan.columns.map(c=>c.name);cols.push(...fields);
  data="SELECT jsonb_build_object("+outcome+","+fields.map(n=>pair(n,"CAST(s."+q(n)+" AS text)")).join(',')+") AS item,0 AS sort_day,o.command_key AS sort_key,s.ordinal AS sort_ordinal FROM public."+q('pia_append_'+b.input)+" s JOIN public.pia_atomic_command_outcome o ON o.scope_key=s.scope_key AND o.command_key=s.command_key AND o.actor_key=s.actor_key WHERE "+baseWhere;
 }
 if(new Set(cols).size!==cols.length||cols.some(n=>!id(n)))throw Error('History column collision');
 const order='sort_day,sort_key,sort_ordinal',limit='CAST($3 AS integer)',offset='CAST($4 AS integer)';
 // Single statement snapshot: missing and foreign-scope parent indistinguishable;
 // extra row indicates next page, avoiding full count scans on every request.
 const sql="WITH selected AS ("+data+" ORDER BY "+order+" LIMIT ("+limit+"+1) OFFSET "+offset+"), page AS (SELECT * FROM selected ORDER BY "+order+" LIMIT "+limit+") SELECT CASE WHEN EXISTS(SELECT 1 FROM public."+q(snake(entity.name))+" WHERE "+q(snake(entity.publicIdentity))+"=$2 AND "+q(snake(root.scope))+"=$1) THEN jsonb_build_object('items',COALESCE((SELECT jsonb_agg(item ORDER BY "+order+") FROM page),'[]'::jsonb),'hasMore',(SELECT count(*) FROM selected)>"+limit+") ELSE NULL END AS result";
 return {name:op.name,columns:cols,sqlNest:sql,sqlSpring:sql.replaceAll('$1',':scope').replaceAll('$2',':identity').replaceAll('$3',':limit').replaceAll('$4',':offset')};
}
export function validateAtomicCommandBindings(ir){
 const commands=ir.operations.filter(o=>o.behavior?.kind==='atomicCommand'||o.behavior?.atomicCommand!==undefined);
 const creationCommands=commands.filter(x=>x.behavior?.atomicCommand?.spec?.version==='atomic-command/create-v1');
 if(commands.some(x=>x.behavior?.atomicCommand?.spec?.version==='atomic-command/effect-flow-v1')&&
    (commands.length!==1||ir.operations.some(x=>x.behavior.kind==='atomicHistory')))throw Error('Written effect flow requires isolated command graph');
 if(commands.length>(creationCommands.length?12:8))throw Error('Too many commands');
 const result=new Map(),names=new Set();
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
     ops.some(x=>!['get','listPage','atomicCommand','atomicHistory'].includes(x.behavior.kind)||x.capability==='public'||
      (x.behavior.kind!=='atomicCommand'&&(x.capability===o.capability||!x.capability.endsWith('.read')))))throw Error('Unreviewed competing resource mutation or authority');
  }
  // A create on another entity with a multi-resource effect may also bypass
  // the command. This first profile admits only pure read and command operations.
  if(ir.operations.some(x=>!['health','get','listPage','atomicCommand','atomicHistory'].includes(x.behavior.kind)))throw Error('Mixed mutator composition unsupported');
  result.set(o.name,b);
 }
 // A mutable financial pool may be created only as an empty, open-period
 // registry row. Bind this exception to the existing checked opening and
 // period profiles, not to a domain/entity name or caller-provided balance.
 const initializedPools=new Map();
 for(const creator of creationCommands){
  const z=creator.behavior.atomicCommand.spec,root=z.resources.find(r=>r.alias===z.creation.anchor);
  const opener=commands.find(o=>{const s=o.behavior.atomicCommand.spec;return s.version==='atomic-command/opening-v1'&&s.resources[0].entity===root.entity;});
  if(!opener)continue;
  const opening=opener.behavior.atomicCommand.spec,v=opening.opening;
  const closer=commands.find(o=>{const s=o.behavior.atomicCommand.spec;return s.version==='atomic-command/period-v1'&&s.resources[0].entity===root.entity;});
  const period=closer?.behavior.atomicCommand.spec.period;
  const day=z.parameters.find(p=>p.name!==root.parameter);
  const openDay=opening.parameters.find(p=>p.name===v.day);
  const fields=[v.available,v.business,v.closed,...Object.values(period?.report?.outputs??{})];
  const allowed=new Set([opening.name,closer?.behavior.atomicCommand.spec.name,...v.sources.map(s=>s.operation)]);
  if(!closer||!period?.report||period.businessField!==v.business||period.closedField!==v.closed||
     z.resources.length!==1||z.links.length||z.guards.length||z.parameters.length!==2||
     root.scope!==opening.resources[0].scope||z.scopeEntity!==opening.scopeEntity||
     day?.type!=='int'||day.min!==openDay.min||day.max!==openDay.max||
     new Set(fields).size!==fields.length||root.fields.length!==fields.length||fields.some(f=>!root.fields.includes(f))||
     commands.some(o=>o!==creator&&allowed.has(o.behavior.atomicCommand.spec.name)&&o.capability===creator.capability))
   throw Error('Unsafe mutable pool initialization profile');
  for(const field of fields){
   const effect=z.effects.find(e=>e.row===root.alias&&e.field===field);
   const expected=field===v.business?{op:'param',name:day.name}:{op:'integer',value:field===v.closed?'-1':'0'};
   if(JSON.stringify(effect?.value)!==JSON.stringify(expected))throw Error('Pool must initialize empty with unsealed period');
  }
  initializedPools.set(root.entity,allowed);
 }
 // Both replay commands must agree on the entire immutable history profile,
 // including linked resource graph, parameter names and schedule bindings.
 for(const o of commands.filter(x=>x.behavior.atomicCommand.spec.version==='atomic-command/v4')){
  const s=o.behavior.atomicCommand.spec,r=s.replay;
  const pair=commands.filter(x=>[r.pay.operation,r.reverse.operation].includes(x.behavior.atomicCommand.spec.name));
  if(pair.length!==2||pair.some(x=>{
   const z=x.behavior.atomicCommand.spec;
   if(z.version!=='atomic-command/v4'||x.entity!==o.entity)return true;
   const {kind,...profile}=z.replay,{kind:_,...expected}=r;
   return JSON.stringify(profile)!==JSON.stringify(expected)||JSON.stringify(z.resources)!==JSON.stringify(s.resources)||JSON.stringify(z.links)!==JSON.stringify(s.links);
  }))throw Error('Incomplete or inconsistent replay command pair');
  for(const x of commands.filter(x=>!pair.includes(x))){
   const z=x.behavior.atomicCommand.spec;
   const anchor=s.resources.find(a=>a.alias===r.anchor),pool=s.resources.find(a=>a.alias===r.pool);
   for(const e of z.effects){
    const res=z.resources.find(a=>a.alias===e.row);
    if(res?.entity!==anchor.entity||![r.sequenceField,r.receivedField,r.priorityField,r.startField,...Object.values(r.schedule.bindings)].includes(e.field))continue;
    if(z.version==='atomic-command/create-v1'){
     if(z.creation.anchor!==e.row||([r.sequenceField,r.receivedField].includes(e.field)&&(e.value.op!=='integer'||e.value.value!=='0')))throw Error('Invalid replay initialization');
     continue;
    }
    const decision=commands.find(o=>o.behavior.atomicCommand.spec.version==='atomic-command/decision-v1'&&o.entity===x.entity)?.behavior.atomicCommand.spec.decision;
    const source=z.resources.find(a=>a.entity===pool.entity);
    const fromBusiness=e.field===r.startField&&decision&&e.value.op==='field'&&e.value.row===source?.alias&&e.value.field===r.businessField&&z.links.some(l=>l.from===e.row&&l.to===source.alias)&&z.guards.some(g=>g.op==='eq'&&g.a?.op==='field'&&g.a.row===e.row&&g.a.field===decision.stateField&&g.b?.op==='text'&&g.b.value===decision.approved)&&z.effects.some(f=>f.row===e.row&&f.field===decision.stateField&&f.value.op==='text'&&![decision.draft,decision.submitted,decision.approved,decision.rejected].includes(f.value.value));
    if(!fromBusiness)throw Error('Competing replay history mutation');
   }
  }
 }
 for(const o of commands.filter(x=>x.behavior.atomicCommand.spec.version==='atomic-command/period-v1')){
  const s=o.behavior.atomicCommand.spec,resource=s.resources[0],v=s.period;
  const replay=commands.filter(x=>x.behavior.atomicCommand.spec.version==='atomic-command/v4');
  if(replay.length!==2||replay.some(x=>{
   const z=x.behavior.atomicCommand.spec,r=z.replay,p=z.resources.find(a=>a.alias===r.pool);
   return z.scopeEntity!==s.scopeEntity||p?.entity!==resource.entity||p.scope!==resource.scope||r.businessField!==v.businessField||r.closedField!==v.closedField||x.capability===o.capability;
  }))throw Error('Period must share the replay pool and independent authority');
  if(v.report){
   const r=v.report,pay=replay.find(x=>x.behavior.atomicCommand.spec.replay.kind==='pay').behavior.atomicCommand.spec,profile=pay.replay,loan=pay.resources.find(a=>a.alias===profile.anchor),link=pay.links.find(l=>l.from===profile.anchor&&l.to===profile.pool);
   const dis=commands.find(x=>x.behavior.atomicCommand.spec.name===r.disburse)?.behavior.atomicCommand.spec,ds=dis?.resources.find(a=>a.entity===r.loanEntity),dp=dis?.resources.find(a=>a.entity===resource.entity),schedule=dis?.appends?.find(a=>a.collection===r.schedule);
   const allocation=pay.effects.find(e=>e.row===profile.anchor&&e.value.op==='replay_state');
   if(!schedule||!ds||!dp||r.loanEntity!==loan.entity||r.loanScope!==loan.scope||r.poolField!==link?.field||r.receivedField!==profile.receivedField||r.loanParam!==loan.parameter||r.loanParam!==ds.parameter||dp.parameter!==resource.parameter||r.countField!==profile.schedule.bindings[profile.schedule.projection.count]||JSON.stringify([...r.columns].sort())!==JSON.stringify([...profile.orders[0]].sort())||!allocation||r.stateField!==allocation.field||JSON.stringify(r.states)!==JSON.stringify([allocation.value.open,allocation.value.closed])||JSON.stringify(schedule.projection)!==JSON.stringify(profile.schedule.projection)||!schedule.projection.columns.some(c=>c.name===r.due)||!dis.effects.some(e=>e.row===ds.alias&&e.field===r.allocatedField&&e.value.op==='field')||!commands.some(x=>x.behavior.atomicCommand.spec.version==='atomic-command/opening-v1'))throw Error('Period report must bind verified schedule and replay');
  }
  for(const x of commands.filter(x=>x!==o)){
   const z=x.behavior.atomicCommand.spec;
   if(z.version==='atomic-command/create-v1'&&initializedPools.has(resource.entity)&&z.resources.find(a=>a.alias===z.creation.anchor)?.entity===resource.entity)continue;
   if(z.effects.some(e=>z.resources.find(a=>a.alias===e.row)?.entity===resource.entity&&[v.businessField,v.closedField,...Object.values(v.report?.outputs??{})].includes(e.field)))throw Error('Competing period mutation');
  }
 }
 for(const o of commands.filter(x=>x.behavior.atomicCommand.spec.version==='atomic-command/decision-v1')){
  const s=o.behavior.atomicCommand.spec,v=s.decision,names=[v.submit,v.approve,v.reject];
  const group=commands.filter(x=>names.includes(x.behavior.atomicCommand.spec.name));
  if(group.length!==3||group.some(x=>{
   const z=x.behavior.atomicCommand.spec;
   if(z.version!=='atomic-command/decision-v1'||x.entity!==o.entity||z.scopeEntity!==s.scopeEntity)return true;
   const {kind,...profile}=z.decision,{kind:_,...expected}=v;
   return JSON.stringify(profile)!==JSON.stringify(expected)||JSON.stringify(z.resources)!==JSON.stringify(s.resources)||JSON.stringify(z.links)!==JSON.stringify(s.links)||JSON.stringify(z.parameters)!==JSON.stringify(s.parameters);
  }))throw Error('Incomplete decision group');
  const submit=group.find(x=>x.behavior.atomicCommand.spec.decision.kind==='submit');
  if(group.some(x=>x!==submit&&x.capability===submit.capability))throw Error('Decision requires separate submit and approve authority');
  const root=s.resources.find(x=>x.alias===v.anchor);
  // No ordinary command may reopen a draft or set a protected decision state.
  // Remaining lifecycle transitions must not admit a non-approved draft.
  for(const x of commands.filter(x=>!group.includes(x))){
   const z=x.behavior.atomicCommand.spec,res=z.resources.find(y=>y.entity===root.entity);
   if(!res)continue;
   for(const e of z.effects.filter(e=>e.row===res.alias&&e.field===v.stateField)){
    if(z.version==='atomic-command/create-v1'){
     if(z.creation.anchor!==e.row||e.value.op!=='text'||e.value.value!==v.draft)throw Error('Creation must initialize draft');
     continue;
    }
    if(e.value.op==='text'){
     if([v.draft,v.submitted,v.approved,v.rejected].includes(e.value.value)||!z.guards.some(g=>g.op==='eq'&&g.a?.op==='field'&&g.a.row===res.alias&&g.a.field===v.stateField&&g.b?.op==='text'&&g.b.value===v.approved))throw Error('Competing decision transition');
    }else if(e.value.op==='replay_state'){
     if([e.value.open,e.value.closed].some(n=>[v.draft,v.submitted,v.approved,v.rejected].includes(n))||!z.guards.some(g=>g.op==='eq'&&g.a?.op==='field'&&g.a.row===res.alias&&g.a.field===v.stateField&&g.b?.op==='text'&&g.b.value===v.approved) && ![v.draft,v.submitted,v.approved,v.rejected].every(n=>z.guards.some(g=>g.op==='ne'&&g.a?.op==='field'&&g.a.row===res.alias&&g.a.field===v.stateField&&g.b?.op==='text'&&g.b.value===n)))throw Error('Competing decision replay transition');
    }else throw Error('Competing decision state mutation');
   }
  }
 }
 if(creationCommands.length){
  const created=new Map();
  for(const o of creationCommands){const z=o.behavior.atomicCommand.spec,root=z.resources.find(r=>r.alias===z.creation.anchor);if(created.has(root.entity))throw Error('Duplicate creation path');created.set(root.entity,o);}
  for(const [entity,creator] of created){
   const transitions=commands.filter(o=>o.entity===entity&&o.behavior.atomicCommand.spec.version==='atomic-command/decision-v1');
   if(!transitions.length&&commands.some(o=>o!==creator&&!initializedPools.get(entity)?.has(o.behavior.atomicCommand.spec.name)&&o.behavior.atomicCommand.spec.effects.some(e=>o.behavior.atomicCommand.spec.resources.find(r=>r.alias===e.row)?.entity===entity)))throw Error('Created registry must remain immutable');
  }
 }
 const histories=ir.operations.filter(x=>x.behavior?.kind==='atomicHistory');
 if(histories.length>8||new Set(histories.map(x=>x.name)).size!==histories.length||histories.some(x=>ir.operations.some(y=>x!==y&&(x.name===y.name||x.path===y.path&&x.method===y.method))))throw Error('Invalid atomic history composition');
 for(const h of histories)bindAtomicHistory(ir,h);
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
 return bindings;
}

// First generated runtime profile: all resources belong to one bounded
// command graph. No write route besides the command; bootstrap is operator-only.
// Authenticated subject and organization enter through existing session
// verification, never through the public DTO. This is application-level
// scoping, not a database-RLS or production IAM assertion.
// Compose validated plans over a shared graph and scoped command namespace.
export function atomicCommandComposition(ir,api){
 const bindings=compileAtomicCommandOperations(ir,api);
 if(!bindings.size)return null;
 const histories=ir.operations.filter(o=>o.behavior.kind==='atomicHistory').map(o=>{
  const plan=bindAtomicHistory(ir,o),ep=api?.paths?.[o.path]?.get,params=ep?.parameters;
  const key=ir.entities.find(e=>e.name===o.entity).publicIdentity;
  if(!ep||ep.requestBody||Object.keys(ep.responses??{}).sort().join(',')!=='200,400,401,403,404'||!Array.isArray(params)||params.length!==3)throw Error('History HTTP wire');
  const path=params.find(p=>p.in==='path'&&p.name===key);
  if(path?.required!==true)throw Error('History path wire');
  wireScalar(api,path.schema,'id');
  for(const [n,min,max] of [['limit',1,50],['offset',0,1000000]]){
   const p=params.find(p=>p.in==='query'&&p.name===n),s=p?.schema;
   if(p?.required!==true||s?.type!=='integer'||s.minimum!==min||s.maximum!==max||s.default!==undefined)throw Error('History page bound');
  }
  const response=ep.responses['200'];
  if(Object.keys(response?.content??{}).join(',')!=='application/json')throw Error('History response content');
  const body=wireObject(api,response.content['application/json'].schema,['items','hasMore']),items=derefWire(api,body.items),hasMore=derefWire(api,body.hasMore);
  if(items?.type!=='array'||items.maxItems!==50||(items.minItems??0)!==0||hasMore?.type!=='boolean')throw Error('History response shape');
  const row=wireObject(api,items.items,plan.columns);for(const v of Object.values(row))wireScalar(api,v,'result');
  return plan;
 });
 const commands=[],collections=[],tables=new Set(),readFunctions={},readDdl=[];
 const creation=ir.operations.some(o=>o.behavior?.atomicCommand?.spec?.version==='atomic-command/create-v1');
 let scope,scopeColumns,requiredRead;
 const declaredScopes=new Set(ir.operations.filter(o=>o.behavior.kind==='atomicCommand').map(o=>o.behavior.atomicCommand.spec.scopeEntity));
 const reserved=ir.entities.some(e=>e.name==='PiaAtomicCommandOutcome'||e.fields.some(f=>!clean(f)&&!(declaredScopes.size===1&&declaredScopes.has(e.name)&&f.name!==e.publicIdentity&&isAtomicScopeMetadata(f))));
 if(reserved||ir.operations.some(o=>o.capability.endsWith('.tenant')||o.capability.endsWith('.decide.checked')))
  throw Error('Unsupported isolated command runtime graph');
 const orderedBindings=[...bindings].sort(([x],[y])=>Number(ir.operations.find(o=>o.name===x).behavior.atomicCommand.spec.version==='atomic-command/period-v1')-Number(ir.operations.find(o=>o.name===y).behavior.atomicCommand.spec.version==='atomic-command/period-v1'));
 for(const [name,b] of orderedBindings){
  const op=ir.operations.find(o=>o.name===name),spec=op.behavior.atomicCommand.spec,period=spec.version==='atomic-command/period-v1';
  if(!creation&&!period&&(b.participants.length!==ir.entities.length||ir.entities.some(e=>!b.participants.includes(e.name))))
   throw Error('Unsupported isolated command runtime graph');
  const currentScope=ir.entities.find(e=>e.name===spec.scopeEntity);
  const columns=Object.fromEntries([[currentScope.name,snake(currentScope.publicIdentity)],...spec.resources.map(x=>[x.entity,snake(x.scope)])]);
  if(scope&&(scope.name!==currentScope.name||Object.keys(columns).some(k=>creation?Object.hasOwn(scopeColumns,k)&&scopeColumns[k]!==columns[k]:scopeColumns[k]!==columns[k])))
   throw Error('Incompatible command scope graph');
  if(!scope){scope=currentScope;scopeColumns=columns;}
  else if(creation)Object.assign(scopeColumns,columns);
  const reads=[];
  for(const entity of b.participants){
   const read=ir.operations.find(o=>o.entity===entity&&o.behavior.kind==='get');
   const list=ir.operations.find(o=>o.entity===entity&&o.behavior.kind==='listPage');
   if(read.capability!==list.capability||read.capability===op.capability)throw Error('Inconsistent protected read authority');
   reads.push(read.capability);
  }
  const normalized=[...new Set(reads)].sort();
  if(creation)requiredRead=[...new Set([...(requiredRead??[]),...normalized])].sort();
  else if(period){if(!requiredRead||normalized.some(x=>!requiredRead.includes(x)))throw Error('Incompatible period read authority');}
  else {if(requiredRead&&JSON.stringify(requiredRead)!==JSON.stringify(normalized))throw Error('Incompatible command read authority');requiredRead=normalized;}
  for(const collection of b.plan.appendCollections){
   if(tables.has(collection.table))throw Error('Shared append collection unsupported');
   tables.add(collection.table);collections.push(collection);
  }
  for(const read of b.plan.readPlans??[]){
   const entity=spec.resources.find(r=>r.alias===read.alias)?.entity;
   if(!entity||Object.hasOwn(readFunctions,entity)||ir.entities.find(e=>e.name===entity).fields.some(f=>f.name.toLowerCase()==='_pia_total'))throw Error('Invalid contextual read binding');
   readFunctions[entity]=read.functionName;readDdl.push(read.ddl);
  }
  commands.push({name,capability:op.capability,parameters:b.parameters,functionName:b.plan.functionName,plan:b.plan});
 }
 if(creation&&ir.entities.some(e=>!Object.hasOwn(scopeColumns,e.name)))throw Error('Unscoped creation graph');
 const ledgerCommands=ir.operations.filter(o=>o.behavior?.atomicCommand?.spec?.version==='atomic-command/opening-v1');
 let ledgerDdl=[];
 if(ledgerCommands.length){
  if(ledgerCommands.length!==1||!creation)throw Error('One opening command per scoped graph');
  const opening=ledgerCommands[0].behavior.atomicCommand.spec,v=opening.opening,pool=opening.resources[0];
  const sources=v.sources,used=new Set(),union=[];
  for(const source of sources){
   const operation=ir.operations.find(o=>o.behavior?.atomicCommand?.spec?.name===source.operation);
   const z=operation?.behavior.atomicCommand.spec,resource=z?.resources.find(r=>r.entity===pool.entity&&r.scope===pool.scope);
   const append=z?.appends?.find(c=>c.collection===source.collection);
   if(!resource||resource.parameter!==source.poolParameter||resource.parameter!==pool.parameter||!append||used.has(source.collection))throw Error('Unbound ledger source');
   used.add(source.collection);
   const projection=compileExactTable(append.projection),code=projection.columns.find(c=>c.name==='account_code'),amount=projection.columns.find(c=>c.name==='signed_amount');
   if(projection.columns.length!==2||!code||code.min!=='1'||Number(code.max)!==source.accounts.length||!amount||num(amount.min)>=0n||num(amount.max)<=0n)throw Error('Ledger posting shape');
   if(!append.invariants.some(i=>i.column==='signed_amount'&&i.equals.op==='integer'&&i.equals.value==='0'))throw Error('Unbalanced ledger source');
   if(source.operation===opening.name&&(source.accounts.join(',')!=='1,5'||source.collection!==opening.appends[0].collection||source.date.kind!=='payload'||source.date.field!==v.day))throw Error('Opening journal mapping');
   if(source.date.kind==='payload'&&!z.parameters.some(p=>p.name===source.date.field&&p.type==='int'))throw Error('Unbound ledger effective date');
   if(source.date.kind==='effect'&&!z.effects.some(e=>e.row===source.date.row&&e.field===source.date.field))throw Error('Unbound ledger effective date');
   const effective=source.date.kind==='payload'?'o.payload->>'+text(source.date.field):"o.result->'effects'->"+text(source.date.row)+"->>"+text(source.date.field);
   union.push("SELECT l.scope_key,l.command_key,l.actor_key,o.operation,o.payload->>"+text(source.poolParameter)+" AS pool_key,("+effective+")::integer AS effective_day,(CASE l.account_code "+source.accounts.map((n,i)=>'WHEN '+(i+1)+' THEN '+n).join(' ')+" END)::integer AS account_code,l.signed_amount,l.ordinal FROM public."+q('pia_append_'+source.collection)+" l JOIN public.pia_atomic_command_outcome o ON o.scope_key=l.scope_key AND o.command_key=l.command_key AND o.actor_key=l.actor_key AND o.operation="+text(source.operation));
  }
  if(!sources.some(s=>s.operation===opening.name)||collections.some(c=>c.columns.some(x=>x.name==='account_code')&&!used.has(c.table.slice('pia_append_'.length))))throw Error('Incomplete ledger coverage');
  // No user SQL, only the checked generated collection tables, immutable
  // outcomes and explicit source-to-chart account mapping.
  ledgerDdl=['CREATE VIEW public.pia_journal AS '+union.join(' UNION ALL ')+';','CREATE VIEW public.pia_journal_balance AS SELECT scope_key,pool_key,account_code,sum(signed_amount) AS balance FROM public.pia_journal GROUP BY scope_key,pool_key,account_code;'];
 }
 // Outcome lookup keys are derived solely from the already validated replay
 // resource binding. Both halves of a replay pair use the same anchor;
 // deduplicate and sort for stable DDL and identical metadata evolution.
 // Non-replay command graphs gain no new indexes. No untrusted SQL.
 const replayIdentityKeys=new Set();
 for(const op of ir.operations){
  const spec=op.behavior?.atomicCommand?.spec;
  if(spec?.version!=='atomic-command/v4')continue;
  const anchor=spec.resources.find(r=>r.alias===spec.replay.anchor);
  if(!anchor||!id(anchor.parameter)||!spec.parameters.some(p=>p.name===anchor.parameter&&p.type==='id'))throw Error('Invalid replay index binding');
  replayIdentityKeys.add(anchor.parameter);
 }
 const replayIndexes=[...replayIdentityKeys].sort().map(key=>
  // key already passed id(): ASCII, <=31 characters, no quotes. Prefix + key
  // <=38 bytes, below PostgreSQL's 63-byte limit; injective and collision-free
  // across validated keys, no hash dependency in the sealed Passport planner.
  'CREATE INDEX "pia_rh_'+key+'" ON public.pia_atomic_command_outcome (scope_key, (payload->>'+text(key)+'), operation);');
 const ddl=[
  'CREATE TABLE public.pia_atomic_command_outcome (scope_key VARCHAR(40) NOT NULL REFERENCES public.'+q(snake(scope.name))+'('+q(snake(scope.publicIdentity))+'),command_key VARCHAR(40) NOT NULL,actor_key VARCHAR(40) NOT NULL,operation VARCHAR(40) NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key),UNIQUE(scope_key,command_key,actor_key));',
  "CREATE FUNCTION public.pia_atomic_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN RAISE EXCEPTION 'Immutable command outcome' USING ERRCODE='23514'; END; $$;",
  'CREATE TRIGGER pia_atomic_outcome_immutable BEFORE UPDATE OR DELETE ON public.pia_atomic_command_outcome FOR EACH ROW EXECUTE FUNCTION public.pia_atomic_immutable();',
  'CREATE TRIGGER pia_atomic_outcome_truncate BEFORE TRUNCATE ON public.pia_atomic_command_outcome FOR EACH STATEMENT EXECUTE FUNCTION public.pia_atomic_immutable();',
  ...replayIndexes,
  ...atomicAppendStorage({appendCollections:collections,allowOpening:ledgerCommands.length===1}),
  ...ledgerDdl,
  ...commands.map(c=>c.plan.ddl),...readDdl
 ];

 return {scopeColumns,requiredRead,commands,ddl,...(Object.keys(readFunctions).length?{readFunctions}:{}),...(histories.length?{histories}:{})};
}

export function atomicCommandRuntime(ir,api){
 const composition=atomicCommandComposition(ir,api);
 if(!composition)return null;
 if(composition.commands.length!==1)throw Error('Runtime supports exactly one command');
 const {name,capability,parameters,functionName}=composition.commands[0];
 const {scopeColumns,requiredRead,ddl}=composition;
 return {name,capability,scopeColumns,parameters,requiredRead,functionName,ddl};
}

// Storage for private derived collections. Only the command may append;
// a deferrable FK ties each row to the immutable outcome created at commit.
// No public write/read route, no independent lifecycle, no domain entity.
export function atomicAppendStorage(plan){
 if(!Array.isArray(plan?.appendCollections)||plan.appendCollections.length>(plan.allowOpening===true?5:4))throw Error('Invalid append storage');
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

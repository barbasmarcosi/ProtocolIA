// Pure bounded generic allocation replay; no financial formulas, writes or
// arbitrary SQL. Binder validates history; not a command-admission endpoint.
const LIMIT=10n**15n;
const symbol=v=>typeof v==="string"&&v.length>=1&&v.length<=40&&!/[^A-Za-z0-9_-]/.test(v);
const name=v=>symbol(v)&&/^[a-z][a-z0-9_]{0,30}$/.test(v)&&!["__proto__","prototype","constructor"].includes(v);
function shape(x,keys){
 if(!x||typeof x!=="object"||Array.isArray(x)||Object.getPrototypeOf(x)!==Object.prototype||
 Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error("Invalid shape");
}
function bounded(v,lo,hi){if(!Number.isSafeInteger(v)||v<lo||v>hi)throw Error("Integer bound");return v;}
function money(v,lo=0n){
 if(typeof v!=="string"||v.length>16||!/^(0|[1-9][0-9]*)$/.test(v))throw Error("Integer wire");
 const n=BigInt(v);if(n.toString()!==v||n<lo||n>LIMIT)throw Error("Amount bound");return n;
}
export function compileBoundedReplay(spec){
 shape(spec,["version","components","priority","maxRows","maxEvents"]);
 if(spec.version!=="bounded-replay/v0"||!Array.isArray(spec.components)||spec.components.length<1||spec.components.length>8||
 !spec.components.every(name)||new Set(spec.components).size!==spec.components.length||
 !Array.isArray(spec.priority)||spec.priority.length!==spec.components.length||new Set(spec.priority).size!==spec.priority.length||
 !spec.priority.every(x=>spec.components.includes(x)))throw Error("Invalid component policy");
 const maxRows=bounded(spec.maxRows,1,256),maxEvents=bounded(spec.maxEvents,1,1024);
 const components=[...spec.components],priority=[...spec.priority];
 // Intersect cumulative supply and demand intervals, not an event loop.
 const sql="WITH input AS (SELECT $1::jsonb AS j),\ndemand AS (\n SELECT d.row_id,d.due_day,d.component,d.rank,d.amount::numeric AS amount\n FROM input CROSS JOIN LATERAL jsonb_to_recordset(j->'demand') AS d(row_id integer,due_day integer,component text,rank integer,amount text)\n), events AS (\n SELECT e.event_id,e.day,e.seq,e.kind,e.amount::numeric AS amount,e.target\n FROM input CROSS JOIN LATERAL jsonb_to_recordset(j->'events') AS e(event_id text,day integer,seq bigint,kind text,amount text,target text)\n), ordered_demand AS (\n SELECT *,sum(amount) OVER (ORDER BY row_id,rank ROWS UNBOUNDED PRECEDING) AS finish FROM demand\n), active_supply AS (\n SELECT p.* FROM events p WHERE p.kind='supply' AND NOT EXISTS\n (SELECT 1 FROM events r WHERE r.kind='cancel' AND r.target=p.event_id)\n), ordered_supply AS (\n SELECT *,sum(amount) OVER (ORDER BY day,seq ROWS UNBOUNDED PRECEDING) AS finish FROM active_supply\n), allocations AS (\n SELECT s.event_id,s.day,s.seq,d.row_id,d.component,d.rank,\n least(s.finish,d.finish)-greatest(s.finish-s.amount,d.finish-d.amount) AS amount\n FROM ordered_supply s JOIN ordered_demand d ON s.finish>d.finish-d.amount AND d.finish>s.finish-s.amount\n WHERE s.amount>0 AND d.amount>0\n), remaining AS (\n SELECT d.row_id,d.due_day,d.component,d.rank,d.amount-COALESCE(sum(a.amount),0) AS amount\n FROM demand d LEFT JOIN allocations a USING(row_id,component) GROUP BY d.row_id,d.due_day,d.component,d.rank,d.amount\n), totals AS (\n SELECT d.component,sum(d.amount-r.amount) AS paid,sum(r.amount) AS outstanding\n FROM demand d JOIN remaining r USING(row_id,component) GROUP BY d.component\n), sums AS (\n SELECT COALESCE((SELECT sum(amount) FROM active_supply),0) AS supplied,\n COALESCE((SELECT sum(amount) FROM allocations),0) AS applied,\n COALESCE((SELECT sum(amount) FROM remaining),0) AS outstanding\n)\nSELECT CASE WHEN supplied<>applied THEN jsonb_build_object('error','OVER_SUPPLY') ELSE\njsonb_build_object(\n 'remaining',COALESCE((SELECT jsonb_agg(jsonb_build_object('row_id',row_id,'component',component,'amount',amount::text) ORDER BY row_id,rank) FROM remaining),'[]'::jsonb),\n 'allocations',COALESCE((SELECT jsonb_agg(jsonb_build_object('event_id',event_id,'row_id',row_id,'component',component,'amount',amount::text) ORDER BY day,seq,row_id,rank) FROM allocations),'[]'::jsonb),\n 'paid',(SELECT jsonb_object_agg(component,paid::text) FROM totals),\n 'outstanding',(SELECT jsonb_object_agg(component,outstanding::text) FROM totals),\n 'received',supplied::text,'status',CASE WHEN outstanding=0 THEN 'settled' ELSE 'open' END,\n 'past_due',COALESCE((SELECT sum(amount) FROM remaining,input WHERE due_day<(j->>'business_day')::integer),0)::text\n) END AS result FROM sums";
 return Object.freeze({sql,bind(input){
  shape(input,["startDay","businessDay","rows","events"]);
  const start=bounded(input.startDay,0,100000),day=bounded(input.businessDay,start,100000);
  if(!Array.isArray(input.rows)||input.rows.length<1||input.rows.length>maxRows||
   !Array.isArray(input.events)||input.events.length>maxEvents)throw Error("Replay size");
  const demand=[];let previousDay=start;
  for(const [i,row] of input.rows.entries()){
   shape(row,["id","day","amounts"]);if(row.id!==i+1)throw Error("Noncanonical row order");
   previousDay=bounded(row.day,previousDay,100000);shape(row.amounts,components);
   for(const [rank,component] of priority.entries()){
    money(row.amounts[component]);demand.push({row_id:row.id,due_day:row.day,component,rank,amount:row.amounts[component]});
   }
  }
  const seen=new Map(),sequences=new Set(),cancelled=new Set(),events=[];
  for(const e of [...input.events].sort((a,b)=>a?.seq-b?.seq)){
   if(!e||!["supply","cancel"].includes(e.kind))throw Error("Event kind");
   shape(e,e.kind==="supply"?["id","kind","day","seq","amount"]:["id","kind","day","seq","target"]);
   bounded(e.day,start,day);bounded(e.seq,1,10**12);
   if(!symbol(e.id)||seen.has(e.id)||sequences.has(e.seq))throw Error("Duplicate event");
   if(e.kind==="supply")money(e.amount,1n);
   else{
    const target=seen.get(e.target);
    if(!target||target.kind!=="supply"||target.day>e.day||cancelled.has(e.target))throw Error("Invalid cancellation");
    cancelled.add(e.target);
   }
   seen.set(e.id,e);sequences.add(e.seq);
   events.push({event_id:e.id,day:e.day,seq:e.seq,kind:e.kind,amount:e.amount??null,target:e.target??null});
  }
  return JSON.stringify({business_day:day,demand,events});
 }});
}

// Bounded, read-only replay candidate. Generic ordered allocation of exact units.
// No database mutation, persistence, runtime admission, or domain-specific SQL.
const LIMIT=1000000000000000n;
function shape(x,keys){
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))throw Error('Replay shape');
}
function integer(x,lo,hi){
 if(typeof x!=='string'||x.length>20||!/^(0|-?[1-9][0-9]*)$/.test(x))throw Error('Replay integer syntax');
 const n=BigInt(x);if(n<lo||n>hi||n.toString()!==x)throw Error('Replay integer bound');return n;
}
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(x);
const bounded=(a,max)=>{if(!Array.isArray(a)||a.length>max)throw Error('Replay array bound');};
export function compileOrderedReplay(spec){
 return compileReplayProjection(spec,false);
}
export function compileOrderedReplayTotals(spec){
 return compileReplayProjection(spec,true);
}
function compileReplayProjection(spec,totalsOnly){
 shape(spec,['version','maxSlots','maxEvents','maxAmount']);
 if(spec.version!=='ordered-replay/v0'||!Number.isInteger(spec.maxSlots)||spec.maxSlots<1||spec.maxSlots>256||!Number.isInteger(spec.maxEvents)||spec.maxEvents<1||spec.maxEvents>256)throw Error('Replay contract bound');
 const maxAmount=integer(spec.maxAmount,1n,LIMIT),maxSlots=spec.maxSlots,maxEvents=spec.maxEvents;
 // Slot intervals and effective event intervals form two ordered partitions.
 // Intersection lengths are exactly the allocations, independent of input order.
 // Reversal is represented by a new event; originals are never mutated.
 const prefix=`WITH
 slots AS (
  SELECT ordinal::integer, bucket, amount::numeric FROM jsonb_to_recordset($1::jsonb)
   AS s(ordinal text,bucket text,amount text)
 ), events AS (
  SELECT id,day::integer,sequence::numeric,kind,amount::numeric,target
   FROM jsonb_to_recordset($2::jsonb) AS e(id text,day text,sequence text,kind text,amount text,target text)
 ), matched AS (
  SELECT e.*,p.amount AS target_amount,p.day AS target_day,p.sequence AS target_sequence
   FROM events e LEFT JOIN events p ON e.kind='reverse' AND p.id=e.target AND p.kind='pay'
 ), limits AS (SELECT COALESCE(sum(amount),0) AS total FROM slots),
 history AS (
  SELECT *,sum(CASE WHEN kind='pay' THEN amount ELSE -target_amount END)
   OVER (ORDER BY sequence ROWS UNBOUNDED PRECEDING) AS cumulative FROM matched
 ), invalid AS (
  SELECT 1 FROM history WHERE day<$3::integer OR day>$4::integer OR
   (kind='reverse' AND (target_sequence IS NULL OR target_sequence>=sequence OR target_day>day
     OR target_day<=$5::integer OR day<=$5::integer))
   OR cumulative<0 OR cumulative>(SELECT total FROM limits)
  UNION ALL SELECT 1 FROM events WHERE kind='reverse' GROUP BY target HAVING count(*)>1
 ), active AS (
  SELECT e.* FROM events e WHERE e.kind='pay'
    AND NOT EXISTS(SELECT 1 FROM events r WHERE r.kind='reverse' AND r.target=e.id)
 )`;
 const detailed=`, slot_ranges AS (
  SELECT *,sum(amount) OVER (ORDER BY ordinal ROWS UNBOUNDED PRECEDING) AS finish FROM slots
 ), event_ranges AS (
  SELECT *,sum(amount) OVER (ORDER BY day,sequence ROWS UNBOUNDED PRECEDING) AS finish FROM active
 ), intersections AS (
  SELECT e.id,e.day,e.sequence,s.ordinal,s.bucket,
   least(e.finish,s.finish)-greatest(e.finish-e.amount,s.finish-s.amount) AS amount
  FROM event_ranges e JOIN slot_ranges s
   ON e.finish>s.finish-s.amount AND s.finish>e.finish-e.amount
  WHERE s.amount>0
 ), allocations AS (SELECT * FROM intersections WHERE amount>0),
 balances AS (
  SELECT s.ordinal,s.bucket,COALESCE(sum(a.amount),0) AS paid,
   s.amount-COALESCE(sum(a.amount),0) AS remaining FROM slots s
   LEFT JOIN allocations a ON a.ordinal=s.ordinal GROUP BY s.ordinal,s.bucket,s.amount
 ), totals AS (SELECT bucket,sum(paid) AS paid,sum(remaining) AS remaining FROM balances GROUP BY bucket)
 SELECT CASE WHEN EXISTS(SELECT 1 FROM invalid) THEN jsonb_build_object('error','invalid_history')
 ELSE jsonb_build_object(
   'received',COALESCE((SELECT sum(amount) FROM active),0)::text,
   'allocations',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'ordinal',ordinal,'amount',amount::text) ORDER BY day,sequence,ordinal) FROM allocations),'[]'::jsonb),
   'balances',COALESCE((SELECT jsonb_agg(jsonb_build_object('ordinal',ordinal,'bucket',bucket,'paid',paid::text,'remaining',remaining::text) ORDER BY ordinal) FROM balances),'[]'::jsonb),
   'totals',COALESCE((SELECT jsonb_object_agg(bucket,jsonb_build_object('paid',paid::text,'remaining',remaining::text)) FROM totals),'{}'::jsonb)
 ) END AS result`;
 const aggregate=`, received AS (
  SELECT COALESCE(sum(amount),0) AS amount FROM active
 ), slot_ranges AS (
  SELECT *,sum(amount) OVER (ORDER BY ordinal ROWS UNBOUNDED PRECEDING) AS finish FROM slots
 ), balances AS (
  SELECT bucket,least(s.amount,greatest(0,r.amount-(s.finish-s.amount))) AS paid,
    s.amount-least(s.amount,greatest(0,r.amount-(s.finish-s.amount))) AS remaining
  FROM slot_ranges s CROSS JOIN received r
 ), totals AS (
  SELECT bucket,sum(paid) AS paid,sum(remaining) AS remaining FROM balances GROUP BY bucket
 )
 SELECT CASE WHEN EXISTS(SELECT 1 FROM invalid) THEN jsonb_build_object('error','invalid_history')
 ELSE jsonb_build_object(
  'received',(SELECT amount FROM received)::text,
  'totals',COALESCE((SELECT jsonb_object_agg(bucket,jsonb_build_object('paid',paid::text,'remaining',remaining::text)) FROM totals),'{}'::jsonb)
 ) END AS result`;
 const sql=prefix+(totalsOnly?aggregate:detailed);
 function bind(input){
  shape(input,['slots','events','startDay','businessDay','closedThrough']);
  bounded(input.slots,maxSlots);bounded(input.events,maxEvents);if(input.slots.length===0)throw Error('Replay requires slots');
  const start=integer(input.startDay,0n,100000n),day=integer(input.businessDay,start,100000n);
  integer(input.closedThrough,-1n,day);
  const ordinals=new Set(),ids=new Set(),sequences=new Set();
  for(const s of input.slots){
   shape(s,['ordinal','bucket','amount']);
   integer(s.ordinal,1n,BigInt(maxSlots));integer(s.amount,0n,maxAmount);
   if(!ident(s.bucket)||ordinals.has(s.ordinal))throw Error('Replay slot identity');ordinals.add(s.ordinal);
  }
  for(const e of input.events){
   if(e?.kind==='pay'){shape(e,['id','day','sequence','kind','amount']);integer(e.amount,1n,maxAmount);}
   else if(e?.kind==='reverse'){shape(e,['id','day','sequence','kind','target']);if(!ident(e.target))throw Error('Replay target identity');}
   else throw Error('Replay event kind');
   integer(e.day,0n,100000n);integer(e.sequence,1n,1000000000000n);
   if(!ident(e.id)||ids.has(e.id)||sequences.has(e.sequence))throw Error('Replay event identity');
   ids.add(e.id);sequences.add(e.sequence);
  }
  return [JSON.stringify(input.slots),JSON.stringify(input.events),input.startDay,input.businessDay,input.closedThrough];
 }
 return Object.freeze({sql,bind});
}

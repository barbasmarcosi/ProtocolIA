// Experimental, read-only SQL projection. Not imported by the generator.
// Reuse the exact validated history admission prefix of the detailed plan.
// If that prefix changes structurally, refuse rather than silently diverge.
import {compileOrderedReplay} from '../../packages/adapters/ordered-replay.mjs';
export function compileExperimentalTotals(spec){
 const detailed=compileOrderedReplay(spec),anchor=' ), active AS (';
 const pieces=detailed.sql.split(anchor);
 if(pieces.length!==2||!pieces[0].includes('invalid AS (')||!pieces[0].includes('cumulative<0'))throw Error('Unsupported replay projection prefix');
 const sql=pieces[0]+` ), active AS (
  SELECT e.* FROM events e WHERE e.kind='pay'
    AND NOT EXISTS(SELECT 1 FROM events r WHERE r.kind='reverse' AND r.target=e.id)
 ), received AS (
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
 return Object.freeze({sql,bind:detailed.bind});
}

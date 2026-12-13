// S28 deferred jobs. A job entity (@deferred) is a persisted request to run a
// declared function-backed operation (a document reset) for the row named by
// the job's key field. One generated PostgreSQL function claims up to ten due
// jobs with FOR UPDATE SKIP LOCKED and runs each effect in a subtransaction
// together with its completion; a failure rolls the effect back and either
// re-queues the job with exponential backoff or marks it failed. A crash
// rolls the whole step back, so every effect runs at most once per job and
// queued jobs survive restarts. Both runtimes only call the function.
import {resetPlans} from "./document-reset.mjs";
const safe=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
const fail=reason=>{throw Error("Unsupported deferred job: "+reason);};
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(",")===keys;
const q=v=>{if(!safe(v))fail("identifier");return '"'+v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
export const JOB_STATES=["done","failed","queued"];
export function deferredPlans(ir){
 const plans=[],resets=resetPlans(ir);
 for(const [index,e] of ir.entities.filter(x=>x.deferred!==undefined).entries()){
  const d=e.deferred;
  if(!exact(d,"attempts,key,maxAttempts,operation,outcome,state")||!Number.isInteger(d.maxAttempts)||d.maxAttempts<1||d.maxAttempts>10)fail("declaration "+e.name);
  const op=ir.operations.find(o=>o.name===d.operation),reset=resets.get(d.operation);
  if(!op||op.behavior?.kind!=="reset"||!reset)fail("operation "+d.operation);
  const field=n=>e.fields.find(f=>f.name===n);
  const key=field(d.key),state=field(d.state),attempts=field(d.attempts),outcome=field(d.outcome);
  if(!key||key.type!=="string"||!key.required||key.nullable||key.name===e.publicIdentity)fail("key "+d.key);
  if(!state||state.type!=="string"||!state.required||state.initial!=="queued"||
     JSON.stringify((state.choices??[]).map(c=>c.value).sort())!==JSON.stringify(JOB_STATES))fail("state "+d.state);
  if(!attempts||attempts.type!=="int32"||attempts.required||(attempts.min??0)<0)fail("attempts "+d.attempts);
  if(!outcome||outcome.type!=="string"||outcome.required||(outcome.maxLength??255)<5)fail("outcome "+d.outcome);
  // Who may enqueue a job may run its effect: the reset's grant and child deletes.
  const create=ir.operations.find(o=>o.entity===e.name&&o.behavior?.kind==="create");
  if(!create||create.capability!==op.capability)fail("enqueue grant "+e.name);
  if(ir.operations.some(o=>o.entity===e.name&&!["create","get","listPage","health"].includes(o.behavior?.kind)))fail("job operations "+e.name);
  const table=q(e.name),id=q(e.publicIdentity),fn="pia_jobs_step_"+index;
  const s=q(state.name),a=q(attempts.name),o=q(outcome.name),k=q(key.name);
  const sql="CREATE FUNCTION public."+fn+"() RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE job record; tries integer; handled integer:=0; BEGIN "+
   "FOR job IN SELECT "+id+" AS id,"+k+" AS key,COALESCE("+a+",0) AS tries FROM "+table+" WHERE "+s+"='queued' AND (protocolia_retry_at IS NULL OR protocolia_retry_at<=now()) "+
   "ORDER BY protocolia_queued_at,"+id+" COLLATE \"C\" LIMIT 10 FOR UPDATE SKIP LOCKED LOOP "+
   "tries:=job.tries+1; "+
   "BEGIN PERFORM public."+reset.functionName+"(job.key); "+
   "UPDATE "+table+" SET "+s+"='done',"+a+"=tries,"+o+"='done',protocolia_retry_at=NULL WHERE "+id+"=job.id; "+
   "EXCEPTION WHEN OTHERS THEN "+
   "UPDATE "+table+" SET "+a+"=tries,"+o+"=left('error '||SQLSTATE,"+Math.min(outcome.maxLength??255,255)+"),"+
   s+"=CASE WHEN tries>="+d.maxAttempts+" THEN 'failed' ELSE 'queued' END,"+
   "protocolia_retry_at=CASE WHEN tries>="+d.maxAttempts+" THEN NULL ELSE now()+make_interval(secs=>power(2,tries)) END WHERE "+id+"=job.id; END; "+
   "handled:=handled+1; END LOOP; RETURN handled; END; $pia$;";
  plans.push({entity:e.name,functionName:fn,requiredWrites:reset.requiredWrites,clientDenied:[attempts.name,outcome.name],
   schema:["ALTER TABLE "+table+" ADD COLUMN protocolia_retry_at timestamptz, ADD COLUMN protocolia_queued_at timestamptz NOT NULL DEFAULT clock_timestamp();",
    "CREATE INDEX pia_jobs_due_"+index+" ON "+table+" ("+s+",protocolia_retry_at,protocolia_queued_at);",sql]});
 }
 return plans;
}

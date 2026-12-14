/** Durable asynchronous lowering for the checked partitioned pending profile.
 * Uses the existing deferred worker naming/state convention. No endpoint or
 * runtime registration is implicit: the eventual public binder must check
 * OpenAPI, authorize every required capability, and run the step serializably.
 */
import {partitionedPendingEffects} from "./partitioned-pending-plan.mjs";
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {JOB_STATES} from "./deferred-jobs.mjs";
const fail=m=>{throw Error("Unsupported partitioned pending job: "+m);};
const shape=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===k;
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const q=x=>{if(!id(x))fail("identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const literal=x=>{if(!id(x))fail("literal identifier");return "'"+x+"'";};
const guard=(pred,code,message)=>"IF NOT COALESCE(("+pred+"),false) THEN RAISE EXCEPTION USING ERRCODE='"+code+"',MESSAGE='"+message+"'; END IF;";
const grant=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(x)&&x!=="public"&&!/\.(tenant|checked)$/.test(x);
const boundedText=f=>f?.type==="string"&&Number.isInteger(f.minLength)&&Number.isInteger(f.maxLength)&&f.minLength>=1&&f.maxLength>=f.minLength;
export function partitionedPendingJobPlan(ir,spec,index=0){
 if(!shape(spec,"effect,job")||!shape(spec.job,"assignment,attempts,entity,maxAttempts,outcome,scope,state")||
    !Number.isInteger(index)||index<0||index>99||!Number.isInteger(spec.job.maxAttempts)||spec.job.maxAttempts<1||spec.job.maxAttempts>10)fail("job descriptor");
 const j=spec.job,plan=partitionedPendingEffects(ir,spec.effect),sel=plan.selection;
 if(![j.assignment,j.attempts,j.entity,j.outcome,j.scope,j.state].every(id))fail("job names");
 const e=ir.entities.find(x=>x.name===j.entity),f=n=>e?.fields.find(x=>x.name===n),pk=f(e?.publicIdentity),scope=f(j.scope),assignment=f(j.assignment),state=f(j.state),attempts=f(j.attempts),outcome=f(j.outcome);
 const business=[sel.scope.entity,sel.partition.entity,sel.parent.entity,sel.pending.entity,spec.effect.details.entity,spec.effect.recipient.entity];
 if(!e||business.includes(e.name)||e.deferred||e.versioned||e.referenceTogether||e.uniqueTogether||e.uniqueWhen||e.nonOverlapping||e.maxCardinality||
    e.fields.length!==6||new Set([e.publicIdentity,j.scope,j.assignment,j.state,j.attempts,j.outcome]).size!==6||
    e.fields.some(x=>!id(x.name)||x.nullable||x.ownerManaged||x.readCapability||x.assignedReviewer||x.computedSum||x.computedProduct||x.computedRoundedProduct||x.computedDiscountedTotal||x.requiredWhen||x.forbidWhen||x.afterField||x.greaterThanField||x.fixedInitial||x.serverTimestamp||
      (x.name!==j.state&&(x.initial!==undefined||x.pattern||x.choices)))||
    new Set(e.fields.map(x=>q(x.name))).size!==6||
    e.fields.some(x=>["\"protocolia_retry_at\"","\"protocolia_queued_at\""].includes(q(x.name))))fail("job entity");
 if(!boundedText(pk)||!pk.required||pk.unique!==true||pk.reference||pk.minLength>36||pk.maxLength<36)fail("job identity");
 const b=sel.scope.parameter;
 if(!boundedText(scope)||!scope.required||scope.unique||scope.reference?.target!==sel.scope.entity||scope.reference.onDelete!=="restrict"||scope.minLength>b.minLength||scope.maxLength<b.maxLength)fail("job scope");
 if(assignment?.type!=="int32"||!assignment.required||assignment.unique||assignment.reference||assignment.min!==plan.assignment.min||assignment.max!==plan.assignment.max)fail("job assignment");
 if(state?.type!=="string"||!state.required||state.reference||state.unique||state.initial!=="queued"||state.pattern||
    JSON.stringify((state.choices??[]).map(x=>x.value).sort())!==JSON.stringify(JOB_STATES))fail("job state");
 if(attempts?.type!=="int32"||attempts.required||attempts.reference||attempts.unique||attempts.min!==0||!Number.isInteger(attempts.max)||attempts.max<j.maxAttempts)fail("job attempts");
 // Worst-case JSON escaping: each identifier character may take six bytes.
 // Parent keys have finite lengths; outcome is a bounded, opaque JSON string.
 const parent=ir.entities.find(x=>x.name===sel.parent.entity),parentKey=parent.fields.find(x=>x.name===sel.parent.key);
 const outcomeBound=128+sel.partition.maxRows*(128+6*parentKey.maxLength);
 if(!boundedText(outcome)||outcome.required||outcome.reference||outcome.unique||outcome.minLength>5||outcome.maxLength<outcomeBound||outcome.maxLength>500000)fail("job outcome bounds");
 if(ir.operations.some(o=>o.entity===e.name&&!["get","listPage"].includes(o.behavior?.kind)))fail("job direct mutation");
 if(ir.entities.some(x=>x.fields.some(y=>y.reference?.target===e.name)))fail("job external dependents");
 assertNeutralScope(ir,[e]);
 const reads=[...new Set([...plan.requiredReads,directReadGrant(ir,e,"pending job")])].sort();
 const tab=q(e.name),key=q(pk.name),s=q(state.name),a=q(attempts.name),o=q(outcome.name),k=q(scope.name),v=q(assignment.name);
 const fn="pia_jobs_step_"+index,enqueue="pia_ranked_enqueue_"+e.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 if(enqueue.length>63)fail("enqueue function name");
 const en='public."'+enqueue+'"',worker='public."'+fn+'"';
 const scopeParam=literal(j.scope),assignmentParam=literal(j.assignment);
 const inputSql=[
  guard("jsonb_typeof(p_input) = 'object'","P0400","Invalid enqueue object"),
  guard("(SELECT count(*) FROM jsonb_object_keys(p_input)) = 2","P0400","Invalid enqueue fields"),
  guard("jsonb_typeof(p_input->"+scopeParam+") = 'string' AND char_length(p_input->>"+scopeParam+") BETWEEN "+b.minLength+" AND "+b.maxLength,"P0400","Invalid enqueue scope"),
  guard("jsonb_typeof(p_input->"+assignmentParam+") = 'number'","P0400","Invalid enqueue assignment"),
  guard("(p_input->>"+assignmentParam+")::numeric = trunc((p_input->>"+assignmentParam+")::numeric) AND (p_input->>"+assignmentParam+")::numeric BETWEEN "+assignment.min+" AND "+assignment.max,"P0400","Assignment bounds"),
  "PERFORM 1 FROM "+q(sel.scope.entity)+" WHERE "+q(sel.scope.key)+" = p_input->>"+scopeParam+" FOR KEY SHARE;",
  guard("FOUND","P0409","Scope missing"),
  "INSERT INTO "+tab+" ("+[key,k,v,s].join(",")+") VALUES (gen_random_uuid()::text,p_input->>"+scopeParam+",(p_input->>"+assignmentParam+")::integer,'queued') RETURNING "+key+" INTO v_job;",
  "RETURN jsonb_build_object('job',v_job);"
 ].join("\n");
 const enqueueSql="CREATE FUNCTION "+en+"(p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia_enqueue$\nDECLARE v_job text;\nBEGIN\n"+inputSql+"\nEND;\n$pia_enqueue$;\nREVOKE ALL ON FUNCTION "+en+"(jsonb) FROM PUBLIC;";
 const declarations=["job record","tries integer","v_scope_key text","v_assignment integer","v_effect_time timestamptz","v_outcome jsonb",...plan.declarations];
 // One claimed job per transaction. SKIP LOCKED applies ONLY to the job
 // queue, never to the oldest business row. Retry transient conflicts at
 // whole-transaction granularity; a failed commit cannot settle the job.
 const work=[
  guard("current_setting('transaction_isolation') = 'serializable'","P0409","Serializable worker required"),
  "SELECT "+key+" AS id,"+k+" AS scope,"+v+" AS assignment,COALESCE("+a+",0) AS tries INTO job FROM "+tab+" WHERE "+s+"='queued' AND (protocolia_retry_at IS NULL OR protocolia_retry_at<=now()) ORDER BY protocolia_queued_at,"+key+" COLLATE \"C\" LIMIT 1 FOR UPDATE SKIP LOCKED;",
  "IF NOT FOUND THEN RETURN 0; END IF;",
  "tries := job.tries + 1;",
  guard("tries BETWEEN 1 AND "+j.maxAttempts,"P0409","Job attempt bound"),
  "BEGIN",
  "v_scope_key := job.scope; v_assignment := job.assignment; v_effect_time := transaction_timestamp(); v_outcome := '[]'::jsonb;",
  "PERFORM 1 FROM "+q(sel.scope.entity)+" WHERE "+q(sel.scope.key)+" = v_scope_key FOR KEY SHARE;",
  guard("FOUND","P0409","Scope missing"),
  sel.partitionLoop,sel.oldestSql,
  "IF NOT FOUND THEN v_outcome := v_outcome || jsonb_build_array(jsonb_build_object('partition',v_partition_number,'skipped',true)); CONTINUE; END IF;",
  plan.perPartitionSql,
  "v_outcome := v_outcome || jsonb_build_array(jsonb_build_object('partition',v_partition_number,'orderNumber',v_parent_order,'orderKey',v_parent_key));",
  sel.loopEnd,
  guard("char_length(v_outcome::text) <= "+outcome.maxLength,"P0409","Outcome bounds"),
  "UPDATE "+tab+" SET "+s+"='done',"+a+"=tries,"+o+"=v_outcome::text,protocolia_retry_at=NULL WHERE "+key+"=job.id AND "+s+"='queued';",
  guard("FOUND","P0409","Job settlement changed"),
  "EXCEPTION WHEN serialization_failure OR deadlock_detected THEN RAISE;",
  "WHEN OTHERS THEN UPDATE "+tab+" SET "+a+"=tries,"+o+"=left('error '||SQLSTATE,"+outcome.maxLength+"),"+s+"=CASE WHEN tries>="+j.maxAttempts+" THEN 'failed' ELSE 'queued' END,protocolia_retry_at=CASE WHEN tries>="+j.maxAttempts+" THEN NULL ELSE now()+make_interval(secs=>power(2,tries)) END WHERE "+key+"=job.id AND "+s+"='queued';",
  guard("FOUND","P0409","Job retry settlement changed"),
  "END; RETURN 1;"
 ].join("\n");
 const workerSql="CREATE FUNCTION "+worker+"() RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia_worker$\nDECLARE\n"+declarations.join(";\n")+";\nBEGIN\n"+work+"\nEND;\n$pia_worker$;\nREVOKE ALL ON FUNCTION "+worker+"() FROM PUBLIC;";
 return {profile:"partitioned-pending-job-candidate/v1",entity:e.name,functionName:fn,enqueueFunctionName:enqueue,requiredReads:reads,requiredWrites:plan.requiredWrites,
  clientDenied:[pk.name,state.name,attempts.name,outcome.name],serverOwnedEntities:[e.name,...plan.serverOwnedEntities],
  request:{[j.scope]:{type:"string",minLength:b.minLength,maxLength:b.maxLength},[j.assignment]:{type:"integer",format:"int32",minimum:assignment.min,maximum:assignment.max}},
  response:{job:{type:"string",minLength:36,maxLength:36}},successStatus:202,
  isolation:"serializable",retry:{sqlstates:["40001","40P01"],mode:"next-poll-whole-transaction",unknownCommit:"inspect-durable-job-state"},
  schema:["ALTER TABLE "+tab+" ADD COLUMN protocolia_retry_at timestamptz, ADD COLUMN protocolia_queued_at timestamptz NOT NULL DEFAULT clock_timestamp();",
   "CREATE INDEX pia_jobs_due_"+index+" ON "+tab+" ("+s+",protocolia_retry_at,protocolia_queued_at);",enqueueSql,workerSql],
  enqueueSql,workerSql,pendingGates:["command-authority","TypeSpec/OpenAPI/Passport","generated-worker-dispatch","native-acceptance"]};
}
// Only independently checked operation grants can authorize the queue.
export function partitionedPendingJobCapabilities(plan,commandCapability){
 if(!grant(commandCapability)||[...plan.requiredReads,...plan.requiredWrites].includes(commandCapability))fail("command authority");
 return [...new Set([commandCapability,...plan.requiredReads,...plan.requiredWrites])].sort();
}

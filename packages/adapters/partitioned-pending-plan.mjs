/** Internal, bounded partition sweep of oldest pending records.
 * Not a public operation; caller must bind command-specific mutation
 * authority, remaining effects, result and durable job semantics.
 */
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {bindRowDelete,bindRowAssignment} from "./row-effect.mjs";
import {assertDecimalField} from "./exact-decimal.mjs";
import {exactMinorUnits} from "./ranked-transaction-plan.mjs";
const fail=m=>{throw Error("Unsupported partitioned pending plan: "+m);};
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const shape=(x,k)=>plain(x)&&Object.keys(x).sort().join(",")===k;
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const q=x=>{if(!id(x))fail("identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const field=(e,n)=>e?.fields.find(f=>f.name===n);
const int=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const text=f=>f?.type==="string"&&f.required===true&&!f.nullable&&Number.isInteger(f.minLength)&&Number.isInteger(f.maxLength)&&f.minLength>=1&&f.minLength<=f.maxLength&&f.maxLength<=255;
const integer=f=>f?.type==="int32"&&f.required===true&&!f.nullable&&int(f.min)&&int(f.max)&&f.min<=f.max&&!f.reference;
const key=e=>{const f=field(e,e?.publicIdentity);if(!text(f)||!f.unique||f.reference)fail("public identity");return f;};
const fk=(e,n,t)=>{const f=field(e,n),k=key(t);if(!text(f)||f.reference?.target!==t.name||f.reference.onDelete!=="restrict"||f.minLength>k.minLength||f.maxLength<k.maxLength)fail("restrictive FK");return f;};
const unique=(e,names)=>Array.isArray(e.uniqueTogether)&&e.uniqueTogether.length===names.length&&names.every(n=>e.uniqueTogether.includes(n));
const neutral=e=>e&&!e.versioned&&!e.versionedBy&&!e.view&&!e.referenceTogether&&!e.uniqueWhen&&!e.nonOverlapping&&!e.maxCardinality&&
 !e.fields.some(f=>f.ownerManaged||f.readCapability||f.assignedReviewer||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField);
const requireSql=(predicate,message)=>"IF NOT COALESCE(("+predicate+"),false) THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='"+message+"'; END IF;";
export function partitionedPendingPlan(ir,spec){
 if(!shape(spec,"parent,partition,pending,scope")||!shape(spec.scope,"entity")||
    !shape(spec.partition,"entity,number,scope")||!shape(spec.parent,"entity,order,partition")||!shape(spec.pending,"entity,parent")||
    ![spec.scope.entity,spec.partition.entity,spec.partition.number,spec.partition.scope,spec.parent.entity,spec.parent.order,spec.parent.partition,spec.pending.entity,spec.pending.parent].every(id))fail("descriptor");
 const entity=n=>ir.entities.find(e=>e.name===n);
 const scope=entity(spec.scope.entity),partition=entity(spec.partition.entity),parent=entity(spec.parent.entity),pending=entity(spec.pending.entity);
 if(![scope,partition,parent,pending].every(neutral)||new Set([scope,partition,parent,pending].map(e=>q(e.name))).size!==4)fail("resource policy or overlap");
 const sk=key(scope),dk=key(partition),ok=key(parent),pk=key(pending);
 const ds=fk(partition,spec.partition.scope,scope),od=fk(parent,spec.parent.partition,partition),po=fk(pending,spec.pending.parent,parent);
 const dn=field(partition,spec.partition.number),on=field(parent,spec.parent.order);
 if(!integer(dn)||dn.min<1||dn.max-dn.min+1>100||!unique(partition,[ds.name,dn.name])||
    !integer(on)||on.min<1||!unique(parent,[od.name,on.name])||po.unique!==true)fail("partition, order or pending uniqueness");
 if(ir.entities.some(e=>e.fields.some(f=>f.reference?.target===pending.name)))fail("pending record has dependents");
 if(ir.operations.some(o=>o.entity===pending.name&&!["get","listPage"].includes(o.behavior?.kind)))fail("pending direct mutation");
 assertNeutralScope(ir,[scope,partition,parent,pending]);
 const reads=[...new Set([scope,partition,parent,pending].map(e=>directReadGrant(ir,e,"partitioned pending")))].sort();
 const declarations=["v_partition_key text","v_pending_key text","v_parent_key text","v_partition_number integer","v_parent_order integer"];
 // The eventual binder provides v_scope_key after checking the scope input.
 // Lock all partitions in stable ordinal order, not SKIP LOCKED: skipping
 // a locked oldest row could select a newer pending record incorrectly.
 const partitionLoop="FOR v_partition_key,v_partition_number IN SELECT "+q(dk.name)+","+q(dn.name)+" FROM "+q(partition.name)+" WHERE "+q(ds.name)+" = v_scope_key ORDER BY "+q(dn.name)+" FOR UPDATE LOOP";
 const oldestSql="SELECT p."+q(pk.name)+",o."+q(ok.name)+",o."+q(on.name)+" INTO v_pending_key,v_parent_key,v_parent_order FROM "+q(pending.name)+" p JOIN "+q(parent.name)+" o ON p."+q(po.name)+" = o."+q(ok.name)+" WHERE o."+q(od.name)+" = v_partition_key ORDER BY o."+q(on.name)+" ASC LIMIT 1 FOR UPDATE OF p,o;";
 const skipEmpty="IF NOT FOUND THEN CONTINUE; END IF;";
 const deletion=bindRowDelete({resource:pending.name,field:pk.name,selector:"identity",maxRows:1});
 const deleteSql="DELETE FROM "+q(pending.name)+" WHERE "+q(pk.name)+" = v_pending_key AND "+q(po.name)+" = v_parent_key; "+requireSql("FOUND","Pending row changed");
 return {profile:"partitioned-pending-candidate/v1",scope:{entity:scope.name,key:sk.name,parameter:{type:"string",minLength:sk.minLength,maxLength:sk.maxLength}},partition:{entity:partition.name,key:dk.name,min:dn.min,max:dn.max,maxRows:dn.max-dn.min+1},parent:{entity:parent.name,key:ok.name},pending:{entity:pending.name,key:pk.name},requiredReads:reads,declarations,partitionLoop,oldestSql,skipEmpty,deleteSql,deletion,loopEnd:"END LOOP;",
  transaction:{isolation:"serializable",retry:"entire-transaction",ordering:"partition-ascending-oldest-only",onFailure:"rollback-all"},
  pendingGates:["mutation-authority","related-row-update-and-aggregate","parent-and-account-effects","job-enqueue-and-worker","native-acceptance"]};
}

/** Complete internal effects for one selected parent and its bounded details.
 * This is a lowering, NOT an authenticated command or deferred job. It must
 * execute after oldestSql/skipEmpty within the caller's serializable unit.
 */
export function partitionedPendingEffects(ir,spec){
 if(!shape(spec,"details,parent,recipient,selection")||
    !shape(spec.details,"amount,entity,maxRows,minRows,ordinal,parent,timestamp")||
    !shape(spec.parent,"assignment,recipient")||!shape(spec.parent.assignment,"field,max,min")||
    !shape(spec.recipient,"amount,count,entity,partition"))fail("effect descriptor");
 const selection=partitionedPendingPlan(ir,spec.selection);
 const entity=n=>ir.entities.find(e=>e.name===n);
 const parent=entity(selection.parent.entity),pending=entity(selection.pending.entity),partition=entity(selection.partition.entity),details=entity(spec.details.entity),recipient=entity(spec.recipient.entity);
 if(![details,recipient].every(neutral)||new Set([parent,pending,partition,entity(selection.scope.entity),details,recipient].map(e=>q(e.name))).size!==6)fail("effect resource policy or overlap");
 const dfk=fk(details,spec.details.parent,parent),recipientKey=key(recipient),rfk=fk(parent,spec.parent.recipient,recipient),rpartition=fk(recipient,spec.recipient.partition,partition);
 const ordinal=field(details,spec.details.ordinal),stamp=field(details,spec.details.timestamp),assignment=field(parent,spec.parent.assignment.field),amount=field(details,spec.details.amount),balance=field(recipient,spec.recipient.amount),count=field(recipient,spec.recipient.count);
 const min=spec.details.minRows,max=spec.details.maxRows;
 const writable=f=>f&&!f.unique&&!f.reference&&!f.ownerManaged&&!f.readCapability&&!f.serverTimestamp&&!f.initial&&!f.fixedInitial&&!f.pattern&&!f.choices;
 const decimal=(f,e)=>{
  if(!f||f.type!=="decimal"||!f.required||f.nullable||!writable(f)||f.decimal?.min===undefined||f.decimal?.max===undefined)fail("effect decimal field");
  try{assertDecimalField(f,e.name+"."+f.name);}catch{fail("effect decimal metadata");}
  const a=f.decimal;return {...a,lo:exactMinorUnits(a.min,a.precision,a.scale),hi:exactMinorUnits(a.max,a.precision,a.scale)};
 };
 if(!Number.isInteger(min)||!Number.isInteger(max)||min<1||max<min||max>100||!integer(ordinal)||ordinal.min!==1||ordinal.max!==max||!unique(details,[dfk.name,ordinal.name])||
    !writable(stamp)||stamp.type!=="utcDateTime"||stamp.required||stamp.nullable||
    !writable(assignment)||assignment.type!=="int32"||assignment.required||assignment.nullable||
    !int(assignment.min)||!int(assignment.max)||spec.parent.assignment.min!==assignment.min||spec.parent.assignment.max!==assignment.max||
    assignment.min>assignment.max||!integer(count)||!writable(count)||count.min<0||count.max<=count.min||
    recipient.uniqueTogether?.some(n=>[count.name,balance?.name].includes(n))||
    parent.uniqueTogether?.includes(assignment.name)||details.uniqueTogether?.includes(stamp.name))fail("bounded effect fields");
 const a=decimal(amount,details),b=decimal(balance,recipient);
 if(a.scale!==b.scale||a.lo<0n||a.hi*BigInt(max)>10n**24n||b.hi-b.lo<a.lo*BigInt(min))fail("effect amount range");
 // These rows may only be mutated by explicitly checked commands. Reuse
 // authored ownership evidence rather than granting a generic delete/patch.
 const owners=ir.operations.filter(o=>o.behavior?.kind==="rankedCollectionTransaction"&&
   [parent.name,pending.name,details.name].every(n=>o.behavior.spec?.create?.some(x=>x.entity===n)));
 if(owners.length!==1||[parent,pending,details].some(e=>ir.operations.some(o=>o!==owners[0]&&o.entity===e.name&&!["get","listPage"].includes(o.behavior?.kind))))fail("server-owned effect graph");
 const writers=ir.operations.filter(o=>o.entity===recipient.name&&o.behavior?.kind==="create");
 if(writers.length!==1||writers[0].method!=="POST"||!shape(writers[0].behavior,"kind")||writers[0].responseMapping||
    typeof writers[0].capability!=="string"||!/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(writers[0].capability)||writers[0].capability==="public"||/\.(tenant|checked)$/.test(writers[0].capability))fail("recipient write authority");
 assertNeutralScope(ir,[details,recipient,parent,pending,partition]);
 const reads=[...new Set([...selection.requiredReads,directReadGrant(ir,details,"pending details"),directReadGrant(ir,recipient,"pending recipient")])].sort();
 if(reads.includes(writers[0].capability))fail("overlapping authority");
 const table=q(details.name),amountCol=q(amount.name),timeCol=q(stamp.name),parentCol=q(dfk.name),parentTable=q(parent.name),recipientTable=q(recipient.name),balanceCol=q(balance.name),countCol=q(count.name);
 // UPDATE RETURNING sums exactly the rows touched. Missing timestamps,
 // partially delivered rows or cardinality violations abort the whole unit.
 const sql=[
  selection.deleteSql,
  "UPDATE "+parentTable+" SET "+q(assignment.name)+" = v_assignment WHERE "+q(parent.publicIdentity)+" = v_parent_key AND "+q(assignment.name)+" IS NULL RETURNING "+q(rfk.name)+" INTO v_recipient_key;",
  requireSql("FOUND AND v_recipient_key IS NOT NULL","Parent already processed"),
  "WITH changed AS (UPDATE "+table+" SET "+timeCol+" = v_effect_time WHERE "+parentCol+" = v_parent_key AND "+timeCol+" IS NULL RETURNING "+amountCol+") SELECT count(*),sum("+amountCol+") INTO v_detail_count,v_detail_total FROM changed;",
  requireSql("v_detail_count BETWEEN "+min+" AND "+max+" AND v_detail_count = (SELECT count(*) FROM "+table+" WHERE "+parentCol+" = v_parent_key) AND v_detail_total IS NOT NULL","Detail count or state"),
  "UPDATE "+recipientTable+" SET "+balanceCol+" = "+balanceCol+" + v_detail_total, "+countCol+" = "+countCol+" + 1 WHERE "+q(recipientKey.name)+" = v_recipient_key AND "+q(rpartition.name)+" = v_partition_key AND "+balanceCol+" + v_detail_total BETWEEN "+b.min+" AND "+b.max+" AND "+countCol+" < "+count.max+";",
  requireSql("FOUND","Recipient effect invariant")
 ].join("\n");
 return {profile:"partitioned-pending-effects-candidate/v1",selection,requiredReads:reads,requiredWrites:[writers[0].capability],serverOwnedEntities:[parent.name,pending.name,details.name],
  assignment:{type:"int32",min:assignment.min,max:assignment.max},
  declarations:[...selection.declarations,"v_recipient_key text","v_detail_count bigint","v_detail_total numeric"],
  // The worker must bind v_scope_key, v_assignment and v_effect_time once.
  effects:[selection.deletion,bindRowAssignment({resource:parent.name,fields:[assignment.name],source:"bound-values"}),bindRowAssignment({resource:recipient.name,fields:[balance.name,count.name],source:"bound-values"})],
  perPartitionSql:sql,transaction:selection.transaction,
  pendingGates:["command-specific-authority","durable-enqueue-and-worker","result-and-native-acceptance"]};
}

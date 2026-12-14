/** Internal, bounded partition sweep of oldest pending records.
 * Not a public operation; caller must bind command-specific mutation
 * authority, remaining effects, result and durable job semantics.
 */
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {bindRowDelete} from "./row-effect.mjs";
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

import {ownedLookup} from "./batch-increment.mjs";
import {clockPatchAllowed} from "./read-response.mjs";
/**
 * A maximum row count is a state invariant, not a COUNT-then-INSERT guard.
 * AFTER row triggers update an internal transactional counter. PostgreSQL's
 * unique-key upsert serializes competing writers even at READ COMMITTED.
 */
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(n);
const snake=n=>{if(!id(n))throw Error("Unsafe cardinality identifier");return n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=n=>'"'+snake(n)+'"';
const plain=f=>f&&f.type==="string"&&f.required===true&&f.nullable===false&&
 Number.isInteger(f.minLength)&&f.minLength>=1&&Number.isInteger(f.maxLength)&&
 f.maxLength<=120&&f.minLength<=f.maxLength&&!f.choices&&!f.pattern&&!f.ownerManaged&&!f.readCapability&&
 f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&
 !f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
// A protected query or selection only reads committed rows; it cannot change a counter,
// a scope or an identity, so it composes with any database-enforced maximum.
const protectedQuery=o=>o.method==="GET"&&o.request===undefined&&typeof o.capability==="string"&&
 /^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(o.capability)&&o.capability!=="public"&&!/\.(tenant|checked)$/.test(o.capability);
export function cardinalitySql(ir){
 const entities=ir.entities??[],rules=entities.filter(e=>e.maxCardinality!==undefined);
 if(!rules.length)return [];
 const ops=ir.operations??[],byName=new Map(entities.map(e=>[e.name,e]));
 const tableNames=new Set(entities.map(e=>snake(e.name)));
 // Public cardinality is only composable with the closed ordinary read
 // representation profile; the adapters independently verify graph and wire.
 const publicCollection=rules.every(e=>{
   const rule=e.maxCardinality,scope=e.fields.find(f=>f.name===rule?.scope);
   const parent=byName.get(scope?.reference?.target);
   const childReads=ops.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior?.kind));
   const parentReads=ops.filter(o=>o.entity===parent?.name&&["get","listPage"].includes(o.behavior?.kind));
   const direct=childReads.every(o=>o.capability==="public"&&o.responseMapping?.related?.reference===rule.scope)&&
     parentReads.every(o=>o.capability==="public"&&o.responseMapping?.collection?.child===e.name&&o.responseMapping.collection.reference===rule.scope);
   const junction=childReads.every(o=>o.capability!=="public"&&!o.responseMapping)&&
     parentReads.every(o=>o.capability==="public"&&o.responseMapping?.through?.link===e.name&&o.responseMapping.through.sourceReference===rule.scope&&
       e.uniqueTogether?.length===2&&e.uniqueTogether.includes(rule.scope)&&e.uniqueTogether.includes(o.responseMapping.through.targetReference));
   const counted=childReads.every(o=>o.capability!=="public"&&!o.responseMapping)&&
     parentReads.every(o=>o.capability==="public"&&o.responseMapping?.countRelation?.link===e.name&&o.responseMapping.countRelation.sourceReference===rule.scope&&
       e.uniqueTogether?.length===2&&e.uniqueTogether.includes(rule.scope)&&e.uniqueTogether.includes(o.responseMapping.countRelation.targetReference));
   return parent&&childReads.length===2&&parentReads.length===2&&((rule?.maximum<=50&&(direct||junction))||(rule?.maximum<=1000000&&counted));
 })&&ops.every(o=>
   (o.behavior?.kind==="patchFields"&&!byName.get(o.entity)?.maxCardinality&&clockPatchAllowed(ir,o))||
   ["create","get","listPage","delete","health"].includes(o.behavior?.kind)&&Object.keys(o.behavior).length===1&&
   (o.capability!=="public"||o.behavior.kind==="health"||(["get","listPage"].includes(o.behavior.kind)&&o.responseMapping)));
 if(byName.size!==entities.length||tableNames.size!==entities.length||
    entities.some(e=>e.recipientIdentity||e.overdueAlert||e.uniqueWhen||e.nonOverlapping!==undefined||
      e.referenceTogether!==undefined||e.fields.some(f=>f.ownerManaged||f.readCapability))||
    ops.some(o=>["queryPage","selectOne"].includes(o.behavior?.kind)?!(ownedLookup(ir,o)||protectedQuery(o)):!["create","get","listPage","delete","health","patchFields","atomicBatchIncrement","atomicRelatedDecrement","ownedCollectionDelete","ownedCollectionReplace"].includes(o.behavior?.kind)||
      Object.keys(o.behavior).some(k=>!(o.behavior.kind==="ownedCollectionDelete"?["kind","input"]:o.behavior.kind==="atomicRelatedDecrement"?["kind","relatedEffect"]:o.behavior.kind==="atomicBatchIncrement"?["kind","field","input","batchIncrement"]:o.behavior.kind==="create"?["kind","createDetails"]:o.behavior.kind==="patchFields"?["kind","field","input"]:["kind"]).includes(k))||
      typeof o.capability!=="string"||(o.behavior.kind!=="health"&&o.capability==="public"&&!publicCollection)||
      o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")||
      (o.behavior.createDetails!==undefined&&(!o.behavior.createDetails||
       Object.keys(o.behavior.createDetails).some(k=>!["childEntity","parentField","rowsField","maxRows"].includes(k))||
       o.behavior.createDetails.maxRows!==20))))
   throw Error("Unsupported mixed cardinality write/authorization profile");
 const sql=[];
 for(const [idx,e] of [...rules].sort((a,b)=>a.name.localeCompare(b.name)).entries()){
  const rule=e.maxCardinality;
  if(!rule||Object.getPrototypeOf(rule)!==Object.prototype||
     !["maximum","maximum,scope"].includes(Object.keys(rule).sort().join(","))||
     !Number.isInteger(rule.maximum)||rule.maximum<1||rule.maximum>1000000||
     (Object.hasOwn(rule,"scope")&&!id(rule.scope)))
    throw Error("Invalid cardinality rule");
  const identity=e.fields.find(f=>f.name===e.publicIdentity);
  if(!plain(identity)||identity.unique!==true||identity.reference)
    throw Error("Cardinality requires a plain public identity");
  if(rule.scope!==undefined){
   const scope=e.fields.find(f=>f.name===rule.scope),parent=byName.get(scope?.reference?.target);
   const parentKey=parent?.fields.find(f=>f.name===parent.publicIdentity);
   if(!plain(scope)||scope.unique!==false||scope.reference?.onDelete!=="restrict"||
      !parent||parent===e||!plain(parentKey)||parentKey.unique!==true||parentKey.reference||
      scope.minLength!==parentKey.minLength||scope.maxLength!==parentKey.maxLength)
     throw Error("Cardinality scope requires a required ordinary identity reference");
  }
  const creates=ops.filter(o=>o.entity===e.name&&o.behavior.kind==="create");
  if(creates.length!==1||creates[0].method!=="POST"||![201,400,401,403,409].every(n=>creates[0].statuses?.includes(n))||
     ops.some(o=>o.entity===e.name&&o.behavior.kind==="patchFields"&&
       (!id(o.behavior.field)||o.behavior.field!==o.behavior.input||[rule.scope,e.publicIdentity].includes(o.behavior.field)))||
     ops.some(o=>o.behavior.createDetails?.childEntity===e.name))
    throw Error("Cardinality requires ordinary create and immutable scope; nested limited children unsupported");
  const table="pia_cardinality_"+idx,fn="pia_cardinality_sync_"+idx,guard="pia_cardinality_guard_"+idx;
  if(tableNames.has(table))throw Error("Cardinality counter table collision");
  const key=(row)=>rule.scope===undefined?"''":row+"."+q(rule.scope);
  sql.push("CREATE TABLE public."+table+" (scope_key text PRIMARY KEY,used integer NOT NULL CHECK (used BETWEEN 0 AND "+rule.maximum+"));");
  sql.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ BEGIN "+
   "IF TG_OP='INSERT' THEN INSERT INTO public."+table+" AS c(scope_key,used) VALUES ("+key("NEW")+",1) ON CONFLICT(scope_key) DO UPDATE SET used=c.used+1 WHERE c.used<"+rule.maximum+"; "+
   "IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PZ409',MESSAGE='Cardinality limit reached'; END IF; RETURN NEW; "+
   "ELSE UPDATE public."+table+" SET used=used-1 WHERE scope_key="+key("OLD")+" AND used>0; IF NOT FOUND THEN RAISE EXCEPTION 'Cardinality counter missing'; END IF; RETURN OLD; END IF; END; $pia$;");
  sql.push("CREATE TRIGGER "+fn+" AFTER INSERT OR DELETE ON "+q(e.name)+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
  if(publicCollection&&rule.scope!==undefined)sql.push("CREATE INDEX "+table+"_scope_identity ON "+q(e.name)+" ("+q(rule.scope)+","+q(e.publicIdentity)+");");
  // A protected keyed collection reads one scope in declared order; an index
  // matching its ORDER BY avoids scanning the whole child table per request.
  const ordered=[...new Set(ops.filter(o=>o.capability!=="public"&&o.responseMapping?.collection?.child===e.name&&
    o.responseMapping.collection.reference===rule.scope&&o.responseMapping.collection.order!==undefined).map(o=>o.responseMapping.collection.order.field))].sort();
  for(const [k,field] of ordered.entries()){
   const f=e.fields.find(x=>x.name===field);
   if(!f||!["string","int32"].includes(f.type))throw Error("Unsupported protected collection order index");
   sql.push("CREATE INDEX "+table+"_order_"+k+" ON "+q(e.name)+" ("+q(rule.scope)+","+q(field)+(f.type==="string"?' COLLATE "C"':"")+","+q(e.publicIdentity)+' COLLATE "C");');
  }
  const condition=[...new Set([e.publicIdentity,...(rule.scope===undefined?[]:[rule.scope]),...(publicCollection?e.uniqueTogether??[]:[])])].map(n=>"NEW."+q(n)+" IS DISTINCT FROM OLD."+q(n)).join(" OR ");
  sql.push("CREATE FUNCTION public."+guard+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ BEGIN IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Cardinality source cannot be truncated'; END IF; IF "+condition+" THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Cardinality identity and scope are immutable'; END IF; RETURN NEW; END; $pia$;");
  sql.push("CREATE TRIGGER "+guard+" BEFORE UPDATE ON "+q(e.name)+" FOR EACH ROW EXECUTE FUNCTION public."+guard+"();");
  sql.push("CREATE TRIGGER "+guard+"_truncate BEFORE TRUNCATE ON "+q(e.name)+" FOR EACH STATEMENT EXECUTE FUNCTION public."+guard+"();");
 }
 return sql;
}

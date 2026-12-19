// GEN-6: structured values shared by both generated targets.
//
// - An embedded value ("object" field) is a plain model owned by its row: a
//   closed set of string, int32, boolean or enum properties, or another plain
//   model, at most three levels deep. It is stored as one JSON column written
//   in declared property order, so a read returns the same order on both
//   targets; it is never queried, indexed or joined.
// - A list value ("list" field) holds string, int32 or enum items in the order
//   the client sent them, with a declared maximum count; @distinctItems refuses
//   a repeated item. It is stored as a JSON array.
// - A reference list (@referenceList) is a relation, not a copy: its items name
//   rows of another entity by a unique key and live in a link table
//   (owner, target, position). "existing" refuses a name with no row; "create"
//   inserts the missing rows in the transaction of the write. The owner row
//   cascades its links; the target row cannot be deleted while linked (409).
//
// Every value is validated by the runtime before any SQL, and the database
// checks the JSON kind and the list bound again. Entities that hold structured
// values are limited to the plain resource behaviours below; any other
// behaviour still assumes scalar columns and is refused instead of guessed.
import {composedEntity,isGenericEdit,isBooleanTransition} from "./guarded-write.mjs";
import {sharedAccessModel,levelFunction,ACCESS_LEVELS} from "./shared-access.mjs";

const NAME=/^[A-Za-z][A-Za-z0-9_]{0,62}$/;
const CHOICE=/^[a-z][a-z0-9_-]{0,63}$/;
const DEPTH=3,FIELDS=16,ITEMS=100;
const PLAIN_KINDS=new Set(["create","get","listPage","queryPage","patchFields","delete","transition","batch","compute","recompute","health"]);
const snake=s=>{if(typeof s!=="string"||!NAME.test(s))throw Error("Unsafe structured value identifier "+JSON.stringify(s));return s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const fail=(where,why)=>{throw Error("Invalid structured value "+where+": "+why);};
const projectionOnly=m=>m===undefined||(m&&typeof m==="object"&&!Array.isArray(m)&&Object.keys(m).every(k=>["envelope","fields","count"].includes(k)));

export const isStructured=f=>f?.type==="object"||f?.type==="list";
export const isReferenceList=f=>f?.type==="list"&&!!f.referenceList;
/** Physical JSON-stored structured fields (a reference list has no column of its own). */
export const storedValue=f=>isStructured(f)&&!f.referenceList;

function checkBounds(where,v){
  const ints=["minLength","maxLength","min","max"];
  for(const k of ints)if(v[k]!==undefined&&!Number.isInteger(v[k]))fail(where,k);
  if(v.type==="string"){
    if(v.min!==undefined||v.max!==undefined)fail(where,"numeric bound on a string");
    // An enum value is bounded by its choices; any other string needs its own length bound.
    if(v.choices!==undefined?(v.minLength!==undefined||v.maxLength!==undefined||v.pattern!==undefined):
       (!Number.isInteger(v.maxLength)||v.maxLength<1||v.maxLength>2000||(v.minLength??0)<0||(v.minLength??0)>v.maxLength))fail(where,"string length");
    if(v.pattern!==undefined){if(typeof v.pattern!=="string"||v.pattern.length>256)fail(where,"pattern");try{new RegExp(v.pattern);}catch{fail(where,"pattern");}}
    if(v.choices!==undefined&&(!Array.isArray(v.choices)||v.choices.length<2||v.choices.length>16||v.choices.some(c=>!CHOICE.test(c?.value??"")||typeof c.label!=="string")||
       new Set(v.choices.map(c=>c.value)).size!==v.choices.length))fail(where,"choices");
  }else if(v.type==="int32"){
    if(v.minLength!==undefined||v.maxLength!==undefined||v.pattern!==undefined||v.choices!==undefined)fail(where,"string bound on an int32");
    if(v.min!==undefined&&v.max!==undefined&&v.min>v.max)fail(where,"range");
  }else if(v.type==="boolean"){
    if(ints.some(k=>v[k]!==undefined)||v.pattern!==undefined||v.choices!==undefined)fail(where,"bound on a boolean");
  }
}
function checkShape(where,shape,depth){
  if(depth>DEPTH)fail(where,"nested deeper than "+DEPTH);
  if(!Array.isArray(shape)||shape.length<1||shape.length>FIELDS)fail(where,"needs 1.."+FIELDS+" properties");
  const names=new Set();
  for(const p of shape){
    if(!p||typeof p!=="object"||!NAME.test(p.name??"")||names.has(p.name))fail(where,"property name");
    names.add(p.name);
    if(typeof p.required!=="boolean"||typeof p.nullable!=="boolean")fail(where+"."+p.name,"optionality");
    const keys=Object.keys(p).filter(k=>!["name","type","required","nullable","minLength","maxLength","pattern","min","max","choices","shape"].includes(k));
    if(keys.length)fail(where+"."+p.name,"unknown key "+keys[0]);
    if(p.type==="object"){
      if(["minLength","maxLength","pattern","min","max","choices"].some(k=>p[k]!==undefined))fail(where+"."+p.name,"bound on an object");
      checkShape(where+"."+p.name,p.shape,depth+1);
    }else if(["string","int32","boolean"].includes(p.type)){
      if(p.shape!==undefined)fail(where+"."+p.name,"shape on a scalar");
      checkBounds(where+"."+p.name,p);
    }else fail(where+"."+p.name,"type "+p.type);
  }
}
/** Checks a structured field of the IR again (a tampered IR fails generation). */
export function checkStructuredField(e,f){
  const where=e.name+"."+f.name;
  if(f.unique||f.reference||f.ownerManaged||f.serverIdentity||f.serverTimestamp||f.default!==undefined||f.initial!==undefined||f.choices||
     f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.afterField||
     f.greaterThanField||f.readCapability||f.uiControl!==undefined||f.decimal||f.name===e.publicIdentity||
     ["minLength","maxLength","pattern","min","max"].some(k=>f[k]!==undefined))fail(where,"a stored value takes no scalar or domain decorator");
  if(f.type==="object"){
    if(f.items||f.minItems!==undefined||f.maxItems!==undefined||f.distinctItems||f.referenceList)fail(where,"list keys on an object");
    checkShape(where,f.shape,1);
  }else{
    if(f.shape)fail(where,"shape on a list");
    if(!Number.isInteger(f.maxItems)||f.maxItems<1||f.maxItems>ITEMS||(f.minItems!==undefined&&(!Number.isInteger(f.minItems)||f.minItems<0||f.minItems>f.maxItems)))fail(where,"list bounds");
    if(f.distinctItems!==undefined&&f.distinctItems!==true)fail(where,"distinct");
    const it=f.items;
    if(!it||typeof it!=="object"||!["string","int32"].includes(it.type))fail(where,"item type");
    const keys=Object.keys(it).filter(k=>!["type","minLength","maxLength","pattern","min","max","choices"].includes(k));
    if(keys.length)fail(where,"unknown item key "+keys[0]);
    checkBounds(where+"[]",it);
  }
}

/** The link table plan of a reference list, from the IR only. */
export function referenceListPlan(ir,e,f){
  const where=e.name+"."+f.name,r=f.referenceList;
  if(!r||typeof r!=="object"||Object.keys(r).some(k=>!["target","key","mode"].includes(k))||!["existing","create"].includes(r.mode))fail(where,"reference list");
  const t=ir.entities.find(x=>x.name===r.target);
  if(!t||t.name===e.name)fail(where,"target entity");
  const key=t.fields.find(x=>x.name===r.key),tid=t.fields.find(x=>x.name===t.publicIdentity),id=e.fields.find(x=>x.name===e.publicIdentity);
  if(!key||!tid||!id||!key.unique||!key.required||key.nullable||key.reference||isStructured(key)||!["string","int32"].includes(key.type)||key.type!==f.items.type)fail(where,"key must be a unique required field of the item type");
  if(f.distinctItems!==true)fail(where,"a reference list is a set: declare @distinctItems");
  if(f.nullable)fail(where,"a reference list is never null (an empty list has no links)");
  const it=f.items;
  if(it.choices||(key.type==="string"&&(it.maxLength!==(key.maxLength??255)||(it.minLength??0)!==(key.minLength??0)||it.pattern!==key.pattern))||
     (key.type==="int32"&&(it.min!==key.min||it.max!==key.max)))fail(where,"item bounds must equal the key's bounds");
  // F2: a list of accounts names them by their identity and states the level
  // each must hold on the owning row (@principalAccess); it never creates one.
  const accounts=!!t.account;
  if(f.principalAccess!==undefined&&(!accounts||!["read","write","admin"].includes(f.principalAccess)))fail(where,"@principalAccess lists accounts");
  if(accounts&&(f.principalAccess===undefined||r.mode!=="existing"||key!==tid))fail(where,"a list of accounts names them by identity, with the level each holds (@principalAccess)");
  if((!accounts&&t.account)||t.managedIdentity||t.resourceAlias||t.resourceTags||t.resourceMembership||t.resourceChildren||t.deferred||t.versioned||t.versionedBy||
     t.fields.some(x=>x.ownerManaged||x.readCapability||isStructured(x)))fail(where,"target must be a plain entity");
  const reads=(ir.operations??[]).filter(o=>o.entity===t.name&&o.behavior?.kind==="get");
  if(!accounts&&(reads.length!==1||!reads[0].capability))fail(where,"target needs one get operation (its read grant)");
  const plan={field:f.name,mode:r.mode,keyType:key.type,
    table:snake(e.name)+"__"+snake(f.name),ownerColumn:"owner_id",targetColumn:"target_id",positionColumn:"position",
    ownerTable:snake(e.name),ownerIdentity:snake(id.name),ownerType:id.type,
    targetTable:snake(t.name),targetIdentity:snake(tid.name),targetType:tid.type,targetKey:snake(key.name),
    readCapability:accounts||reads[0].capability==="public"?undefined:reads[0].capability,
    ...(accounts?{principalAccess:f.principalAccess}:{})};
  if(r.mode==="create"){
    const creates=(ir.operations??[]).filter(o=>o.entity===t.name&&o.behavior?.kind==="create");
    if(creates.length!==1||!creates[0].capability)fail(where,"create mode needs one create operation of the target (its write grant)");
    const c=creates[0];
    if(c.audit?.length||c.precondition||c.respondWith||c.createDetails||c.relatedEffect)fail(where,"create mode needs a plain create of the target");
    plan.createCapability=creates[0].capability==="public"?undefined:creates[0].capability;
    for(const x of t.fields){
      if(x===key||x.serverIdentity&&x.name===t.publicIdentity)continue;
      if(x.required&&x.default===undefined&&x.initial===undefined&&!x.serverTimestamp)fail(where,"create mode: target field "+x.name+" has no value of its own");
    }
    if(tid!==key&&!tid.serverIdentity)fail(where,"create mode: target identity must be the key or database-assigned");
  }
  return plan;
}
/** JSON-only read of the linked keys, in list order (correlated on the owner table). */
export function referenceListReadSql(p){
  return "(SELECT COALESCE(json_agg(t."+p.targetKey+" ORDER BY l."+p.positionColumn+"),'[]'::json) FROM "+p.table+" l JOIN "+p.targetTable+
    " t ON t."+p.targetIdentity+" = l."+p.targetColumn+" WHERE l."+p.ownerColumn+" = "+p.ownerTable+"."+p.ownerIdentity+")";
}
/**
 * F2: the database checks every link of a list of accounts: the account must
 * hold the declared level on the owning row when the link is written, so a
 * write naming an account that cannot reach the row fails (check violation)
 * and its transaction rolls back. The owning row must be under shared access.
 */
export function principalAccessSchema(ir){
  const out=[];
  let model;
  for(const e of ir.entities??[])for(const f of e.fields){
    if(!f.referenceList||f.principalAccess===undefined)continue;
    model??=sharedAccessModel(ir);
    const p=referenceListPlan(ir,e,f);
    if(!(model.roots.has(e.name)||model.vias.has(e.name)))fail(e.name+"."+f.name,"a list of accounts belongs to a shared record or a row reached through one");
    const name="protocolia_principal_"+p.table;
    out.push("CREATE OR REPLACE FUNCTION "+name+"() RETURNS trigger LANGUAGE plpgsql AS $protocolia$\n"+
      "BEGIN\n  IF "+levelFunction(e.name)+"(NEW."+p.targetColumn+", false, NEW."+p.ownerColumn+") < "+ACCESS_LEVELS[p.principalAccess]+" THEN\n"+
      "    RAISE EXCEPTION 'The named account does not reach this record' USING ERRCODE = '23514', CONSTRAINT = '"+name+"';\n  END IF;\n  RETURN NEW;\nEND\n$protocolia$;\n"+
      "CREATE TRIGGER "+name+" BEFORE INSERT OR UPDATE ON "+p.table+" FOR EACH ROW EXECUTE FUNCTION "+name+"();");
  }
  return out;
}
/** DDL of one link table. */
export function referenceListTableSql(ir,p){
  const owner=ir.entities.find(x=>snake(x.name)===p.ownerTable),target=ir.entities.find(x=>snake(x.name)===p.targetTable);
  const typeOf=(e,col)=>{const f=e.fields.find(x=>snake(x.name)===col);return f.type==="int32"?"INTEGER":"VARCHAR("+(f.maxLength??255)+")";};
  return "CREATE TABLE "+p.table+" (\n"+
    "  "+p.ownerColumn+" "+typeOf(owner,p.ownerIdentity)+" NOT NULL REFERENCES "+p.ownerTable+"("+p.ownerIdentity+") ON DELETE CASCADE,\n"+
    "  "+p.targetColumn+" "+typeOf(target,p.targetIdentity)+" NOT NULL,\n"+
    "  "+p.positionColumn+" INTEGER NOT NULL CHECK ("+p.positionColumn+" >= 0),\n"+
    "  CONSTRAINT pk_"+p.table+" PRIMARY KEY ("+p.ownerColumn+", "+p.targetColumn+"),\n"+
    "  CONSTRAINT uq_"+p.table+"_position UNIQUE ("+p.ownerColumn+", "+p.positionColumn+"),\n"+
    "  CONSTRAINT fk_"+p.table+"_target FOREIGN KEY ("+p.targetColumn+") REFERENCES "+p.targetTable+"("+p.targetIdentity+") ON DELETE RESTRICT\n);\n"+
    "CREATE INDEX ix_"+p.table+"_target ON "+p.table+"("+p.targetColumn+");";
}
/** Column DDL of a JSON-stored value, with its kind and list bound checked by the database. */
export function structuredColumnSql(f){
  const col=snake(f.name);
  const kind=f.type==="object"?"'object'":"'array'";
  const bound=f.type==="list"?" AND json_array_length("+col+") <= "+f.maxItems+(f.minItems?" AND json_array_length("+col+") >= "+f.minItems:""):"";
  return "JSON"+(f.required&&!f.nullable?" NOT NULL":"")+" CHECK ("+col+" IS NULL OR (json_typeof("+col+") = "+kind+bound+"))";
}
/** The runtime value specification both targets validate against (no SQL inside). */
export function structuredValueSpec(f){
  if(f.type==="object")return {kind:"object",shape:f.shape};
  return {kind:"list",items:f.items,maxItems:f.maxItems,...(f.minItems!==undefined?{minItems:f.minItems}:{}),...(f.distinctItems?{distinct:true}:{})};
}

/**
 * Entities with structured values are limited to the plain resource
 * behaviours whose value handling is typed; every other behaviour would treat
 * a JSON column as a scalar and is refused. Returns the link plans by entity.
 */
export function assertStructuredValues(ir){
  const links=new Map();
  const holders=new Set();
  for(const e of ir.entities){
    const fields=e.fields.filter(isStructured);
    if(!fields.length)continue;
    holders.add(e.name);
    if(fields.length>8)fail(e.name,"at most 8 structured fields");
    for(const f of fields){
      checkStructuredField(e,f);
      if(f.referenceList){const p=referenceListPlan(ir,e,f);links.set(e.name,[...(links.get(e.name)??[]),p]);}
    }
    if(fields.some(f=>f.principalAccess!==undefined))principalAccessSchema({...ir,entities:ir.entities});
    const owner=e.fields.find(f=>f.ownerManaged);
    if(e.account||e.managedIdentity||e.resourceAlias||e.resourceTags||e.resourceMembership||e.resourceChildren||e.versioned||e.versionedBy||
       e.uniqueTogether||e.uniqueWhen||e.maxCardinality||e.nonOverlapping||e.referenceTogether||e.deferred||e.overdueAlert||e.derivedReference||
       e.assignedReviewer||(owner&&!composedEntity(ir,e))||
       e.fields.some(f=>f.assignedReviewer||f.readCapability||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal))
      fail(e.name,"structured values compose with plain entities and GEN-5 owners only");
    for(const op of (ir.operations??[]).filter(o=>o.entity===e.name)){
      const k=op.behavior?.kind;
      if(!PLAIN_KINDS.has(k)||op.audit?.length||!projectionOnly(op.responseMapping)||op.precondition||op.respondWith||
         op.reserve||op.moveUnits||op.moveBatch||op.createDetails||op.exactDebit||op.relatedEffect)
        fail(op.name,"structured values support create/get/listPage/queryPage/patchFields/transition/delete/batch only");
      // A structured value is edited only by the guarded generic edit (@editFields), which validates the whole value.
      if(k==="patchFields"&&!isGenericEdit(ir,op)&&isStructured(e.fields.find(f=>f.name===op.behavior.field)))fail(op.name,"edit a structured value with @editFields");
      if(k==="transition"&&!isBooleanTransition(ir,op)&&isStructured(e.fields.find(f=>f.name===op.behavior.field)))fail(op.name,"transition of a structured value");
      for(const flt of op.behavior?.filters??[]){
        const f=e.fields.find(x=>x.name===flt.field);
        if(isStructured(f)&&!(flt.operator==="has"&&isReferenceList(f)))fail(op.name,"a structured value is not a filter (a reference list takes \"has\")");
      }
      if(op.behavior?.sort&&isStructured(e.fields.find(f=>f.name===op.behavior.sort.field)))fail(op.name,"a structured value is not an order");
    }
  }
  // No other behaviour may address an entity with structured values: they read scalar columns.
  for(const op of ir.operations??[]){
    if(holders.has(op.entity))continue;
    const {entity:_,...rest}=op,text=JSON.stringify(rest);
    for(const h of holders)if(text.includes('"'+h+'"'))fail(op.name,"behaviour cannot address an entity with structured values "+h);
  }
  return links;
}

// A5 contract evolution: additive-only, staged, with Flyway baseline preservation.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,
  readdirSync,renameSync,rmSync,writeFileSync} from "node:fs";
import {basename,dirname,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {sealApp,verifyApp} from "./ownership.mjs";
import {buildQueryPlan} from "../adapters/query-plan.mjs";
import {atomicCommandComposition,validateAtomicCommandBindings,isAtomicScopeMetadata} from "../adapters/atomic-command.mjs";
import {compileOverduePolicies,overdueSchemaSql} from "../adapters/overdue-policy.mjs";
import {compileRecipientInboxes,recipientInboxSql,assertInboxOpenApi} from "../adapters/recipient-inbox.mjs";

const shaTag=()=>randomBytes(7).toString("hex");
const YEAR_MONTH_PATTERN="^[0-9]{4}-(0[1-9]|1[0-2])$";
const safeMonthPattern=field=>field?.type==="string"&&field?.minLength===7&&
  field?.maxLength===7&&field?.pattern===YEAR_MONTH_PATTERN;
const safeName=value=> {
  if(typeof value!=="string"||!/^[A-Za-z][A-Za-z0-9_]*$/.test(value))
    throw Error("Unsafe schema identifier "+JSON.stringify(value));
  return value;
};
const snake=value=>safeName(value).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const withoutReference=field=>{const copy={...field};delete copy.reference;return copy;};
const withoutComputed=field=>{const copy={...field};for(const key of COMPUTED_KEYS)delete copy[key];return copy;};
function describe(field){return field.name+":"+field.type;}
// Exact comparison of two plain base-10 strings such as "-12.5" and "99999999.99".
function compareDecimal(a,b){
  const parse=v=>{const m=/^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(v);
    if(!m)throw Error("Invalid decimal bound "+v);return {sign:m[1]?-1n:1n,int:m[2],frac:m[3]??""};};
  const x=parse(a),y=parse(b),scale=Math.max(x.frac.length,y.frac.length);
  const units=v=>v.sign*BigInt(v.int+v.frac.padEnd(scale,"0"));
  const d=units(x)-units(y);return d<0n?-1:d>0n?1:0;
}
// I10: a backfilled field is a plain required value that clients enter; the
// declared value must meet every constraint the new contract puts on it.
const BACKFILL_FIELD_KEYS=new Set(["name","type","required","nullable","unique","min","max","decimal",
  "minLength","maxLength","choices","reference"]);
// I11: a backfilled reference points every stored row at one row of an entity
// the old contract already has; the foreign key is checked after the rows are
// filled, so a value that names no stored row refuses the whole step.
function backfillProblem(field,backfill,{entity,oldIr}={}){
  if(!field.required||field.nullable||field.unique)
    return "A backfilled field must be required, not nullable and not unique";
  if(field.reference){
    if(field.type!=="string"||field.reference.onDelete!=="restrict"||field.choices)
      return "A backfilled reference must be a text reference that restricts deletion";
    if(field.reference.target===entity||!oldIr?.entities?.some(e=>e.name===field.reference.target))
      return "A backfilled reference must point to another entity the old contract already has";
  }
  if(Object.keys(field).some(key=>!BACKFILL_FIELD_KEYS.has(key)))
    return "A backfilled field may carry only type, length, bound and choice constraints";
  if(field.type==="string"){
    const text=backfill.text;
    if(text===undefined)return "A text field needs a quoted backfill value";
    if(text.length<(field.minLength??0)||text.length>(field.maxLength??255)||
       (field.minLength??0)>0&&!text.trim())return "The backfill value does not meet the field's length";
    if(field.choices&&!field.choices.some(c=>c.value===text))return "The backfill value is not one of the field's choices";
    return null;
  }
  if(field.choices)return "Unsupported backfill on a choice field of type "+field.type;
  const number=backfill.number;
  if(number===undefined)return "A number field needs a number backfill value";
  if(field.type==="int32"){
    if(!/^-?[0-9]{1,10}$/.test(number))return "The backfill value is not a whole number";
    const n=Number(number);
    if(n<-2147483648||n>2147483647||field.min!==undefined&&n<field.min||field.max!==undefined&&n>field.max)
      return "The backfill value is outside the field's bounds";
    return null;
  }
  if(field.type==="decimal"&&field.decimal){
    const [whole,fraction=""]=number.replace(/^-/,"").split(".");
    const {precision,scale,min,max}=field.decimal;
    if(fraction.length>scale||whole.replace(/^0+(?=.)/,"").length>precision-scale)
      return "The backfill value does not fit the decimal's precision and scale";
    if(min!==undefined&&compareDecimal(number,min)<0||max!==undefined&&compareDecimal(number,max)>0)
      return "The backfill value is outside the field's bounds";
    return null;
  }
  return "Unsupported backfill type "+field.type;
}
// A decimal whose name an operation or another field refers to takes part in a
// derived rule (money totals, balances, comparisons, audit); its bounds stay fixed.
function decimalInUse(ir,entityName,fieldName){
  const quoted=JSON.stringify(fieldName);
  if(JSON.stringify((ir.operations??[]).map(o=>o.behavior??null)).includes(quoted))return true;
  return (ir.entities??[]).some(e=>e.fields.some(f=>{
    if(e.name===entityName&&f.name===fieldName)return false;
    const rest={...f};delete rest.name;return JSON.stringify(rest).includes(quoted);
  }));
}
// I17: the amount of a money rule. True when every use of the decimal is as the
// amount that an exact money rule moves (a debit or its reversal, a reconciled
// payment, a charge line summed into a total) or an audited value, and nothing
// else names it. Balances and totals that a rule keeps are not amounts.
const MONEY_AMOUNT_KEYS={quantityField:"operation",amountField:"child",chargeAmountField:"child"};
function moneyAmountOnly(ir,entityName,fieldName){
  let amount=false,other=false;
  const visit=(value,op,holder,key)=>{
    if(typeof value==="string"){
      if(value!==fieldName&&!value.endsWith("."+fieldName))return;
      if(key==="audit"){if(op.entity===entityName)return;other=true;return;}
      const role=MONEY_AMOUNT_KEYS[key];
      if(!role){other=true;return;}
      const owner=role==="operation"?op.entity:holder?.childEntity;
      if(owner===entityName)amount=true;
      else if(!owner)other=true;
      return;
    }
    if(Array.isArray(value)){for(const item of value)visit(item,op,holder,key);return;}
    if(value&&typeof value==="object")for(const [k,v] of Object.entries(value))visit(v,op,value,k);
  };
  for(const op of ir.operations??[])visit(op.behavior??null,op,null,null);
  const quoted=JSON.stringify(fieldName);
  if((ir.entities??[]).some(e=>e.fields.some(f=>{
    if(e.name===entityName&&f.name===fieldName)return false;
    const rest={...f};delete rest.name;return JSON.stringify(rest).includes(quoted);
  })))other=true;
  // An entity's own rules (anything but its name, fields, view and labels) count too.
  if((ir.entities??[]).some(e=>Object.entries(e).some(([key,value])=>
    !["name","fields","view"].includes(key)&&!/^ui[A-Z]/.test(key)&&JSON.stringify(value).includes(quoted))))other=true;
  return amount&&!other;
}
// I9: a field that an operation, another field or an entity rule names takes part in
// behaviour; renaming it would change more than a column name.
function fieldInUse(ir,entityName,fieldName){
  // Values only: JSON keys and display text (view and ui* labels) are not references.
  const names=(value,skip)=>{
    if(typeof value==="string")return value===fieldName||value.endsWith("."+fieldName);
    if(Array.isArray(value))return value.some(item=>names(item));
    if(value&&typeof value==="object")
      return Object.entries(value).some(([key,item])=>!skip?.includes(key)&&!/^ui[A-Z]/.test(key)&&names(item));
    return false;
  };
  if((ir.operations??[]).some(op=>names(op,["name"])))return true;
  return (ir.entities??[]).some(e=>names(e,["name","fields","view"])||
    e.fields.some(f=>!(e.name===entityName&&f.name===fieldName)&&names(f,["name"])));
}
const structuralChange=c=>["addEntity","addField","view"].includes(c.kind)||
  c.kind==="addOperation"&&c.newEntity===true;
const lengthOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="changeMaxLength");
const rangeOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="changeIntRange");
const decimalRangeOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="changeDecimalRange");
const requiredOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="changeRequired");
const renameOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="renameField");
const backfillOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="addRequiredField");
const choicesOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="changeChoices");
const computedOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="addComputedField");
const computedRuleOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>c.kind==="changeComputedRule");
const referenceOnly=plan=>plan.changes.length>0&&plan.changes.every(c=>["addReference","dropReference"].includes(c.kind));
// I13: the fields a computed value is taken from, for each kind of computed field.
const COMPUTED_KEYS=["computedSum","computedProduct","computedRoundedProduct","computedDiscountedTotal"];
function computedOperands(field){
  if(Array.isArray(field.computedSum))return field.computedSum;
  if(Array.isArray(field.computedProduct))return field.computedProduct;
  if(field.computedRoundedProduct)return [field.computedRoundedProduct.left,field.computedRoundedProduct.right];
  if(field.computedDiscountedTotal){
    const d=field.computedDiscountedTotal;return [d.price,d.quantity,d.discount];
  }
  return undefined;
}
const needsDerivedSql=plan=>computedRuleOnly(plan)||referenceOnly(plan)||computedOnly(plan)||choicesOnly(plan)||backfillOnly(plan)||renameOnly(plan)||lengthOnly(plan)||rangeOnly(plan)||decimalRangeOnly(plan)||requiredOnly(plan)||
  plan.changes.some(c=>c.kind==="addEntity"||c.kind==="addField"&&c.derived);
const ROW_MEANING_KEYS=["ownerManaged","ownerScope","assignedReviewer","initial","fixedInitial",
  "serverTimestamp","computedSum","computedProduct","computedRoundedProduct","computedDiscountedTotal",
  "account","managedIdentity","deferred"];
const LEGACY_FIELD_KEYS=new Set(["name","type","required","nullable","unique","min","max","minLength",
  "maxLength","pattern","uiLabel","uiHelp","uiControl","uiSection","uiPlaceholder"]);
// Fields that the hand-written fieldDdl expresses completely; any other new field
// takes its SQL from the generator.
const legacyField=field=>["string","int32","utcDateTime"].includes(field.type)&&
  Object.keys(field).every(key=>LEGACY_FIELD_KEYS.has(key))&&
  (field.pattern===undefined||safeMonthPattern(field));
const atomicOps=ir=>ir?.operations?.filter(o=>o.behavior?.kind==='atomicCommand'||o.behavior?.atomicCommand!==undefined)??[];
function diffAtomicMetadata(oldIr,nextIr){
 const blockers=[],changes=[];
 const oldOps=atomicOps(oldIr),newOps=atomicOps(nextIr);
 // Earlier isolated atomic/append profiles retain their explicit fresh-build
 // boundary. Only the reviewed composed immutable-history/period profile
 // participates in checkpoint-backed metadata evolution.
 const reviewed=oldOps.some(o=>o.behavior.atomicCommand.spec.version==='atomic-command/opening-v1')&&oldOps.some(o=>o.behavior.atomicCommand.spec.version==='atomic-command/period-v1'&&o.behavior.atomicCommand.spec.period?.report)&&oldOps.filter(o=>o.behavior.atomicCommand.spec.version==='atomic-command/v4').length===2;
 if(!reviewed)throw Error("UNSUPPORTED_PRICED_DOCUMENT_EVOLUTION: fresh disposable build only");
 const scopes=new Set(oldOps.map(o=>o.behavior?.atomicCommand?.spec?.scopeEntity));
 if(!oldOps.length||!newOps.length||scopes.size!==1||!same(oldIr.operations,nextIr.operations))
  return {compatible:false,changes,blockers:['Atomic evolution forbids command, authority, routing or scope changes'],atomicMetadata:true};
 const scope=[...scopes][0],before=oldIr.entities.find(e=>e.name===scope),after=nextIr.entities.find(e=>e.name===scope);
 if(!before||!after)return {compatible:false,changes,blockers:['Atomic scope metadata requires an existing scope entity'],atomicMetadata:true};
 const added=after.fields.filter(f=>!before.fields.some(x=>x.name===f.name));
 if(added.length>8||added.some(f=>!isAtomicScopeMetadata(f)||before.fields.some(x=>snake(x.name)===snake(f.name)))||new Set(after.fields.map(f=>snake(f.name))).size!==after.fields.length)
  blockers.push('Atomic evolution permits only bounded optional plain-text scope metadata');
 const stripped=structuredClone(nextIr);stripped.entities.find(e=>e.name===scope).fields=after.fields.filter(f=>!added.includes(f));
 if(!same(canonical(stripped),canonical(oldIr)))blockers.push('Atomic evolution forbids any other entity, financial policy or constraint change');
 try{validateAtomicCommandBindings(oldIr);validateAtomicCommandBindings(nextIr);}catch(e){blockers.push('Invalid atomic command binding: '+String(e));}
 if(!blockers.length)for(const f of added)changes.push({kind:'addField',entity:scope,field:structuredClone(f),atomicMetadata:true});
 return {compatible:blockers.length===0,changes,blockers,atomicMetadata:true};
}
export function diffContracts(oldIr,nextIr,{renames=[],backfills=[],rewrites=[]}={}){
  if([oldIr,nextIr].some(ir=>ir.operations?.some(o=>["atomicBatchIncrement","atomicRelatedDecrement","ownedCollectionDelete","ownedCollectionReplace"].includes(o.behavior?.kind))))
    throw Error("UNSUPPORTED_BATCH_INCREMENT_EVOLUTION: fresh disposable build only");
  if([oldIr,nextIr].some(ir=>ir.entities?.some(e=>e.maxCardinality!==undefined)))
    throw Error("UNSUPPORTED_CARDINALITY_EVOLUTION: fresh disposable build only");
  if([oldIr,nextIr].some(ir=>ir.entities?.some(e=>e.referenceTogether!==undefined)))
    throw Error("UNSUPPORTED_COMPOUND_REFERENCE_EVOLUTION: fresh disposable build only");
  if([oldIr,nextIr].some(ir=>ir.entities?.some(e=>e.nonOverlapping!==undefined)))
    throw Error("UNSUPPORTED_INTERVAL_EVOLUTION: fresh disposable build only");
  if(atomicOps(oldIr).length||atomicOps(nextIr).length)return diffAtomicMetadata(oldIr,nextIr);
  if([oldIr,nextIr].some(ir=>ir.operations?.some(o=>o.behavior?.kind==="atomicCommand"||o.behavior?.atomicCommand!==undefined||o.behavior?.kind==="exactTablePreview"||o.behavior?.exactTable!==undefined||o.behavior?.kind==="completedOrderDurationPage"||o.behavior?.durationReport||o.behavior?.kind==="commitPricedDocument"||o.behavior?.pricedDocument||o.behavior?.kind==="receiveFrozenOrder"||o.behavior?.frozenReceipt||o.behavior?.kind==="placeGroupedDocument"||o.behavior?.groupedPlacement)))
    throw Error("UNSUPPORTED_PRICED_DOCUMENT_EVOLUTION: fresh disposable build only");
  const blockers=[],changes=[];
  if(oldIr?.irVersion!=="vnext-a0.1"||nextIr?.irVersion!==oldIr.irVersion)
    blockers.push("Canonical IR version changed");
  if(oldIr.namespace!==nextIr.namespace)
    blockers.push("Namespace changed");
  const before=new Map(oldIr.entities.map(e=>[e.name,e]));
  const after=new Map(nextIr.entities.map(e=>[e.name,e]));
  if(before.size!==oldIr.entities.length||after.size!==nextIr.entities.length)
    blockers.push("Duplicate entity");
  // I9: field renames declared by @protocolia-evolution comments in the contract source.
  // A rename is active when the old contract still has the old name and the new
  // one only the new name. An entry an earlier step already applied changes nothing.
  const activeRenames=[];
  for(const r of renames){
    const oldEntity=before.get(r?.entity),newEntity=after.get(r?.entity);
    const has=(entity,name)=>!!entity?.fields.some(f=>f.name===name);
    if(has(oldEntity,r.to)&&!has(oldEntity,r.from)&&has(newEntity,r.to)&&!has(newEntity,r.from))continue;
    if(!has(oldEntity,r.from)||has(oldEntity,r.to)||!has(newEntity,r.to)||has(newEntity,r.from)){
      blockers.push("Rename does not match the contracts: "+String(r?.entity)+"."+String(r?.from)+" to "+String(r?.to));
      continue;
    }
    activeRenames.push(r);
  }
  // I10: a new required field whose stored rows get one declared value. A
  // backfill whose field the old contract already has, required, was applied
  // earlier; any later change to that field is planned on its own below.
  const activeBackfills=[];
  for(const f of backfills){
    const oldEntity=before.get(f.entity),newEntity=after.get(f.entity);
    const oldField=oldEntity?.fields.find(x=>x.name===f.field),newField=newEntity?.fields.find(x=>x.name===f.field);
    if(oldField?.required&&newField?.required)continue;
    if(!oldEntity||oldField||!newField){
      blockers.push("Backfill does not match the contracts: "+String(f.entity)+"."+String(f.field));continue;
    }
    activeBackfills.push(f);
  }
  const usedRewrites=[];
  for(const previous of oldIr.entities){
    const next=after.get(previous.name);
    if(!next){blockers.push("Removed entity "+previous.name);continue;}
    if(previous.publicIdentity!==next.publicIdentity)
      blockers.push("Public identity changed on "+previous.name);
    // First-time notification installation only; remove/alter remains fail-closed.
    if(!same(previous.recipientIdentity??null,next.recipientIdentity??null)){
      if(!previous.recipientIdentity&&next.recipientIdentity===true)
        changes.push({kind:"addRecipientIdentity",entity:previous.name});
      else blockers.push("Recipient identity migration needs a dedicated additive evolution profile: "+previous.name);
    }
    if(!same(previous.overdueAlert??null,next.overdueAlert??null)){
      if(!previous.overdueAlert&&next.overdueAlert)
        changes.push({kind:"addOverdueRule",entity:previous.name});
      else blockers.push("Overdue policy migration needs a dedicated additive evolution profile: "+previous.name);
    }
    if(previous.view!==next.view)
      changes.push({kind:"view",entity:previous.name,from:previous.view??null,to:next.view??null});
    const oldFields=new Map(previous.fields.map(f=>[f.name,f]));
    const newFields=new Map(next.fields.map(f=>[f.name,f]));
    for(const field of previous.fields){
      const rename=activeRenames.find(r=>r.entity===previous.name&&r.from===field.name);
      if(rename){
        const where=previous.name+"."+field.name;
        if(!same({...field,name:rename.to},newFields.get(rename.to)))
          blockers.push("A renamed field must keep its type and constraints: "+where);
        else if(previous.publicIdentity===field.name||field.unique||field.reference)
          blockers.push("Renaming an identity, unique or reference field needs a fresh build: "+where);
        else if(ROW_MEANING_KEYS.some(key=>field[key]!==undefined)||
                fieldInUse(oldIr,previous.name,field.name)||fieldInUse(nextIr,previous.name,rename.to))
          blockers.push("Renaming a field that a rule or operation uses needs a fresh build: "+where);
        else changes.push({kind:"renameField",entity:previous.name,from:field.name,to:rename.to,
          clientImpact:"Clients must send and read "+previous.name+"."+rename.to+" instead of "+field.name+
            "; stored values are kept"});
        continue;
      }
      const value=newFields.get(field.name);
      if(!value)blockers.push("Removed field "+previous.name+"."+field.name);
      else if(!same(field,value)){
        // Existing data is verified by the new CHECK during a transactional upgrade.
        // Only tightening from "no pattern" to the portable year-month subset is allowed.
        const withoutPattern={...value};
        delete withoutPattern.pattern;
        if(field.pattern===undefined&&safeMonthPattern(value)&&same(field,withoutPattern))
          changes.push({kind:"addPattern",entity:previous.name,field:structuredClone(value)});
        else if(field.type==="string"&&Number.isInteger(field.maxLength)&&Number.isInteger(value.maxLength)&&
                same({...field,maxLength:0},{...value,maxLength:0})){
          // I4: a text field's maximum length. Longer is always safe for stored rows;
          // shorter is applied in one transaction that fails if any row is too long,
          // so rows are never truncated. Keys and references keep their length,
          // because other tables and clients copy them.
          if(field.unique||field.reference||previous.publicIdentity===field.name)
            blockers.push("Length change on an identity, unique or reference field needs a fresh build: "+
              previous.name+"."+field.name);
          else changes.push({kind:"changeMaxLength",entity:previous.name,field:field.name,
            from:field.maxLength,to:value.maxLength,narrows:value.maxLength<field.maxLength});
        }
        else if(field.type==="int32"&&value.type==="int32"&&
                same({...field,min:0,max:0},{...value,min:0,max:0})){
          // I5: an integer field's bounds. A wider range leaves stored rows as they
          // are; a narrower one is checked against every stored row, and the step
          // fails, changing nothing, while any row is out of range.
          if(field.unique||field.reference||previous.publicIdentity===field.name)
            blockers.push("Range change on an identity, unique or reference field needs a fresh build: "+
              previous.name+"."+field.name);
          else changes.push({kind:"changeIntRange",entity:previous.name,field:field.name,
            from:{min:field.min??null,max:field.max??null},to:{min:value.min??null,max:value.max??null},
            narrows:(value.min??-Infinity)>(field.min??-Infinity)||(value.max??Infinity)<(field.max??Infinity)});
        }
        else if(field.type==="decimal"&&value.type==="decimal"&&field.decimal&&value.decimal&&
                field.decimal.precision===value.decimal.precision&&field.decimal.scale===value.decimal.scale&&
                same({...field,decimal:0},{...value,decimal:0})){
          // I8: an exact decimal field's bounds, with the same precision and scale.
          // A wider range leaves stored rows as they are; a narrower one is checked
          // against every stored row and the step fails, changing nothing, while any
          // row is out of range. OpenAPI does not carry these bounds, so the plan
          // states what clients will see.
          const label=previous.name+"."+field.name,range=r=>(r.min??"any")+" to "+(r.max??"any");
          const from={min:field.decimal.min??null,max:field.decimal.max??null};
          const to={min:value.decimal.min??null,max:value.decimal.max??null};
          if(field.unique||field.reference||previous.publicIdentity===field.name)
            blockers.push("Range change on an identity, unique or reference field needs a fresh build: "+label);
          else if(ROW_MEANING_KEYS.some(k=>field[k]!==undefined||value[k]!==undefined))
            blockers.push("Range change on a decimal that a rule or operation uses needs a fresh build: "+label);
          else if((decimalInUse(oldIr,previous.name,field.name)||decimalInUse(nextIr,previous.name,field.name))&&
                  !(moneyAmountOnly(oldIr,previous.name,field.name)&&moneyAmountOnly(nextIr,previous.name,field.name)&&
                    from.min===to.min&&from.max!==null&&to.max!==null))
            blockers.push("Range change on a decimal that a rule or operation uses needs a fresh build; only the maximum of a money rule's amount may change: "+label);
          else{
            const moneyAmount=decimalInUse(oldIr,previous.name,field.name)||decimalInUse(nextIr,previous.name,field.name);
            const narrows=to.min!==null&&(from.min===null||compareDecimal(to.min,from.min)>0)||
              to.max!==null&&(from.max===null||compareDecimal(to.max,from.max)<0);
            changes.push({kind:"changeDecimalRange",entity:previous.name,field:field.name,from,to,narrows,
              ...(moneyAmount?{moneyAmount:true}:{}),clientImpact:(narrows?"Requests with "+label+" outside "+range(to)+" are refused":
                label+" now accepts "+range(to))+"; OpenAPI does not show these bounds"+
                (moneyAmount?"; the money rules that move this amount keep their minimum and are regenerated with the new maximum":"")});
          }
        }
        else if(field.required===!value.required&&field.nullable===!value.nullable&&
                field.required===!field.nullable&&
                same({...field,required:false,nullable:false},{...value,required:false,nullable:false})){
          // I7: an optional field becomes required, or the reverse. Making it required
          // is checked against every stored row in one transaction and fails, changing
          // nothing, while any row has no value; no value is ever filled in for a row.
          // Making it optional leaves stored rows as they are. Either way clients see
          // a different contract, which the plan states.
          if(field.unique||field.reference||previous.publicIdentity===field.name)
            blockers.push("Required change on an identity, unique or reference field needs a fresh build: "+
              previous.name+"."+field.name);
          else changes.push({kind:"changeRequired",entity:previous.name,field:field.name,required:value.required,
            clientImpact:value.required?"Requests without "+previous.name+"."+field.name+" are refused":
              "Responses may carry no value for "+previous.name+"."+field.name});
        }
        else if(field.type==="string"&&value.type==="string"&&Array.isArray(field.choices)&&Array.isArray(value.choices)&&
                same({...field,choices:0},{...value,choices:0})){
          // I12: the values of a choice field. A new value leaves stored rows as they
          // are. A removed value is checked against every stored row in one
          // transaction: rows that hold it fail the step, unless the contract
          // declares, with @protocolia-evolution rewrite, the remaining value they
          // get. Only the declared rows change, and the rehearsal proves it.
          const label=previous.name+"."+field.name;
          const from=field.choices.map(c=>c.value),to=value.choices.map(c=>c.value);
          const removed=from.filter(v=>!to.includes(v)),added=to.filter(v=>!from.includes(v));
          const declared=rewrites.filter(r=>r.entity===previous.name&&r.field===field.name);
          if(field.unique||field.reference||previous.publicIdentity===field.name)
            blockers.push("Choice change on an identity, unique or reference field needs a fresh build: "+label);
          else if(ROW_MEANING_KEYS.some(k=>field[k]!==undefined||value[k]!==undefined)||
                  fieldInUse(oldIr,previous.name,field.name)||fieldInUse(nextIr,previous.name,field.name))
            blockers.push("Choice change on a field that a rule or operation uses needs a fresh build: "+label);
          else if(!removed.length&&!added.length)
            blockers.push("A choice label change needs a fresh build: "+label);
          else if(declared.some(r=>!removed.includes(r.from)||!to.includes(r.to)))
            blockers.push("A rewrite must map a removed choice to a remaining one: "+label);
          else{
            usedRewrites.push(...declared);
            const rewritten=declared.map(r=>({from:r.from,to:r.to}));
            changes.push({kind:"changeChoices",entity:previous.name,field:field.name,from,to,
              rewrites:rewritten,narrows:removed.length>0,
              clientImpact:[
                ...(added.length?[label+" now accepts "+added.map(v=>JSON.stringify(v)).join(", ")]:[]),
                ...(removed.length?["Requests with "+label+" "+removed.map(v=>JSON.stringify(v)).join(", ")+" are refused"]:[]),
                ...rewritten.map(r=>"stored rows with "+JSON.stringify(r.from)+" get "+JSON.stringify(r.to)),
                ...(removed.some(v=>!rewritten.some(r=>r.from===v))?["the step fails if any stored row holds a removed value without a rewrite"]:[])
              ].join("; ")});
          }
        }
        else if(!!field.reference!==!!value.reference&&same(withoutReference(field),withoutReference(value))){
          // I14: a text field gains or loses its reference to another entity. Adding
          // one adds the foreign key, which PostgreSQL checks against every stored
          // row, so the step fails, changing nothing, while a row names no target.
          // Removing one drops the foreign key and keeps every stored value.
          const label=previous.name+"."+field.name,reference=value.reference??field.reference;
          if(previous.publicIdentity===field.name||field.unique||field.choices||field.type!=="string")
            blockers.push("Reference change on an identity, unique, choice or non-text field needs a fresh build: "+label);
          else if(ROW_MEANING_KEYS.some(key=>field[key]!==undefined)||
                  fieldInUse(oldIr,previous.name,field.name)||fieldInUse(nextIr,previous.name,field.name))
            blockers.push("Reference change on a field that a rule or operation uses needs a fresh build: "+label);
          else if(reference.onDelete!=="restrict"||reference.target===previous.name||
                  ![oldIr,nextIr].every(ir=>ir.entities.some(e=>e.name===reference.target)))
            blockers.push("A reference may only be added or removed toward another entity that both contracts have, restricting deletion: "+label);
          else if(value.reference)
            changes.push({kind:"addReference",entity:previous.name,field:field.name,target:reference.target,
              clientImpact:"Requests whose "+label+" names no stored "+reference.target+" are refused, and a "+
                reference.target+" that a row names can no longer be deleted; the step fails if any stored row names no "+reference.target});
          else
            changes.push({kind:"dropReference",entity:previous.name,field:field.name,target:reference.target,
              clientImpact:label+" is no longer checked against "+reference.target+", and a "+reference.target+
                " that rows name can be deleted; stored values are kept"});
        }
        else if(COMPUTED_KEYS.some(key=>field[key]!==undefined)&&COMPUTED_KEYS.some(key=>value[key]!==undefined)&&
                same(withoutComputed(field),withoutComputed(value))){
          // I16: the rule of an existing computed field. The value is derived, not
          // stored information: the database drops the generated column and adds it
          // again with the new rule, computing it for every stored row from fields
          // the row already has. Every other stored value stays as it was, and the
          // rehearsal proves the new values equal the new rule over the old rows.
          const label=previous.name+"."+field.name;
          const operands=computedOperands(value)??[];
          const otherMeaning=ROW_MEANING_KEYS.filter(key=>(field[key]!==undefined||value[key]!==undefined)&&!COMPUTED_KEYS.includes(key));
          if(COMPUTED_KEYS.filter(key=>value[key]!==undefined).length!==1||otherMeaning.length||
             !value.required||value.nullable||value.unique||value.reference||previous.publicIdentity===field.name)
            blockers.push("A computed rule change must keep one required, non-unique computed value: "+label);
          else if(fieldInUse(oldIr,previous.name,field.name)||fieldInUse(nextIr,previous.name,field.name))
            blockers.push("A computed field that a rule, operation or other field uses keeps its rule: "+label);
          else if(!operands.length||operands.includes(field.name)||operands.some(name=>{
            const source=oldFields.get(name);
            return !source||!same(source,newFields.get(name))||activeRenames.some(r=>r.entity===previous.name&&(r.to===name||r.from===name))||
              ROW_MEANING_KEYS.some(key=>source[key]!==undefined);
          }))
            blockers.push("A computed rule may only read stored fields that both contracts have unchanged: "+label);
          else changes.push({kind:"changeComputedRule",entity:previous.name,field:structuredClone(value),operands:[...operands],
            clientImpact:"Responses carry "+label+" computed by the new rule from "+operands.join(", ")+
              "; the database recomputes it for every stored row, and requests do not send it"});
        }
        else blockers.push("Incompatible field/constraint change "+previous.name+"."+field.name);
      }
    }
    for(const field of next.fields){
      if(oldFields.has(field.name))continue;
      if(activeRenames.some(r=>r.entity===previous.name&&r.to===field.name))continue;
      const computedKeys=COMPUTED_KEYS.filter(key=>field[key]!==undefined);
      if(computedKeys.length){
        // I13: a new computed field. PostgreSQL computes it for every stored row from
        // fields the row already has, so no value is invented and no stored value
        // changes. The fields it reads must exist, unchanged, in the old contract.
        const label=previous.name+"."+field.name;
        const operands=computedOperands(field)??[];
        const otherMeaning=ROW_MEANING_KEYS.filter(key=>field[key]!==undefined&&!COMPUTED_KEYS.includes(key));
        if(computedKeys.length!==1||otherMeaning.length||!field.required||field.nullable||field.unique||field.reference)
          blockers.push("A new computed field must be one required, non-unique computed value: "+label);
        else if(!operands.length||operands.some(name=>{
          const source=oldFields.get(name);
          return !source||!same(source,newFields.get(name))||activeRenames.some(r=>r.entity===previous.name&&r.to===name)||
            ROW_MEANING_KEYS.some(key=>source[key]!==undefined);
        }))
          blockers.push("A new computed field may only read stored fields that the old contract already has: "+label);
        else changes.push({kind:"addComputedField",entity:previous.name,field:structuredClone(field),operands:[...operands],
          clientImpact:"Responses carry "+label+", which the database computes for every stored row from "+
            operands.join(", ")+"; requests do not send it"});
        continue;
      }
      const backfill=activeBackfills.find(f=>f.entity===previous.name&&f.field===field.name);
      if(backfill){
        const problem=backfillProblem(field,backfill,{entity:previous.name,oldIr});
        if(problem)blockers.push(problem+": "+previous.name+"."+field.name);
        else changes.push({kind:"addRequiredField",entity:previous.name,field:structuredClone(field),
          value:backfill.text??backfill.number,
          clientImpact:"Requests without "+previous.name+"."+field.name+" are refused; every stored row gets "+
            (backfill.text!==undefined?JSON.stringify(backfill.text):backfill.number)});
        continue;
      }
      if(field.initial!==undefined){
        if(field.type!=="string"||!field.required||field.nullable||field.unique||
           field.reference||!/^([a-z][a-z0-9_-]{0,63})$/.test(field.initial)||
           (field.minLength??1)>field.initial.length||
           (field.maxLength??255)<field.initial.length)
          blockers.push("Invalid required initial-state addition: "+previous.name+"."+field.name);
        else changes.push({kind:"addInitialState",entity:previous.name,field:structuredClone(field)});
      }else if(field.required||!field.nullable||field.unique)
        blockers.push("New field must be optional, nullable and nonunique: "+
          previous.name+"."+field.name);
      else if(ROW_MEANING_KEYS.some(key=>field[key]!==undefined))
        // Owners, reviewers, defaults and computed values would give existing rows a
        // meaning or a value nobody entered. They need a fresh build.
        blockers.push("New field would change existing rows' meaning or values: "+describe(field));
      else if(!["string","int32","utcDateTime","decimal"].includes(field.type))
        blockers.push("Unsupported new type "+describe(field));
      else if(field.reference&&!nextIr.entities.some(e=>e.name===field.reference.target))
        blockers.push("New reference to an unknown entity: "+previous.name+"."+field.name);
      else{
        safeName(field.name);
        changes.push({kind:"addField",entity:previous.name,field:structuredClone(field),
          ...(legacyField(field)?{}:{derived:true})});
      }
    }
  }
  // I12: a rewrite that this step does not use was applied by an earlier one: the
  // field is unchanged, no longer offers the old value and still offers the new one.
  for(const r of rewrites){
    if(usedRewrites.includes(r))continue;
    const oldField=before.get(r.entity)?.fields.find(f=>f.name===r.field);
    const newField=after.get(r.entity)?.fields.find(f=>f.name===r.field);
    const offers=(field,v)=>!!field?.choices?.some(c=>c.value===v);
    if(oldField&&newField&&same(oldField,newField)&&!offers(newField,r.from)&&offers(newField,r.to))continue;
    blockers.push("Rewrite does not match the contracts: "+String(r.entity)+"."+String(r.field)+" "+
      JSON.stringify(r.from)+" to "+JSON.stringify(r.to));
  }
  // I1: a new entity gets a new, empty table. Its DDL is taken from the generator
  // itself (derivedSchemaSql), so the evolved schema matches a fresh build.
  const oldTables=new Set(oldIr.entities.map(e=>snake(e.name)));
  const addedEntities=new Set();
  for(const next of nextIr.entities){
    if(before.has(next.name))continue;
    let table;
    try{table=snake(next.name);}catch(error){blockers.push(String(error));continue;}
    if(table.startsWith("protocolia_")||oldTables.has(table))
      blockers.push("New entity table collides with an existing or reserved table: "+next.name);
    else{addedEntities.add(next.name);changes.push({kind:"addEntity",entity:next.name,table});}
  }
  const previousOperations=new Map(oldIr.operations.map(op=>[op.name,op]));
  const futureOperations=new Map(nextIr.operations.map(op=>[op.name,op]));
  if(previousOperations.size!==oldIr.operations.length||futureOperations.size!==nextIr.operations.length)
    blockers.push("Duplicate operation name");
  const oldText=JSON.stringify(oldIr);
  for(const oldOp of oldIr.operations){
    const nextOp=futureOperations.get(oldOp.name);
    if(same(oldOp,nextOp))continue;
    // An operation may move to a capability that the old contract never named:
    // no deployed account or scoped principal can hold it yet, so nobody gains
    // access by name. Whether built-in roles gain access is checked against the
    // generated authorization lists (authorizationChange).
    if(nextOp&&same({...oldOp,capability:nextOp.capability},nextOp)){
      const to=nextOp.capability;
      if(!to||to==="public"||oldOp.capability==="public")
        blockers.push("Opening or closing a public operation is refused: "+oldOp.name);
      else if(!/^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$/.test(to)||oldText.includes(JSON.stringify(to)))
        blockers.push("An operation may only move to a capability the old contract never named: "+oldOp.name);
      else changes.push({kind:"changeCapability",operation:oldOp.name,from:oldOp.capability,to});
      continue;
    }
    blockers.push("Operation/routing/capability changed: "+oldOp.name);
  }
  const additions=nextIr.operations.filter(op=>!previousOperations.has(op.name));
  const notificationChanges=changes.filter(c=>["addRecipientIdentity","addOverdueRule"].includes(c.kind));
  const installingNotifications=notificationChanges.length>0;
  let verifiedRecipients=[];
  if(installingNotifications){
    if(oldIr.entities.some(e=>e.overdueAlert||e.recipientIdentity)||
       notificationChanges.length!==2||
       notificationChanges.filter(c=>c.kind==="addRecipientIdentity").length!==1||
       notificationChanges.filter(c=>c.kind==="addOverdueRule").length!==1)
      blockers.push("A14.3 requires an initially notification-free schema and one new recipient/rule pair");
    try{
      const rules=compileOverduePolicies(nextIr);
      verifiedRecipients=compileRecipientInboxes(nextIr);
      if(rules.length!==1||verifiedRecipients.length!==1||
         !verifiedRecipients[0].rules.includes(rules[0].key)||
         !notificationChanges.some(c=>c.kind==="addRecipientIdentity"&&c.entity===verifiedRecipients[0].entity)||
         !notificationChanges.some(c=>c.kind==="addOverdueRule"&&c.entity===rules[0].entity))
        blockers.push("A14.3 recipient and overdue rule must match exactly");
    }catch(error){blockers.push("Invalid A14.3 recipient/rule metadata: "+String(error));}
  }
  const initialStates=changes.filter(c=>c.kind==="addInitialState");
  for(const op of additions.filter(op=>addedEntities.has(op.entity)))
    changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op),newEntity:true});
  for(const op of additions.filter(op=>!addedEntities.has(op.entity))){
    const field=initialStates.find(c=>c.entity===op.entity&&c.field.name===op.behavior.field);
    const b=op.behavior,release=b.release;
    const source=oldIr.operations.find(x=>x.entity===op.entity&&x.behavior.kind==="create");
    const linked=source?.behavior.reserve;
    const parent=linked?oldIr.entities.find(e=>e.name===linked.stockEntity):undefined;
    const parentWrite=oldIr.operations.find(x=>x.entity===parent?.name&&x.behavior.kind==="create");
    if(["inboxPage","ackNotification"].includes(b.kind)){
      if(!installingNotifications||
         !verifiedRecipients.some(r=>r.entity===op.entity&&
           op.capability===(b.kind==="inboxPage"?r.readCapability:r.ackCapability))||
         oldIr.operations.some(x=>x.method===op.method&&x.path===op.path))
        blockers.push("Unsafe new inbox operation: "+op.name);
      else changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op)});
      continue;
    }
    if(b.kind==="auditPage"){
      const existing=oldIr.operations.filter(x=>x.entity===op.entity);
      const baseEntity=oldIr.entities.find(e=>e.name===op.entity);
      const readers=existing.filter(x=>["get","listPage"].includes(x.behavior.kind));
      const writers=existing.filter(x=>["create","transition","patchFields","atomicIncrement","delete"].includes(x.behavior.kind));
      const identity=baseEntity?.publicIdentity;
      const tokens=[...op.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const previouslyAudited=existing.some(x=>["create","transition"].includes(x.behavior.kind)&&
        Array.isArray(x.behavior.audit)&&x.behavior.audit.length>0);
      const distinct=[...new Set([...readers,...writers].map(x=>x.capability))];
      const oldRoute=oldIr.operations.some(x=>x.method===op.method&&x.path===op.path);
      if(!baseEntity||!previouslyAudited||existing.some(x=>x.behavior.kind==="auditPage")||
         op.method!=="GET"||tokens.length!==1||tokens[0]!==identity||
         !op.path.startsWith("/api/")||!op.path.endsWith("/audit")||oldRoute||
         !op.statuses.includes(200)||!op.statuses.includes(400)||!op.statuses.includes(404)||
         !op.statuses.includes(401)||!op.statuses.includes(403)||
         !op.capability||op.capability==="public"||distinct.includes(op.capability)||
         Object.keys(b).length!==1){
        blockers.push("Unsafe audit reader addition (separate authority, unchanged audited source, GET identity and 200/400/401/403/404 required): "+op.name);
      }else changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op)});
      continue;
    }
    if(b.kind==="queryPage"){
      const entity=oldIr.entities.find(e=>e.name===op.entity);
      const oldRead=oldIr.operations.find(o=>o.entity===op.entity&&o.behavior.kind==="listPage");
      const reused=oldIr.operations.some(o=>o.entity===op.entity&&o.behavior.kind==="queryPage");
      const routeBusy=oldIr.operations.some(o=>o.method===op.method&&o.path===op.path);
      if(!entity||!oldRead||reused||routeBusy||op.capability!==oldRead.capability||
         op.capability==="public"||!op.path.startsWith("/api/")){
        blockers.push("Unsafe additive queryPage or privilege change: "+op.name);
      }else{
        try {
          const query=buildQueryPlan(nextIr,op);
          changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op),
            indexes:query.ddl});
        }catch(error){
          blockers.push("Invalid new typed query "+op.name+": "+String(error));
        }
      }
      continue;
    }
    if(b.kind==="patchFields"){
      const entity=nextIr.entities.find(e=>e.name===op.entity);
      const target=entity?.fields.find(f=>f.name===b.field);
      const keys=[...op.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const existing=oldIr.operations.filter(x=>x.entity===op.entity);
      if(!source||!target||target.type!=="string"||!target.nullable||
         target.name===entity.publicIdentity||target.unique||target.reference||
         target.initial!==undefined||target.ownerManaged||target.choices||
         target.requiredWhen||target.forbidWhen||target.computedSum||
         target.computedProduct||target.computedRoundedProduct||target.computedDiscountedTotal||
         b.input!==target.name||!same(b.audit,[target.name])||
         Object.keys(b).some(k=>!["kind","field","input","audit"].includes(k))||
         op.method!=="PATCH"||keys.length!==1||keys[0]!==entity.publicIdentity||
         !op.path.startsWith("/api/")||op.capability!==source.capability||op.capability==="public"||
         ![200,400,401,403,404,409].every(code=>op.statuses.includes(code))||
         existing.some(x=>x.method===op.method&&x.path===op.path||
           x.behavior.kind==="patchFields"&&x.behavior.field===target.name)){
        blockers.push("Unsafe additive audited nullable text edit: "+op.name);
      }else changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op)});
      continue;
    }
    if(b.kind==="reassignReference"){
      const entity=oldIr.entities.find(e=>e.name===op.entity);
      const relation=entity?.fields.find(f=>f.name===b.field);
      const existing=oldIr.operations.filter(x=>x.entity===op.entity);
      const oldCapabilities=new Set(existing.map(x=>x.capability));
      const routeInUse=oldIr.operations.some(x=>x.method===op.method&&x.path===op.path);
      const pathKeys=[...op.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      if(!entity||!relation?.reference||relation.type!=="string"||!relation.required||
         relation.nullable||relation.initial!==undefined||b.field===entity.publicIdentity||
         b.input!==relation.name||!Array.isArray(b.audit)||b.audit.length!==1||
         b.audit[0]!==relation.name||b.reserve||b.release||b.from||b.to||
         op.method!=="PATCH"||pathKeys.length!==1||pathKeys[0]!==entity.publicIdentity||
         !op.path.startsWith("/api/")||routeInUse||
         ![200,400,404,409].every(code=>op.statuses.includes(code))||
         !op.capability||op.capability==="public"||oldCapabilities.has(op.capability)||
         existing.some(x=>x.behavior.kind==="reassignReference")){
        blockers.push("Unsafe guarded FK reassignment addition: "+op.name);
      }else changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op)});
      continue;
    }
    if(!field||b.kind!=="transition"||!release||!linked||!parentWrite||
       b.from!==field.field.initial||b.to===b.from||
       op.method!=="POST"||!op.statuses.includes(200)||!op.statuses.includes(409)||
       op.capability!==source.capability||
       !Object.entries(linked).every(([k,v])=>release[k]===v)||
       !/^[a-z][a-z0-9_-]{0,63}$/.test(b.to)||
       (field.field.minLength??1)>b.to.length||
       (field.field.maxLength??255)<b.to.length)
      blockers.push("Unsupported new operation (requires exactly one matching stock cancellation): "+op.name);
    else changes.push({kind:"addOperation",entity:op.entity,operation:structuredClone(op)});
  }
  if(installingNotifications){
    const newInboxOps=additions.filter(o=>["inboxPage","ackNotification"].includes(o.behavior.kind));
    if(newInboxOps.length!==2||
       changes.some(c=>!["addRecipientIdentity","addOverdueRule","addOperation"].includes(c.kind))||
       changes.some(c=>c.kind==="addOperation"&&!["inboxPage","ackNotification"].includes(c.operation.behavior.kind)))
      blockers.push("A14.3 one-shot inbox migration cannot mix other contract changes");
  }
  for(const state of initialStates){
    const itsOperations=changes.filter(c=>c.kind==="addOperation" &&
      c.entity===state.entity&&c.operation.behavior.field===state.field.name);
    if(itsOperations.length!==1)blockers.push("Required initial-state addition must have one safe cancellation transition: "+
      state.entity+"."+state.field.name);
  }
  // I1/I2: entities and fields whose SQL comes from the generator form one kind of
  // step. Behaviour changes with hand-reviewed SQL (states, patterns, new operations
  // on existing entities, notifications) keep their own steps.
  if(changes.some(c=>c.kind==="changeCapability")&&!changes.every(c=>c.kind==="changeCapability"))
    blockers.push("A capability change must be its own evolution step");
  if(changes.some(c=>c.kind==="changeMaxLength")&&!changes.every(c=>c.kind==="changeMaxLength"))
    blockers.push("A text length change must be its own evolution step");
  if(changes.some(c=>c.kind==="changeIntRange")&&!changes.every(c=>c.kind==="changeIntRange"))
    blockers.push("An integer range change must be its own evolution step");
  if(changes.some(c=>c.kind==="changeDecimalRange")&&!changes.every(c=>c.kind==="changeDecimalRange"))
    blockers.push("A decimal range change must be its own evolution step");
  if(changes.some(c=>c.kind==="changeRequired")&&!changes.every(c=>c.kind==="changeRequired"))
    blockers.push("A required/optional change must be its own evolution step");
  if(changes.some(c=>c.kind==="renameField")&&!changes.every(c=>c.kind==="renameField"))
    blockers.push("A field rename must be its own evolution step");
  if(changes.some(c=>c.kind==="addRequiredField")&&!changes.every(c=>c.kind==="addRequiredField"))
    blockers.push("A required field with a backfill must be its own evolution step");
  if(changes.some(c=>c.kind==="changeChoices")&&!changes.every(c=>c.kind==="changeChoices"))
    blockers.push("A choice change must be its own evolution step");
  if(changes.some(c=>c.kind==="addComputedField")&&!changes.every(c=>c.kind==="addComputedField"))
    blockers.push("A new computed field must be its own evolution step");
  if(changes.some(c=>c.kind==="changeComputedRule")&&!changes.every(c=>c.kind==="changeComputedRule"))
    blockers.push("A computed rule change must be its own evolution step");
  const referenceKind=c=>c.kind==="addReference"||c.kind==="dropReference";
  if(changes.some(referenceKind)&&!changes.every(referenceKind))
    blockers.push("A reference change must be its own evolution step");
  if(!changes.every(structuralChange)&&!["changeCapability","changeMaxLength","changeIntRange","changeDecimalRange","changeRequired","renameField","addRequiredField","changeChoices","addComputedField","changeComputedRule"]
     .some(kind=>changes.every(c=>c.kind===kind))&&!changes.every(referenceKind)){
    if(addedEntities.size)
      blockers.push("Adding an entity must be its own evolution step; apply other contract changes separately");
    for(const c of changes.filter(c=>c.kind==="addField"&&c.derived))
      blockers.push("This new field must be added in its own evolution step: "+c.entity+"."+c.field.name);
  }
  return {compatible:blockers.length===0,changes,blockers};
}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==="object")
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
/**
 * The canonical IR only includes the operation's request model name, not all
 * request-field validators. Disallow invisible HTTP API drift when evolving.
 */
export function validateOpenApiEvolution(oldApi,newApi,oldIr,nextIr,plan){
  const issues=[];
  if(!oldApi||!newApi||oldApi.openapi!==newApi.openapi){
    return ["OpenAPI version changed or snapshot is missing"];
  }
  if(plan.atomicMetadata){
    try{
      const before=atomicCommandComposition(oldIr,oldApi),after=atomicCommandComposition(nextIr,newApi);
      if(!before||!after||!same(canonical(before),canonical(after)))issues.push('Atomic generated SQL or authority composition changed');
    }catch(e){issues.push('Invalid atomic OpenAPI composition: '+String(e));}
  }
  const next=structuredClone(newApi);
  const beforeSchemas=oldApi.components?.schemas??{};
  const nextSchemas=next.components?.schemas??{};
  const reachableSchemas=new Set();
  function gatherRefs(value,seen=new Set()){
    if(!value||typeof value!=="object"||seen.has(value))return;
    seen.add(value);
    if(typeof value.$ref==="string"&&value.$ref.startsWith("#/components/schemas/")){
      const name=value.$ref.slice("#/components/schemas/".length).replace(/~1/g,"/").replace(/~0/g,"~");
      if(!Object.hasOwn(beforeSchemas,name)&&Object.hasOwn(nextSchemas,name)&&
         !reachableSchemas.has(name)){
        reachableSchemas.add(name);
        gatherRefs(nextSchemas[name],seen);
      }
    }
    for(const item of Object.values(value))gatherRefs(item,seen);
  }
  for(const change of plan.changes.filter(c=>c.kind==="addOperation")){
    const op=change.operation;
    if(oldApi.paths?.[op.path]?.[op.method.toLowerCase()]){
      issues.push("New operation overrides an existing route: "+op.name);continue;
    }
    const endpoint=next.paths?.[op.path]?.[op.method.toLowerCase()];
    if(!endpoint){
      issues.push("New operation missing from OpenAPI: "+op.name);continue;
    }
    if(op.behavior.kind==="patchFields"){
      const entity=nextIr.entities.find(e=>e.name===op.entity);
      const field=entity.fields.find(f=>f.name===op.behavior.field);
      const expected={anyOf:[{type:"string"},{type:"null"}],
        ...(field.minLength!==undefined?{minLength:field.minLength}:{}),
        ...(field.maxLength!==undefined?{maxLength:field.maxLength}:{}),
        ...(field.pattern!==undefined?{pattern:field.pattern}:{})};
      const dto=nextSchemas[op.request];
      const body=endpoint.requestBody;
      if(endpoint.operationId!==op.name||
         !same(canonical(endpoint.parameters),canonical([{name:entity.publicIdentity,in:"path",required:true,schema:{type:"string"}}]))||
         !body?.required||body.content?.["application/json"]?.schema?.$ref!=="#/components/schemas/"+op.request||
         dto?.type!=="object"||!same([...(dto.required??[])].sort(),["expected",field.name].sort())||
         !same(Object.keys(dto.properties??{}).sort(),["expected",field.name].sort())||
         !same(canonical(dto.properties?.expected),canonical(expected))||
         !same(canonical(dto.properties?.[field.name]),canonical(expected))||
         endpoint.responses?.["200"]?.content?.["application/json"]?.schema?.$ref!=="#/components/schemas/"+entity.name)
        issues.push("Unsafe audited nullable edit OpenAPI: "+op.name);
      gatherRefs(endpoint);
    }
    if(["inboxPage","ackNotification"].includes(op.behavior.kind)){
      try{assertInboxOpenApi(newApi,op);}catch(error){
        issues.push("Unsafe inbox OpenAPI parameters: "+String(error));
      }
    }
    if(change.newEntity||["auditPage","reassignReference","queryPage","inboxPage","ackNotification"].includes(op.behavior.kind))gatherRefs(endpoint);
    delete next.paths[op.path][op.method.toLowerCase()];
    if(Object.keys(next.paths[op.path]).length===0)delete next.paths[op.path];
  }
  for(const change of plan.changes.filter(c=>c.kind==="addInitialState")){
    const entity=change.entity,field=change.field.name;
    const operation=oldIr.operations.find(op=>op.entity===entity&&op.behavior.kind==="create");
    const request=operation?.request;
    const nextEntity=nextSchemas[entity],nextRequest=nextSchemas[request];
    const previousEntity=beforeSchemas[entity],previousRequest=beforeSchemas[request];
    if(!request||!nextEntity?.properties?.[field]||!nextRequest?.properties?.[field]||
       previousEntity?.properties?.[field]||previousRequest?.properties?.[field]||
       nextRequest.required?.includes(field)||
       !nextEntity.required?.includes(field)){
      issues.push("Unsafe initial-state property in entity or legacy request schema: "+entity+"."+field);
      continue;
    }
    // The entity must expose this required field, while the existing CREATE DTO
    // stays backward compatible by accepting omission and filling it server-side.
    const nextValue=nextEntity.properties[field],requestValue=nextRequest.properties[field];
    if(!same(canonical(nextValue),canonical(requestValue))){
      issues.push("Initial-state request/entity validators diverged: "+entity+"."+field);
      continue;
    }
    delete nextEntity.properties[field];
    nextEntity.required=nextEntity.required.filter(x=>x!==field);
    delete nextRequest.properties[field];
  }
  for(const change of plan.changes.filter(c=>c.kind==="addField")){
    const entity=change.entity,field=change.field.name;
    if(change.atomicMetadata){
      const model=nextSchemas[entity],value=model?.properties?.[field];
      if(!value||beforeSchemas[entity]?.properties?.[field]||model.required?.includes(field)){
        issues.push("Invalid optional atomic scope metadata OpenAPI: "+entity+"."+field);continue;
      }
      delete model.properties[field];
      continue;
    }
    const op=nextIr.operations.find(x=>x.entity===entity&&x.behavior.kind==="create");
    const request=op?.request;
    if(!request||!nextSchemas[entity]?.properties||!nextSchemas[request]?.properties){
      issues.push("Unresolved OpenAPI entity/request schemas for "+entity+"."+field);
      continue;
    }
    const entityValue=nextSchemas[entity].properties[field];
    const requestValue=nextSchemas[request].properties[field];
    if(!entityValue||!requestValue||beforeSchemas[entity]?.properties?.[field]||
       beforeSchemas[request]?.properties?.[field]||
       !same(canonical(entityValue),canonical(requestValue))){
      issues.push("Added field does not match entity and create-request OpenAPI: "+entity+"."+field);
      continue;
    }
    // A new choice list may bring its own named schema with it.
    if(change.derived)gatherRefs(entityValue);
    delete nextSchemas[entity].properties[field];
    delete nextSchemas[request].properties[field];
  }
  for(const change of plan.changes.filter(c=>c.kind==="addPattern")){
    const entity=change.entity,field=change.field.name;
    const create=nextIr.operations.find(o=>o.entity===entity&&o.behavior.kind==="create");
    const request=create?.request;
    if(!request){issues.push("Pattern evolution needs a declared creation request: "+entity);continue;}
    function stripPattern(previous,nextValue,label){
      if(!previous||!nextValue||previous.pattern!==undefined||
         nextValue.pattern!==YEAR_MONTH_PATTERN){
        issues.push("Unexpected pattern evolution schema: "+label);return;
      }
      const without={...nextValue};delete without.pattern;
      if(!same(canonical(previous),canonical(without))){
        issues.push("Additional OpenAPI drift during pattern tightening: "+label);return;
      }
      delete nextValue.pattern;
    }
    for(const modelName of [entity,request])
      stripPattern(beforeSchemas[modelName]?.properties?.[field],
        nextSchemas[modelName]?.properties?.[field],modelName+"."+field);
    for(const op of nextIr.operations.filter(o=>o.entity===entity&&
      o.behavior.kind==="queryPage")){
      for(const filter of op.behavior.filters.filter(f=>f.field===field&&!f.via)){
        const beforeParams=oldApi.paths?.[op.path]?.[op.method.toLowerCase()]?.parameters??[];
        const afterParams=next.paths?.[op.path]?.[op.method.toLowerCase()]?.parameters??[];
        const previous=beforeParams.find(p=>p.name===filter.parameter&&p.in==="query");
        const after=afterParams.find(p=>p.name===filter.parameter&&p.in==="query");
        if(after?.schema?.pattern!==undefined||previous?.schema?.pattern!==undefined)
          stripPattern(previous?.schema,after?.schema,op.name+"."+filter.parameter);
      }
    }
  }
  for(const change of plan.changes.filter(c=>c.kind==="changeMaxLength")){
    // The entity and the request models of its own operations carry the field.
    const models=new Set([change.entity,...nextIr.operations
      .filter(o=>o.entity===change.entity&&o.request).map(o=>o.request)]);
    let seen=0;
    for(const name of models){
      const previous=beforeSchemas[name]?.properties?.[change.field];
      const value=nextSchemas[name]?.properties?.[change.field];
      if(!previous&&!value)continue;
      if(previous?.maxLength!==change.from||value?.maxLength!==change.to||
         !same(canonical({...previous,maxLength:0}),canonical({...value,maxLength:0}))){
        issues.push("Unexpected text length schema: "+name+"."+change.field);continue;
      }
      value.maxLength=change.from;seen++;
    }
    if(!seen)issues.push("Text length change missing from OpenAPI: "+change.entity+"."+change.field);
  }
  for(const change of plan.changes.filter(c=>c.kind==="changeIntRange")){
    const models=new Set([change.entity,...nextIr.operations
      .filter(o=>o.entity===change.entity&&o.request).map(o=>o.request)]);
    const bounds=range=>({...(range.min===null?{}:{minimum:range.min}),...(range.max===null?{}:{maximum:range.max})});
    const without=value=>{const copy={...value};delete copy.minimum;delete copy.maximum;return canonical(copy);};
    let seen=0;
    for(const name of models){
      const previous=beforeSchemas[name]?.properties?.[change.field];
      const value=nextSchemas[name]?.properties?.[change.field];
      if(!previous&&!value)continue;
      const pick=v=>({...(v?.minimum===undefined?{}:{minimum:v.minimum}),...(v?.maximum===undefined?{}:{maximum:v.maximum})});
      if(!previous||!value||!same(pick(previous),bounds(change.from))||!same(pick(value),bounds(change.to))||
         !same(without(previous),without(value))){
        issues.push("Unexpected integer range schema: "+name+"."+change.field);continue;
      }
      delete value.minimum;delete value.maximum;Object.assign(value,pick(previous));seen++;
    }
    if(!seen)issues.push("Integer range change missing from OpenAPI: "+change.entity+"."+change.field);
  }
  for(const change of plan.changes.filter(c=>c.kind==="changeRequired")){
    // A required property is the optional one's non-null branch with the optional
    // one's other keywords; only that shape and the model's required list may change.
    const models=new Set([change.entity,...nextIr.operations
      .filter(o=>o.entity===change.entity&&o.request).map(o=>o.request)]);
    const asRequired=value=>{
      if(!Array.isArray(value?.anyOf))return value;
      const branches=value.anyOf.filter(b=>!same(b,{type:"null"}));
      if(branches.length!==1||value.anyOf.length!==2)return undefined;
      const rest={...value};delete rest.anyOf;
      return {...branches[0],...rest};
    };
    let seen=0;
    for(const name of models){
      const beforeModel=beforeSchemas[name],afterModel=nextSchemas[name];
      const previous=beforeModel?.properties?.[change.field],value=afterModel?.properties?.[change.field];
      if(!previous&&!value)continue;
      const listed=model=>(model?.required??[]).includes(change.field);
      const [optional,required]=change.required?[previous,value]:[value,previous];
      if(!previous||!value||!Array.isArray(optional?.anyOf)||Array.isArray(required?.anyOf)||
         !same(canonical(asRequired(optional)),canonical(required))||
         listed(beforeModel)===change.required||listed(afterModel)!==change.required||
         !same((beforeModel.required??[]).filter(f=>f!==change.field),(afterModel.required??[]).filter(f=>f!==change.field))){
        issues.push("Unexpected required-field schema: "+name+"."+change.field);continue;
      }
      afterModel.properties[change.field]=structuredClone(previous);
      const order=beforeModel.required??[];
      if(order.length)afterModel.required=[...order];else delete afterModel.required;
      seen++;
    }
    if(!seen)issues.push("Required change missing from OpenAPI: "+change.entity+"."+change.field);
    // A field that becomes required must be writable by every create operation.
    if(change.required)for(const create of nextIr.operations.filter(o=>o.entity===change.entity&&o.behavior?.kind==="create"))
      if(!create.request||!(next.components?.schemas?.[create.request]?.properties?.[change.field]))
        issues.push("A required field must be part of every create request: "+create.name);
  }
  for(const change of plan.changes.filter(c=>c.kind==="addRequiredField")){
    // A required property appears in the entity and in its request models, listed
    // as required in each; nothing else in those models may change.
    const field=change.field.name;
    const models=[change.entity,...new Set(nextIr.operations
      .filter(o=>o.entity===change.entity&&o.request).map(o=>o.request))];
    let value;
    for(const name of models){
      const beforeModel=beforeSchemas[name],afterModel=nextSchemas[name];
      const added=afterModel?.properties?.[field];
      if(!added)continue;
      if(beforeModel?.properties?.[field]||!(afterModel.required??[]).includes(field)||
         value!==undefined&&!same(canonical(value),canonical(added))){
        issues.push("Unexpected backfilled-field schema: "+name+"."+field);continue;
      }
      value??=added;
      delete afterModel.properties[field];
      const rest=afterModel.required.filter(f=>f!==field);
      if(rest.length||beforeModel?.required)afterModel.required=rest;else delete afterModel.required;
    }
    if(value===undefined||!nextSchemas[change.entity]||beforeSchemas[change.entity]?.properties?.[field])
      issues.push("Backfilled field missing from OpenAPI: "+change.entity+"."+field);
    else gatherRefs(value);
    for(const create of nextIr.operations.filter(o=>o.entity===change.entity&&o.behavior?.kind==="create"))
      if(!create.request||!(newApi.components?.schemas?.[create.request]?.properties?.[field]))
        issues.push("A required field must be part of every create request: "+create.name);
  }
  for(const change of plan.changes.filter(c=>c.kind==="renameField")){
    // I9: only the property's name changes, in the entity and the request models of
    // its own operations. Put the old name back and the rest must be equal.
    const models=new Set([change.entity,...nextIr.operations
      .filter(o=>o.entity===change.entity&&o.request).map(o=>o.request)]);
    let seen=0;
    for(const name of models){
      const beforeModel=beforeSchemas[name],afterModel=nextSchemas[name];
      const previous=beforeModel?.properties?.[change.from],value=afterModel?.properties?.[change.to];
      if(!previous&&!value)continue;
      const renamed=list=>(list??[]).map(f=>f===change.from?change.to:f);
      if(!previous||!value||!same(canonical(previous),canonical(value))||
         beforeModel.properties[change.to]!==undefined||afterModel.properties[change.from]!==undefined||
         !same(renamed(beforeModel.required),afterModel.required??[])){
        issues.push("Unexpected renamed-field schema: "+name+"."+change.from+" to "+change.to);continue;
      }
      delete afterModel.properties[change.to];
      afterModel.properties[change.from]=structuredClone(previous);
      if(beforeModel.required)afterModel.required=[...beforeModel.required];
      seen++;
    }
    if(!seen)issues.push("Field rename missing from OpenAPI: "+change.entity+"."+change.from);
  }
  for(const change of plan.changes.filter(c=>c.kind==="addComputedField")){
    // I13: the entity's response model gains the property as required; request
    // models do not carry it, because clients never send a computed value.
    const field=change.field.name,label=change.entity+"."+field;
    const beforeModel=beforeSchemas[change.entity],afterModel=nextSchemas[change.entity];
    const added=afterModel?.properties?.[field];
    if(!added||beforeModel?.properties?.[field]||!(afterModel.required??[]).includes(field)){
      issues.push("Computed field missing from the response model: "+label);continue;
    }
    for(const op of nextIr.operations.filter(o=>o.entity===change.entity&&o.request))
      if(nextSchemas[op.request]?.properties?.[field]!==undefined)
        issues.push("A computed field must not be part of a request: "+op.request+"."+field);
    delete afterModel.properties[field];
    const rest=afterModel.required.filter(f=>f!==field);
    if(rest.length||beforeModel?.required)afterModel.required=rest;else delete afterModel.required;
    gatherRefs(added);
  }
  for(const change of plan.changes.filter(c=>c.kind==="changeChoices")){
    // I12: the field's own enum schema changes its values and nothing else. It must
    // be named only by this field, in the entity and the request models of its own
    // operations, so no other field's values change with it.
    const models=new Set([change.entity,...nextIr.operations
      .filter(o=>o.entity===change.entity&&o.request).map(o=>o.request)]);
    const label=change.entity+"."+change.field;
    const refsOf=value=>{
      const found=new Set();
      const walk=v=>{
        if(!v||typeof v!=="object")return;
        if(typeof v.$ref==="string")found.add(v.$ref.slice("#/components/schemas/".length));
        for(const item of Object.values(v))walk(item);
      };
      walk(value);return found;
    };
    const named=new Set();
    for(const name of models){
      const previous=beforeSchemas[name]?.properties?.[change.field],value=nextSchemas[name]?.properties?.[change.field];
      if(!previous&&!value)continue;
      if(!previous||!value||!same(canonical(previous),canonical(value))){
        issues.push("Unexpected choice field schema: "+name+"."+change.field);continue;
      }
      for(const ref of refsOf(value))named.add(ref);
    }
    const [schema]=[...named];
    if(named.size!==1||!same(beforeSchemas[schema]?.enum,change.from)||!same(nextSchemas[schema]?.enum,change.to)||
       !same(canonical({...beforeSchemas[schema],enum:0}),canonical({...nextSchemas[schema],enum:0}))){
      issues.push("Choice change missing from OpenAPI or not limited to its own values: "+label);continue;
    }
    const users=[];
    const look=(value,where)=>{
      if(!value||typeof value!=="object")return;
      if(value.$ref==="#/components/schemas/"+schema)users.push(where);
      for(const [key,item] of Object.entries(value))look(item,where);
    };
    for(const [name,model] of Object.entries(nextSchemas))
      for(const [property,value] of Object.entries(model?.properties??{}))look(value,name+"."+property);
    look(next.paths,"paths");
    if(users.some(where=>![...models].some(name=>where===name+"."+change.field)))
      issues.push("Choice values are shared with another field: "+label);
    else nextSchemas[schema].enum=[...change.from];
  }
  for(const name of reachableSchemas)delete nextSchemas[name];
  if(!same(canonical(oldApi),canonical(next)))
    issues.push("Undeclared OpenAPI model/validation/routing change");
  return issues;
}

function fieldDdl(field){
  const col=snake(field.name);
  const type=field.type==="string"?"VARCHAR("+(field.maxLength??255)+")":
    field.type==="int32"?"INTEGER":"TIMESTAMP WITH TIME ZONE";
  const checks=[];
  if(field.minLength!==undefined)checks.push("CHECK (char_length("+col+") >= "+field.minLength+")");
  if(field.pattern!==undefined){
    if(!safeMonthPattern(field))throw Error("Unsupported new-field domain pattern");
    checks.push("CHECK ("+col+" ~ '"+YEAR_MONTH_PATTERN+"')");
  }
  if(field.maxLength!==undefined && field.type!=="string")
    throw Error("maxLength on non-string not supported");
  if(field.min!==undefined)checks.push("CHECK ("+col+">="+field.min+")");
  if(field.max!==undefined)checks.push("CHECK ("+col+"<="+field.max+")");
  return col+" "+type+(checks.length?" "+checks.join(" "):"");
}
export function additiveSql(plan,nextIr){
  if(!plan.compatible)throw Error("Refusing destructive migration: "+plan.blockers.join("; "));
  if(needsDerivedSql(plan)){
    if(!Array.isArray(plan.derivedSql)||!plan.derivedSql.length||
       !(plan.changes.every(structuralChange)||computedRuleOnly(plan)||referenceOnly(plan)||computedOnly(plan)||choicesOnly(plan)||backfillOnly(plan)||renameOnly(plan)||lengthOnly(plan)||rangeOnly(plan)||decimalRangeOnly(plan)||requiredOnly(plan)))
      throw Error("Entity or field SQL was not derived from the generator");
    return plan.derivedSql.join("\n");
  }
  const additiveFields=plan.changes.filter(x=>["addField","addInitialState"].includes(x.kind))
    .map(x=>{
      if(x.kind==="addField")return "ALTER TABLE "+snake(x.entity)+" ADD COLUMN "+fieldDdl(x.field)+";";
      const field=x.field,initial=field.initial;
      const values=new Set([initial,...plan.changes.filter(c=>c.kind==="addOperation"&&
        c.entity===x.entity&&c.operation.behavior.field===field.name)
        .flatMap(c=>[c.operation.behavior.from,c.operation.behavior.to])]);
      if(!initial||values.size<2||[...values].some(value=>
          typeof value!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(value)))
        throw Error("Unresolved safe cancellation states on "+x.entity+"."+field.name);
      const allowed=[...values].sort().map(value=>"'"+value+"'").join(",");
      return "ALTER TABLE "+snake(x.entity)+" ADD COLUMN "+fieldDdl(field)+
        " DEFAULT '"+initial+"' NOT NULL CHECK ("+snake(field.name)+" IN ("+allowed+"));";
    });
  const patternMigrations=plan.changes.filter(x=>x.kind==="addPattern").flatMap(change=>{
    if(!safeMonthPattern(change.field))throw Error("Unsupported additive pattern");
    const table=snake(change.entity),column=snake(change.field.name);
    const name="chk_pia_"+createHash("sha256").update(change.entity+"."+change.field.name)
      .digest("hex").slice(0,12);
    return ["ALTER TABLE "+table+" ADD CONSTRAINT "+name+
       " CHECK ("+column+" ~ '"+YEAR_MONTH_PATTERN+"') NOT VALID;",
      "ALTER TABLE "+table+" VALIDATE CONSTRAINT "+name+";"];
  });
  const additiveIndexes=plan.changes.filter(x=>x.kind==="addOperation"&&
    x.operation.behavior.kind==="queryPage").flatMap(x=>x.indexes??[]);
  let notificationSql=[];
  if(plan.changes.some(c=>c.kind==="addOverdueRule")){
    if(!nextIr)throw Error("A14.3 upgrade requires verified new canonical IR");
    const rules=compileOverduePolicies(nextIr),recipients=compileRecipientInboxes(nextIr);
    if(rules.length!==1||recipients.length!==1)throw Error("Invalid notification migration count");
    notificationSql=[...overdueSchemaSql(rules),...recipientInboxSql(recipients)];
  }
  return [...additiveFields,...patternMigrations,...new Set(additiveIndexes),...notificationSql].join("\n");
}
// I1: the schema a generator produces for one contract, without building the app.
async function generateInto(ir,openapi,target,temp){
  const adapter=target==="nestjs"?"../adapters/nest/generate.mjs":
    target==="modular-spring"?"../adapters/modular/generate.mjs":undefined;
  if(!adapter)throw Error("Unsupported evolution target: "+target);
  const {generate}=await import(adapter);
  generate(structuredClone(ir),structuredClone(openapi),temp);
}
const CAPABILITY_LISTS=[["readCapabilities","READ_CAPABILITIES"],["writeCapabilities","WRITE_CAPABILITIES"],
  ["auditCapabilities","AUDIT_CAPABILITIES"],["assignmentCapabilities","ASSIGN_CAPABILITIES"],
  ["fieldReadCapabilities","FIELD_READ_CAPABILITIES"]];
/** The capability lists the generated application grants its built-in roles from. */
export async function generatedGrants(ir,openapi,target){
  const temp=mkdtempSync(join(tmpdir(),"protocolia-grants-"));
  try{
    await generateInto(ir,openapi,target,temp);
    const lists={};
    if(target==="nestjs"){
      const manifest=readJson(join(temp,"src/manifest.json"));
      for(const [key] of CAPABILITY_LISTS)lists[key]=manifest[key]??[];
    }else{
      const java=readFileSync(join(temp,"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
      for(const [key,name] of CAPABILITY_LISTS){
        const m=java.match(new RegExp("List<String> "+name+"=List\\.of\\(([^)]*)\\);"));
        if(!m)throw Error("Generated manifest lacks "+name);
        lists[key]=[...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x=>x[1]);
      }
    }
    return lists;
  }finally{rmSync(temp,{recursive:true,force:true});}
}
/**
 * Moving operations to new capabilities must not let any built-in role call
 * anything it could not call before. The reader holds the read list; the manager
 * holds every list. Tenant makers, whose reader also submits, are refused.
 */
export function authorizationChange(oldIr,oldGrants,newIr,newGrants){
  const blockers=[];
  for(const grants of [oldGrants,newGrants])
    if(grants.writeCapabilities.some(c=>c.endsWith(".submit")))
      blockers.push("Capability changes are not supported where the reader also submits");
  const roles=grants=>({reader:new Set(grants.readCapabilities),
    manager:new Set(CAPABILITY_LISTS.flatMap(([key])=>grants[key]))});
  const before=roles(oldGrants),after=roles(newGrants);
  const oldOps=new Map(oldIr.operations.map(op=>[op.name,op]));
  for(const op of newIr.operations){
    const old=oldOps.get(op.name);
    if(!old)continue;
    for(const role of ["reader","manager"]){
      const could=old.capability==="public"||before[role].has(old.capability);
      const can=op.capability==="public"||after[role].has(op.capability);
      if(can&&!could)blockers.push("Capability change lets the "+role+" call "+op.name);
    }
  }
  return {blockers:[...new Set(blockers)],before,after};
}
export async function generatedBaseline(ir,openapi,target){
  const temp=mkdtempSync(join(tmpdir(),"protocolia-baseline-"));
  try{
    await generateInto(ir,openapi,target,temp);
    const file=target==="nestjs"?join(temp,"src/schema.sql"):
      join(temp,"src/main/resources/db/migration/V1__contract_baseline.sql");
    const lines=readFileSync(file,"utf8").split("\n");
    // Spring's first line is a signature over all entities; it is not schema.
    if(target==="modular-spring"&&lines[0].startsWith("-- ProtocolIA schema SHA256 "))lines.shift();
    while(lines.length&&lines[lines.length-1]==="")lines.pop();
    return lines;
  }finally{rmSync(temp,{recursive:true,force:true});}
}
/**
 * The schema of the existing contract must reappear, line for line and in order,
 * inside the schema of the new contract (a comma that only separates table
 * elements is ignored). Inserted lines become the migration:
 * - whole statements that create or constrain a new table, as they are;
 * - a new element inside an existing table's CREATE TABLE, as ALTER TABLE ADD;
 * - a foreign key or index of a table that gains a field.
 * Anything else blocks the plan, so the upgraded database ends with exactly the
 * schema a fresh build of the new contract creates.
 */
export function schemaInsertions(beforeLines,afterLines,{newTables=[],alteredTables=[]}={}){
  const blockers=[],sql=[];
  const parse=lines=>{
    let table=null;
    return lines.map(raw=>{
      const opened=raw.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
      if(opened){table=opened[1];return {raw,text:raw,head:opened[1],table:null};}
      if(table&&raw===");"){const t=table;table=null;return {raw,text:raw,close:t,table:null};}
      if(table)return {raw,text:raw.replace(/,$/,"").trimEnd(),table};
      return {raw,text:raw,table:null};
    });
  };
  const before=parse(beforeLines),after=parse(afterLines);
  let i=0,run=[];
  const runs=[];
  const close=()=>{if(run.length){runs.push(run);run=[];}};
  for(const line of after){
    const want=before[i];
    if(want&&line.text===want.text&&line.table===want.table){close();i++;}
    else run.push(line);
  }
  close();
  if(i!==before.length)
    return {blockers:["Existing generated schema changes; this evolution needs a fresh build"],sql:[]};
  const isNew=t=>newTables.includes(t),isAltered=t=>alteredTables.includes(t);
  const tableOf=line=>line.match(/^ALTER TABLE "?([a-z][a-z0-9_]*)"? /)?.[1]??
    line.match(/^CREATE (?:UNIQUE )?INDEX .* ON "?([a-z][a-z0-9_]*)"? /)?.[1];
  for(const r of runs){
    if(r.every(line=>line.table!==null)){
      // New elements of an existing table.
      const table=r[0].table;
      if(!r.every(line=>line.table===table)||!isAltered(table)){
        blockers.push("Generated schema changes a table that this evolution does not alter: "+table);continue;
      }
      for(const line of r){
        const element=line.text.trim();
        if(/^(CONSTRAINT|CHECK|UNIQUE|FOREIGN KEY) /.test(element))
          sql.push("ALTER TABLE "+table+" ADD "+element+";");
        else if(/\b(NOT NULL|PRIMARY KEY|DEFAULT|GENERATED|REFERENCES)\b/.test(element)||
                !/^[a-z][a-z0-9_]* /.test(element))
          blockers.push("New column would need a value for existing rows: "+table+"."+element.split(" ")[0]);
        else sql.push("ALTER TABLE "+table+" ADD COLUMN "+element+";");
      }
      continue;
    }
    // Whole statements: each starts at column one and ends with ";".
    const heads=r.filter(line=>line.table===null&&line.close===undefined).map(line=>line.raw);
    const last=r[r.length-1].raw;
    const own=line=>{
      if(line.startsWith("CREATE TABLE ")){
        const t=line.slice(13,-2);return isNew(t);
      }
      const t=tableOf(line);
      if(!t)return false;
      if(isNew(t))return /^(ALTER TABLE \S+ ADD CONSTRAINT |CREATE (UNIQUE )?INDEX )/.test(line);
      // A table that gains a field may gain that field's foreign key or index.
      return isAltered(t)&&/^(ALTER TABLE \S+ ADD CONSTRAINT fk_|CREATE (UNIQUE )?INDEX )/.test(line);
    };
    if(r.some(line=>line.table!==null&&!isNew(line.table))||!heads.length||!/;$/.test(last)||heads.some(line=>!own(line))){
      blockers.push("Generated schema adds statements outside the evolved tables: "+
        (heads.find(line=>!own(line))??r[0].raw).slice(0,100));
      continue;
    }
    sql.push(r.map(line=>line.raw).join("\n"));
  }
  return {blockers,sql:blockers.length?[]:sql};
}
export const entityInsertions=(beforeLines,afterLines,tables)=>
  schemaInsertions(beforeLines,afterLines,{newTables:[...tables]});
/**
 * I4: the only difference between the two generated schemas may be the VARCHAR
 * length of the changed columns. Each becomes one ALTER COLUMN TYPE, which
 * PostgreSQL refuses (never truncates) when a stored value is too long.
 */
export function lengthChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  if(beforeLines.length!==afterLines.length)
    return {blockers:["Generated schema changes more than text lengths"],sql};
  const expected=new Map(changes.map(c=>[snake(c.entity)+"."+snake(c.field),c]));
  let table=null;
  for(let i=0;i<beforeLines.length;i++){
    const before=beforeLines[i],after=afterLines[i];
    const opened=before.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
    if(opened)table=opened[1];
    else if(before===");")table=null;
    if(before===after)continue;
    const column=before.match(/^  ([a-z][a-z0-9_]*) VARCHAR\((\d+)\)/)?.[1];
    const change=table&&column?expected.get(table+"."+column):undefined;
    if(!change||before.replace("VARCHAR("+change.from+")","VARCHAR("+change.to+")")!==after||
       !before.startsWith("  "+column+" VARCHAR("+change.from+")")){
      blockers.push("Generated schema changes more than text lengths: "+(table??"")+" "+before.trim().slice(0,80));
      continue;
    }
    expected.delete(table+"."+column);
    sql.push("ALTER TABLE "+table+" ALTER COLUMN "+column+" TYPE VARCHAR("+change.to+");");
  }
  for(const key of expected.keys())blockers.push("Generated schema has no column for the length change: "+key);
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I5: the two generated schemas may differ only in the bound checks of the
 * changed integer columns. A bound that goes away is dropped by finding the one
 * CHECK on that column with that comparison; a new bound is added and
 * PostgreSQL validates it against every stored row in the same transaction.
 */
export function rangeChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  // I8 uses the same checks on NUMERIC columns, with the bounds kept as exact strings.
  const what=list=>list.every(c=>c.kind==="changeDecimalRange")?"decimal ranges":"integer ranges";
  if(beforeLines.length!==afterLines.length)
    return {blockers:["Generated schema changes more than "+what(changes)],sql};
  const expected=new Map(changes.map(c=>[snake(c.entity)+"."+snake(c.field),c]));
  // Phase I: a money rule's amount may change its maximum. The generated database
  // functions that check that amount carry the maximum as a literal, so the only
  // other lines that may differ are lines inside a function where every old
  // maximum is the new one; each such function is replaced whole, as generated.
  const maxima=new Map();
  for(const c of changes.filter(c=>c.moneyAmount&&c.from.max!==c.to.max)){
    if(maxima.has(c.from.max)&&maxima.get(c.from.max)!==c.to.max)
      return {blockers:["Two money amounts with the same maximum change it to different values"],sql};
    maxima.set(c.from.max,c.to.max);
  }
  const functions=[];
  for(let i=0,open=null;i<beforeLines.length;i++){
    const started=beforeLines[i].match(/^CREATE FUNCTION ([a-z_][a-z0-9_]*)\(/);
    if(started&&!open)open={name:started[1],start:i,tag:null};
    if(!open)continue;
    const tag=beforeLines[i].match(/ AS (\$[a-z_]*\$)/);
    if(tag&&!open.tag)open.tag=tag[1];
    if(open.tag&&beforeLines[i].endsWith(open.tag+";")&&(i>open.start||beforeLines[i].indexOf(open.tag)<beforeLines[i].lastIndexOf(open.tag))){
      functions.push({...open,end:i});open=null;
    }
  }
  const inFunction=i=>functions.find(f=>f.start<=i&&i<=f.end);
  const literal=value=>new RegExp("(?<![0-9.])"+value.replace(/\./g,"\\.")+"::NUMERIC(?![0-9])","g");
  const replaced=new Set();
  let table=null;
  for(let i=0;i<beforeLines.length;i++){
    const before=beforeLines[i],after=afterLines[i];
    const opened=before.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
    if(opened)table=opened[1];
    else if(before===");")table=null;
    if(before===after)continue;
    // The provider tables close with an indented line, so a function ends any table.
    const owner=inFunction(i);
    if(owner)table=null;
    if(owner&&i>owner.start&&i<owner.end&&maxima.size){
      let moved=before,hit=false;
      for(const [from,to] of maxima)moved=moved.replace(literal(from),()=>{hit=true;return to+"::NUMERIC";});
      if(hit&&moved===after){replaced.add(owner);continue;}
    }
    const typed=before.match(/^  ([a-z][a-z0-9_]*) (INTEGER|NUMERIC\([0-9]+,[0-9]+\)) /);
    const column=typed?.[1];
    const candidate=table&&column?expected.get(table+"."+column):undefined;
    const change=candidate&&(candidate.kind==="changeDecimalRange")===(typed[2]!=="INTEGER")?candidate:undefined;
    const bound=new RegExp(" CHECK \\("+column+"(>=|<=)(-?[0-9]+"+(typed?.[2]==="INTEGER"?"":"(?:\\.[0-9]+)?")+")\\)","g");
    const checks=line=>[...line.matchAll(bound)].map(m=>({op:m[1],value:m[2],text:m[0].trim()}));
    const rest=line=>line.replace(bound,"").replace(/,$/,"");
    const want=c=>[...(c.min===null?[]:[{op:">=",value:String(c.min)}]),...(c.max===null?[]:[{op:"<=",value:String(c.max)}])];
    const key=list=>JSON.stringify(list.map(x=>[x.op,x.value]).sort());
    if(!change||rest(before)!==rest(after)||key(checks(before))!==key(want(change.from))||
       key(checks(after))!==key(want(change.to))){
      blockers.push("Generated schema changes more than "+what(changes)+": "+(table??"")+" "+before.trim().slice(0,80));
      continue;
    }
    expected.delete(table+"."+column);
    const oldChecks=checks(before),newChecks=checks(after);
    for(const old of oldChecks.filter(o=>!newChecks.some(n=>n.text===o.text)))
      sql.push("DO $pia$ DECLARE found text; BEGIN SELECT k.conname INTO STRICT found FROM pg_constraint k "+
        "JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=k.conkey[1] "+
        "WHERE k.conrelid='"+table+"'::regclass AND k.contype='c' AND cardinality(k.conkey)=1 "+
        "AND a.attname='"+column+"' AND pg_get_constraintdef(k.oid) ~ '^CHECK \\(\\("+column+" "+old.op+" '; "+
        "EXECUTE format('ALTER TABLE "+table+" DROP CONSTRAINT %I',found); END $pia$;");
    for(const added of newChecks.filter(n=>!oldChecks.some(o=>o.text===n.text)))
      sql.push("ALTER TABLE "+table+" ADD "+added.text+";");
  }
  for(const key of expected.keys())blockers.push("Generated schema has no column for the range change: "+key);
  for(const f of functions.filter(f=>replaced.has(f)))
    sql.push(["CREATE OR REPLACE FUNCTION"+afterLines[f.start].slice("CREATE FUNCTION".length),
      ...afterLines.slice(f.start+1,f.end+1)].join("\n"));
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I9: renaming a column in place. With the old column name replaced by the new one
 * inside its own table, the old generated schema must be exactly the new one (line
 * order and trailing commas aside, since columns are listed by name). Anything else
 * the rename would touch, such as an index or a key, makes it a blocker. PostgreSQL
 * keeps the column's values and moves its checks with it.
 */
export function renameChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  const renames=new Map();
  for(const c of changes){
    const table=snake(c.entity),from=snake(c.from),to=snake(c.to);
    if(!renames.has(table))renames.set(table,[]);
    renames.get(table).push({from,to});
    sql.push("ALTER TABLE "+table+" RENAME COLUMN "+from+" TO "+to+";");
  }
  let table=null;
  const moved=beforeLines.map(line=>{
    const opened=line.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
    if(opened){table=opened[1];return line;}
    if(line===");"){table=null;return line;}
    let next=line;
    for(const r of (table&&renames.get(table))??[])
      next=next.replace(new RegExp("\\b"+r.from+"\\b","g"),r.to);
    return next;
  });
  const key=lines=>lines.map(line=>line.replace(/,$/,"")).sort();
  const a=key(moved),b=key(afterLines);
  const extra=a.filter(x=>!b.includes(x)),missing=b.filter(x=>!a.includes(x));
  if(a.length!==b.length||extra.length||missing.length)
    blockers.push("Generated schema changes more than a column name: "+
      [...extra,...missing].map(x=>x.trim().slice(0,80)).slice(0,3).join(" | "));
  for(const c of changes)
    if(!afterLines.some(line=>new RegExp("^  "+snake(c.to)+" ").test(line)))
      blockers.push("Generated schema has no column for the renamed field: "+c.entity+"."+c.to);
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I7: the two generated schemas may differ only in NOT NULL, and for text in the
 * check that a value is not blank, on the changed columns. Each difference
 * becomes one statement. SET NOT NULL and the added check are validated by
 * PostgreSQL against every stored row; a row without a value, or a blank one,
 * makes the whole step fail.
 */
/**
 * I10: the new schema may differ from the old one only by each backfilled
 * column, whose line carries NOT NULL. The column is added without it, every
 * stored row gets the declared value, and NOT NULL is then set, all in the one
 * rehearsed transaction. Its checks apply to the value as it is written.
 */
export function backfillChanges(beforeLines,afterLines,changes){
  const blockers=[];
  const tables=[...new Set(changes.map(c=>snake(c.entity)))];
  const relaxed=[...afterLines];
  const columns=[];
  for(const change of changes){
    const table=snake(change.entity),column=snake(change.field.name);
    let current=null,index=-1;
    relaxed.forEach((line,i)=>{
      const opened=line.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
      if(opened)current=opened[1];
      else if(line===");")current=null;
      else if(current===table&&line.startsWith("  "+column+" "))index=i;
    });
    if(index<0){blockers.push("Generated schema has no column for the backfilled field: "+change.entity+"."+change.field.name);continue;}
    const line=relaxed[index];
    if(line.split(" NOT NULL").length!==2||/\b(PRIMARY KEY|DEFAULT|GENERATED|REFERENCES|UNIQUE)\b/.test(line)){
      blockers.push("Backfilled column is not a plain required column: "+table+"."+column);continue;
    }
    relaxed[index]=line.replace(" NOT NULL","");
    columns.push({table,column,reference:!!change.field.reference,
      value:change.field.type==="string"?"'"+change.value+"'":change.value});
  }
  if(blockers.length)return {blockers,sql:[]};
  const added=schemaInsertions(beforeLines,relaxed,{alteredTables:tables});
  if(added.blockers.length)return added;
  const sql=[];
  for(const {table,column,value} of columns){
    const prefix="ALTER TABLE "+table+" ADD COLUMN "+column+" ";
    const statement=added.sql.filter(s=>s.startsWith(prefix));
    if(statement.length!==1){blockers.push("Generated schema has no column for the backfilled field: "+table+"."+column);continue;}
    sql.push(statement[0],"UPDATE "+table+" SET "+column+" = "+value+";","ALTER TABLE "+table+" ALTER COLUMN "+column+" SET NOT NULL;");
  }
  // A reference's foreign key comes after the rows are filled, so it checks them.
  const keyOf=c=>"ALTER TABLE "+c.table+" ADD CONSTRAINT fk_"+c.table+"_"+c.column+" FOREIGN KEY ("+c.column+") REFERENCES ";
  for(const c of columns.filter(c=>c.reference)){
    const keys=added.sql.filter(s=>s.startsWith(keyOf(c)));
    if(keys.length!==1||!/ REFERENCES [a-z][a-z0-9_]* \([a-z][a-z0-9_]*\) ON DELETE RESTRICT;$/.test(keys[0]))
      blockers.push("Generated schema has no foreign key for the backfilled reference: "+c.table+"."+c.column);
    else sql.push(keys[0]);
  }
  const others=added.sql.filter(s=>!columns.some(c=>s.startsWith("ALTER TABLE "+c.table+" ADD COLUMN "+c.column+" ")||
    c.reference&&s.startsWith(keyOf(c))));
  if(others.length)blockers.push("Generated schema changes more than the backfilled columns: "+others[0].slice(0,100));
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I14: the new generated schema may differ from the old one only by the foreign
 * key of each changed reference: added for a new reference, removed for a
 * dropped one. Adding the key checks every stored row; dropping it keeps them.
 */
export function referenceChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  let before=[...beforeLines],after=[...afterLines];
  for(const change of changes){
    const table=snake(change.entity),column=snake(change.field),name="fk_"+table+"_"+column;
    const key="ALTER TABLE "+table+" ADD CONSTRAINT "+name+" FOREIGN KEY ("+column+") REFERENCES "+snake(change.target)+" (";
    const adding=change.kind==="addReference";
    const found=(adding?after:before).filter(line=>line.startsWith(key));
    if(found.length!==1||!/^[a-z][a-z0-9_]*\) ON DELETE RESTRICT;$/.test(found[0].slice(key.length))){
      blockers.push("Generated schema has no foreign key for the changed reference: "+change.entity+"."+change.field);continue;
    }
    if(adding){after=after.filter(line=>line!==found[0]);sql.push(found[0]);}
    else{before=before.filter(line=>line!==found[0]);sql.push("ALTER TABLE "+table+" DROP CONSTRAINT "+name+";");}
  }
  if(!blockers.length&&!same(before,after))
    blockers.push("Generated schema changes more than the foreign keys of the changed references");
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I13: a new computed column. The new generated schema must be the old one with
 * exactly one new column line for each planned field, inside its own table, and
 * that line must be a stored generated column. PostgreSQL computes it for every
 * stored row when the column is added.
 */
export function computedChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  const expected=new Map(changes.map(c=>[snake(c.entity)+"."+snake(c.field.name),c]));
  const kept=[];
  let table=null;
  for(const raw of afterLines){
    const opened=raw.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
    if(opened)table=opened[1];
    else if(raw===");")table=null;
    const column=table?raw.match(/^  ([a-z][a-z0-9_]*) /)?.[1]:undefined;
    const key=table&&column?table+"."+column:undefined;
    if(key&&expected.has(key)){
      const element=raw.trim().replace(/,$/,"");
      if(!/ GENERATED ALWAYS AS \(.+\) STORED /.test(element)||/\b(PRIMARY KEY|REFERENCES|UNIQUE|DEFAULT)\b/.test(element))
        blockers.push("Generated schema has no stored computed column for "+key);
      else sql.push("ALTER TABLE "+table+" ADD COLUMN "+element+";");
      expected.delete(key);
      continue;
    }
    kept.push(raw);
  }
  const plain=lines=>lines.map(line=>line.replace(/,$/,""));
  if(!same(plain(beforeLines),plain(kept)))
    blockers.push("Generated schema changes more than the new computed columns");
  for(const key of expected.keys())blockers.push("Generated schema has no column for the computed field: "+key);
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I16: a computed field's rule. Each planned column line may differ only in the
 * expression of its stored generated column, with the same name, type and checks; every
 * other line of the generated schema must be unchanged. The column is dropped and
 * added again with the new rule, so PostgreSQL computes it for every stored row.
 */
export function computedRuleChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  const expected=new Set(changes.map(c=>snake(c.entity)+"."+snake(c.field.name)));
  const generated=/^([a-z][a-z0-9_]*) (.+?) GENERATED ALWAYS AS \((.+?)\) STORED (NOT NULL.*)$/;
  const split=lines=>{
    const kept=[],found=new Map();let table=null;
    for(const raw of lines){
      const opened=raw.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
      if(opened)table=opened[1];
      else if(raw===");")table=null;
      const column=table?raw.match(/^  ([a-z][a-z0-9_]*) /)?.[1]:undefined;
      if(column&&expected.has(table+"."+column)){found.set(table+"."+column,raw.trim().replace(/,$/,""));continue;}
      kept.push(raw.replace(/,$/,""));
    }
    return {kept,found};
  };
  const before=split(beforeLines),after=split(afterLines);
  if(!same(before.kept,after.kept))blockers.push("Generated schema changes more than the computed rules");
  for(const key of expected){
    const old=before.found.get(key)?.match(generated),next=after.found.get(key)?.match(generated);
    if(!old||!next||/\b(PRIMARY KEY|REFERENCES|UNIQUE|DEFAULT)\b/.test(after.found.get(key)))
      blockers.push("Generated schema has no stored computed column for "+key);
    else if(old[1]!==next[1]||old[2]!==next[2]||old[4]!==next[4])
      blockers.push("A computed rule change must keep the column's name, type and checks: "+key);
    else if(old[3]===next[3])
      blockers.push("Generated schema does not change the computed rule of "+key);
    else{
      const [table,column]=key.split(".");
      sql.push("ALTER TABLE "+table+" DROP COLUMN "+column+";","ALTER TABLE "+table+" ADD COLUMN "+after.found.get(key)+";");
    }
  }
  return {blockers,sql:blockers.length?[]:sql};
}
/**
 * I12: a choice field's CHECK (column IN (...)) list. Only that list may differ in
 * the generated schema. The old check is dropped, each declared rewrite is one
 * UPDATE of the rows that hold the removed value, and the new check is added
 * last, so a stored row that still holds a removed value fails the transaction.
 * A restored checkpoint prints the list as ANY (ARRAY[...]) instead of
 * ANY ((ARRAY[...])::text[]), so the old check is found in either form.
 */
export function choiceChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  if(beforeLines.length!==afterLines.length)
    return {blockers:["Generated schema changes more than choice lists"],sql};
  const expected=new Map(changes.map(c=>[snake(c.entity)+"."+snake(c.field),c]));
  const quote=v=>"'"+v+"'";
  let table=null;
  for(let i=0;i<beforeLines.length;i++){
    const before=beforeLines[i],after=afterLines[i];
    const opened=before.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
    if(opened)table=opened[1];
    else if(before===");")table=null;
    if(before===after)continue;
    const column=before.match(/^  ([a-z][a-z0-9_]*) /)?.[1];
    const change=table&&column?expected.get(table+"."+column):undefined;
    const list=new RegExp(" CHECK \\("+column+" IN \\(((?:'[a-z][a-z0-9_-]*',?)+)\\)\\)");
    const a=before.match(list),b=after.match(list);
    const values=m=>m[1].split(",").map(v=>v.slice(1,-1));
    if(!change||!a||!b||before.replace(list,"")!==after.replace(list,"")||
       !same(values(a),change.from)||!same(values(b),change.to)){
      blockers.push("Generated schema changes more than choice lists: "+(table??"")+" "+before.trim().slice(0,80));
      continue;
    }
    expected.delete(table+"."+column);
    sql.push("DO $pia$ DECLARE found text; BEGIN SELECT k.conname INTO STRICT found FROM pg_constraint k "+
      "JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=k.conkey[1] "+
      "WHERE k.conrelid='"+table+"'::regclass AND k.contype='c' AND cardinality(k.conkey)=1 "+
      "AND a.attname='"+column+"' AND pg_get_constraintdef(k.oid) ~ '= ANY \\(\\(?ARRAY\\['; "+
      "EXECUTE format('ALTER TABLE "+table+" DROP CONSTRAINT %I',found); END $pia$;");
    for(const r of change.rewrites)
      sql.push("UPDATE "+table+" SET "+column+" = "+quote(r.to)+" WHERE "+column+" = "+quote(r.from)+";");
    sql.push("ALTER TABLE "+table+" ADD CHECK ("+column+" IN ("+change.to.map(quote).join(",")+"));");
  }
  for(const key of expected.keys())blockers.push("Generated schema has no column for the choice change: "+key);
  return {blockers,sql:blockers.length?[]:sql};
}
export function requiredChanges(beforeLines,afterLines,changes){
  const blockers=[],sql=[];
  if(beforeLines.length!==afterLines.length)
    return {blockers:["Generated schema changes more than required fields"],sql};
  const expected=new Map(changes.map(c=>[snake(c.entity)+"."+snake(c.field),c]));
  let table=null;
  for(let i=0;i<beforeLines.length;i++){
    const before=beforeLines[i],after=afterLines[i];
    const opened=before.match(/^CREATE TABLE ([a-z][a-z0-9_]*) \($/);
    if(opened)table=opened[1];
    else if(before===");")table=null;
    if(before===after)continue;
    const column=before.match(/^  ([a-z][a-z0-9_]*) /)?.[1];
    const change=table&&column?expected.get(table+"."+column):undefined;
    const blank=" CHECK (char_length(btrim("+column+")) > 0)";
    const parts=line=>({notNull:/ NOT NULL\b/.test(line),blank:line.includes(blank),
      rest:line.replace(/ NOT NULL\b/,"").replace(blank,"").replace(/,$/,"")});
    const a=parts(before),b=parts(after);
    if(!change||a.rest!==b.rest||/ NOT NULL\b/.test(a.rest)||a.notNull===change.required||b.notNull!==change.required||
       /PRIMARY KEY|REFERENCES|UNIQUE/.test(a.rest)){
      blockers.push("Generated schema changes more than required fields: "+(table??"")+" "+before.trim().slice(0,80));
      continue;
    }
    expected.delete(table+"."+column);
    sql.push("ALTER TABLE "+table+" ALTER COLUMN "+column+(change.required?" SET":" DROP")+" NOT NULL;");
    if(a.blank&&!b.blank)
      sql.push("DO $pia$ DECLARE found text; BEGIN SELECT k.conname INTO STRICT found FROM pg_constraint k "+
        "JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=k.conkey[1] "+
        "WHERE k.conrelid='"+table+"'::regclass AND k.contype='c' AND cardinality(k.conkey)=1 "+
        "AND a.attname='"+column+"' AND pg_get_constraintdef(k.oid) ~ '^CHECK \\(\\(char_length\\(btrim\\(' "+
        "AND pg_get_constraintdef(k.oid) ~ '\\) > 0\\)\\)$'; "+
        "EXECUTE format('ALTER TABLE "+table+" DROP CONSTRAINT %I',found); END $pia$;");
    if(!a.blank&&b.blank)sql.push("ALTER TABLE "+table+" ADD"+blank+";");
  }
  for(const key of expected.keys())blockers.push("Generated schema has no column for the required change: "+key);
  return {blockers,sql:blockers.length?[]:sql};
}
export async function derivedSchemaSql(oldIr,oldOpenApi,newIr,newOpenApi,target,plan){
  if(computedRuleOnly(plan))
    return computedRuleChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(referenceOnly(plan))
    return referenceChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(computedOnly(plan))
    return computedChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(choicesOnly(plan))
    return choiceChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(backfillOnly(plan))
    return backfillChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(renameOnly(plan))
    return renameChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(requiredOnly(plan))
    return requiredChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(rangeOnly(plan)||decimalRangeOnly(plan))
    return rangeChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  if(lengthOnly(plan))
    return lengthChanges(await generatedBaseline(oldIr,oldOpenApi,target),
      await generatedBaseline(newIr,newOpenApi,target),plan.changes);
  const newTables=plan.changes.filter(c=>c.kind==="addEntity").map(c=>c.table);
  const alteredTables=[...new Set(plan.changes.filter(c=>c.kind==="addField").map(c=>snake(c.entity)))];
  const result=schemaInsertions(await generatedBaseline(oldIr,oldOpenApi,target),
    await generatedBaseline(newIr,newOpenApi,target),{newTables,alteredTables});
  for(const table of newTables)
    if(!result.sql.some(s=>s.startsWith("CREATE TABLE "+table+" (")))
      result.blockers.push("Generated schema has no table for the new entity: "+table);
  for(const c of plan.changes.filter(c=>c.kind==="addField")){
    const prefix="ALTER TABLE "+snake(c.entity)+" ADD COLUMN "+snake(c.field.name)+" ";
    if(!result.sql.some(s=>s.startsWith(prefix)))
      result.blockers.push("Generated schema has no column for the new field: "+c.entity+"."+c.field.name);
  }
  return result;
}
function run(command,args,options={}){
  const p=spawnSync(command,args,{stdio:"inherit",timeout:600000,...options});
  if(p.error)throw p.error;
  if(p.status!==0)throw Error(command+" exited with "+p.status);
}
function readJson(path){return JSON.parse(readFileSync(path,"utf8"));}
function contractFrom(directory){return readJson(join(directory,"protocolia-contract-ir.json"));}
function migrations(folder,target){
  if(target==="modular-spring"){
    const root=join(folder,"src/main/resources/db/migration");
    const files=readdirSync(root);
    if(files.some(name=>!/^V[1-9]\d*__[A-Za-z0-9_-]+\.sql$/.test(name)))
      throw Error("Unknown Flyway migration file; refusing evolution");
    if(!files.some(name=>name.startsWith("V1__")))throw Error("Missing Flyway V1 migration");
    const numbers=files.map(name=>Number(name.match(/^V(\d+)__/)[1])).sort((a,b)=>a-b);
    if(numbers.some((v,i)=>v!==i+1))throw Error("Non-sequential Flyway migration versions");
    return {root,files,lastVersion:Math.max(...numbers)};
  }
  if(target==="nestjs"){
    const root=join(folder,"src/migrations"),baseline=join(folder,"src/schema.sql");
    if(!existsSync(root)||!existsSync(baseline))throw Error("Missing Nest SQL baseline/migrations directory");
    const files=readdirSync(root);
    if(files.some(name=>!/^V(?:[2-9]|[1-9]\d+)__[A-Za-z0-9_-]+\.sql$/.test(name)))
      throw Error("Unknown Nest migration file; refusing evolution");
    const numbers=files.map(name=>Number(name.match(/^V(\d+)__/)[1])).sort((a,b)=>a-b);
    if(numbers.some((v,i)=>v!==i+2))throw Error("Non-sequential Nest migration versions");
    return {root,files,lastVersion:numbers.length+1,baseline};
  }
  throw Error("Unsupported evolution target: "+target);
}
function ownedArea(folder,target){
  const trees=target==="nestjs"?[
    ["web",new Set(["src","node_modules","package.json","package-lock.json","index.html","vite.config.mjs"])],
    ["src",new Set(["main.ts","BffSession.ts","BffKeyring.ts","ProviderWebhookVerifier.ts","manifest.json","schema.sql","migrations"])]
  ]:[
    ["web",new Set(["src","node_modules","package.json","package-lock.json","index.html","vite.config.mjs"])],
    ["src",new Set(["main"])],
    ["src/main",new Set(["java","resources"])]
  ];
  for(const [path,allowed] of trees){
    const dir=join(folder,path);
    if(!existsSync(dir))throw Error("Missing generated tree: "+path);
    for(const name of readdirSync(dir)){
      if(!allowed.has(name))throw Error("Unmanaged file under generated tree: "+join(path,name));
    }
  }
}
function preflight(out){
  verifyApp(out);
  const meta=readJson(join(out,"protocolia-build.json"));
  if(!["modular-spring","nestjs"].includes(meta.target))throw Error("Unsupported evolution target");
  ownedArea(out,meta.target);
  return {target:meta.target,...migrations(out,meta.target)};
}
// F3: declared extension implementations are copied by the build from the
// contract project. Every other file the owner keeps in the application's
// extensions/ is carried over; a file the build also wrote must be
// byte-identical, so an owner edit made only in the application is never
// silently replaced.
function mergeExtensions(from,to,rel=""){
  for(const e of readdirSync(join(from,rel),{withFileTypes:true})){
    if(e.isSymbolicLink()||!(e.isDirectory()||e.isFile()))throw Error("Unsupported entry inside extensions/");
    const path=rel?join(rel,e.name):e.name,target=join(to,path);
    if(e.isDirectory()){if(!existsSync(target))mkdirSync(target);mergeExtensions(from,to,path);continue;}
    if(existsSync(target)){
      if(!readFileSync(join(from,path)).equals(readFileSync(target)))
        throw Error("Application extensions/"+path+" differs from the contract project's; copy the owner's change into the project first");
    }else cpSync(join(from,path),target,{errorOnExist:true,force:false});
  }
}
function copyConsumer(oldDir,newDir){
  for(const path of ["extensions",".env"]){
    const from=join(oldDir,path),to=join(newDir,path);
    if(!existsSync(from))continue;
    if(path==="extensions"&&existsSync(to)&&existsSync(join(to,"protocolia-extensions.json"))){mergeExtensions(from,to);continue;}
    if(existsSync(to))throw Error("Consumer-owned path conflicts with generator: "+path);
    cpSync(from,to,{recursive:true,errorOnExist:true,force:false});
  }
}
// I9/I10: the only evolution declarations a source project may carry. Strict: any
// unknown key, malformed name, value or repeated field refuses the whole step.
const evolutionName=/^[a-z][A-Za-z0-9]{0,62}$/,entityName=/^[A-Z][A-Za-z0-9]{0,62}$/;
// A backfill value is plain text without quotes or a plain base-10 number.
const choiceValue=/^[a-z][a-z0-9_-]{0,63}$/;
const backfillText=/^[A-Za-z0-9 _.,:-]{1,120}$/,backfillNumber=/^-?[0-9]{1,18}(\.[0-9]{1,12})?$/;
export function evolutionDeclaration(value){
  const fail=detail=>{throw Error("INVALID_EVOLUTION_DECLARATION: "+detail);};
  if(value===undefined)return {renames:[],backfills:[],rewrites:[]};
  if(!value||typeof value!=="object"||Array.isArray(value))fail("expected an object");
  for(const key of Object.keys(value))if(!["renames","backfills","rewrites"].includes(key))fail("unknown key "+key);
  const renames=value.renames??[],backfills=value.backfills??[],rewrites=value.rewrites??[];
  if(!Array.isArray(rewrites))fail("rewrites must be a list");
  if(!Array.isArray(renames))fail("renames must be a list");
  if(!Array.isArray(backfills))fail("backfills must be a list");
  const seen=new Set();
  const claim=(entity,name)=>{
    if(seen.has(entity+"."+name))fail("field named in more than one declaration: "+entity+"."+name);
    seen.add(entity+"."+name);
  };
  for(const r of renames){
    if(!r||typeof r!=="object"||Array.isArray(r))fail("each rename must be an object");
    const keys=Object.keys(r).sort().join(",");
    if(keys!=="entity,from,to")fail("each rename needs exactly entity, from and to");
    if(typeof r.entity!=="string"||!entityName.test(r.entity))fail("invalid entity name");
    if(typeof r.from!=="string"||!evolutionName.test(r.from)||typeof r.to!=="string"||!evolutionName.test(r.to))
      fail("invalid field name in "+r.entity);
    if(r.from===r.to)fail("a field cannot be renamed to itself: "+r.entity+"."+r.from);
    claim(r.entity,r.from);claim(r.entity,r.to);
  }
  for(const f of backfills){
    if(!f||typeof f!=="object"||Array.isArray(f))fail("each backfill must be an object");
    const keys=Object.keys(f).sort().join(",");
    if(keys!=="entity,field,text"&&keys!=="entity,field,number")fail("each backfill needs exactly entity, field and one text or number value");
    if(typeof f.entity!=="string"||!entityName.test(f.entity))fail("invalid entity name");
    if(typeof f.field!=="string"||!evolutionName.test(f.field))fail("invalid field name in "+f.entity);
    if(f.text!==undefined&&(typeof f.text!=="string"||!backfillText.test(f.text)||f.text.trim()!==f.text))
      fail("invalid backfill text for "+f.entity+"."+f.field);
    if(f.number!==undefined&&(typeof f.number!=="string"||!backfillNumber.test(f.number)))
      fail("invalid backfill number for "+f.entity+"."+f.field);
    claim(f.entity,f.field);
  }
  const rewritten=new Set();
  for(const r of rewrites){
    if(!r||typeof r!=="object"||Array.isArray(r))fail("each rewrite must be an object");
    if(Object.keys(r).sort().join(",")!=="entity,field,from,to")fail("each rewrite needs exactly entity, field, from and to");
    if(typeof r.entity!=="string"||!entityName.test(r.entity))fail("invalid entity name");
    if(typeof r.field!=="string"||!evolutionName.test(r.field))fail("invalid field name in "+r.entity);
    if([r.from,r.to].some(v=>typeof v!=="string"||!choiceValue.test(v)))fail("invalid choice value in "+r.entity+"."+r.field);
    if(r.from===r.to)fail("a value cannot be rewritten to itself: "+r.entity+"."+r.field);
    const key=r.entity+"."+r.field;
    if(seen.has(key))fail("field named in more than one declaration: "+key);
    if(rewritten.has(key+"."+r.from))fail("value rewritten twice: "+key+" "+r.from);
    rewritten.add(key+"."+r.from);
  }
  for(const r of rewrites)if(rewrites.some(x=>x.entity===r.entity&&x.field===r.field&&x.from===r.to))
    fail("a rewritten value cannot be rewritten again: "+r.entity+"."+r.field+" "+r.to);
  return {renames:renames.map(r=>({entity:r.entity,from:r.from,to:r.to})),
    rewrites:rewrites.map(r=>({entity:r.entity,field:r.field,from:r.from,to:r.to})),
    backfills:backfills.map(f=>({entity:f.entity,field:f.field,...(f.text!==undefined?{text:f.text}:{number:f.number})}))};
}
// The declarations are comment lines in the contract source, so they are part of
// the sealed source snapshot and need no compiler support:
//   // @protocolia-evolution rename Vehicle.modelName to modelLabel
//   // @protocolia-evolution backfill Vehicle.colour with "not recorded"
//   // @protocolia-evolution backfill Vehicle.doors with 4
//   // @protocolia-evolution rewrite Vehicle.serviceTier "fleet" to "plus"
// Every line that names @protocolia-evolution must be exactly such a directive.
export function evolutionDirectives(text){
  const renames=[],backfills=[],rewrites=[];
  for(const line of String(text).split("\n")){
    if(!line.includes("@protocolia-evolution"))continue;
    const rename=/^\s*\/\/ @protocolia-evolution rename ([A-Za-z0-9]+)\.([A-Za-z0-9]+) to ([A-Za-z0-9]+)\s*$/.exec(line);
    const backfill=/^\s*\/\/ @protocolia-evolution backfill ([A-Za-z0-9]+)\.([A-Za-z0-9]+) with (?:"([^"\\]*)"|(-?[0-9][0-9.]*))\s*$/.exec(line);
    const rewrite=/^\s*\/\/ @protocolia-evolution rewrite ([A-Za-z0-9]+)\.([A-Za-z0-9]+) "([^"\\]*)" to "([^"\\]*)"\s*$/.exec(line);
    if(rename)renames.push({entity:rename[1],from:rename[2],to:rename[3]});
    else if(rewrite)rewrites.push({entity:rewrite[1],field:rewrite[2],from:rewrite[3],to:rewrite[4]});
    else if(backfill)backfills.push({entity:backfill[1],field:backfill[2],
      ...(backfill[3]!==undefined?{text:backfill[3]}:{number:backfill[4]})});
    else throw Error("INVALID_EVOLUTION_DECLARATION: unrecognized directive: "+line.trim().slice(0,120));
  }
  return {renames,backfills,rewrites};
}
function readEvolutionDeclaration(project){
  const files=[];
  const walk=dir=>{
    for(const entry of readdirSync(dir,{withFileTypes:true}).sort((x,y)=>x.name.localeCompare(y.name,"en"))){
      const full=join(dir,entry.name);
      if(entry.isDirectory())walk(full);
      else if(entry.isFile()&&entry.name.endsWith(".tsp"))files.push(full);
    }
  };
  walk(join(project,"contracts"));
  const found=files.map(file=>evolutionDirectives(readFileSync(file,"utf8")));
  return evolutionDeclaration({renames:found.flatMap(d=>d.renames),backfills:found.flatMap(d=>d.backfills),
    rewrites:found.flatMap(d=>d.rewrites)});
}
export async function evolve(action,projectPath,outputPath,options={}){
  if(!["plan","evolve"].includes(action)||!projectPath||!outputPath)
    throw Error("Usage: protocolia <plan|evolve> <TypeSpec-project> <generated-directory>");
  const project=resolve(projectPath),out=resolve(outputPath);
  if(!existsSync(join(project,"tspconfig.yaml")))throw Error("Missing source TypeSpec project");
  const declaration=readEvolutionDeclaration(project);
  const oldState=preflight(out);
  const oldBuild=readJson(join(out,"protocolia-build.json"));
  const oldIr=contractFrom(out);
  const oldOpenApi=readJson(join(out,"protocolia-contract-openapi.json"));
  const repoRoot=resolve(dirname(fileURLToPath(import.meta.url)),"../..");
  run("npm",["run","build:vnext"],{cwd:repoRoot});
  run(join(repoRoot,"node_modules/.bin/tsp"),["compile",project],{cwd:repoRoot});
  const newIr=readJson(join(project,"tsp-output/@protocolia/compiler/ir.json"));
  const diff=diffContracts(oldIr,newIr,declaration);
  const nextOpenApi=readJson(join(project,"tsp-output/@typespec/openapi3/openapi.json"));
  diff.blockers.push(...validateOpenApiEvolution(oldOpenApi,nextOpenApi,oldIr,newIr,diff));
  if(diff.changes.some(c=>c.kind==="changeCapability")&&diff.blockers.length===0){
    const auth=authorizationChange(oldIr,await generatedGrants(oldIr,oldOpenApi,oldState.target),
      newIr,await generatedGrants(newIr,nextOpenApi,oldState.target));
    diff.blockers.push(...auth.blockers);
    // Names no longer granted: accounts, tokens or scoped principals configured
    // with them lose that access, and startup refuses scoped lists that name them.
    diff.retiredCapabilities=[...auth.before.manager].filter(c=>!auth.after.manager.has(c)).sort();
    if(diff.retiredCapabilities.length)
      console.log("PROTOCOLIA_EVOLUTION_RETIRED_CAPABILITIES "+JSON.stringify({
        capabilities:diff.retiredCapabilities,
        note:"Reconfigure scoped principals and token issuers that name these before restart"}));
  }
  if(needsDerivedSql(diff)&&diff.blockers.length===0){
    const derived=await derivedSchemaSql(oldIr,oldOpenApi,newIr,nextOpenApi,oldState.target,diff);
    diff.blockers.push(...derived.blockers);
    if(!derived.blockers.length)diff.derivedSql=derived.sql;
  }
  diff.compatible=diff.blockers.length===0;
  console.log("PROTOCOLIA_EVOLUTION_PLAN "+JSON.stringify(diff));
  if(action==="plan"){
    if(diff.compatible){
      const migration=additiveSql(diff,newIr);
      console.log("PROTOCOLIA_EVOLUTION_SQL_PREVIEW "+JSON.stringify({
        sha256:createHash("sha256").update(migration).digest("hex"),
        statements:migration.split("\n").filter(Boolean).length,
        sql:migration,
        warning:"SQL preview only; app:plan does not change the database. "+
          "Take and rehearse a verified DB checkpoint before app:evolve or deployment."
      }));
    }
    return diff;
  }
  if(!diff.compatible)throw Error("Breaking evolution forbidden: "+diff.blockers.join("; "));
  if(diff.atomicMetadata&&diff.changes.length&&!options.requireApproval)throw Error("Atomic metadata evolution requires verified checkpoint and isolated rehearsal");
  if(options.requireApproval){
    const {verifyEvolutionApproval}=await import("./evolution-approval.mjs");
    const existingBuild=readJson(join(out,"protocolia-build.json"));
    verifyEvolutionApproval({
      reportPath:options.reportPath,archivePath:options.archivePath,
      build:existingBuild,newIr,sql:additiveSql(diff,newIr),
      changeCount:diff.changes.length,
      schemaless:diff.changes.length>0&&diff.changes.every(c=>c.kind==="changeCapability")
    });
  }else if(diff.changes.length){
    console.log("PROTOCOLIA_EVOLUTION_UNVERIFIED_DEV_MODE "+
      "Use app:evolve:verified with a matching checkpoint/report for guarded upgrades.");
  }
  console.log("PROTOCOLIA_EVOLUTION_BACKUP_REMINDER "+
    "Before app:evolve and next app startup: create a verified DB checkpoint, "+
    "rehearse restoration into a separate database and arrange a maintenance window.");
  if(!diff.changes.length){
    console.log("PROTOCOLIA_EVOLUTION_NO_CHANGES");
    return diff;
  }
  const parent=dirname(out);
  const stage=mkdtempSync(join(parent,".protocolia-stage-"));
  let backup;
  try{
    // R4: A generated application with a Passport must never silently lose
    // its contract sources, documentation or unverified declared provenance on
    // additive evolution. Rebuild the bundle from the NEW canonical TypeSpec,
    // while keeping earlier claims clearly SELF_DECLARED_UNVERIFIED.
    const passportArgs=[];
    if(oldBuild.passport){
      passportArgs.push("--passport");
      const claimDir=join(out,"protocolia-passport-inputs");
      for(const [flag,provided,name] of [
        ["--passport-requirements",oldBuild.passport.requirementsProvided,"requirements.json"],
        ["--passport-decisions",oldBuild.passport.decisionsProvided,"decisions.json"]
      ]){
        if(!provided)continue;
        const file=join(claimDir,name);
        if(!existsSync(file))throw Error("Missing previously bundled Passport source: "+name);
        passportArgs.push(flag,file);
      }
    }
    run(process.execPath,[
      join(repoRoot,"packages/cli/protocolia.mjs"),"build",project,
      "--target",oldState.target,"--out",stage,...passportArgs
    ],{cwd:repoRoot});
    const fresh=migrations(stage,oldState.target);
    if(options.requireApproval){
      const regenerated=contractFrom(stage);
      if(!same(regenerated,newIr))
        throw Error("Verified evolution refused: TypeSpec changed between plan and staged build");
      const stagedOpenApi=readJson(join(stage,"protocolia-contract-openapi.json"));
      if(!same(stagedOpenApi,nextOpenApi))
        throw Error("Verified evolution refused: OpenAPI changed between plan and staged build");
    }
    if(oldState.target==="nestjs"){
      // Nest executes this immutable initial schema only for an empty database.
      // Never install the new model as V1 when upgrading an existing database.
      copyFileSync(oldState.baseline,fresh.baseline);
    }
    for(const filename of oldState.files)
      copyFileSync(join(oldState.root,filename),join(fresh.root,filename));
    const sql=additiveSql(diff,newIr);
    if(sql){
      const next=oldState.lastVersion+1;
      writeFileSync(join(fresh.root,"V"+next+"__protocolia_additive.sql"),
        "-- Non-destructive TypeSpec contract evolution; original baseline preserved\n"+sql+"\n");
    }
    copyConsumer(out,stage);
    if(oldState.target==="modular-spring"){
      // Flyway migrations are classpath resources: repackage the jar after restoring history.
      run("mvn",["-B","-ntp","-DskipTests","package"],{cwd:stage});
    }
    // Nest reads baseline and patch files on startup, protected by a DB transaction
    // and its versioned checksums. The compiled JS is unchanged by restoring SQL.
    sealApp(stage);
    // Do not swap if another process touched a managed output while we compiled.
    preflight(out);
    backup=join(parent,".protocolia-backup-"+basename(out)+"-"+shaTag());
    renameSync(out,backup);
    try {renameSync(stage,out);}
    catch(error){
      renameSync(backup,out);
      backup=undefined;
      throw error;
    }
    console.log("PROTOCOLIA_EVOLUTION_APPLIED "+JSON.stringify({
      output:out,previousSnapshot:backup,changes:diff.changes,
      warning:"Schema migration runs on next application startup. Database downgrade is not automatic."
    }));
    return diff;
  }finally{
    if(existsSync(stage))rmSync(stage,{recursive:true,force:true});
  }
}

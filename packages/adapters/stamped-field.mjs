// F2: a moment the server records when a boolean of the same row becomes
// true, and clears when it becomes false (@stampedWhen(field) on an optional,
// nullable utcDateTime). The client never sends it: it is in no request body,
// no edit list and no batch. PostgreSQL keeps it on every path that writes
// the row (create, edits, transitions, batches): a BEFORE INSERT OR UPDATE
// trigger sets it to the transaction time when the boolean turns true, keeps
// it while the boolean stays true, and clears it when the boolean is false,
// so a direct UPDATE of the column cannot change it either. Nothing here
// names an application; identifiers come from the IR and are checked.
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const safe=v=>{if(typeof v!=="string"||!NAME.test(v))throw Error("Unsafe stamped field identifier "+JSON.stringify(v));return v;};
const snake=v=>safe(v).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=v=>'"'+snake(v)+'"';
const fail=(e,f,why)=>{throw Error("Invalid stamped field "+(e?.name??"?")+"."+(f?.name??"?")+": "+why);};

/** The checked stamped fields of the contract, as {entity, field, when}. */
export function stampedFieldPlans(ir){
  const out=[];
  for(const e of ir.entities??[])for(const f of e.fields.filter(x=>x.stampedWhen!==undefined)){
    safe(f.name);
    if(typeof f.stampedWhen!=="string")fail(e,f,"names one boolean field");
    const when=e.fields.find(x=>x.name===f.stampedWhen);
    if(!when||when===f||when.type!=="boolean"||!(when.required||when.default!==undefined)||when.nullable||when.reference||when.computed)fail(e,f,"the field it follows must be a boolean that always has a value of the same row");
    if(f.type!=="utcDateTime"||f.required||!f.nullable||f.unique||f.reference||f.serverTimestamp!==undefined||f.initial!==undefined||f.fixedInitial!==undefined||
       f.ownerManaged||f.serverIdentity||f.readCapability||f.computedSum||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||f.name===e.publicIdentity)
      fail(e,f,"must be an optional nullable utcDateTime with no other role");
    if(e.fields.filter(x=>x.stampedWhen===when.name).length!==1)fail(e,f,"one stamp per boolean");
    for(const o of (ir.operations??[]).filter(x=>x.entity===e.name)){
      if((o.editFields??[]).includes(f.name)||o.behavior?.field===f.name)fail(e,f,"the server keeps it; "+o.name+" cannot write it");
    }
    out.push({entity:e.name,table:snake(e.name),field:f.name,column:snake(f.name),when:when.name,whenColumn:snake(when.name)});
  }
  return out;
}

/** One trigger per stamped field. */
export function stampedFieldSchema(ir){
  const out=[];
  for(const p of stampedFieldPlans(ir)){
    const fn="protocolia_stamp_"+p.table+"_"+p.column,c=q(p.field),w=q(p.when);
    out.push("CREATE OR REPLACE FUNCTION "+fn+"() RETURNS trigger LANGUAGE plpgsql AS $protocolia$\nBEGIN\n"+
      "  IF NEW."+w+" THEN\n"+
      "    IF TG_OP = 'UPDATE' AND OLD."+w+" THEN NEW."+c+" := OLD."+c+"; ELSE NEW."+c+" := now(); END IF;\n"+
      "  ELSE\n    NEW."+c+" := NULL;\n  END IF;\n  RETURN NEW;\nEND\n$protocolia$;");
    out.push("CREATE TRIGGER "+fn+" BEFORE INSERT OR UPDATE ON "+q(p.entity)+" FOR EACH ROW EXECUTE FUNCTION "+fn+"();");
  }
  return out;
}

// F2: a directed link between two rows of one record kind, stored together
// with its declared inverse (@inverseLink(source, target, kind, pairs)).
//
// The link entity names two references to the same record kind (never its
// own kind), a kind field whose every value has exactly one inverse (a value
// may be its own inverse: a symmetric link), and @uniqueTogether over the
// three. PostgreSQL keeps the pair together, whatever path writes the row:
// a CHECK refuses a row that links a record to itself, an AFTER INSERT
// trigger adds the inverse row in the same statement (a duplicate of either
// row fails the whole statement under the unique constraint, also when two
// requests race), and an AFTER DELETE trigger removes it. Both references
// cascade, so removing a record removes its links and their inverses. The
// rows are only added and removed, never changed. Links live under shared
// access: reached through their source, with the level needed on the linked
// record stated by the target reference. Nothing here names an
// application; all identifiers come from the IR and are checked.
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const VALUE=/^[a-z][a-z0-9_-]{0,63}$/;
const safe=v=>{if(typeof v!=="string"||!NAME.test(v))throw Error("Unsafe inverse link identifier "+JSON.stringify(v));return v;};
const snake=v=>safe(v).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=v=>'"'+snake(v)+'"';
const lit=v=>{if(typeof v!=="string"||!VALUE.test(v))throw Error("Unsafe inverse link kind "+JSON.stringify(v));return "'"+v+"'";};
const fail=(e,why)=>{throw Error("Invalid inverse link "+(e?.name??"?")+": "+why);};
/** Operations a link entity may have: links are added and removed, never changed. */
export const INVERSE_LINK_KINDS=Object.freeze(["create","get","listPage","queryPage","delete"]);

/** The checked plans of the contract's inverse links, by entity name. */
export function inverseLinkPlans(ir){
  const entities=ir.entities??[],ops=ir.operations??[],plans=new Map();
  for(const e of entities.filter(x=>x.inverseLink!==undefined)){
    const l=e.inverseLink;
    if(!l||typeof l!=="object"||Object.keys(l).sort().join()!=="kind,pairs,source,target")fail(e,"declaration");
    for(const n of [l.source,l.target,l.kind])safe(n);
    if(new Set([l.source,l.target,l.kind,e.publicIdentity]).size!==4)fail(e,"source, target, kind and identity must be four different fields");
    const field=n=>e.fields.find(f=>f.name===n);
    const src=field(l.source),dst=field(l.target),kind=field(l.kind),id=field(e.publicIdentity);
    for(const f of [src,dst])
      if(!f?.reference||f.reference.onDelete!=="cascade"||!f.required||f.nullable||f.unique)fail(e,"source and target must be required cascading references");
    if(src.reference.target!==dst.reference.target||src.type!==dst.type)fail(e,"source and target must reference the same record kind");
    const linked=entities.find(x=>x.name===src.reference.target);
    if(!linked||linked===e||linked.inverseLink)fail(e,"linked record kind "+src.reference.target);
    if(!kind||kind.type!=="string"||!kind.required||kind.nullable||kind.unique||kind.reference||!Array.isArray(kind.choices)||!kind.choices.length||
       kind.initial!==undefined||kind.default!==undefined)fail(e,"kind must be a required closed set of values");
    const values=kind.choices.map(c=>c.value);
    if(!values.every(v=>typeof v==="string"&&VALUE.test(v))||new Set(values).size!==values.length)fail(e,"kind values");
    const pairs=l.pairs;
    if(!pairs||typeof pairs!=="object"||Array.isArray(pairs)||Object.keys(pairs).sort().join()!==[...values].sort().join())fail(e,"every kind needs exactly one inverse");
    for(const v of values)if(!values.includes(pairs[v])||pairs[pairs[v]]!==v)fail(e,"inverse of "+v+" must be a kind whose inverse is "+v);
    if(!id?.serverIdentity)fail(e,"the identity must be assigned by the database, so the inverse row gets its own");
    const together=e.uniqueTogether??[];
    if(together.length!==3||[l.source,l.target,l.kind].some(n=>!together.includes(n)))fail(e,"@uniqueTogether must name source, target and kind");
    if(e.accessGrant||e.uniqueWhen||e.referenceTogether||e.resourceAlias||e.resourceTags||e.resourceMembership||e.resourceChildren||e.account||e.versioned||e.versionedBy||e.maxCardinality)fail(e,"a link entity has no other row semantics");
    // Links live under shared access: a link is reached through its source,
    // its level is the level on the source, and the target reference states
    // the level needed on the linked record (so an unreadable one is refused).
    if(e.accessVia?.field!==l.source)fail(e,"a link is reached through its source (@accessVia on the source)");
    if(!dst.reference.authority)fail(e,"the target reference must state the level needed on the linked record");
    const copy=[];
    for(const f of e.fields){
      if(f===id||f===src||f===dst||f===kind)continue;
      if(f.unique||f.link||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.reference)
        fail(e,"field "+f.name+" cannot be copied to the inverse row");
      copy.push(f.name);
    }
    const own=ops.filter(o=>o.entity===e.name);
    for(const o of own)if(!INVERSE_LINK_KINDS.includes(o.behavior?.kind))fail(e,"links are only added and removed, not "+o.behavior?.kind);
    if(!own.some(o=>o.behavior.kind==="create")||!own.some(o=>o.behavior.kind==="delete"))fail(e,"needs an operation that adds and one that removes a link");
    plans.set(e.name,{entity:e.name,table:snake(e.name),source:l.source,target:l.target,kind:l.kind,
      pairs:Object.fromEntries(values.map(v=>[v,pairs[v]])),copy,linked:linked.name});
  }
  return plans;
}

/** CHECK, triggers and their functions, one set per link entity. */
export function inverseLinkSchema(ir){
  const out=[];
  for(const p of inverseLinkPlans(ir).values()){
    const t=q(p.entity),s=q(p.source),d=q(p.target),k=q(p.kind),fn="protocolia_inverse_"+snake(p.entity);
    const inverse=v=>"CASE "+v+" "+Object.entries(p.pairs).map(([a,b])=>"WHEN "+lit(a)+" THEN "+lit(b)).join(" ")+" END";
    const cols=[d,s,k,...p.copy.map(q)],vals=["NEW."+s,"NEW."+d,inverse("NEW."+k),...p.copy.map(c=>"NEW."+q(c))];
    out.push("ALTER TABLE "+t+" ADD CONSTRAINT "+snake(p.entity)+"_not_self CHECK ("+s+" <> "+d+");");
    out.push("CREATE OR REPLACE FUNCTION "+fn+"() RETURNS trigger LANGUAGE plpgsql AS $protocolia$\nBEGIN\n"+
      "  IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;\n"+
      "  IF TG_OP = 'INSERT' THEN\n"+
      "    INSERT INTO "+t+" ("+cols.join(", ")+") VALUES ("+vals.join(", ")+");\n"+
      "  ELSE\n"+
      "    DELETE FROM "+t+" WHERE "+s+" = OLD."+d+" AND "+d+" = OLD."+s+" AND "+k+" = "+inverse("OLD."+k)+";\n"+
      "  END IF;\n  RETURN NULL;\nEND\n$protocolia$;");
    out.push("CREATE TRIGGER "+fn+" AFTER INSERT OR DELETE ON "+t+" FOR EACH ROW EXECUTE FUNCTION "+fn+"();");
    out.push("CREATE OR REPLACE FUNCTION "+fn+"_frozen() RETURNS trigger LANGUAGE plpgsql AS $protocolia$\nBEGIN\n"+
      "  RAISE EXCEPTION 'link rows are added and removed, never changed' USING ERRCODE = '23514';\nEND\n$protocolia$;");
    out.push("CREATE TRIGGER "+fn+"_frozen BEFORE UPDATE OF "+[s,d,k].join(", ")+" ON "+t+" FOR EACH ROW EXECUTE FUNCTION "+fn+"_frozen();");
  }
  return out;
}

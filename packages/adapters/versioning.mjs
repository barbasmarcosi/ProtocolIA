// S24 optimistic concurrency enforced by PostgreSQL.
// A @versioned document keeps document_version. Every UPDATE or DELETE of the
// document row requires the transaction's expected revision (taken from a
// strong If-Match header and stored in the transaction-local setting
// protocolia.if_match) to equal the current one, and bumps it. Every INSERT,
// UPDATE or DELETE of a @versionedBy child updates its document row, so the
// same check applies and stale drafts are invalidated whatever the write path.
// Served HTTP verb (same as transport-wire.mjs wireMethod); inlined because this module is sealed into the Passport runtime without imports.
const wireMethod=op=>op.wire?.method??op.method;
const id=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(v);
const fail=reason=>{throw Error("Unsupported versioned document: "+reason);};
const snake=v=>{if(!id(v))fail("identifier");return v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=v=>'"'+snake(v)+'"';
const WRITES=new Set(["create","patchFields","patchTogether","transition","delete","reset"]);
const READS=new Set(["get","listPage","queryPage","selectOne","health"]);
// Expected revision of the current transaction; '' means none was supplied.
export const EXPECTED_REVISION_SETTING="protocolia.if_match";

export function versionedDocuments(ir){
 const entities=ir.entities??[],ops=ir.operations??[];
 const roots=entities.filter(e=>e.versioned===true),children=entities.filter(e=>e.versionedBy!==undefined);
 if(!roots.length&&!children.length)return {roots:[],children:[]};
 for(const e of entities)if(e.versioned!==undefined&&e.versioned!==true)fail("versioned flag on "+e.name);
 for(const e of [...roots,...children])
  if(e.fields.some(f=>["documentVersion","document_version"].includes(f.name)))fail("reserved field on "+e.name);
 for(const r of roots){
  if(ops.some(o=>o.behavior?.createDetails?.versioned&&o.entity===r.name))fail("mixed document versioning on "+r.name);
  if(r.versionedBy!==undefined)fail("nested documents on "+r.name);
 }
 const plans=children.map(c=>{
  const fk=c.fields.find(f=>f.name===c.versionedBy),parent=roots.find(r=>r.name===fk?.reference?.target);
  if(!fk||!parent||fk.type!=="string"||!fk.required||fk.nullable||fk.reference.onDelete!=="restrict")fail("child reference "+c.name+"."+c.versionedBy);
  return {child:c,fk,parent};
 });
 const document=new Map([...roots.map(r=>[r.name,{root:r}]),...plans.map(x=>[x.child.name,x])]);
 for(const o of ops){
  const scope=document.get(o.entity),kind=o.behavior?.kind;
  if(!scope){if(o.precondition!==undefined)fail("unexpected precondition on "+o.name);continue;}
  if(READS.has(kind)){if(o.precondition!==undefined)fail("precondition on read "+o.name);continue;}
  if(!WRITES.has(kind))fail("write kind "+kind+" on "+o.entity);
  const plan=plans.find(x=>x.child.name===o.entity);
  // Creating a document needs no revision; everything else names one.
  const required=!(kind==="create"&&!plan);
  if(required!==(o.precondition==="ifMatch"))fail((required?"missing":"unexpected")+" If-Match on "+o.name);
  if(required&&![412,428].every(s=>o.statuses?.includes(s)))fail("412/428 responses on "+o.name);
  if(plan){
   const changed=[o.behavior.field,...String(o.behavior.input??"").split(",")].filter(Boolean);
   if(changed.includes(plan.fk.name))fail("document reference is immutable on "+o.name);
  }
 }
 return {roots,children:plans};
}

export function versioningSql(ir){
 const {roots,children}=versionedDocuments(ir);
 const sql=[];
 const setting="current_setting('"+EXPECTED_REVISION_SETTING+"',true)";
 for(const [i,r] of [...roots].sort((a,b)=>a.name<b.name?-1:1).entries()){
  const fn="pia_revision_"+i,table=q(r.name);
  sql.push("ALTER TABLE "+table+" ADD COLUMN document_version INTEGER NOT NULL DEFAULT 1 CHECK (document_version BETWEEN 1 AND 2147483647);");
  // PZ428: no strong revision supplied; PZ412: stale revision. Within one
  // transaction the expected revision follows the bump, so several child
  // writes under one If-Match compose.
  sql.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE expected text := "+setting+"; BEGIN "+
   "IF expected IS NULL OR expected !~ '^[1-9][0-9]{0,9}$' THEN RAISE EXCEPTION USING ERRCODE='PZ428',MESSAGE='Document revision required'; END IF; "+
   "IF expected::bigint <> OLD.document_version THEN RAISE EXCEPTION USING ERRCODE='PZ412',MESSAGE='Stale document revision'; END IF; "+
   "IF TG_OP='DELETE' THEN RETURN OLD; END IF; "+
   "IF OLD.document_version = 2147483647 THEN RAISE EXCEPTION USING ERRCODE='PZ412',MESSAGE='Document revision exhausted'; END IF; "+
   "NEW.document_version := OLD.document_version + 1; "+
   "PERFORM set_config('"+EXPECTED_REVISION_SETTING+"', NEW.document_version::text, true); RETURN NEW; END; $pia$;");
  sql.push("CREATE TRIGGER "+fn+" BEFORE UPDATE OR DELETE ON "+table+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
  sql.push("CREATE TRIGGER "+fn+"_truncate BEFORE TRUNCATE ON "+table+" FOR EACH STATEMENT EXECUTE FUNCTION public.pia_revision_refuse_truncate();");
 }
 if(roots.length)sql.unshift("CREATE FUNCTION public.pia_revision_refuse_truncate() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ BEGIN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Versioned documents cannot be truncated'; END; $pia$;");
 for(const [i,{child,fk,parent}] of [...children].sort((a,b)=>a.child.name<b.child.name?-1:1).entries()){
  const fn="pia_revision_child_"+i,table=q(child.name),key=q(fk.name);
  const touch=row=>"UPDATE "+q(parent.name)+" SET document_version = document_version WHERE "+q(parent.publicIdentity)+" = "+row+"."+key+"; ";
  sql.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ BEGIN "+
   "IF TG_OP='UPDATE' AND NEW."+key+" IS DISTINCT FROM OLD."+key+" THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Document reference is immutable'; END IF; "+
   "IF TG_OP='DELETE' THEN "+touch("OLD")+"RETURN OLD; END IF; "+touch("NEW")+"RETURN NEW; END; $pia$;");
  // Touching the document row runs its revision trigger: check and bump.
  sql.push("CREATE TRIGGER "+fn+" BEFORE INSERT OR UPDATE OR DELETE ON "+table+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
  sql.push("CREATE TRIGGER "+fn+"_truncate BEFORE TRUNCATE ON "+table+" FOR EACH STATEMENT EXECUTE FUNCTION public.pia_revision_refuse_truncate();");
 }
 return sql;
}

// Strong If-Match "<n>" to the transaction setting value; '' when absent.
// Weak, lists and malformed values are 400 so they never reach the database.
export function expectedRevision(header){
 if(header===undefined||header===null)return "";
 if(typeof header!=="string"||!/^"[1-9][0-9]{0,9}"$/.test(header)||Number(header.slice(1,-1))>2147483647)return null;
 return header.slice(1,-1);
}

const resolve=(api,s)=>{let v=s;for(let i=0;i<8&&v?.$ref;i++){const m=/^#\/components\/schemas\/([^/]+)$/.exec(v.$ref);v=m?api?.components?.schemas?.[m[1]]:undefined;}return v;};
// The wire must expose the revision on reads and require it on writes.
export function assertVersionedWire(ir,api){
 const {roots,children}=versionedDocuments(ir);
 const names=new Set([...roots.map(r=>r.name),...children.map(c=>c.child.name)]);
 for(const o of ir.operations){
  if(!names.has(o.entity))continue;
  const ep=api?.paths?.[o.path]?.[wireMethod(o).toLowerCase()];
  if(!ep)fail("missing OpenAPI operation "+o.name);
  const header=(ep.parameters??[]).map(p=>p.$ref?resolve(api,p):p).find(p=>p?.in==="header"&&String(p.name).toLowerCase()==="if-match");
  if((o.precondition==="ifMatch")!==(header?.required===true))fail("If-Match wire of "+o.name);
  if(roots.some(r=>r.name===o.entity)&&["get","listPage"].includes(o.behavior.kind)&&o.responseMapping===undefined){
   let body=resolve(api,ep.responses?.["200"]?.content?.["application/json"]?.schema);
   if(o.behavior.kind==="listPage")body=resolve(api,resolve(api,body?.properties?.items)?.items);
   const v=resolve(api,body?.properties?.documentVersion);
   if(v?.type!=="integer"||!body.required?.includes("documentVersion"))fail("documentVersion on "+o.name);
  }
 }
}

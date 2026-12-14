/**
 * Portable semantic binding for a partitioned non-overlap invariant.
 * PostgreSQL exclusion arbitrates concurrent inserts; no check-then-write race.
 * This initial profile deliberately excludes alternate writers and scoped auth.
 */
const name=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(n);
const snake=n=>{if(!name(n))throw Error("Unsafe interval identifier");return n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const plain=f=>f&&f.required===true&&f.nullable===false&&f.unique===false&&
 !f.ownerManaged&&!f.readCapability&&f.initial===undefined&&!f.fixedInitial&&
 !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&
 !f.requiredWhen&&!f.forbidWhen&&!f.afterField;
const bound=f=>Number.isInteger(f.min)&&Number.isInteger(f.max)&&
 f.min>=-2147483648&&f.max<=2147483647&&f.min<=f.max;
export function intervalExclusionSql(ir){
 const entities=ir.entities??[],rules=entities.filter(e=>e.nonOverlapping!==undefined);
 if(!rules.length)return [];
 const ops=ir.operations??[],grouped=rules.filter(e=>Object.hasOwn(e.nonOverlapping??{},"group")||Object.hasOwn(e.nonOverlapping??{},"members")||Object.hasOwn(e.nonOverlapping??{},"absentMember")),local=rules.filter(e=>!grouped.includes(e));
 if(entities.some(e=>e.recipientIdentity||e.overdueAlert||e.fields.some(f=>f.ownerManaged||f.readCapability))||
    ops.some(o=>!["create","get","listPage","delete","health",...(local.length?[]:["patchFields","view","reset","importRecords","exportRecords"])].includes(o.behavior?.kind)||
      Object.keys(o.behavior).some(k=>!(o.behavior.kind==="patchFields"?["kind","field","input"]:o.behavior.kind==="reset"?["kind","reset"]:["kind"]).includes(k))||typeof o.capability!=="string"||
      (o.behavior.kind!=="health"&&o.capability==="public")||
      o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))
   throw Error("Unsupported mixed interval write/authorization profile");
 const sql=["CREATE EXTENSION IF NOT EXISTS btree_gist;"];
 for(const entity of local){
  const rule=entity.nonOverlapping,fields=entity.fields;
  if(!rule||Object.getPrototypeOf(rule)!==Object.prototype||
     Object.keys(rule).sort().join(",")!=="endExclusive,partition,start"||
     !Array.isArray(rule.partition)||rule.partition.length<1||rule.partition.length>2)
    throw Error("Invalid interval shape");
  const names=[...rule.partition,rule.start,rule.endExclusive];
  if(names.some(n=>!name(n)||n===entity.publicIdentity)||
     new Set(names.map(snake)).size!==names.length)throw Error("Invalid interval fields");
  const find=n=>fields.find(f=>f.name===n);
  const keys=rule.partition.map(find),start=find(rule.start),end=find(rule.endExclusive);
  if(keys.some(f=>!plain(f)||f.type!=="string"||f.greaterThanField||
     (!f.choices&&(!Number.isInteger(f.minLength)||f.minLength<1||!Number.isInteger(f.maxLength)||f.maxLength>120||f.minLength>f.maxLength)))||
     !plain(start)||!plain(end)||start.type!=="int32"||end.type!=="int32"||
     !bound(start)||!bound(end)||start.reference||end.reference||start.greaterThanField||
     end.greaterThanField!==start.name||entity.uniqueWhen)
    throw Error("Interval requires non-null persisted partition keys and bounded ordered integer endpoints");
  const creates=ops.filter(o=>o.entity===entity.name&&o.behavior.kind==="create");
  if(creates.length!==1||creates[0].method!=="POST"||
     ![201,400,401,403,409].every(n=>creates[0].statuses?.includes(n)))
    throw Error("Interval requires one protected create with conflict response");
  const table=snake(entity.name),constraint="ex_"+table+"_interval";
  if(constraint.length>63)throw Error("Interval constraint identifier too long");
  sql.push("ALTER TABLE "+table+" ADD CONSTRAINT "+constraint+
    " EXCLUDE USING gist ("+rule.partition.map(n=>snake(n)+" WITH =").join(",")+
    ",int4range("+snake(start.name)+","+snake(end.name)+",'[)') WITH &&);");
 }
 return [...sql,...sharedIntervals(ir,grouped)];
}

/**
 * Shared exclusion domain: normalized occupancy is a transactional
 * database-maintained projection of immutable direct or one-hop sources.
 * All participants use the same scope reference and finite member alphabet.
 */
function sharedIntervals(ir,participants){
 if(!participants.length)return [];
 const entities=ir.entities,ops=ir.operations,byName=new Map(entities.map(e=>[e.name,e]));
 const groups=new Map(),protectedFields=new Map(),checks=new Map(),sql=[];
 const q=n=>'"'+snake(n)+'"';
 const literal=s=>"'"+s+"'"; // all values validated below
 const protect=(e,fields)=>{
  const current=protectedFields.get(e.name)??new Set([e.publicIdentity]);
  fields.forEach(n=>current.add(n));protectedFields.set(e.name,current);
 };
 const field=(e,n)=>e.fields.find(f=>f.name===n);
 const boundedText=f=>f&&f.type==="string"&&f.required===true&&f.nullable===false&&
   Number.isInteger(f.minLength)&&f.minLength>=1&&Number.isInteger(f.maxLength)&&f.maxLength<=120&&
   f.minLength<=f.maxLength&&!f.choices&&!f.pattern;
 const identity=e=>{const f=field(e,e.publicIdentity);return boundedText(f)&&f.unique===true&&!f.reference;};
 const simpleReference=(f,target)=>plain(f)&&boundedText(f)&&f.reference?.onDelete==="restrict"&&f.reference.target===target.name&&identity(target)&&
   f.minLength===field(target,target.publicIdentity).minLength&&f.maxLength===field(target,target.publicIdentity).maxLength;
 const authorities=e=>{
  const list=ops.filter(o=>o.entity===e.name),create=list.filter(o=>o.behavior.kind==="create"),reads=list.filter(o=>["get","listPage"].includes(o.behavior.kind));
  if(create.length!==1||create[0].method!=="POST"||![201,400,401,403,409].every(n=>create[0].statuses?.includes(n))||
    reads.length!==2||new Set(reads.map(o=>o.behavior.kind)).size!==2||new Set(reads.map(o=>o.capability)).size!==1||
    list.some(o=>o.behavior.kind==="delete"&&o.capability!==create[0].capability))
   throw Error("Shared interval requires explicit consistent read/write authority");
  return [reads[0].capability,create[0].capability];
 };
 for(const e of [...participants].sort((a,b)=>a.name.localeCompare(b.name))){
  const r=e.nonOverlapping;
  if(!r||Object.getPrototypeOf(r)!==Object.prototype||
    !["endExclusive,group,members,partition,start","absentMember,endExclusive,group,members,partition,start"].includes(Object.keys(r).sort().join(","))||
    typeof r.group!=="string"||!/^[a-z][a-z0-9_]{0,23}$/.test(r.group)||
    typeof r.members!=="string"||!/^[A-Z]{1,12}$/.test(r.members)||new Set(r.members).size!==r.members.length||
    !Array.isArray(r.partition)||r.partition.length!==2||!name(r.partition[0])||!identity(e)||e.uniqueWhen)
   throw Error("Invalid shared interval shape");
  const scope=field(e,r.partition[0]),parent=byName.get(scope?.reference?.target);
  if(!parent||parent===e||!simpleReference(scope,parent)||scope.name===e.publicIdentity)
   throw Error("Shared interval requires a checked common scope identity");
  const paths=[r.partition[1],r.start,r.endExclusive].map(x=>typeof x==="string"?x.split("."):[]);
  if(paths.some(p=>p.length<1||p.length>2||p.some(n=>!name(n)))||
     new Set(paths.map(p=>p.length===2?p[0]:"")).size!==1)
   throw Error("Shared interval paths must resolve through one common reference or directly");
  const link=paths[0].length===2?field(e,paths[0][0]):undefined;
  const source=link?byName.get(link.reference?.target):e;
  if(!source||(paths[0].length===2&&(!link||source===e||source===parent||!simpleReference(link,source)||source.nonOverlapping!==undefined)))
   throw Error("Invalid shared interval source reference");
  const [days,start,end]=paths.map(p=>field(source,p[p.length-1]));
  // The opt-out symbol is explicit and outside the occupancy alphabet. Only
  // a referenced immutable source may have no interval. Both endpoints must
  // be optional together; PostgreSQL enforces their presence or absence.
  const absent=r.absentMember;
  if(Object.hasOwn(r,"absentMember")&&(!link||typeof absent!=="string"||!/^[A-Z]$/.test(absent)||r.members.includes(absent)))
   throw Error("Invalid absent interval member");
  const endpoint=f=>plain(absent===undefined?f:f&&{...f,required:true})&&
   (absent===undefined||f.required===false);
  const dayText=boundedText(absent===undefined?days:days&&{...days,pattern:undefined});
  if(!plain(days)||!dayText||days.reference||days.greaterThanField||days.maxLength>r.members.length||
    !endpoint(start)||!endpoint(end)||start.type!=="int32"||end.type!=="int32"||
    !bound(start)||!bound(end)||start.reference||end.reference||start.greaterThanField||end.greaterThanField!==start.name||
    new Set([days.name,start.name,end.name]).size!==3||
    (!link&&[days.name,start.name,end.name].includes(scope.name)))
   throw Error("Invalid shared interval member set or endpoints");
  const [read,write]=authorities(e);
  if(link&&authorities(source)[0]!==read)throw Error("Shared interval source read authority mismatch");
  const signature=JSON.stringify([parent.name,r.members,read,write]);
  const g=groups.get(r.group)??{signature,members:r.members,items:[]};
  if(g.signature!==signature)throw Error("Shared interval group scope, alphabet or authority mismatch");
  g.items.push({e,scope,source,link,days,start,end,absent});groups.set(r.group,g);
  protect(e,[scope.name,...(link?[link.name]:[days.name,start.name,end.name])]);
  protect(source,[days.name,start.name,end.name]);
  const checkKey=source.name+":"+days.name;
  if(checks.has(checkKey)&&(checks.get(checkKey).alphabet!==r.members||checks.get(checkKey).absent!==absent||checks.get(checkKey).start.name!==start.name||checks.get(checkKey).end.name!==end.name))throw Error("Conflicting shared interval member or endpoint declarations");
  checks.set(checkKey,{source,days,start,end,alphabet:r.members,absent});
 }
 if(ops.some(o=>o.behavior.kind==="patchFields"&&(!name(o.behavior.field)||!name(o.behavior.input)||protectedFields.get(o.entity)?.has(o.behavior.field))))
  throw Error("Shared interval source fields are immutable in this profile");
 // Resets may delete participants through their ordinary SQL triggers, but
 // may not mutate any immutable source field. Imports only target ordinary
 // source rows, never a projected participant or derived child.
 for(const op of ops){
  if(op.behavior.kind==="reset"&&(!Array.isArray(op.behavior.reset?.assignments)||op.behavior.reset.assignments.some(a=>protectedFields.get(op.entity)?.has(a.field))))
   throw Error("Reset cannot modify shared interval source fields");
  if(op.behavior.kind==="importRecords"&&(participants.some(e=>e.name===op.entity)||!ops.some(o=>o.entity===op.entity&&o.behavior.kind==="create"&&o.capability===op.capability)))
   throw Error("Import requires ordinary source create authority");
 }
 for(const {source,days,start,end,alphabet,absent} of checks.values()){
  const col=q(days.name),constraint="ck_"+snake(source.name)+"_"+snake(days.name)+"_members";
  if(constraint.length>63)throw Error("Shared interval check identifier too long");
  const unique=[...alphabet].map(c=>"length("+col+")-length(replace("+col+","+literal(c)+",''))<=1");
  const valid="length("+col+")>0 AND translate("+col+","+literal(alphabet)+",'')='' AND "+unique.join(" AND ");
  const endpoints=q(start.name)+" IS NOT NULL AND "+q(end.name)+" IS NOT NULL AND "+q(end.name)+">"+q(start.name);
  const predicate=absent===undefined?valid:
    "(("+col+"="+literal(absent)+" AND "+q(start.name)+" IS NULL AND "+q(end.name)+" IS NULL) OR ("+valid+" AND "+endpoints+"))";
  sql.push("ALTER TABLE "+q(source.name)+" ADD CONSTRAINT "+constraint+" CHECK ("+predicate+");");
 }
 const tableNames=new Set(entities.map(e=>snake(e.name)));
 if(tableNames.size!==entities.length||entities.some(e=>snake(e.name).length>63||new Set(e.fields.map(f=>snake(f.name))).size!==e.fields.length||e.fields.some(f=>snake(f.name).length>63)))
  throw Error("Shared interval identifier collision");
 let idx=0;
 for(const [group,g] of groups){
  if(g.items.length<2)throw Error("Shared interval group requires multiple entities");
  const table="pia_interval_"+group;
  if(tableNames.has(table))throw Error("Shared interval projection table collision");
  sql.push("CREATE TABLE public."+table+" (source_type text NOT NULL,source_id text NOT NULL,scope_key text NOT NULL,member text NOT NULL,slot int4range NOT NULL,PRIMARY KEY(source_type,source_id,member),EXCLUDE USING gist(scope_key WITH =,member WITH =,slot WITH &&));");
  for(const {e,scope,source,link,days,start,end,absent} of g.items){
   const fn="pia_interval_sync_"+idx++,kind=literal(snake(e.name)),key=q(e.publicIdentity);
   const extract=(row)=>link?
     "SELECT "+q(days.name)+","+q(start.name)+","+q(end.name)+" INTO v_members,v_start,v_end FROM public."+q(source.name)+" WHERE "+q(source.publicIdentity)+"="+row+"."+q(link.name)+" FOR SHARE; IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='23503', MESSAGE='Interval source missing'; END IF;":
     "v_members:="+row+"."+q(days.name)+"; v_start:="+row+"."+q(start.name)+"; v_end:="+row+"."+q(end.name)+";";
   const lock=scopeExpr=>"PERFORM pg_advisory_xact_lock(hashtext("+literal(table)+"),hashtext("+scopeExpr+")); ";
   const insert=lock("NEW."+q(scope.name))+"FOR i IN 1..length("+literal(g.members)+") LOOP v_member:=substring("+literal(g.members)+" from i for 1); IF position(v_member in v_members)>0 THEN INSERT INTO public."+table+" VALUES ("+kind+",NEW."+key+",NEW."+q(scope.name)+",v_member,int4range(v_start,v_end,'[)')); END IF; END LOOP;";
   const deleteExtract=absent===undefined?"":extract("OLD")+" ";
   const deleteGuard=absent===undefined?"IF NOT FOUND THEN RAISE EXCEPTION 'Interval projection missing'; END IF;":
     "IF v_members="+literal(absent)+" THEN IF FOUND THEN RAISE EXCEPTION 'Unexpected absent interval projection'; END IF; ELSE IF NOT FOUND THEN RAISE EXCEPTION 'Interval projection missing'; END IF; END IF;";
   const insertGuard=absent===undefined?"":"IF v_members="+literal(absent)+" THEN RETURN NEW; END IF; ";
   sql.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE v_members text; v_member text; v_start integer; v_end integer; i integer; BEGIN IF TG_OP='DELETE' THEN "+lock("OLD."+q(scope.name))+deleteExtract+"DELETE FROM public."+table+" WHERE source_type="+kind+" AND source_id=OLD."+key+"; "+deleteGuard+" RETURN OLD; END IF; "+extract("NEW")+" "+insertGuard+insert+" RETURN NEW; END; $pia$;");
   sql.push("CREATE TRIGGER "+fn+" AFTER INSERT OR DELETE ON "+q(e.name)+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
  }
 }
 let guardIndex=0;
 for(const [entity,fields] of protectedFields){
  const fn="pia_interval_guard_"+guardIndex++,condition=[...fields].map(n=>"NEW."+q(n)+" IS DISTINCT FROM OLD."+q(n)).join(" OR ");
  sql.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ BEGIN IF TG_OP='TRUNCATE' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Interval source cannot be truncated'; END IF; IF "+condition+" THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Interval source fields are immutable'; END IF; RETURN NEW; END; $pia$;");
  sql.push("CREATE TRIGGER "+fn+" BEFORE UPDATE ON "+q(entity)+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
  sql.push("CREATE TRIGGER "+fn+"_truncate BEFORE TRUNCATE ON "+q(entity)+" FOR EACH STATEMENT EXECUTE FUNCTION public."+fn+"();");
 }
 return sql;
}

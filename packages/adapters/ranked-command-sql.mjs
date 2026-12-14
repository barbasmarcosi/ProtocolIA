/** PostgreSQL lowering for a checked ranked command. Both HTTP targets
 * can call the same function from a SERIALIZABLE transaction. Authorization
 * remains the caller's obligation; no SECURITY DEFINER or caller grants.
 * The source descriptor cannot supply SQL or function names.
 */
import {bindRankedCommandWire} from "./ranked-command-wire.mjs";
const fail=x=>{throw Error("Unsupported ranked SQL: "+x);};
const literal=x=>"'"+x.replaceAll("'","''")+"'";
const path=at=>"p_input #> ARRAY["+at.map(literal).join(",")+"]";
const text=at=>"("+path(at)+") #>> '{}'";
const assertion=(condition,code,message)=>"IF NOT COALESCE(("+condition+"),false) THEN RAISE EXCEPTION USING ERRCODE="+literal(code)+",MESSAGE="+literal(message)+"; END IF;";
const replace=(sql,args)=>sql.replace(/\$([1-9][0-9]*)\b/g,(_,n)=>{if(!args[Number(n)-1])fail("unbound SQL parameter");return "("+args[Number(n)-1]+")";});
export function rankedCommandSql(ir,name,api){
 const w=bindRankedCommandWire(ir,name,api),p=w.plan;
 const functionName="pia_ranked_"+name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 if(functionName.length>63||!/^pia_ranked_[a-z0-9_]+$/.test(functionName))fail("function name");
 const declarations=["v_count bigint","v_keys text[]","v_locked text","v_created jsonb","v_result jsonb"];
 const roleVars=new Map(p.roles.map((r,i)=>[r.alias,"v_role_"+i]));
 const amounts=new Map(p.parameters.map((a,i)=>[a.name,"v_amount_"+i]));
 for(const v of roleVars.values())declarations.push(v+" text");
 for(const v of amounts.values())declarations.push(v+" numeric");
 const lines=[assertion("current_setting('transaction_isolation') = 'serializable'","P0409","Ranked transaction requires serializable isolation")];
 function check(t,at){
  const v=at.length?"("+path(at)+")":"p_input";
  if(t.param){
   const a=t.param,s="("+text(at)+")";
   const checks=a.type==="int32"?[
    assertion("jsonb_typeof("+v+") = 'number'","P0400","Invalid integer criterion"),
    assertion(s+"::numeric = trunc("+s+"::numeric) AND "+s+"::numeric BETWEEN "+a.min+" AND "+a.max,"P0400","Integer criterion bounds")
   ]:a.type==="decimal"?[assertion("jsonb_typeof("+v+") = 'string'","P0400","Invalid amount type")]:[
    assertion("jsonb_typeof("+v+") = 'string' AND char_length("+s+") BETWEEN "+a.minLength+" AND "+a.maxLength,"P0400","Invalid text criterion")
   ];
   if(t.required)lines.push(...checks);else lines.push("IF "+v+" IS NOT NULL THEN",...checks,"END IF;");
   return;
  }
  const keys=Object.keys(t.children);
  lines.push(assertion("jsonb_typeof("+v+") = 'object'","P0400","Invalid command object"));
  lines.push(assertion("NOT EXISTS (SELECT 1 FROM jsonb_object_keys("+v+") AS k(key) WHERE k.key <> ALL(ARRAY["+keys.map(literal).join(",")+"]))","P0400","Unknown command property"));
  for(const [n,c] of Object.entries(t.children))check(c,[...at,n]);
 }
 check(w.request,[]);
 for(const a of p.parameters){
  const m=w.amountBindings.find(b=>b.name===a.name),s="("+text(m.path)+")",v=amounts.get(a.name);
  const whole=a.precision-a.scale;
  const pattern="^-?(0|[1-9][0-9]{0,"+Math.max(0,whole-1)+"})"+(a.scale?"([.][0-9]{1,"+a.scale+"})?":"")+"$";
  lines.push(assertion("char_length("+s+") <= "+(a.precision+a.scale+3)+" AND "+s+" ~ "+literal(pattern),"P0400","Invalid exact amount"));
  lines.push(v+" := "+s+"::numeric;");
  lines.push(assertion(v+" BETWEEN "+a.min+" AND "+a.max,"P0400","Amount bounds"));
 }
 for(const r of p.roles){
  const v=roleVars.get(r.alias);
  if(r.alternatives){
   const bindings=w.roleBindings.find(x=>x.alias===r.alias).bindings;
   for(let i=0;i<r.alternatives.length;i++){
    const a=r.alternatives[i],names=a.parameters.map(x=>x.name);
    const predicate=bindings.map(b=>"("+path(b.path)+") IS "+(names.includes(b.name)?"NOT ":"")+"NULL").join(" AND ");
    lines.push((i?"ELSIF ":"IF ")+predicate+" THEN");
    const args=a.parameters.map(x=>"("+text(bindings.find(b=>b.name===x.name).path)+")"+(x.type==="int32"?"::numeric::integer":""));
    lines.push("SELECT identity,matched INTO "+v+",v_count FROM ("+replace(a.nest,args)+") AS chosen;");
    lines.push(assertion("FOUND AND "+v+" IS NOT NULL","P0404","Selection missing"));
    if(a.position==="only")lines.push(assertion("v_count = 1","P0409","Selection ambiguous"));
   }
   lines.push("ELSE RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid selection alternative'; END IF;");
  }else{
   lines.push("SELECT identity INTO "+v+" FROM ("+replace(r.resolveSql.nest,[roleVars.get(r.from.role)])+") AS linked;");
   lines.push(assertion("FOUND AND "+v+" IS NOT NULL","P0404","Reference missing"));
  }
 }
 for(const lock of p.locks){
  lines.push("v_keys := ARRAY(SELECT DISTINCT x FROM unnest(ARRAY["+lock.roles.map(r=>roleVars.get(r)).join(",")+"]) AS keys(x));");
  lines.push("v_count := 0; FOR v_locked IN "+replace(lock.nest,["v_keys"])+" LOOP v_count := v_count + 1; END LOOP;");
  lines.push(assertion("v_count = cardinality(v_keys)","P0409","Lock set changed"));
 }
 for(const u of p.updates){
  const args=[roleVars.get(u.role),...u.fields.map(f=>f.amount.one?"1":amounts.get(f.amount.parameter))];
  lines.push("WITH changed AS ("+replace(u.nest,args)+") SELECT count(*) INTO v_count FROM changed;");
  lines.push(assertion("v_count = 1","P0409","Effect invariant"));
 }
 for(const u of p.textUpdates){
  const args=u.bindings.map(b=>b.role?roleVars.get(b.role):amounts.get(b.parameter));
  lines.push("WITH changed AS ("+replace(u.nest,args)+") SELECT count(*) INTO v_count FROM changed;");
  lines.push(assertion("v_count = 1","P0409","Text effect invariant"));
 }
 const args=p.create.bindings.map(b=>b.kind==="role"?roleVars.get(b.role):amounts.get(b.parameter));
 lines.push("WITH created AS ("+replace(p.create.nest,args)+") SELECT result INTO v_created FROM created;");
 lines.push(assertion("FOUND AND v_created IS NOT NULL","P0409","Authored row missing"));
 lines.push("SELECT result INTO v_result FROM ("+replace(p.result.nest,[roleVars.get(p.result.role)])+") AS projected;");
 lines.push(assertion("FOUND AND v_result IS NOT NULL","P0409","Result missing"));
 lines.push("RETURN jsonb_build_object("+literal(p.result.roleKey)+",v_result,"+literal(p.result.createdKey)+",v_created);");
 // Default PUBLIC function privileges are explicitly removed. Actual service
 // grants are a deployment concern. No transaction control inside the function.
 const qualified='public."'+functionName+'"';
 const ddl="CREATE FUNCTION "+qualified+"(p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia_ranked$\nDECLARE\n"+declarations.join(";\n")+";\nBEGIN\n"+lines.join("\n")+"\nEND;\n$pia_ranked$;\nREVOKE ALL ON FUNCTION "+qualified+"(jsonb) FROM PUBLIC;";
 return {functionName,ddl,requiredCapabilities:p.requiredCapabilities,serverOwnedEntity:p.create.serverOwned?p.create.entity:undefined,commandCapability:p.capability,
  isolation:"serializable",retry:{sqlstates:["40001","40P01"],maxAttempts:3,unknownCommit:"do-not-retry"},
  errors:{P0400:400,P0404:404,P0409:409},nest:"SELECT "+qualified+"($1::jsonb) AS result",spring:"SELECT "+qualified+"(CAST(:input AS jsonb)) AS result"};
}

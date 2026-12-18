// F4: declared derivations on rows under shared access. A closed, typed
// expression language (no free SQL) computes a stored value from the row,
// from records it references (up to three hops), from sums over the rows that
// reference it, and from quantities converted between units of one declared
// family. Each expression is compiled once to PostgreSQL and run by a
// function that both runtimes call, so a create of a document with its lines
// (@createDetails), the values derived on it, the conditions it must meet
// (@require) and a recomputation of a stored row (behavior "recompute") are
// one transaction that never depends on the target language.
//
// Grammar:
//   expr    := or
//   or      := and ("or" and)*          and := not ("and" not)*
//   not     := "not" not | cmp          cmp := add (("="|"!="|"<"|"<="|">"|">=") add)?
//   add     := mul (("+"|"-") mul)*     mul := unary (("*"|"/") unary)*
//   unary   := "-" unary | atom
//   atom    := number | 'text' | true | false | path | "(" expr ")"
//            | sum(Entity.field = path : expr)          rows of Entity whose field names this value
//            | convert(quantity, unit, unit)            quantity measured in the first unit, in the second
//            | convertible(unit, unit)                  both units belong to one family
//   path    := name ("." name)*                         each step but the last follows a reference
// A number is exact (PostgreSQL numeric); a stored result is rounded half away
// from zero to the scale of its field, and a result without a value (a step
// that names nothing, units of two families) refuses the whole write.
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const snake=v=>{if(typeof v!=="string"||!NAME.test(v))throw Error("Unsafe derivation identifier "+JSON.stringify(v));return v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=v=>'"'+snake(v)+'"';
const fail=why=>{throw Error("Invalid derivation: "+why);};
export const DERIVATION_LIMIT=Object.freeze({length:600,nodes:80,hops:3,derive:12,require:8,sums:6});

/** A unit family declaration ("g=1,kg=1000|ml=1,l=1000|unit=1"), checked. */
export function unitScale(spec){
  if(typeof spec!=="string"||spec.length>400)fail("unit scale");
  const out={};
  spec.split("|").forEach((family,i)=>{
    const pairs=family.split(",");
    if(!pairs.length||pairs.length>12)fail("unit family");
    for(const pair of pairs){
      const m=/^([A-Za-z][A-Za-z0-9_]{0,15})=(0|[1-9][0-9]{0,11})(?:\.([0-9]{1,6}))?$/.exec(pair.trim());
      if(!m||out[m[1]]||(m[2]==="0"&&!m[3]))fail("unit "+JSON.stringify(pair));
      out[m[1]]={family:i,factor:m[2]+(m[3]?"."+m[3]:"")};
    }
  });
  if(!Object.keys(out).length)fail("unit scale");
  return out;
}

function tokenize(text){
  if(typeof text!=="string"||!text.trim()||text.length>DERIVATION_LIMIT.length)fail("expression length");
  const tokens=[];let i=0;
  while(i<text.length){
    const c=text[i];
    if(/\s/.test(c)){i++;continue;}
    let m;
    if((m=/^(?:<=|>=|!=|[=<>+\-*/().,:])/.exec(text.slice(i)))){tokens.push({t:"op",v:m[0]});i+=m[0].length;continue;}
    if((m=/^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,12})?/.exec(text.slice(i)))){tokens.push({t:"num",v:m[0]});i+=m[0].length;continue;}
    if((m=/^[A-Za-z][A-Za-z0-9_]{0,63}/.exec(text.slice(i)))){tokens.push({t:"name",v:m[0]});i+=m[0].length;continue;}
    if((m=/^'([A-Za-z0-9_ .\/+-]{0,60})'/.exec(text.slice(i)))){tokens.push({t:"text",v:m[1]});i+=m[0].length;continue;}
    fail("unexpected "+JSON.stringify(text.slice(i,i+12)));
  }
  return tokens;
}
/** Parses an expression to a small tree; refuses anything outside the grammar. */
export function parseExpression(text){
  const tokens=tokenize(text);let p=0,nodes=0;
  const node=x=>{if(++nodes>DERIVATION_LIMIT.nodes)fail("expression size");return x;};
  const peek=v=>tokens[p]&&(v===undefined||tokens[p].v===v)?tokens[p]:undefined;
  const take=v=>{const t=tokens[p];if(!t||(v!==undefined&&t.v!==v))fail("expected "+(v??"a term")+" in "+JSON.stringify(text));p++;return t;};
  const keyword=w=>tokens[p]?.t==="name"&&tokens[p].v===w;
  const path=()=>{const steps=[take().v];if(!NAME.test(steps[0]))fail("path");while(peek(".")){take(".");const t=take();if(t.t!=="name")fail("path");steps.push(t.v);}
    if(steps.length>DERIVATION_LIMIT.hops+1)fail("path longer than "+DERIVATION_LIMIT.hops+" references");return node({k:"path",steps});};
  const or=()=>{let l=and();while(keyword("or")){p++;l=node({k:"bool",op:"or",l,r:and()});}return l;};
  const and=()=>{let l=not();while(keyword("and")){p++;l=node({k:"bool",op:"and",l,r:not()});}return l;};
  const not=()=>{if(keyword("not")){p++;return node({k:"not",e:not()});}return cmp();};
  const cmp=()=>{const l=add();const t=tokens[p];if(t?.t==="op"&&["=","!=","<","<=",">",">="].includes(t.v)){p++;return node({k:"cmp",op:t.v,l,r:add()});}return l;};
  const add=()=>{let l=mul();while(peek("+")||peek("-")){const op=take().v;l=node({k:"arith",op,l,r:mul()});}return l;};
  const mul=()=>{let l=unary();while(peek("*")||peek("/")){const op=take().v;l=node({k:"arith",op,l,r:unary()});}return l;};
  const unary=()=>{if(peek("-")){take("-");return node({k:"neg",e:unary()});}return atom();};
  const atom=()=>{
    const t=tokens[p];
    if(!t)fail("unexpected end of "+JSON.stringify(text));
    if(t.t==="num"){p++;return node({k:"num",v:t.v});}
    if(t.t==="text"){p++;return node({k:"text",v:t.v});}
    if(t.v==="("){p++;const e=or();take(")");return e;}
    if(t.t!=="name")fail("unexpected "+t.v);
    if(t.v==="true"||t.v==="false"){p++;return node({k:"boolean",v:t.v==="true"});}
    if(t.v==="sum"&&tokens[p+1]?.v==="("){
      // sum(E.ref = path [, E.field = expression]* : body): the rows of E that
      // reference the record at path and match every further equality.
      p+=2;const entity=take().v;take(".");const field=take().v;take("=");const of=path();
      const also=[];
      while(peek(",")){take(",");const e2=take().v;if(e2!==entity)fail("sum conditions name "+entity);take(".");const f2=take().v;take("=");also.push({field:f2,value:add()});}
      if(also.length>3)fail("sum conditions");
      take(":");const body=or();take(")");
      return node({k:"sum",entity,field,of,also,body});
    }
    if(t.v==="now"&&tokens[p+1]?.v==="("&&tokens[p+2]?.v===")"){p+=3;return node({k:"now"});}
    // optional(expression): a derivation that may store nothing (null).
    if(t.v==="optional"&&tokens[p+1]?.v==="("){p+=2;const e=or();take(")");return node({k:"optional",e});}
    // coalesce(value, fallback): the value, or the fallback where it is empty.
    if(t.v==="coalesce"&&tokens[p+1]?.v==="("){p+=2;const a=or();take(",");const b=or();take(")");return node({k:"coalesce",a,b});}
    // if(condition, then, otherwise): both branches of one type.
    if(t.v==="if"&&tokens[p+1]?.v==="("){p+=2;const c=or();take(",");const a=or();take(",");const b=or();take(")");return node({k:"if",c,a,b});}
    // year(time, zone) and month(time, zone): the calendar of a time zone.
    if((t.v==="year"||t.v==="month")&&tokens[p+1]?.v==="("){
      p+=2;const time=path();take(",");const zone=tokens[p]?.t==="text"?(p++,node({k:"text",v:tokens[p-1].v})):path();take(")");
      return node({k:"calendar",part:t.v,time,zone});
    }
    if((t.v==="convert"||t.v==="convertible")&&tokens[p+1]?.v==="("){
      p+=2;const args=[path()];while(peek(",")){take(",");args.push(path());}take(")");
      if(args.length!==(t.v==="convert"?3:2))fail(t.v+" arguments");
      return node({k:t.v,args});
    }
    return path();
  };
  const tree=or();
  if(p!==tokens.length)fail("trailing "+JSON.stringify(tokens[p].v));
  return tree;
}

const byName=ir=>new Map((ir.entities??[]).map(e=>[e.name,e]));
const keyOf=e=>e.fields.find(f=>f.name===e.publicIdentity);
const sqlType=f=>f.type==="int32"?"integer":f.type==="decimal"?"numeric":f.type==="boolean"?"boolean":f.type==="utcDateTime"?"timestamptz":"text";
const unitCase=(sql,scale,what)=>"(CASE "+sql+Object.entries(scale).map(([u,s])=>" WHEN '"+u+"' THEN "+(what==="family"?s.family:s.factor+"::numeric")).join("")+" ELSE NULL END)";

/** Types an expression in the context of an entity's row, and compiles it to
 * SQL where `alias` names that row. Answers {sql,type,scale?,unit?}. */
export function compileExpression(ir,entityName,tree,alias="t0",depth=0){
  const entities=byName(ir);
  let n=0;const fresh=()=>"d"+depth+"_"+(n++);
  const resolve=(entity,steps,from)=>{
    const e=entities.get(entity);if(!e)fail("entity "+entity);
    const f=e.fields.find(x=>x.name===steps[0]);
    if(!f||f.type==="object"||f.type==="list")fail("unknown field "+entity+"."+steps[0]);
    if(steps.length===1)return {sql:from+"."+q(f.name),field:f};
    if(!f.reference)fail(entity+"."+f.name+" is not a reference");
    const target=entities.get(f.reference.target),key=keyOf(target),a=fresh();
    const inner=resolve(target.name,steps.slice(1),a);
    return {sql:"(SELECT "+inner.sql+" FROM "+q(target.name)+" "+a+" WHERE "+a+"."+q(key.name)+" = "+from+"."+q(f.name)+")",field:inner.field};
  };
  const typed=f=>f.unitScale?{type:"unit",scale:f.unitScale}:
    f.type==="int32"?{type:"number",scale:0}:f.type==="decimal"?{type:"number",scale:f.decimal?.scale}:
    f.type==="boolean"?{type:"boolean"}:f.type==="string"?{type:"text"}:f.type==="utcDateTime"?{type:"time"}:fail("a "+f.type+" cannot take part in a derivation");
  const sameScale=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const go=t=>{
    switch(t.k){
      case "num":return {sql:"("+t.v+"::numeric)",type:"number"};
      case "text":return {sql:"'"+t.v.replace(/'/g,"")+"'",type:"text"};
      case "boolean":return {sql:t.v?"TRUE":"FALSE",type:"boolean"};
      case "optional":{if(depth||t!==tree)fail("optional(...) is a whole derivation");return {...go(t.e),optional:true};}
      case "coalesce":{const x=go(t.a),y=go(t.b);
        if(x.type!==y.type||x.type==="unit"&&!sameScale(x.scale,y.scale))fail("coalesce(a, b) of one type");
        return {sql:"COALESCE("+x.sql+", "+y.sql+")",type:x.type,...(x.scale!==undefined?{scale:x.scale}:{})};}
      case "if":{const c=go(t.c),x=go(t.a),y=go(t.b);
        if(c.type!=="boolean"||x.type!==y.type||x.type==="unit"&&!sameScale(x.scale,y.scale))fail("if(boolean, a, b) of one type");
        return {sql:"(CASE WHEN "+c.sql+" THEN "+x.sql+" ELSE "+y.sql+" END)",type:x.type,...(x.scale!==undefined?{scale:x.scale}:{})};}
      // The transaction's own moment: one value for the whole document.
      case "now":return {sql:"now()",type:"time"};
      case "calendar":{
        const time=go(t.time),zone=go(t.zone);
        if(time.type!=="time"||zone.type!=="text")fail(t.part+"(time, zone)");
        if(t.zone.k==="text"&&!/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(t.zone.v))fail("time zone "+t.zone.v);
        return {sql:"(EXTRACT("+(t.part==="year"?"YEAR":"MONTH")+" FROM ("+time.sql+" AT TIME ZONE "+zone.sql+"))::numeric)",type:"number"};
      }
      case "path":{const r=resolve(entityName,t.steps,alias);return {sql:r.sql,...typed(r.field)};}
      case "neg":{const e=go(t.e);if(e.type!=="number")fail("negation of a "+e.type);return {sql:"(-"+e.sql+")",type:"number"};}
      case "arith":{const l=go(t.l),r=go(t.r);if(l.type!=="number"||r.type!=="number")fail(t.op+" of "+l.type+" and "+r.type);
        return {sql:"("+l.sql+" "+t.op+" "+(t.op==="/"?"NULLIF("+r.sql+", 0)":r.sql)+")",type:"number"};}
      case "cmp":{const l=go(t.l),r=go(t.r);
        const ok=l.type===r.type&&(l.type==="number"||l.type==="time"||["=","!="].includes(t.op))||[l.type,r.type].sort().join()==="text,unit"&&["=","!="].includes(t.op);
        if(!ok)fail("comparison of "+l.type+" and "+r.type);
        return {sql:"("+l.sql+" "+(t.op==="!="?"<>":t.op)+" "+r.sql+")",type:"boolean"};}
      case "bool":{const l=go(t.l),r=go(t.r);if(l.type!=="boolean"||r.type!=="boolean")fail(t.op+" of non-booleans");return {sql:"("+l.sql+" "+t.op.toUpperCase()+" "+r.sql+")",type:"boolean"};}
      case "not":{const e=go(t.e);if(e.type!=="boolean")fail("not of a "+e.type);return {sql:"(NOT "+e.sql+")",type:"boolean"};}
      case "sum":{
        const child=entities.get(t.entity),f=child?.fields.find(x=>x.name===t.field);
        if(!child||!f?.reference)fail("sum over "+t.entity+"."+t.field+": a reference");
        const of=resolve(entityName,t.of.steps,alias);
        if(of.field.type!==keyOf(entities.get(f.reference.target)).type)fail("sum key type");
        const a="s"+depth+"_"+(n++),body=compileExpression(ir,child.name,t.body,a,depth+1);
        if(body.type!=="number")fail("sum of a "+body.type);
        const where=[a+"."+q(f.name)+" = "+of.sql];
        for(const c of t.also??[]){
          const cf=child.fields.find(x=>x.name===c.field);if(!cf||cf.type==="object"||cf.type==="list")fail("sum condition on "+t.entity+"."+c.field);
          const left={sql:a+"."+q(cf.name),...typed(cf)},right=go(c.value);
          if(left.type!==right.type||left.type==="unit"&&!sameScale(left.scale,right.scale))fail("sum condition "+t.entity+"."+c.field+" of "+left.type+" and "+right.type);
          where.push(left.sql+" = "+right.sql);
        }
        return {sql:"COALESCE((SELECT SUM("+body.sql+") FROM "+q(child.name)+" "+a+" WHERE "+where.join(" AND ")+"), 0::numeric)",type:"number"};
      }
      case "convert":{
        const [qty,from,to]=t.args.map(go);
        if(qty.type!=="number"||from.type!=="unit"||to.type!=="unit"||!sameScale(from.scale,to.scale))fail("convert(quantity, unit, unit) of one unit family");
        return {sql:"(CASE WHEN "+unitCase(from.sql,from.scale,"family")+" = "+unitCase(to.sql,to.scale,"family")+" THEN "+qty.sql+" * "+unitCase(from.sql,from.scale,"factor")+" / "+unitCase(to.sql,to.scale,"factor")+" ELSE NULL END)",type:"number"};
      }
      case "convertible":{
        const [a,b]=t.args.map(go);
        if(a.type!=="unit"||b.type!=="unit"||!sameScale(a.scale,b.scale))fail("convertible(unit, unit) of one unit declaration");
        return {sql:"COALESCE("+unitCase(a.sql,a.scale,"family")+" = "+unitCase(b.sql,b.scale,"family")+", FALSE)",type:"boolean"};
      }
      default:fail("node "+t.k);
    }
  };
  return go(tree);
}

/** The stored value an expression assigns, converted to the target field. */
function assignment(target,compiled){
  const f=target;
  if(f.type==="decimal"&&compiled.type==="number")return "ROUND(("+compiled.sql+")::numeric, "+f.decimal.scale+")";
  if(f.type==="int32"&&compiled.type==="number")return "ROUND(("+compiled.sql+")::numeric, 0)::integer";
  if(f.type==="string"&&!f.unitScale&&compiled.type==="text")return "("+compiled.sql+")::text";
  if(f.type==="string"&&f.unitScale&&compiled.type==="unit")return "("+compiled.sql+")::text";
  if(f.type==="boolean"&&compiled.type==="boolean")return "("+compiled.sql+")";
  if(f.type==="utcDateTime"&&compiled.type==="time")return "("+compiled.sql+")";
  fail("a "+compiled.type+" cannot be stored in "+f.name+" ("+f.type+")");
}
const DOCUMENT_STATE=`RAISE EXCEPTION USING ERRCODE = 'PZ422', MESSAGE = `;
const literal=s=>"'"+String(s).replace(/'/g,"''")+"'";
export const documentFunction=op=>"protocolia_doc_"+snake(op);
export const recomputeFunction=op=>"protocolia_recompute_"+snake(op);

/** The derivations and conditions of one operation, checked against the IR. */
/** F4: the fields of an entity that some operation derives: the server's to
 * write, refused in any request that would set them. */
export function derivedFields(ir,entityName,spec){
  const entities=byName(ir),out=new Set();
  for(const op of ir.operations??[])for(const d of op.derive??[]){
    const parts=String(d.target).split("."),e=entities.get(op.entity);
    if(parts.length===1&&op.entity===entityName)out.add(parts[0]);
    else if(parts.length===2){
      const details=op.behavior?.createDetails;
      const target=details&&parts[0]===details.rowsField?details.childEntity:e?.fields.find(f=>f.name===parts[0])?.reference?.target;
      if(target===entityName)out.add(parts[1]);
    }
  }
  // With the OpenAPI document: a field the entity's create request declares is
  // its initial value, set by the client, and only then kept by the server.
  if(spec)for(const op of (ir.operations??[]).filter(o=>o.entity===entityName&&o.behavior?.kind==="create"))
    for(const name of requestProperties(spec,op))out.delete(name);
  return [...out];
}
const deref=(spec,x)=>{for(let i=0;x?.$ref&&i<8;i++)x=x.$ref.split("/").slice(1).reduce((o,k)=>o?.[k],spec);return x;};
function requestProperties(spec,op){
  const endpoint=spec.paths?.[op.path]?.[String(op.method??"post").toLowerCase()];
  const schema=deref(spec,deref(spec,endpoint?.requestBody)?.content?.["application/json"]?.schema);
  return Object.keys(schema?.properties??{});
}
export function derivationModel(ir,op,levels){
  const entities=byName(ir),e=entities.get(op.entity);
  const details=op.behavior?.createDetails;
  const child=details?entities.get(details.childEntity):undefined;
  const derive=op.derive??[],require=op.require??[];
  if(derive.length>DERIVATION_LIMIT.derive||require.length>DERIVATION_LIMIT.require)fail(op.name+": too many derivations or conditions");
  const scopes={row:e,...(child?{[details.rowsField]:child}:{})};
  const assigned=new Set();const out={derive:[],require:[],related:[]};
  for(const d of derive){
    const parts=String(d.target).split(".");
    if(parts.length>2||parts.some(x=>!NAME.test(x)))fail(op.name+": target "+d.target);
    let entity=e,where="row",field,via;
    if(parts.length===2&&child&&parts[0]===details.rowsField){entity=child;where="rows";field=child.fields.find(f=>f.name===parts[1]);}
    else if(parts.length===2){
      via=e.fields.find(f=>f.name===parts[0]&&f.reference);
      const target=via&&entities.get(via.reference.target);
      if(!target)fail(op.name+": "+d.target+" names neither the lines nor a referenced record");
      entity=target;where="related";field=target.fields.find(f=>f.name===parts[1]);
      // Writing a referenced record needs write on it (or more).
      if(!["write","admin"].includes(via.reference.authority))fail(op.name+": "+d.target+" writes a record the reference does not need write on");
    }else field=e.fields.find(f=>f.name===parts[0]);
    if(!field||field.name===entity.publicIdentity||field.reference&&where!=="related"||field.ownerManaged||field.serverIdentity||field.type==="object"||field.type==="list"||
       field.computedSum||field.computedProduct||field.computedRoundedProduct||field.computedDiscountedTotal)fail(op.name+": "+d.target+" is not a plain stored field");
    if(where!=="related"&&(field.required||!field.nullable))fail(op.name+": derived "+d.target+" is optional and nullable (the server writes it)");
    if(assigned.has(d.target))fail(op.name+": "+d.target+" derived twice");assigned.add(d.target);
    const compiled=compileExpression(ir,where==="rows"?child.name:e.name,parseExpression(d.expression));
    if(compiled.optional&&!field.nullable)fail(op.name+": "+d.target+" stores nothing only if it is nullable");
    out[where==="related"?"related":"derive"].push({where,entity:entity.name,field:field.name,column:snake(field.name),
      ...(via?{via:via.name,viaColumn:snake(via.name)}:{}),sql:assignment(field,compiled),...(compiled.optional?{optional:true}:{})});
  }
  for(const r of require){
    if(typeof r.message!=="string"||!/^[^\n'\\]{1,160}$/.test(r.message))fail(op.name+": condition message");
    const scope=r.scope??"row";
    if(!scopes[scope])fail(op.name+": condition scope "+scope);
    const compiled=compileExpression(ir,scopes[scope].name,parseExpression(r.expression));
    if(compiled.type!=="boolean")fail(op.name+": a condition is boolean");
    out.require.push({where:scope==="row"?"row":"rows",sql:compiled.sql,message:r.message});
  }
  return out;
}

const cast=(f,src)=>{
  const v="("+src+"->>"+literal(f.name)+")";
  if(f.type==="int32")return v+"::integer";
  if(f.type==="decimal")return v+"::numeric";
  if(f.type==="boolean")return v+"::boolean";
  if(f.type==="utcDateTime")return v+"::timestamptz";
  return v;
};
const writable=(e,derived)=>e.fields.filter(f=>!f.serverIdentity&&!f.ownerManaged&&f.serverTimestamp===undefined&&f.stampedWhen===undefined&&
  !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&f.type!=="list"&&!derived.has(f.name));
const defaulted=(f,src)=>f.default!==undefined?"COALESCE("+cast(f,src)+", "+(typeof f.default==="string"?literal(f.default):String(f.default))+")":cast(f,src);

/** SQL for the derivations applied to one row (`k` its key) and the conditions it must meet. */
function rowSteps(e,steps,conditions,key,late=true){
  const id=q(keyOf(e).name),out=[];
  const check=(c,test)=>"  IF (SELECT "+c.sql+" FROM "+q(e.name)+" t0 WHERE t0."+id+" = "+key+") "+test+" THEN "+DOCUMENT_STATE+literal(c.message)+"; END IF;";
  // A condition already false on what the client sent is its reason, before a
  // derivation it rules out (a unit that does not convert) can fail; one that
  // reads no derived field must hold outright (a missing price is its reason).
  const readsDerived=c=>steps.some(x=>c.sql.includes("t0."+q(x.field)));
  if(steps.length)for(const c of conditions)out.push(check(c,readsDerived(c)?"IS FALSE":"IS NOT TRUE"));
  for(const s of steps){
    out.push("  UPDATE "+q(e.name)+" t0 SET "+q(s.field)+" = "+s.sql+" WHERE t0."+id+" = "+key+" RETURNING t0."+q(s.field)+" IS NULL INTO missing;",
      ...(s.optional?[]:["  IF missing IS NOT FALSE THEN "+DOCUMENT_STATE+literal("Cannot derive "+s.field)+"; END IF;"]));
  }
  if(late)for(const c of conditions)out.push(check(c,"IS NOT TRUE"));
  return out;
}

/** The PostgreSQL function that creates a document (a row and, with
 * @createDetails, its lines), applies its derivations and checks its
 * conditions, under the caller's shared level on every record the lines
 * name. Answers the new row's key. */
export function documentFunctionSql(ir,op,named,spec){
  const entities=byName(ir),e=entities.get(op.entity),m=derivationModel(ir,op);
  const details=op.behavior?.createDetails,child=details?entities.get(details.childEntity):undefined;
  // Whatever any operation derives is the server's: never taken from the request.
  const derivedRow=new Set([...m.derive.filter(d=>d.where==="row").map(d=>d.field),...derivedFields(ir,e.name,spec)]);
  const derivedRows=new Set([...m.derive.filter(d=>d.where==="rows").map(d=>d.field),...(child?derivedFields(ir,child.name,spec):[])]);
  const k=keyOf(e),keyType=sqlType(k);
  const cols=writable(e,derivedRow).filter(f=>f.name!==k.name||!k.serverIdentity);
  const stamps=e.fields.filter(f=>f.serverTimestamp!==undefined);
  // Who wrote it (@ownerIdentity) is the caller, never the request.
  const authors=e.fields.filter(f=>f.ownerManaged&&f.type==="string");
  const body=["DECLARE","  new_key "+keyType+";","  line_key "+(child?sqlType(keyOf(child)):"integer")+";","  line jsonb;","  missing boolean;","  lvl integer;","BEGIN"];
  // Records written through a reference are locked first, in a fixed order.
  for(const r of [...new Map(m.related.map(x=>[x.via,x])).values()]){
    const via=e.fields.find(f=>f.name===r.via),target=entities.get(via.reference.target),tk=keyOf(target);
    body.push("  PERFORM 1 FROM "+q(target.name)+" WHERE "+q(tk.name)+" = "+cast(via,"parent")+" FOR UPDATE;");
  }
  body.push("  INSERT INTO "+q(e.name)+" ("+[...cols,...stamps,...authors].map(f=>q(f.name)).join(", ")+") VALUES ("+
    [...cols.map(f=>defaulted(f,"parent")),...stamps.map(()=>"now()"),...authors.map(()=>"subject")].join(", ")+") RETURNING "+q(k.name)+" INTO new_key;");
  if(child){
    const ck=keyOf(child),parentField=child.fields.find(f=>f.name===details.parentField);
    const ccols=writable(child,derivedRows).filter(f=>f.name!==parentField.name&&(f.name!==ck.name||!ck.serverIdentity));
    body.push("  IF jsonb_typeof(lines) <> 'array' OR jsonb_array_length(lines) < 1 OR jsonb_array_length(lines) > "+details.maxRows+" THEN RAISE EXCEPTION USING ERRCODE = 'PZ400', MESSAGE = 'lines'; END IF;",
      "  FOR line IN SELECT value FROM jsonb_array_elements(lines) LOOP");
    // Every record a line names is read under the caller's level, as a create checks it.
    for(const n of named.filter(x=>x.entity===child.name)){
      const f=child.fields.find(x=>x.name===n.field);
      body.push("    lvl := "+n.function+"(subject, bypass, "+cast(f,"line")+");",
        "    IF lvl < 1 THEN RAISE EXCEPTION USING ERRCODE = 'PZ400', MESSAGE = "+literal("reference:"+n.field)+"; END IF;",
        "    IF lvl < "+n.need+" THEN RAISE EXCEPTION USING ERRCODE = 'PZ403', MESSAGE = 'Missing access level on the referenced record'; END IF;");
    }
    body.push("    INSERT INTO "+q(child.name)+" ("+[parentField,...ccols].map(f=>q(f.name)).join(", ")+") VALUES (new_key, "+ccols.map(f=>defaulted(f,"line")).join(", ")+") RETURNING "+q(ck.name)+" INTO line_key;",
      ...rowSteps(child,m.derive.filter(d=>d.where==="rows"),m.require.filter(c=>c.where==="rows"),"line_key").map(x=>"  "+x),
      "  END LOOP;");
  }
  // The row's conditions hold on the row as derived, against the related
  // records as they were before this document writes them.
  body.push(...rowSteps(e,m.derive.filter(d=>d.where==="row"),m.require.filter(c=>c.where==="row"),"new_key"));
  for(const r of m.related){
    const via=e.fields.find(f=>f.name===r.via),target=entities.get(via.reference.target),tk=keyOf(target);
    body.push("  UPDATE "+q(target.name)+" SET "+q(r.field)+" = (SELECT "+r.sql.replace(/\bt0\./g,"t0.")+" FROM "+q(e.name)+" t0 WHERE t0."+q(k.name)+" = new_key) WHERE "+q(tk.name)+" = (SELECT "+q(via.name)+" FROM "+q(e.name)+" WHERE "+q(k.name)+" = new_key) RETURNING "+q(r.field)+" IS NULL INTO missing;",
      ...(r.optional?[]:["  IF missing IS NOT FALSE THEN "+DOCUMENT_STATE+literal("Cannot derive "+r.via+"."+r.field)+"; END IF;"]));
  }
  body.push("  RETURN new_key;","END");
  return "CREATE OR REPLACE FUNCTION "+documentFunction(op.name)+"(subject text, bypass boolean, parent jsonb, lines jsonb) RETURNS "+keyType+" LANGUAGE plpgsql AS $protocolia$\n"+body.join("\n")+"\n$protocolia$;";
}

/** The PostgreSQL function that recomputes a stored row: locked, read under the
 * caller's level (missing below `read`, forbidden below `need`), derived and
 * checked in one transaction. */
export function recomputeFunctionSql(ir,op,access){
  const e=byName(ir).get(op.entity),m=derivationModel(ir,op),k=keyOf(e),keyType=sqlType(k);
  if(m.related.length||m.derive.some(d=>d.where!=="row")||!m.derive.length)fail(op.name+": a recomputation derives fields of its own row");
  const body=["DECLARE","  missing boolean;","  lvl integer;","BEGIN",
    "  PERFORM 1 FROM "+q(e.name)+" WHERE "+q(k.name)+" = k FOR UPDATE;",
    "  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PZ404', MESSAGE = 'Not found'; END IF;",
    "  lvl := "+access.function+"(subject, bypass, k);",
    "  IF lvl < "+Math.max(1,access.read??1)+" THEN RAISE EXCEPTION USING ERRCODE = 'PZ404', MESSAGE = 'Not found'; END IF;",
    "  IF lvl < "+access.need+" THEN RAISE EXCEPTION USING ERRCODE = 'PZ403', MESSAGE = 'Missing access level'; END IF;",
    ...rowSteps(e,m.derive,m.require.filter(c=>c.where==="row"),"k"),
    "  RETURN k;","END"];
  return "CREATE OR REPLACE FUNCTION "+recomputeFunction(op.name)+"(subject text, bypass boolean, k "+keyType+") RETURNS "+keyType+" LANGUAGE plpgsql AS $protocolia$\n"+body.join("\n")+"\n$protocolia$;";
}

/** Whether an operation is a document create (lines of a shared row, or derivations or conditions on a create). */
export function documentOperation(ir,op){
  const e=(ir.entities??[]).find(x=>x.name===op.entity);
  return op.behavior?.kind==="create"&&!!e?.accessVia&&!!(op.behavior.createDetails||op.derive?.length||op.require?.length);
}
/** The plans and the schema of every document create and recomputation of a
 * contract, given its shared-access plans and per-operation levels. */
export function derivationPlans(ir,{sharedPlan,levelFunction,levels,spec}){
  const entities=byName(ir),plans=new Map(),schema=[];
  for(const op of (ir.operations??[]).filter(o=>documentOperation(ir,o))){
    const d=op.behavior.createDetails,child=d?entities.get(d.childEntity):undefined;
    const named=child?(sharedPlan(child.name).named??[]).filter(n=>n.field!==d.parentField).map(n=>({entity:child.name,field:n.field,need:n.need,
      function:levelFunction(child.fields.find(f=>f.name===n.field).reference.target)})):[];
    schema.push(documentFunctionSql(ir,op,named,spec));
    // The records a document updates, locked for update before anything reads
    // them under a weaker lock in the same transaction (no lock upgrade).
    const e=entities.get(op.entity);
    const locks=[...new Set((op.derive??[]).map(x=>x.target.split(".")).filter(p=>p.length===2&&!(d&&p[0]===d.rowsField)).map(p=>p[0]))].map(via=>{
      const f=e.fields.find(x=>x.name===via),t=entities.get(f.reference.target),tk=keyOf(t);
      return {field:via,sql:"SELECT 1 AS \"x\" FROM "+q(t.name)+" WHERE "+q(tk.name)+" = :value FOR UPDATE"};
    });
    plans.set(op.name,{document:{function:documentFunction(op.name),...(d?{rowsField:d.rowsField,childEntity:d.childEntity,maxRows:d.maxRows}:{}),
      derived:(op.derive??[]).map(x=>x.target),locks}});
  }
  for(const op of (ir.operations??[]).filter(o=>o.behavior?.kind==="recompute")){
    const plan=sharedPlan(op.entity),own=levels.get(op.name)?.level??0;
    const get=(ir.operations??[]).find(o=>o.entity===op.entity&&o.behavior?.kind==="get");
    const read={write:2,admin:3}[get?.accessLevel]??1;
    const access={function:plan.function,need:Math.max(own,plan.write),read};
    schema.push(recomputeFunctionSql(ir,op,access));
    plans.set(op.name,{recompute:{function:recomputeFunction(op.name)}});
  }
  return {plans,schema};
}

// F4 derivations on shared records, checked on examples/vnext/print-quotes: a
// document (a row and its lines) written by one PostgreSQL function, values
// derived by a closed expression language (paths, + - * /, sums over related
// rows, unit conversion inside a family), conditions with their reason, and a
// recomputation of a stored row. The HTTP behaviour on both targets is checked
// by scripts/vnext/probe-print-quotes-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {sharedAccessSchema} from "../../packages/adapters/shared-access.mjs";
import {parseExpression,unitScale,derivationModel,derivedFields,documentFunctionSql,recomputeFunctionSql} from "../../packages/adapters/derivation.mjs";

const source=readFileSync("examples/vnext/print-quotes/contracts/main.tsp","utf8");
async function build(text){
 const root=mkdtempSync(resolve("tests/vnext/.f4d-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  return {ir,codes:program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code),messages:program.diagnostics.map(d=>d.message).join("\n")};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};

test("the expression language and unit scales are closed",()=>{
 assert.deepEqual(unitScale("g=1,kg=1000|cm=1,m=100|sheet=1"),{g:{family:0,factor:"1"},kg:{family:0,factor:"1000"},cm:{family:1,factor:"1"},m:{family:1,factor:"100"},sheet:{family:2,factor:"1"}});
 for(const bad of ["g=0","g=1,g=2","g=-1","g=1,|kg=1",""])assert.throws(()=>unitScale(bad),bad);
 assert.ok(parseExpression("convert(quantity, unit, material.unit) * material.price"));
 assert.ok(parseExpression("now()"));
 assert.ok(parseExpression("month(soldAt, 'America/Santiago') + year(soldAt, shop.timeZone)"));
 assert.ok(parseExpression("sum(Line.quote = id, Line.unit = unit : quantity)"));
 for(const bad of ["a.b.c.d.e","price; DROP TABLE x","now(1)","today()","month(soldAt)","sum(Line.quote = id, Other.unit = unit : quantity)","1 +","'it''s'","sum(Line.quote = id : amount","a ? b : c"])assert.throws(()=>parseExpression(bad),bad);
});

test("a document, its derivations, conditions and recomputation",async()=>{
 const {ir,codes,messages}=await build(source);
 assert.deepEqual(codes,[],messages);
 assert.deepEqual(ir.entities.find(e=>e.name==="Material").fields.find(f=>f.name==="unit").unitScale,unitScale("g=1,kg=1000|cm=1,m=100|sheet=1"));
 const create=ir.operations.find(o=>o.name==="createQuote"),revalue=ir.operations.find(o=>o.name==="revalueQuote");
 assert.equal(revalue.behavior.kind,"recompute");
 const m=derivationModel(ir,create);
 assert.deepEqual(m.derive.map(d=>[d.where,d.entity,d.field]),[["row","Quote","quotedAt"],["row","Quote","quotedMonth"],["row","Quote","number"],["rows","QuoteLine","amount"],["row","Quote","total"],["row","Quote","lineCount"],["row","Quote","deposit"],["row","Quote","footer"]]);
 // if, and a derivation that may store nothing.
 assert.match(m.derive[6].sql,/CASE WHEN/);
 assert.equal(m.derive[7].optional,true);
 const reprint=derivationModel(ir,ir.operations.find(o=>o.name==="reprint"));
 assert.match(reprint.related[0].sql,/COALESCE\(/);
 // The server's moment, a month of the shop's calendar, and a sum with a further condition.
 assert.match(m.derive[0].sql,/^\(now\(\)\)$/);
 assert.match(m.derive[1].sql,/EXTRACT\(MONTH FROM \(t0\."quoted_at" AT TIME ZONE \(SELECT d0_0\."time_zone" FROM "shop" d0_0/);
 const usage=derivationModel(ir,ir.operations.find(o=>o.name==="countUsage"));
 assert.match(usage.derive[0].sql,/WHERE s0_0\."material" = t0\."id" AND s0_0\."unit" = t0\."unit"\)/);
 assert.deepEqual(m.related.map(d=>[d.entity,d.field,d.via]),[["Shop","quotes","shop"]]);
 assert.deepEqual(m.require.map(c=>c.where),["rows","rows"]);
 // The server's fields are refused in a request that would set them.
 assert.deepEqual(derivedFields(ir,"Quote").sort(),["currentValue","deposit","footer","lineCount","number","quotedAt","quotedMonth","reprints","total"]);
 assert.deepEqual(derivedFields(ir,"Material"),["quotedInOwnUnit"]);
 assert.deepEqual(derivedFields(ir,"QuoteLine"),["amount"]);
 assert.deepEqual(derivedFields(ir,"Shop"),["quotes"]);
 // A field answered to managers only is still derived by a clerk's create.
 assert.equal(ir.entities.find(e=>e.name==="Quote").fields.find(f=>f.name==="lineCount").readLevel,"admin");
 const named=[{entity:"QuoteLine",field:"material",need:2,function:"protocolia_level_material"}];
 const doc=documentFunctionSql(ir,create,named);
 // The counter's record is locked first; a line's material is read under the caller's level.
 assert.match(doc,/BEGIN\n  PERFORM 1 FROM "shop" WHERE "id" = \(parent->>'shop'\)::integer FOR UPDATE;/);
 // Nothing any operation derives is taken from the request.
 assert.match(doc,/INSERT INTO "quote" \("shop", "customer"\) VALUES/);
 assert.match(doc,/lvl := protocolia_level_material\(subject, bypass, \(line->>'material'\)::integer\);/);
 // A condition false on what was sent is the reason, before a derivation it rules out.
 assert.ok(doc.indexOf("A line unit must convert")<doc.indexOf("Cannot derive amount"));
 assert.doesNotMatch(doc,/EXECUTE|format\(/);
 // A role that gives no access, and a record that names a grant row.
 assert.equal(ir.entities.find(e=>e.name==="Desk").accessGrant.roles.former,"none");
 assert.match(sharedAccessSchema(ir).join("\n"),/WHEN 'former' THEN 0/);
 assert.deepEqual(derivationModel(ir,ir.operations.find(o=>o.name==="changeDesk")).related.map(r=>[r.entity,r.field]),[["Desk","role"]]);
 // A filter's declared default reaches the query plan.
 assert.deepEqual(ir.operations.find(o=>o.name==="searchMaterials").behavior.filters.map(f=>[f.parameter,f.default]),[["shop",undefined],["active","true"]]);
 const re=recomputeFunctionSql(ir,revalue,{function:"protocolia_level_quote",need:2,read:1});
 assert.match(re,/FOR UPDATE;\n  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE = 'PZ404'/);
 assert.match(re,/IF lvl < 2 THEN RAISE EXCEPTION USING ERRCODE = 'PZ403'/);
});

test("derivations outside their safe shape are refused",async()=>{
 const cases=[
  // A derived field is optional and nullable, and the request never carries it.
  [['@minValue(1) @maxValue(1000000) number?: int32 | null;','@minValue(1) @maxValue(1000000) number: int32;'],"invalid-derivation"],
  [['@minLength(1) @maxLength(120) customer: string;\n    @minItems(1)','@minLength(1) @maxLength(120) customer: string;\n    total?: decimal;\n    @minItems(1)'],"invalid-derivation"],
  // Paths, functions and units are those the language knows.
  [['@derive("total", "sum(QuoteLine.quote = id : amount)")','@derive("total", "sum(QuoteLine.quote = id : amount) + now()")'],"invalid-derivation"],
  [['@derive("total", "sum(QuoteLine.quote = id : amount)")','@derive("total", "sum(QuoteLine.quote = id : missing)")'],"invalid-derivation"],
  [['@derive("total", "sum(QuoteLine.quote = id : amount)")','@derive("total", "customer")'],"invalid-derivation"],
  [['@require("material.active", "A line names an active material", "lines")','@require("material.price", "A line names an active material", "lines")'],"invalid-derivation"],
  [['@require("material.active", "A line names an active material", "lines")','@require("material.active", "A line names an active material", "rows")'],"invalid-derivation"],
  // A related record is written only through a reference that needs write on it.
  [['@reference("Shop", "cascade", "write") shop: int32;\n    @minLength(1) @maxLength(120) customer','@reference("Shop", "cascade", "read") shop: int32;\n    @minLength(1) @maxLength(120) customer'],"invalid-derivation"],
  // A derived field is never edited by a client.
  [['@route("/api/quotes/{id}") @get @behavior("get", "Quote") @capability("print.read")','@route("/api/quotes/{id}/total") @put @behavior("patchFields", "Quote") @editFields("total") @capability("print.write")\n  op setTotal(@path id: int32, @body input: { @encode(string) @exactDecimal(14, 2, "0", "999999999999.99") total: decimal | null; }): Quote | Missing | Invalid | Unauthorized | Forbidden;\n  @route("/api/quotes/{id}") @get @behavior("get", "Quote") @capability("print.read")'],"invalid-derivation"],
  // A recomputation answers its row and derives only its own fields.
  [['@derive("currentValue", "coalesce(sum(QuoteLine.quote = id : convert(quantity, unit, material.unit) * material.price), total)")','@derive("shop.quotes", "1")'],"invalid-derivation"],
  // optional(...) is a whole derivation, into a field that may be empty; if and coalesce join like types.
  [['@derive("footer", "optional(shop.footer)")','@derive("footer", "coalesce(optional(shop.footer), \'x\')")'],"invalid-derivation"],
  [['@derive("deposit", "if(total >= 1000, total * 30 / 100, 0)")','@derive("deposit", "if(total >= 1000, customer, 0)")'],"invalid-derivation"],
  [['@derive("deposit", "if(total >= 1000, total * 30 / 100, 0)")','@derive("deposit", "coalesce(total, customer)")'],"invalid-derivation"],
  // The author is the caller's, never derived.
  [['@derive("reprintedAt", "now()")','@derive("author", "\'x\'")'],"invalid-derivation"],
  // A time zone literal names a zone; calendar parts read a time.
  [['@derive("quotedMonth", "month(quotedAt, shop.timeZone)")','@derive("quotedMonth", "month(quotedAt, \'x;y\')")'],"invalid-derivation"],
  [['@derive("quotedMonth", "month(quotedAt, shop.timeZone)")','@derive("quotedMonth", "month(customer, shop.timeZone)")'],"invalid-derivation"],
  // A sum's further condition compares like with like.
  [['QuoteLine.unit = unit : quantity','QuoteLine.unit = price : quantity'],"invalid-derivation"],
  // A query filter defaults only as an ungrouped eq filter of its field's type.
  [['@queryFilter("active", "eq") active?: boolean = true','@queryFilter("active", "eq") active?: int32 = 1'],"query-filter"],
  // Some role gives access.
  [['"viewer=read,clerk=write,manager=admin,former=none"','"viewer=none,clerk=none,manager=none,former=none"'],"invalid-shared-access"],
  // A unit scale names each value of its enum once.
  [['@unitScale("g=1,kg=1000|cm=1,m=100|sheet=1")','@unitScale("g=1,kg=1000|cm=1,m=100")'],"invalid-unit-scale"],
 ];
 for(const [pair,code] of cases){
  const {codes,messages}=await build(variant(pair));
  assert.ok(codes.includes("protocolia-"+code),pair[1].slice(0,120)+" -> "+codes.join(",")+"\n"+messages.slice(0,600));
 }
});

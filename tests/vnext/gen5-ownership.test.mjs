// GEN-5: ownership composed with grants and contextual actors. A row owned with
// scope "writes" is read by grant and changed by its owner or by a declared
// override (one capability, and for removal the owner of the row's parent);
// edits of several declared fields (PATCH subset, PUT replacement), boolean
// state transitions and removals run as one locked transaction on both
// targets. The recipe witness and a second domain (a workshop board) check the
// IR, both generators and the generated screen; malformed contracts and
// tampered IR are refused. HTTP/DB/browser and OpenAPI conformance are checked
// on both targets by scripts/vnext/probe-recipe-share-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {assertGuardedWrites,composedEntity,composedReference,guardedWritePlan,privateComposed} from "../../packages/adapters/guarded-write.mjs";
import {compileOwnerScopes} from "../../packages/adapters/owner-scope.mjs";

const recipes=readFileSync(resolve("examples/vnext/recipe-share/contracts/main.tsp"),"utf8");
// GEN-7 made the cuisine catalog of the witness public; the signed-in catalog
// keeps the GEN-5 reference-read guarantee under test.
const signedInCatalog=recipes.replaceAll('@behavior("get", "Cuisine") @capability("public")','@behavior("get", "Cuisine") @capability("catalog.read")').replaceAll('@behavior("listPage", "Cuisine") @capability("public")','@behavior("listPage", "Cuisine") @capability("catalog.read")')
 .replace('    @ownerIdentity("writes") @minLength(1) @maxLength(128) curator: string;\n','');
const workshop=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Workshop" })
namespace Workshop {
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Bad { @statusCode _: 400; message: string; }
  @error model Clash { @statusCode _: 409; message: string; }
  @error model NoAuth { @statusCode _: 401; message: string; }
  @error model Denied { @statusCode _: 403; message: string; }
  @entity model Label {
    @publicIdentity @unique @minLength(1) @maxLength(20) @pattern("^[a-z]+$") name: string;
  }
  @entity model Board {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("boards.admin") @minLength(1) @maxLength(128) keeper: string;
    @minLength(1) @maxLength(60) title: string;
    @reference("Label", "restrict") @minLength(1) @maxLength(20) label: string;
    archived?: boolean = false;
  }
  @entity model Card {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Board", "restrict") board: int32;
    @ownerIdentity("writes") @ownerOverride("boards.admin", "delete") @minLength(1) @maxLength(128) maker: string;
    @minLength(1) @maxLength(200) note: string;
    @minValue(0) @maxValue(100) points: int32;
    done?: boolean = false;
  }
  model LabelPage { items: Label[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model BoardPage { items: Board[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model CardPage { items: Card[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model BoardIn { @minLength(1) @maxLength(60) title: string; @minLength(1) @maxLength(20) label: string; }
  model BoardEdit { @minLength(1) @maxLength(60) title?: string; @minLength(1) @maxLength(20) label?: string; }
  model CardIn { @minLength(1) @maxLength(200) note: string; @minValue(0) @maxValue(100) points: int32; }
  model CardEdit { @minLength(1) @maxLength(200) note: string; @minValue(0) @maxValue(100) points: int32; }

  @route("/api/labels") @post @behavior("create", "Label") @capability("labels.write")
  op addLabel(@body input: Label): { @statusCode _: 201; @body label: Label; } | Bad | Clash | NoAuth | Denied;
  @route("/api/labels/{name}") @get @behavior("get", "Label") @capability("boards.read")
  op getLabel(@path name: string): Label | NotFound | NoAuth | Denied;
  @route("/api/labels") @get @behavior("listPage", "Label") @capability("boards.read")
  op listLabels(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): LabelPage | Bad | NoAuth | Denied;

  @route("/api/boards") @post @behavior("create", "Board") @capability("boards.write")
  op openBoard(@body input: BoardIn): { @statusCode _: 201; @body board: Board; } | Bad | NoAuth | Denied;
  @route("/api/boards/{id}") @get @behavior("get", "Board") @capability("boards.read")
  op getBoard(@path id: int32): Board | NotFound | Bad | NoAuth | Denied;
  @route("/api/boards") @get @behavior("listPage", "Board") @capability("boards.read")
  op listBoards(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): BoardPage | Bad | NoAuth | Denied;
  @route("/api/boards/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Board") @editFields("title,label") @capability("boards.write")
  op editBoard(@path id: int32, @body input: BoardEdit): Board | NotFound | Bad | NoAuth | Denied;
  @route("/api/boards/{id}/archive") @post @behavior("transition", "Board", "archived") @transition("false", "true") @capability("boards.write")
  op archiveBoard(@path id: int32): Board | NotFound | Clash | Bad | NoAuth | Denied;
  @route("/api/boards/{id}") @delete @behavior("delete", "Board") @capability("boards.write")
  op dropBoard(@path id: int32): { @statusCode _: 204; } | NotFound | Clash | Bad | NoAuth | Denied;

  @route("/api/boards/{board}/cards") @post @behavior("create", "Card") @capability("cards.write")
  op addCard(@path @parentPath("board") board: int32, @body input: CardIn): { @statusCode _: 201; @body card: Card; } | Bad | NotFound | NoAuth | Denied;
  @route("/api/boards/{board}/cards/{id}") @get @behavior("get", "Card") @capability("boards.read")
  op getCard(@path @parentPath("board") board: int32, @path id: int32): Card | NotFound | Bad | NoAuth | Denied;
  @route("/api/cards") @get @behavior("listPage", "Card") @capability("boards.read")
  op listCards(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CardPage | Bad | NoAuth | Denied;
  @route("/api/boards/{board}/cards/{id}") @put @behavior("patchFields", "Card") @editFields("note,points") @capability("cards.write")
  op rewriteCard(@path @parentPath("board") board: int32, @path id: int32, @body input: CardEdit): Card | NotFound | Bad | NoAuth | Denied;
  @route("/api/boards/{board}/cards/{id}/done") @post @behavior("transition", "Card", "done") @transition("false", "true") @capability("cards.write")
  op finishCard(@path @parentPath("board") board: int32, @path id: int32): Card | NotFound | Clash | Bad | NoAuth | Denied;
  @route("/api/boards/{board}/cards/{id}") @delete @behavior("delete", "Card") @capability("cards.write")
  op dropCard(@path @parentPath("board") board: int32, @path id: int32): { @statusCode _: 204; } | NotFound | Bad | NoAuth | Denied;

  @route("/health") @get @behavior("health", "Label") @capability("public")
  op health(): Health;
}
`;
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen5-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes,messages:program.diagnostics.filter(d=>d.severity==="error").map(d=>d.message)};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,openapi:JSON.parse(JSON.stringify(result.document)),errors:{}};
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=target==="nest"?{manifest:readFileSync(join(root,"nest/src/manifest.json"),"utf8")}:
     {manifest:readFileSync(join(root,"spring/src/main/java/dev/protocolia/modular/Manifest.java"),"utf8")};
    out[target].ui=JSON.parse(readFileSync(join(root,target,target==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json"),"utf8"));
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(base,...pairs)=>{let s=base;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
async function refused(source,pattern){
 const r=await build(source,{emit:false});
 assert.ok(r.codes?.some(c=>pattern.test(c)),"expected "+pattern+" got "+JSON.stringify(r.codes));
}

test("recipes: owner, override and parent owner reach the IR, both targets and the screen",async()=>{
 assert.notEqual(signedInCatalog,recipes);
 const r=await build(signedInCatalog);
 assert.deepEqual(r.errors,{});
 const field=(e,f)=>r.ir.entities.find(x=>x.name===e).fields.find(x=>x.name===f);
 assert.deepEqual(field("Recipe","author").ownerOverride,{capability:"recipes.moderate"});
 assert.deepEqual(field("Review","reviewer").ownerOverride,{capability:"recipes.moderate",parentOwner:"delete"});
 const plans=assertGuardedWrites(r.ir);
 assert.deepEqual([...plans.keys()].sort(),["changeRecipe","changeReview","markBought","pinTip","publishRecipe","removeRecipe","removeReview","removeShoppingItem","removeTip","replaceRecipe","replaceShoppingItem","replaceTip","unpublishRecipe"]);
 const replace=plans.get("replaceRecipe");
 assert.equal(replace.mode,"edit");assert.equal(replace.replace,true);
 assert.deepEqual(replace.fields.map(f=>f.name),["title","cuisine","servings","vegetarian"]);
 assert.deepEqual(replace.referenceReads,[{field:"cuisine",capability:"catalog.read"}]);
 assert.deepEqual(replace.owner,{column:"author",denial:403,override:"recipes.moderate"});
 assert.equal(plans.get("changeRecipe").replace,false);
 const publish=plans.get("publishRecipe");
 assert.deepEqual([publish.mode,publish.from,publish.to],["transition",false,true]);
 assert.match(publish.write,/UPDATE "recipe" SET "published" = :to WHERE "id" = :id AND "published" = :from/);
 const removeReview=plans.get("removeReview");
 assert.match(removeReview.lock,/SELECT t\."reviewer" AS "o", \(SELECT p\."author" FROM "recipe" p WHERE p\."id" = t\."recipe"\) AS "po" FROM "review" t WHERE t\."id" = :id AND t\."recipe" = :parent FOR UPDATE/);
 assert.equal(plans.get("changeReview").owner.parent,undefined);
 // Naming a cuisine on create needs its read; the review's parent comes from the path.
 const scopes=compileOwnerScopes(r.ir);
 assert.deepEqual(scopes.get("Recipe").composed.createReads,[{field:"cuisine",capability:"catalog.read"}]);
 assert.deepEqual(scopes.get("Review").composed.createReads,[]);
 // OpenAPI: PUT requires every field, PATCH none.
 const body=(path,method)=>{const ref=r.openapi.paths[path][method].requestBody.content["application/json"].schema.$ref.split("/").pop();return r.openapi.components.schemas[ref];};
 assert.deepEqual(body("/api/recipes/{id}","put").required.sort(),["cuisine","servings","title","vegetarian"]);
 assert.equal(body("/api/recipes/{id}","patch").required,undefined);
 const nestManifest=JSON.parse(r.nest.manifest);
 const nestOp=n=>(nestManifest.operations??nestManifest.ops).find(o=>o.name===n);
 for(const name of plans.keys())assert.deepEqual(nestOp(name).guardedWrite,plans.get(name),name);
 const recipe=nestManifest.entities.find(e=>e.name==="Recipe");
 assert.deepEqual(recipe.transitionStates,["published"]);
 assert.deepEqual(recipe.ownerComposition,{createReads:[{field:"cuisine",capability:"catalog.read"}],override:"recipes.moderate"});
 assert.match(r.spring.manifest,/Map\.entry\("replaceRecipe",new GuardedWrite\("Recipe","recipe","id","edit",List\.of\(new GuardedField\("title","title","string"\),new GuardedField\("cuisine","cuisine","string"\),new GuardedField\("servings","servings","int32"\),new GuardedField\("vegetarian","vegetarian","boolean"\)\),true,List\.of\(new ReferenceRead\("cuisine","catalog\.read"\)\),null,null,null,"author",403,"recipes\.moderate",false,/);
 assert.match(r.spring.manifest,/Map\.entry\("publishRecipe",new GuardedWrite\("Recipe","recipe","id","transition",List\.of\(\),false,List\.of\(\),"boolean",Boolean\.FALSE,Boolean\.TRUE,"author",403,"recipes\.moderate",false,/);
 assert.match(r.spring.manifest,/Map\.entry\("removeReview",new GuardedWrite\("Review","review","id","delete",List\.of\(\),false,List\.of\(\),null,null,null,"reviewer",403,"recipes\.moderate",true,/);
 // Declared responses compose with guarded writes: envelopes, projections and a delete acknowledgment.
 assert.deepEqual([nestOp("replaceTip").requestEnvelope,nestOp("replaceTip").responseEnvelope],["tip","tip"]);
 assert.deepEqual(nestOp("pinTip").responseMapping,{envelope:"tip",fields:["id","text"]});
 assert.deepEqual(nestOp("removeTip").wireAcknowledgment,{removed:true});
 assert.deepEqual([plans.get("replaceTip").replace,plans.get("replaceTip").fields.map(f=>f.name)],[true,["text"]]);
 assert.equal(plans.get("removeTip").mode,"delete");
 assert.match(r.spring.manifest,/CREATE_READS=java\.util\.Map\.ofEntries\(java\.util\.Map\.entry\("Recipe",List\.of\(new ReferenceRead\("cuisine","catalog\.read"\)\)\)\);/);
 assert.match(r.spring.manifest,/TRANSITION_STATES=java\.util\.Map\.ofEntries\(java\.util\.Map\.entry\("Recipe",List\.of\("published"\)\),java\.util\.Map\.entry\("ShoppingItem",List\.of\("bought"\)\),java\.util\.Map\.entry\("Tip",List\.of\("pinned"\)\)\);/);
 for(const target of ["nest","spring"]){
  const res=n=>r[target].ui.resources.find(x=>x.entity.name===n);
  const recipeUi=res("Recipe");
  assert.equal(recipeUi.entity.fields.find(f=>f.name==="published").serverDerived,true,target);
  assert.equal(recipeUi.entity.fields.find(f=>f.name==="vegetarian").serverDerived,undefined,target);
  assert.deepEqual(recipeUi.patchFieldsOptions.map(o=>[o.name,o.method,o.editFields]).sort(),
   [["changeRecipe","PATCH",["title","servings"]],["replaceRecipe","PUT",["title","cuisine","servings","vegetarian"]]],target);
  assert.deepEqual(recipeUi.transitions.map(o=>[o.name,o.method]).sort(),[["publishRecipe","PUT"],["unpublishRecipe","PUT"]]);
  assert.deepEqual(res("Review").operations.delete.parent,{parameter:"recipe",field:"recipe",entity:"Recipe",child:"Review"});
 }
});

test("GEN-7: a public catalog needs no reference read; a stated transition default is accepted on create",async()=>{
 const r=await build(recipes);
 assert.deepEqual(r.errors,{});
 const plans=assertGuardedWrites(r.ir);
 assert.deepEqual(plans.get("replaceRecipe").referenceReads,[]);
 assert.equal(r.ir.entities.find(e=>e.name==="Recipe").fields.find(f=>f.name==="published").default,false);
 // The cuisine is kept by its curator, yet any cook names it: anyone may read it.
 const recipe=r.ir.entities.find(e=>e.name==="Recipe"),cuisineRef=recipe.fields.find(f=>f.name==="cuisine");
 assert.equal(r.ir.entities.find(e=>e.name==="Cuisine").fields.find(f=>f.name==="curator").ownerScope,"writes");
 assert.equal(composedReference(r.ir,recipe,cuisineRef),true);
 const hidden=structuredClone(r.ir);hidden.operations.find(o=>o.name==="getCuisine").capability="catalog.read";
 assert.equal(composedReference(hidden,hidden.entities.find(e=>e.name==="Recipe"),cuisineRef),false);
 const cascading=structuredClone(r.ir),cf=cascading.entities.find(e=>e.name==="Recipe").fields.find(f=>f.name==="cuisine");cf.reference.onDelete="cascade";
 assert.equal(composedReference(cascading,cascading.entities.find(e=>e.name==="Recipe"),cf),false);
 assert.match(r.spring.manifest,/TRANSITION_DEFAULTS=java\.util\.Map\.ofEntries\(java\.util\.Map\.entry\("Recipe\.published",false\),java\.util\.Map\.entry\("ShoppingItem\.bought",false\),java\.util\.Map\.entry\("Tip\.pinned",false\)\);/);
});

test("GEN-7: a private row keeps owner-only reads while its owner edits, ticks off and removes it",async()=>{
 const r=await build(recipes);
 assert.deepEqual(r.errors,{});
 const item=r.ir.entities.find(e=>e.name==="ShoppingItem");
 assert.equal(item.fields.find(f=>f.name==="shopper").ownerScope??"private","private");
 assert.equal(privateComposed(r.ir,item),true);assert.equal(composedEntity(r.ir,item),true);
 // The "writes" rows of the witness stay what they were.
 assert.equal(privateComposed(r.ir,r.ir.entities.find(e=>e.name==="Recipe")),false);
 const plans=assertGuardedWrites(r.ir);
 for(const name of ["replaceShoppingItem","markBought","removeShoppingItem"])
  assert.deepEqual(plans.get(name).owner,{column:"shopper",denial:404},name);
 assert.equal(plans.get("replaceShoppingItem").replace,true);
 assert.deepEqual(plans.get("replaceShoppingItem").fields.map(f=>f.name),["item","quantity"]);
 assert.deepEqual([plans.get("markBought").from,plans.get("markBought").to],[false,true]);
 assert.deepEqual(compileOwnerScopes(r.ir).get("ShoppingItem"),{field:"shopper",column:"shopper",composed:{createReads:[]}});
 // A private row is read only through its owner's get and list, with no override,
 // reference, parent path, query or public read.
 const S='@behavior("get", "ShoppingItem") @capability("pantry.read")';
 for(const [bad,why] of [
  [[S,'@behavior("get", "ShoppingItem") @capability("public")'],/private reads|Unsupported public read|Invalid|owner/],
  [['@ownerIdentity @minLength(1) @maxLength(128) shopper','@ownerIdentity @ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) shopper'],/invalid-owner-override|Invalid|owner/],
  [['@minValue(1) @maxValue(99) quantity: int32;\n    bought','@minValue(1) @maxValue(99) quantity: int32;\n    @reference("Cuisine", "restrict") @minLength(2) @maxLength(20) cuisine: string;\n    bought'],/Invalid|owner|reference/]]){
  const v=await build(variant(recipes,...[bad]));
  assert.ok(v.codes.some(c=>why.test(c))||["nest","spring"].every(k=>why.test(v.errors?.[k]??"")),JSON.stringify([v.codes,v.errors]));
 }
 // Tampered IR: a private composed row with a query or a public read is refused by both generators.
 for(const f of [ir=>{ir.operations.find(o=>o.name==="listShopping").behavior.kind="queryPage";},ir=>{ir.operations.find(o=>o.name==="getShoppingItem").capability="public";}]){
  const ir=structuredClone(r.ir);f(ir);
  assert.throws(()=>compileOwnerScopes(ir),/private reads/);
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi??{}),resolve("tests/vnext/.gen5-unused")),/owner|Owner|Invalid|private|query|Unsupported/);
 }
});

test("workshop: a second domain composes the same ownership rules",async()=>{
 const r=await build(workshop);
 assert.deepEqual(r.codes,[]);assert.deepEqual(r.errors,{});
 const plans=assertGuardedWrites(r.ir);
 assert.deepEqual([...plans.keys()].sort(),["archiveBoard","dropBoard","dropCard","editBoard","finishCard","rewriteCard"]);
 assert.deepEqual(plans.get("editBoard").referenceReads,[{field:"label",capability:"boards.read"}]);
 assert.equal(plans.get("rewriteCard").replace,true);
 assert.match(plans.get("rewriteCard").lock,/AND t\."board" = :parent FOR UPDATE$/);
 assert.equal(plans.get("dropBoard").owner.parent,undefined);
 assert.match(plans.get("dropCard").owner.parent.sql,/SELECT p\."keeper" FROM "board" p WHERE p\."id" = t\."board"/);
 assert.deepEqual([plans.get("finishCard").from,plans.get("finishCard").to],[false,true]);
 for(const target of ["nest","spring"]){
  const board=r[target].ui.resources.find(x=>x.entity.name==="Board");
  assert.equal(board.entity.fields.find(f=>f.name==="archived").serverDerived,true);
  assert.deepEqual(board.patchFieldsOptions[0].editFields,["title","label"]);
 }
});

test("ownership composition is refused when its parts are not plainly declared",async()=>{
 // A boolean state driven by a transition starts at a declared default.
 await refused(variant(recipes,["published?: boolean = false;","published: boolean;"]),/invalid-transition/);
 await refused(variant(recipes,["published?: boolean = false;","published?: boolean;"]),/invalid-transition/);
 await refused(variant(recipes,['@transition("false", "true")','@transition("false", "false")']),/invalid-transition/);
 // An override needs a "writes" owner and a capability of its own.
 await refused(variant(recipes,['@ownerIdentity("writes") @ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author','@ownerIdentity("private") @ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author']),/invalid-owner-override/);
 await refused(variant(recipes,['@ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author','@ownerOverride("recipes.write") @minLength(1) @maxLength(128) author']),/invalid-owner-override/);
 await refused(variant(recipes,['@ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author','@ownerOverride("Bad Cap") @minLength(1) @maxLength(128) author']),/invalid-owner-override/);
 await refused(variant(recipes,['@ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author','@ownerOverride("recipes.moderate", "delete") @minLength(1) @maxLength(128) author']),/invalid-owner-override/);
 await refused(variant(recipes,['@ownerOverride("recipes.moderate", "delete")','@ownerOverride("recipes.moderate", "edit")']),/invalid-owner-override/);
 await refused(variant(recipes,['@minLength(1) @maxLength(80) title: string;\n    @reference','@ownerOverride("recipes.moderate") @minLength(1) @maxLength(80) title: string;\n    @reference']),/invalid-owner-override/);
 // A child of another owner's row is named under its parent's path, not by a body reference.
 const free=variant(recipes,
  ['op addReview(@path @parentPath("recipe") recipe: int32, @body input: ReviewInput)','op addReview(@path recipe: int32, @body input: ReviewInput)'],
  ['op getReview(@path @parentPath("recipe") recipe: int32,','op getReview(@path recipe: int32,'],
  ['op recipeReviews(@path @parentPath("recipe") recipe: int32,','op recipeReviews(@path recipe: int32,'],
  ['op changeReview(@path @parentPath("recipe") recipe: int32,','op changeReview(@path recipe: int32,'],
  ['op removeReview(@path @parentPath("recipe") recipe: int32,','op removeReview(@path recipe: int32,']);
 const r=await build(free,{emit:false});
 assert.ok(r.codes.includes("protocolia-owner-cross-entity"),JSON.stringify(r.codes));
 // A multi-field edit names editable declared fields once.
 // A child's parent never moves: an edit may not name its parent reference.
 await refused(variant(recipes,['@editFields("rating,text")','@editFields("rating,text,recipe")'],['@minLength(1) @maxLength(400) text?: string;','@minLength(1) @maxLength(400) text?: string; recipe?: int32;']),/invalid-edit-fields/);
 for(const bad of ['@editFields("title,author")','@editFields("title,id")','@editFields("title,nope")','@editFields("title,title")','@editFields("title,published")'])
  await refused(variant(recipes,['@editFields("title,servings")',bad]),/invalid-edit-fields/);
 // PUT replaces every named field, so its body requires all of them.
 await refused(variant(recipes,["vegetarian: boolean;\n  }\n  model RecipeChange","vegetarian?: boolean;\n  }\n  model RecipeChange"]),/invalid-edit-fields/);
});

test("the shared guard refuses tampered ownership IR on both generators",async()=>{
 const r=await build(recipes,{emit:false});
 const tamper=f=>{const ir=structuredClone(r.ir);const op=n=>ir.operations.find(o=>o.name===n),field=(e,n)=>ir.entities.find(x=>x.name===e).fields.find(x=>x.name===n);f(op,field,ir);return ir;};
 const cases=[
  tamper(op=>{op("replaceRecipe").editFields=["title","author"];}),
  tamper(op=>{op("replaceRecipe").editFields=["title","id"];}),
  tamper(op=>{op("replaceRecipe").editFields=["title","title"];}),
  tamper(op=>{op("changeReview").editFields=["rating","recipe"];}),
  tamper(op=>{op("changeRecipe").editFields=[];}),
  tamper(op=>{op("changeRecipe").audit=["title"];}),
  tamper(op=>{op("publishRecipe").capability="public";}),
  tamper((op,field)=>{field("Recipe","published").required=true;}),
  tamper((op,field)=>{delete field("Recipe","published").default;}),
  tamper(op=>{op("publishRecipe").behavior.to="maybe";}),
  tamper((op,field)=>{field("Recipe","author").ownerOverride={capability:"Bad Cap"};}),
  tamper((op,field)=>{field("Recipe","author").ownerOverride={capability:"recipes.moderate",extra:true};}),
  tamper((op,field)=>{field("Review","reviewer").ownerOverride={capability:"recipes.moderate",parentOwner:"edit"};}),
  tamper((op,field)=>{field("Recipe","author").ownerScope="private";field("Recipe","author").ownerOverride={capability:"recipes.moderate"};})];
 for(const ir of cases){
  const guard=/Guarded|guarded|Unsupported|Invalid|Unsafe|owner|Owner|edit|transition/;
  assert.throws(()=>{assertGuardedWrites(ir);compileOwnerScopes(ir);},guard);
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi??{}),resolve("tests/vnext/.gen5-unused")),guard);
 }
 // Every routed write carries a plan; a plain unowned edit is not routed.
 assert.equal(guardedWritePlan(r.ir,{name:"x",entity:"Cuisine",behavior:{kind:"delete"},capability:"cuisines.write"}),undefined);
});

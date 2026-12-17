// GEN-4: relational reads and addresses declared on the path, composed from
// the existing create/get/edit/transition/delete/queryPage behaviours. The
// course catalog witness and a second domain (photo albums) check that
// children addressed under their parent, a parent named by another unique
// field, and reads through a link entity (on the path and on a query filter)
// reach the IR, both targets and the generated screen, and that malformed or
// unsafe declarations and tampered IR are refused.
// HTTP/DB/browser and OpenAPI conformance are checked on both targets by
// scripts/vnext/probe-course-catalog-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {buildQueryPlan} from "../../packages/adapters/query-plan.mjs";
import {assertParentPaths,parentScope,uiParent} from "../../packages/adapters/parent-path.mjs";
import {relatedNavigation} from "../../packages/adapters/modular/templates/web/src/RelatedNavigation.js";

const catalog=readFileSync(resolve("examples/vnext/course-catalog/contracts/main.tsp"),"utf8");
const albums=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Albums" })
namespace Albums {
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Bad { @statusCode _: 400; message: string; }
  @error model Clash { @statusCode _: 409; message: string; }
  @entity model Album {
    @publicIdentity @unique @minLength(1) @maxLength(30) @pattern("^[a-z0-9-]+$") slug: string;
    @minLength(1) @maxLength(60) name: string;
  }
  @entity model Photo {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Album", "restrict") @minLength(1) @maxLength(30) album: string;
    @minLength(1) @maxLength(120) caption: string;
  }
  @entity model Tag {
    @publicIdentity @unique @minLength(1) @maxLength(30) label: string;
  }
  @entity model Tagging {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Photo", "restrict") photo: int32;
    @reference("Tag", "restrict") @minLength(1) @maxLength(30) tag: string;
  }
  model AlbumPage { items: Album[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model PhotoPage { items: Photo[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model TagPage { items: Tag[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model PhotoIn { @minLength(1) @maxLength(120) caption: string; }
  model TaggingIn { photo: int32; @minLength(1) @maxLength(30) tag: string; }

  @route("/api/albums") @post @behavior("create", "Album") @capability("albums.write")
  op createAlbum(@body input: Album): { @statusCode _: 201; @body album: Album; } | Bad | Clash;
  @route("/api/albums/{slug}") @get @behavior("get", "Album") @capability("albums.read")
  op getAlbum(@path slug: string): Album | NotFound;
  @route("/api/albums") @get @behavior("listPage", "Album") @capability("albums.read")
  op listAlbums(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): AlbumPage | Bad;

  @route("/api/albums/{album}/photos") @post @behavior("create", "Photo") @capability("photos.write")
  op addPhoto(@path @parentPath("album") album: string, @body input: PhotoIn): { @statusCode _: 201; @body photo: Photo; } | Bad | NotFound;
  @route("/api/albums/{album}/photos/{id}") @get @behavior("get", "Photo") @capability("photos.read")
  op getPhoto(@path @parentPath("album") album: string, @path id: int32): Photo | NotFound | Bad;
  @route("/api/albums/{album}/photos/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Photo", "caption", "caption") @capability("photos.write")
  op recaption(@path @parentPath("album") album: string, @path id: int32, @body input: PhotoIn): Photo | NotFound | Bad;
  @route("/api/albums/{album}/photos/{id}") @delete @behavior("delete", "Photo") @capability("photos.write")
  op removePhoto(@path @parentPath("album") album: string, @path id: int32): { @statusCode _: 204; } | NotFound | Bad;
  @route("/api/albums/{album}/photos") @get @behavior("queryPage", "Photo") @queryOrder("id", "asc") @capability("photos.read")
  op albumPhotos(@path @parentPath("album") album: string,
    @query @queryFilter("caption", "contains") caption?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): PhotoPage | Bad | NotFound;
  @route("/api/photo-list") @get @behavior("listPage", "Photo") @capability("photos.read")
  op listPhotos(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): PhotoPage | Bad;
  @route("/api/photos") @get @behavior("queryPage", "Photo") @queryOrder("id", "asc") @capability("photos.read")
  op findPhotos(@query @linkFilter("Tagging", "photo", "tag") tag?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): PhotoPage | Bad;

  @route("/api/tags") @post @behavior("create", "Tag") @capability("tags.write")
  op createTag(@body input: Tag): { @statusCode _: 201; @body tag: Tag; } | Bad | Clash;
  @route("/api/tags/{label}") @get @behavior("get", "Tag") @capability("tags.read")
  op getTag(@path label: string): Tag | NotFound;
  @route("/api/tags") @get @behavior("listPage", "Tag") @capability("tags.read")
  op listTags(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TagPage | Bad;
  @route("/api/photo-tags/{photo}") @get @behavior("queryPage", "Tag") @queryOrder("label", "asc") @capability("tags.read")
  op photoTags(@path @linkFilter("Tagging", "tag", "photo") photo: int32,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TagPage | Bad | NotFound;

  @route("/api/taggings") @post @behavior("create", "Tagging") @capability("taggings.write")
  op tagPhoto(@body input: TaggingIn): { @statusCode _: 201; @body tagging: Tagging; } | Bad | Clash;
  @route("/api/taggings/{id}") @get @behavior("get", "Tagging") @capability("taggings.read")
  op getTagging(@path id: int32): Tagging | NotFound | Bad;
  @route("/api/taggings") @get @behavior("listPage", "Tagging") @capability("taggings.read")
  op listTaggings(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TagPage | Bad;

  @route("/health") @get @behavior("health", "Album") @capability("public")
  op health(): Health;
}
`;
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen4-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes};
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

test("course catalog: parent paths and link filters reach the IR, both targets and the screen",async()=>{
 const r=await build(catalog);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 for(const name of ["addLesson","getLesson","retitleLesson","publishLesson","removeLesson","courseLessons"])
  assert.deepEqual(op(name).wire?.parent,{parameter:"course",field:"course",key:"code"},name);
 assert.deepEqual(op("catalogLessons").wire.parent,{parameter:"slug",field:"course",key:"slug"});
 assert.deepEqual(op("courseStudents").behavior.filters.find(f=>f.parameter==="code"),
  {parameter:"code",field:"code",operator:"eq",type:"string",link:{entity:"Enrollment",source:"student",target:"course"},path:true});
 assert.deepEqual(op("searchCourses").behavior.filters.find(f=>f.parameter==="studentEmail"),
  {parameter:"studentEmail",field:"email",operator:"eq",type:"string",link:{entity:"Enrollment",source:"course",target:"student"}});
 assert.equal(op("listLessons").wire,undefined);
 assert.doesNotThrow(()=>assertParentPaths(r.ir));
 // The parent is resolved by its key and every keyed child is matched to it.
 const scope=parentScope(r.ir,op("getLesson"));
 assert.equal(scope.resolve,'SELECT p."code" AS "k" FROM "course" p WHERE p."code" = :parent');
 assert.equal(scope.member,'SELECT 1 FROM "lesson" c WHERE c."id" = :id AND c."course" = :parent');
 assert.deepEqual(scope.requiredRead,["courses.read"]);
 assert.equal(parentScope(r.ir,op("catalogLessons")).resolve,'SELECT p."code" AS "k" FROM "course" p WHERE p."slug" = :parent');
 const scoped=buildQueryPlan(r.ir,op("catalogLessons"));
 assert.equal(scoped.scope.predicate,'t0."course" = ?');
 assert.deepEqual(scoped.requiredRead,["courses.read"]);
 const students=buildQueryPlan(r.ir,op("courseStudents"));
 assert.match(students.scope.predicate,/EXISTS \(SELECT 1 FROM "enrollment" l WHERE l\."student" = t0\."handle" AND l\."course" = \?\)/);
 assert.deepEqual(students.requiredRead,["courses.read","enrollments.read"]);
 const search=buildQueryPlan(r.ir,op("searchCourses"));
 assert.match(search.filters.find(f=>f.name==="studentEmail").predicate,/INNER JOIN "student" g ON l\."student" = g\."handle".*g\."email" = \?/);
 // The scoped columns are indexed for the reads that use them.
 assert.ok(scoped.ddl.some(x=>/ON "lesson" \("course"\)/.test(x)),scoped.ddl.join("\n"));
 assert.ok(students.ddl.some(x=>/ON "enrollment" \("course"\)/.test(x))&&students.ddl.some(x=>/ON "enrollment" \("student"\)/.test(x)),students.ddl.join("\n"));
 // OpenAPI declares the parent on the path and the 404 for a missing one.
 assert.deepEqual(r.openapi.paths["/api/courses/{course}/lessons"].post.parameters.map(p=>[p.name,p.in]),[["course","path"]]);
 assert.ok(r.openapi.paths["/api/catalog/{slug}/lessons"].get.responses["404"]);
 // Both runtimes receive the same scope.
 const nestOps=JSON.parse(r.nest.manifest).operations??JSON.parse(r.nest.manifest).ops;
 const nestOp=n=>nestOps.find(o=>o.name===n);
 assert.deepEqual(nestOp("removeLesson").parentScope,scope);
 assert.equal(nestOp("courseLessons").parentScope,undefined);
 assert.match(r.spring.manifest,/Map\.entry\("getLesson",new ParentScope\("course","course","course","string",1,20,null,null,"\^\[A-Z0-9-\]\+\$",List\.of\("courses\.read"\),/);
 assert.match(r.spring.manifest,/new QueryScope\("slug","string",1,40,null,null,"\^\[a-z0-9-\]\+\$","SELECT p\.\\"code\\" AS \\"k\\" FROM \\"course\\" p WHERE p\.\\"slug\\" = :parent","t0\.\\"course\\" = \?"\)/);
 for(const target of ["nest","spring"]){
  const res=n=>r[target].ui.resources.find(x=>x.entity.name===n);
  const lesson=res("Lesson"),student=res("Student"),course=res("Course");
  const parent={parameter:"course",field:"course",entity:"Course",child:"Lesson"};
  for(const kind of ["create","get","delete"])assert.deepEqual(lesson.operations[kind].parent,parent,target+" "+kind);
  assert.deepEqual(lesson.patchFieldsOptions[0].parent,parent);
  assert.deepEqual(lesson.transitions[0].parent,parent);
  // The screen's search is the unscoped one; lists under a parent are kept
  // apart, and one keyed by another field (the slug) is not offered.
  assert.equal(lesson.operations.queryPage.path,"/api/lesson-search",target);
  assert.deepEqual(lesson.scopedQueries.map(q=>[q.name,q.parent]),[["courseLessons",parent]]);
  assert.deepEqual(student.scopedQueries.map(q=>[q.name,q.parent,q.requiredCapabilities]),
   [["courseStudents",{parameter:"code",entity:"Course",child:"Student",link:"Enrollment"},["courses.read","enrollments.read"]]]);
  assert.equal(course.scopedQueries,undefined);
  assert.equal(course.operations.queryPage.path,"/api/course-search");
  const all=["courses.read","lessons.read","students.read","enrollments.read"];
  const links=relatedNavigation(r[target].ui.resources,course.entity,all);
  assert.deepEqual(links.map(l=>[l.entity,l.field,l.parameter]),[["Lesson","course","course"],["Student","Enrollment","code"]]);
  assert.deepEqual(relatedNavigation(r[target].ui.resources,course.entity,all.filter(c=>c!=="enrollments.read")).map(l=>l.entity),["Lesson"]);
 }
});

test("albums: a second domain composes the same parent paths and link filters",async()=>{
 const r=await build(albums);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.deepEqual(op("addPhoto").wire.parent,{parameter:"album",field:"album",key:"slug"});
 assert.deepEqual(op("photoTags").behavior.filters[0],{parameter:"photo",field:"id",operator:"eq",type:"int32",link:{entity:"Tagging",source:"tag",target:"photo"},path:true});
 assert.equal(parentScope(r.ir,op("recaption")).member,'SELECT 1 FROM "photo" c WHERE c."id" = :id AND c."album" = :parent');
 assert.match(buildQueryPlan(r.ir,op("photoTags")).scope.predicate,/l\."tag" = t0\."label" AND l\."photo" = \?/);
 assert.match(buildQueryPlan(r.ir,op("findPhotos")).filters[0].predicate,/l\."photo" = t0\."id" AND l\."tag" = \?/);
 assert.deepEqual(buildQueryPlan(r.ir,op("albumPhotos")).filters.map(f=>f.name),["caption"]);
 for(const target of ["nest","spring"]){
  const res=n=>r[target].ui.resources.find(x=>x.entity.name===n);
  assert.deepEqual(res("Photo").operations.create.parent,{parameter:"album",field:"album",entity:"Album",child:"Photo"});
  assert.equal(res("Photo").operations.queryPage.path,"/api/photos");
  assert.deepEqual(res("Tag").scopedQueries[0].parent,{parameter:"photo",entity:"Photo",child:"Tag",link:"Tagging"});
  // Photos have no unscoped album filter, so the album's list is offered.
  assert.deepEqual(relatedNavigation(r[target].ui.resources,res("Album").entity,["albums.read","photos.read","tags.read","taggings.read"]).map(l=>[l.entity,l.parameter]),[["Photo","album"]]);
 }
});

test("parent paths are refused when the parent is not plainly named",async()=>{
 const base=catalog;
 const get='op getLesson(@path @parentPath("course") course: string, @path lessonId: int32)';
 // A member addressed by another unique field than the parent identity.
 await refused(variant(base,['@route("/api/courses/{course}/lessons/{lessonId}") @get','@route("/api/courses/{slug}/lessons/{lessonId}") @get'],[get,'op getLesson(@path @parentPath("course", "slug") slug: string, @path lessonId: int32)']),/invalid-parent-path/);
 // Not a reference, a non-unique key, an unknown field.
 await refused(variant(base,[get,'op getLesson(@path @parentPath("title") course: string, @path lessonId: int32)']),/invalid-parent-path/);
 await refused(variant(base,['@parentPath("course", "slug") slug','@parentPath("course", "title") slug']),/invalid-parent-path/);
 await refused(variant(base,[get,'op getLesson(@path @parentPath("nope") course: string, @path lessonId: int32)']),/invalid-parent-path/);
 // The parent comes first on the path.
 await refused(variant(base,['@route("/api/courses/{course}/lessons/{lessonId}") @get','@route("/api/lessons/{lessonId}/of/{course}") @get']),/invalid-parent-path/);
 // A cascading reference is not a parent the path can hold.
 await refused(variant(base,['@reference("Course", "restrict") @minLength(1) @maxLength(20) course: string;','@reference("Course", "cascade") @minLength(1) @maxLength(20) course: string;']),/invalid-parent-path|reference/);
 // The reference is written only when the child is created.
 await refused(variant(base,['@behavior("patchFields", "Lesson", "title", "title")','@behavior("patchFields", "Lesson", "course", "title")']),/invalid-parent-path|patch/);
 // The parent needs its one read.
 await refused(variant(base,['  @route("/api/courses/{code}") @get @behavior("get", "Course") @capability("courses.read")\n  op getCourse(@path code: string): Course | Missing | Forbidden;\n','']),/invalid-parent-path/);
 // Only the declared kinds take a parent path.
 await refused(variant(base,['op listLessons(','op listLessons(@path @parentPath("course") course: string, '],['@route("/api/lessons") @get','@route("/api/courses/{course}/lessons-all") @get']),/invalid-parent-path/);
 // A scoped list declares its 404.
 await refused(variant(base,['): LessonPage | Invalid | Missing | Forbidden;\n  @route("/api/catalog/{slug}/lessons")','): LessonPage | Invalid | Forbidden;\n  @route("/api/catalog/{slug}/lessons")']),/query-http/);
});

test("link filters are refused unless a link entity relates both sides",async()=>{
 const base=catalog,f='@linkFilter("Enrollment", "course", "student", "email")';
 for(const bad of ['@linkFilter("Lesson", "course", "student", "email")','@linkFilter("Enrollment", "student", "course", "email")',
   '@linkFilter("Enrollment", "course", "nope", "email")','@linkFilter("Enrollment", "course", "student", "handle_x")',
   '@linkFilter("Enrollment", "course", "course")'])
  await refused(variant(base,[f,bad]),/invalid-link-filter/);
 // A key that is not unique on the target.
 await refused(variant(base,['@unique @minLength(3) @maxLength(80) email: string;','@minLength(3) @maxLength(80) email: string;']),/invalid-link-filter/);
 // The link entity and its target each need their read.
 await refused(variant(base,['  @route("/api/enrollments/{id}") @get @behavior("get", "Enrollment") @capability("enrollments.read")\n  op getEnrollment(@path id: int32): Enrollment | Missing | Invalid | Forbidden;\n','']),/invalid-link-filter/);
});

test("the shared guard refuses tampered parent-path IR on both generators",async()=>{
 const r=await build(catalog,{emit:false});
 const tamper=(name,f)=>{const ir=structuredClone(r.ir);f(ir.operations.find(o=>o.name===name),ir);return ir;};
 const filter=(o,p)=>o.behavior.filters.find(x=>x.parameter===p);
 const cases=[
  tamper("getLesson",o=>{o.wire.parent.field="title";}),
  tamper("getLesson",o=>{o.wire.parent.key="slug";}),
  tamper("getLesson",o=>{o.wire.parent.key="title";}),
  tamper("getLesson",o=>{o.wire.parent.parameter="course; DROP";}),
  tamper("getLesson",o=>{o.wire.parent.extra=true;}),
  tamper("listLessons",o=>{o.wire={parent:{parameter:"course",field:"course",key:"code"}};}),
  tamper("addLesson",(o,ir)=>{ir.entities.find(e=>e.name==="Lesson").fields.find(f=>f.name==="course").reference.onDelete="cascade";}),
  tamper("courseStudents",o=>{filter(o,"code").link.entity="Lesson";}),
  tamper("courseStudents",o=>{filter(o,"code").link.target="student";}),
  tamper("courseStudents",o=>{filter(o,"code").link.extra="x";}),
  tamper("searchCourses",o=>{filter(o,"studentEmail").field="handle\" OR 1=1";}),
  tamper("searchCourses",o=>{filter(o,"studentEmail").type="int32";})];
 for(const ir of cases){
  const guard=/parent path|link filter|Unsafe|Invalid|Unsupported/i;
  assert.throws(()=>{assertParentPaths(ir);for(const o of ir.operations)if(o.behavior.kind==="queryPage")buildQueryPlan(ir,o);},guard);
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi),resolve("tests/vnext/.gen4-unused")),guard);
 }
 assert.equal(uiParent(r.ir,r.ir.operations.find(o=>o.name==="catalogLessons")),null);
});

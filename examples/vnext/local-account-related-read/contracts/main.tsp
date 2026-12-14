import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Independent diagnostic, not an addition to the pinned RealWorld protocol.
@service(#{title:"Local account nested public projection — diagnostic"})
namespace LocalAccountRelatedRead {
 @entity @account("email","users.self,catalog.write,catalog.title.write,catalog.favorite,catalog.note.write,catalog.feed","Token","generated")
 model Member {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(1) @maxLength(40) username:string;
  @unique @minLength(3) @maxLength(120) email:string;
  @maxLength(500) bio?:string|null;
  @maxLength(500) image?:string|null;
 }
 model User {email:string;token:string;username:string;bio:string|null;image:string|null;}
 model UserResponse {user:User;}
 model Registration {@minLength(1) @maxLength(40) username:string; @minLength(3) @maxLength(120) email:string; @password password:string;}
 model Login {email:string;@password password:string;}
 model Update {username?:string;email?:string;bio?:string|null;image?:string|null;@password password?:string;}
 model ErrorBody {errors:Record<string[]>;}
 @error model Invalid {@statusCode _:422; @body error:ErrorBody;}
 @error model Conflict {@statusCode _:409; @body error:ErrorBody;}
 @error model Unauthorized {@statusCode _:401;}
 @route("/api/users") @post @behavior("create","Member") @requestEnvelope("user") @responseEnvelope("user") @issueToken("token") @capability("public")
 op register(@body input:{user:Registration}):{@statusCode _:201;@body result:UserResponse;}|Conflict|Invalid;
 @route("/api/users/login") @post @behavior("login","Member") @requestEnvelope("user") @responseEnvelope("user") @issueToken("token") @capability("public")
 op login(@body input:{user:Login}):UserResponse|Unauthorized|Invalid;
 @route("/api/user") @get @behavior("currentAccount","Member") @responseEnvelope("user") @issueToken("token") @capability("users.self")
 op currentUser():UserResponse|Unauthorized|Invalid;
 @route("/api/user") @put @behavior("updateAccount","Member") @requestEnvelope("user") @responseEnvelope("user") @issueToken("token") @capability("users.self")
 op updateUser(@body input:{user:Update}):UserResponse|Unauthorized|Conflict|Invalid;
 model Profile {username:string;bio:string|null;image:string|null;following:boolean;}
 model ProfileResponse {profile:Profile;}
 @error model Missing {@statusCode _:404;}
 @route("/api/profiles/{username}") @get @behavior("accountProfile","Member") @accountProjection("Follow","username","username,bio,image","following","profile") @capability("public")
 op profile(@path username:string):ProfileResponse|Unauthorized|Missing|Invalid;
 @route("/api/profiles/{username}/follow") @post @behavior("accountRelate","Member") @accountProjection("Follow","username","username,bio,image","following","profile") @capability("users.self")
 op follow(@path username:string):ProfileResponse|Unauthorized|Missing|Invalid;
 @route("/api/profiles/{username}/follow") @delete @behavior("accountUnrelate","Member") @accountProjection("Follow","username","username,bio,image","following","profile") @capability("users.self")
 op unfollow(@path username:string):ProfileResponse|Unauthorized|Missing|Invalid;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Member") @capability("public") op health():Health;

 // Owner comes only from the verified account session; the FK is not writable.
 @entity @resourceAlias("slug","title") @resourceTags("tagList",10,40) @resourceMembership("Favorite","favorited","favoritesCount") @resourceChildren("Note","note","notes","id","body",500,"createdAt","updatedAt","author") model CatalogEntry {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @unique @minLength(1) @maxLength(80) slug:string;
  @minLength(1) @maxLength(80) title:string;
  @minLength(1) @maxLength(400) description:string;
  @serverTimestamp createdAt:utcDateTime;
  @serverTimestamp("update") updatedAt:utcDateTime;
  @ownerIdentity("writes") @reference("Member","restrict") @minLength(1) @maxLength(128) authorKey:string;
 }
 model CatalogEntryInput {@minLength(1) @maxLength(80) title:string; @minLength(1) @maxLength(400) description:string; @maxItems(10) tagList?:string[];}
 model TitleInput {@minLength(1) @maxLength(80) title?:string; @minLength(1) @maxLength(400) description?:string; @maxItems(10) tagList?:string[];}
 model NoteInput {@minLength(1) @maxLength(500) body:string;}
 model Note {id:int32;body:string;createdAt:utcDateTime;updatedAt:utcDateTime;author:Profile;}
 model NoteResponse {note:Note;}
 model NoteList {notes:Note[];}
 model ActiveLabels {labels:string[];}
 @route("/api/catalog-tags") @get @behavior("resourceTagList","CatalogEntry","labels") @capability("public")
 op activeLabels():ActiveLabels|GeneralInvalid;
 model EntrySummary {slug:string;title:string;description:string;createdAt:utcDateTime;updatedAt:utcDateTime;@maxItems(10) tagList:string[];favorited:boolean;favoritesCount:int32;author:Profile;}
 model EntryResponse {entry:EntrySummary;}
 model EntryPage {entries:EntrySummary[];entryCount:int32;}
 @error model GeneralInvalid {@statusCode _:400;message:string;}
 @error model GeneralConflict {@statusCode _:409;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @route("/api/catalog") @post @behavior("create","CatalogEntry") @requestEnvelope("entry") @respondWith("getCatalogEntry") @capability("catalog.write")
 op createCatalogEntry(@body input:{entry:CatalogEntryInput}):{@statusCode _:201;@body result:EntryResponse;}|GeneralInvalid|GeneralConflict|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}") @delete @behavior("delete","CatalogEntry") @capability("catalog.write")
 op deleteCatalogEntry(@path slug:string):{@statusCode _:204;}|Missing|GeneralConflict|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}") @put @behavior("patchFields","CatalogEntry","title","title") @editFields("title,description,tagList") @requestEnvelope("entry") @respondWith("getCatalogEntry") @capability("catalog.title.write")
 op updateCatalogTitle(@path slug:string,@body input:{entry:TitleInput}):EntryResponse|Missing|GeneralInvalid|GeneralConflict|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}/notes") @post @behavior("resourceChildCreate","CatalogEntry") @requestEnvelope("note") @capability("catalog.note.write")
 op createNote(@path slug:string,@body input:{note:NoteInput}):{@statusCode _:201;@body result:NoteResponse;}|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}/notes") @get @behavior("resourceChildList","CatalogEntry") @capability("public")
 op listNotes(@path slug:string):NoteList|Missing|GeneralInvalid|Unauthorized;
 @route("/api/catalog/{slug}/notes/{id}") @delete @behavior("resourceChildDelete","CatalogEntry") @capability("catalog.note.write")
 op deleteNote(@path slug:string,@path id:int32):{@statusCode _:204;}|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}/favorite") @post @behavior("resourceRelate","CatalogEntry") @respondWith("getCatalogEntry") @capability("catalog.favorite")
 op favorite(@path slug:string):EntryResponse|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}/favorite") @delete @behavior("resourceUnrelate","CatalogEntry") @respondWith("getCatalogEntry") @capability("catalog.favorite")
 op unfavorite(@path slug:string):EntryResponse|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/catalog/{slug}") @get @behavior("get","CatalogEntry") @readResponse("entry","slug,title,description,createdAt,updatedAt") @readRelated("author","authorKey","username,bio,image","following") @capability("public")
 op getCatalogEntry(@path slug:string):EntryResponse|Missing|Unauthorized|Forbidden|GeneralInvalid;
 @route("/api/catalog/stream") @get @behavior("resourceFeed","CatalogEntry","listCatalogEntry") @capability("catalog.feed")
 op stream(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EntryPage|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/catalog") @get @behavior("listPage","CatalogEntry") @queryOrder("createdAt","desc") @readResponse("entries","slug,title,description,createdAt,updatedAt","entryCount") @readRelated("author","authorKey","username,bio,image","following") @capability("public")
 op listCatalogEntry(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,
  @query @queryFilter("tagList","eq") @minLength(1) @maxLength(40) tag?:string,
  @query @queryFilter("author.username","eq") @minLength(1) @maxLength(40) author?:string,
  @query @queryFilter("Favorite.username","eq") @minLength(1) @maxLength(40) favorited?:string):EntryPage|GeneralInvalid|Unauthorized|Forbidden;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Transactional update clock"})
namespace UpdateClockRepresentation {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model Author {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) displayName:string; @minLength(1) @maxLength(80) internalNote:string; bio:string | null; joinedAt:utcDateTime;}
 model AuthorInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) displayName:string; @minLength(1) @maxLength(80) internalNote:string; bio:string | null; joinedAt:utcDateTime;}
 model AuthorSummary {displayName:string; bio:string | null; joinedAt:utcDateTime;}
 model AuthorResponse {author:AuthorSummary;}
 model AuthorPage {authors:AuthorSummary[];authorCount:int32;}
 @route("/api/authors") @post @behavior("create","Author") @capability("authors.write") op createAuthor(@body input:AuthorInput):{@statusCode _:201;@body result:Author;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/authors/{code}") @get @behavior("get","Author") @readResponse("author","displayName,bio,joinedAt") @capability("public") op getAuthor(@path code:string):AuthorResponse|Missing|Unauthenticated|Forbidden|Invalid;
 @route("/api/authors") @get @behavior("listPage","Author") @readResponse("authors","displayName,bio,joinedAt","authorCount") @capability("public") op listAuthor(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):AuthorPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/authors/{code}") @delete @behavior("delete","Author") @capability("authors.write") op deleteAuthor(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @entity model CatalogEntry {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string; @reference("Author","restrict") @minLength(1) @maxLength(40) authorCode:string; description:string | null; @serverTimestamp createdAt:utcDateTime; @serverTimestamp("update") updatedAt:utcDateTime;}
 model CatalogEntryInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string; @minLength(1) @maxLength(40) authorCode:string; description:string | null;}
 model CatalogSummary {title:string;description:string | null;createdAt:utcDateTime;updatedAt:utcDateTime;author:AuthorSummary;}
 model CatalogRecordResponse {entry:CatalogSummary;}
 model CatalogEntryPage {entries:CatalogSummary[];entryCount:int32;}
 @route("/api/catalog") @post @behavior("create","CatalogEntry") @capability("catalog.write") op createCatalogEntry(@body input:CatalogEntryInput):{@statusCode _:201;@body result:CatalogEntry;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/catalog/{code}") @get @behavior("get","CatalogEntry") @readResponse("entry","title,description,createdAt,updatedAt") @readRelated("author","authorCode","displayName,bio,joinedAt") @capability("public") op getCatalogEntry(@path code:string):CatalogRecordResponse|Missing|Unauthenticated|Forbidden|Invalid;
 @route("/api/catalog") @get @behavior("listPage","CatalogEntry") @readResponse("entries","title,description,createdAt,updatedAt","entryCount") @readRelated("author","authorCode","displayName,bio,joinedAt") @capability("public") op listCatalogEntry(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CatalogEntryPage|Invalid|Unauthenticated|Forbidden;
 model TitlePatch {@minLength(1) @maxLength(80) title:string;}
 @route("/api/catalog/{code}") @patch @behavior("patchFields","CatalogEntry","title","title") @capability("catalog.write") op patchCatalogTitle(@path code:string,@body input:TitlePatch):CatalogEntry|Invalid|Missing|Unauthenticated|Forbidden;
 @route("/api/catalog/{code}") @delete @behavior("delete","CatalogEntry") @capability("catalog.write") op deleteCatalogEntry(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 model DescriptionPatch {description:string | null;}
 @entity model Profile {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string; description:string | null; @serverTimestamp createdAt:utcDateTime; @serverTimestamp("update") updatedAt:utcDateTime;}
 model ProfileInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string; description:string | null;}
 model ProfileSummary {title:string;description:string | null;createdAt:utcDateTime;updatedAt:utcDateTime;}
 model ProfileRecordResponse {entry:ProfileSummary;}
 model ProfilePage {entries:ProfileSummary[];entryCount:int32;}
 @route("/api/profiles") @post @behavior("create","Profile") @capability("profiles.write") op createProfile(@body input:ProfileInput):{@statusCode _:201;@body result:Profile;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/profiles/{code}") @get @behavior("get","Profile") @readResponse("entry","title,description,createdAt,updatedAt") @capability("public") op getProfile(@path code:string):ProfileRecordResponse|Missing|Unauthenticated|Forbidden|Invalid;
 @route("/api/profiles") @get @behavior("listPage","Profile") @readResponse("entries","title,description,createdAt,updatedAt","entryCount") @capability("public") op listProfile(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ProfilePage|Invalid|Unauthenticated|Forbidden;
 @route("/api/profiles/{code}") @patch @behavior("patchFields","Profile","description","description") @capability("profiles.write") op patchProfileDescription(@path code:string,@body input:DescriptionPatch):Profile|Invalid|Missing|Unauthenticated|Forbidden;
 @route("/api/profiles/{code}") @delete @behavior("delete","Profile") @capability("profiles.write") op deleteProfile(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @entity model PrivateEntry {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string;}
 model PrivateEntryInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string;}
 model PrivateEntryPage {items:PrivateEntry[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/vault") @post @behavior("create","PrivateEntry") @capability("vault.write") op createPrivateEntry(@body input:PrivateEntryInput):{@statusCode _:201;@body result:PrivateEntry;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/vault/{code}") @get @behavior("get","PrivateEntry") @capability("vault.read") op getPrivateEntry(@path code:string):PrivateEntry|Missing|Unauthenticated|Forbidden|Invalid;
 @route("/api/vault") @get @behavior("listPage","PrivateEntry") @capability("vault.read") op listPrivateEntry(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PrivateEntryPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/vault/{code}") @delete @behavior("delete","PrivateEntry") @capability("vault.write") op deletePrivateEntry(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/health") @get @behavior("health","CatalogEntry") @capability("public") op health():Health;
}

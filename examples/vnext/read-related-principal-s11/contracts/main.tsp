import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Related verified principal membership projection"})
namespace RelatedPrincipalRepresentation {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
@entity model Author {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) displayName:string; @minLength(1) @maxLength(80) internalNote:string;}
model AuthorInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) displayName:string; @minLength(1) @maxLength(80) internalNote:string;}
model AuthorSummary {displayName:string;following:boolean;}
model AuthorDetail {displayName:string;following:boolean;followersCount:int32;}
model AuthorResponse {author:AuthorDetail;}
model AuthorPage {authors:AuthorDetail[];authorCount:int32;}
@route("/api/authors") @post @behavior("create","Author") @capability("author.write") op createAuthor(@body input:AuthorInput):{@statusCode _:201;@body result:Author;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/authors/{code}") @delete @behavior("delete","Author") @capability("author.write") op deleteAuthor(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/authors/{code}") @get @behavior("get","Author") @readResponse("author","displayName") @readCount("followersCount","Follow","authorCode","memberCode") @readPrincipalMembership("following","https://issuer.protocolia.test") @capability("public") op getAuthor(@path code:string):AuthorResponse|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/authors") @get @behavior("listPage","Author") @readResponse("authors","displayName","authorCount") @readCount("followersCount","Follow","authorCode","memberCode") @readPrincipalMembership("following","https://issuer.protocolia.test") @capability("public") op listAuthor(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):AuthorPage|Invalid|Unauthenticated|Forbidden;
@entity model CatalogEntry {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string; @reference("Author","restrict") @minLength(1) @maxLength(40) authorCode:string;}
model CatalogEntryInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string; @minLength(1) @maxLength(40) authorCode:string;}
@entity model Tag {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) label:string; @minLength(1) @maxLength(80) internalNote:string;}
model TagInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) label:string; @minLength(1) @maxLength(80) internalNote:string;}
@maxCardinality(3,"entryCode") @uniqueTogether("entryCode,tagCode") @entity model EntryTag {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("CatalogEntry","restrict") @minLength(1) @maxLength(40) entryCode:string; @reference("Tag","restrict") @minLength(1) @maxLength(40) tagCode:string;}
model EntryTagInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) entryCode:string; @minLength(1) @maxLength(40) tagCode:string;}
model TagSummary {label:string;}
model TagResponse {tag:TagSummary;}
model TagPage {tags:TagSummary[];tagCount:int32;}
model EntrySummary {title:string; author:AuthorSummary; favoritesCount:int32; favorited:boolean; @maxItems(3) tagList:string[];}
model EntryResponse {entry:EntrySummary;}
model EntryPage {entries:EntrySummary[];entryCount:int32;}
model EntryTagPage {items:EntryTag[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
@route("/api/catalog") @post @behavior("create","CatalogEntry") @capability("catalog.write") op createCatalogEntry(@body input:CatalogEntryInput):{@statusCode _:201;@body result:CatalogEntry;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/catalog/{code}") @delete @behavior("delete","CatalogEntry") @capability("catalog.write") op deleteCatalogEntry(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/catalog/{code}") @get @behavior("get","CatalogEntry") @readResponse("entry","title") @readRelated("author","authorCode","displayName","following") @readThrough("tagList","EntryTag","entryCode","tagCode","label","scalar") @readCount("favoritesCount","Favorite","entryCode","memberCode") @readPrincipalMembership("favorited","https://issuer.protocolia.test") @capability("public") op getCatalogEntry(@path code:string):EntryResponse|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/catalog") @get @behavior("listPage","CatalogEntry") @readResponse("entries","title","entryCount") @readRelated("author","authorCode","displayName","following") @readThrough("tagList","EntryTag","entryCode","tagCode","label","scalar") @readCount("favoritesCount","Favorite","entryCode","memberCode") @readPrincipalMembership("favorited","https://issuer.protocolia.test") @capability("public") op listCatalogEntry(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("tagList","eq") @minLength(1) @maxLength(80) tag?:string,@query @queryFilter("author.displayName","eq") @minLength(1) @maxLength(80) author?:string):EntryPage|Invalid|Unauthenticated|Forbidden;
@route("/api/tags") @post @behavior("create","Tag") @capability("tag.write") op createTag(@body input:TagInput):{@statusCode _:201;@body result:Tag;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/tags/{code}") @delete @behavior("delete","Tag") @capability("tag.write") op deleteTag(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/tags/{code}") @get @behavior("get","Tag") @readResponse("tag","label") @capability("public") op getTag(@path code:string):TagResponse|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/tags") @get @behavior("listPage","Tag") @readResponse("tags","label","tagCount") @capability("public") op listTag(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):TagPage|Invalid|Unauthenticated|Forbidden;
@route("/api/entry-tags") @post @behavior("create","EntryTag") @capability("link.write") op createEntryTag(@body input:EntryTagInput):{@statusCode _:201;@body result:EntryTag;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/entry-tags/{code}") @delete @behavior("delete","EntryTag") @capability("link.write") op deleteEntryTag(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/entry-tags/{code}") @get @behavior("get","EntryTag")  @capability("link.read") op getEntryTag(@path code:string):EntryTag|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/entry-tags") @get @behavior("listPage","EntryTag")  @capability("link.read") op listEntryTag(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EntryTagPage|Invalid|Unauthenticated|Forbidden;
@entity model Member {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) secret:string;}
model MemberInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) secret:string;}
model MemberPage {items:Member[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
@maxCardinality(3,"entryCode") @uniqueTogether("entryCode,memberCode") @entity model Favorite {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("CatalogEntry","restrict") @minLength(1) @maxLength(40) entryCode:string; @reference("Member","restrict") @minLength(1) @maxLength(40) memberCode:string;}
model FavoriteInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) entryCode:string; @minLength(1) @maxLength(40) memberCode:string;}
model FavoritePage {items:Favorite[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
@route("/api/members") @post @behavior("create","Member") @capability("members.write") op createMember(@body input:MemberInput):{@statusCode _:201;@body result:Member;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/members/{code}") @delete @behavior("delete","Member") @capability("members.write") op deleteMember(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/members/{code}") @get @behavior("get","Member") @capability("members.read") op getMember(@path code:string):Member|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/members") @get @behavior("listPage","Member") @capability("members.read") op listMember(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):MemberPage|Invalid|Unauthenticated|Forbidden;
@route("/api/favorites") @post @behavior("create","Favorite") @capability("favorites.write") op createFavorite(@body input:FavoriteInput):{@statusCode _:201;@body result:Favorite;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/favorites/{code}") @delete @behavior("delete","Favorite") @capability("favorites.write") op deleteFavorite(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/favorites/{code}") @get @behavior("get","Favorite") @capability("favorites.read") op getFavorite(@path code:string):Favorite|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/favorites") @get @behavior("listPage","Favorite") @capability("favorites.read") op listFavorite(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):FavoritePage|Invalid|Unauthenticated|Forbidden;
@maxCardinality(3,"authorCode") @uniqueTogether("authorCode,memberCode") @entity model Follow {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Author","restrict") @minLength(1) @maxLength(40) authorCode:string; @reference("Member","restrict") @minLength(1) @maxLength(40) memberCode:string;}
model FollowInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) authorCode:string; @minLength(1) @maxLength(40) memberCode:string;}
model FollowPage {items:Follow[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
@route("/api/follows") @post @behavior("create","Follow") @capability("follows.write") op createFollow(@body input:FollowInput):{@statusCode _:201;@body result:Follow;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/follows/{code}") @delete @behavior("delete","Follow") @capability("follows.write") op deleteFollow(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/follows/{code}") @get @behavior("get","Follow") @capability("follows.read") op getFollow(@path code:string):Follow|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/follows") @get @behavior("listPage","Follow") @capability("follows.read") op listFollow(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):FollowPage|Invalid|Unauthenticated|Forbidden;
  @entity model PrivateEntry {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string;}
 model PrivateEntryInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) title:string;}
 model PrivateEntryPage {items:PrivateEntry[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/vault") @post @behavior("create","PrivateEntry") @capability("vault.write") op createPrivateEntry(@body input:PrivateEntryInput):{@statusCode _:201;@body result:PrivateEntry;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/vault/{code}") @get @behavior("get","PrivateEntry") @capability("vault.read") op getPrivateEntry(@path code:string):PrivateEntry|Missing|Unauthenticated|Forbidden|Invalid;
 @route("/api/vault") @get @behavior("listPage","PrivateEntry") @capability("vault.read") op listPrivateEntry(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PrivateEntryPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/vault/{code}") @delete @behavior("delete","PrivateEntry") @capability("vault.write") op deletePrivateEntry(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/health") @get @behavior("health","CatalogEntry") @capability("public") op health():Health;
}

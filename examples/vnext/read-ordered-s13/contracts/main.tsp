import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Ordered public projections"})
namespace OrderedPublicReads {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 // Independent use of the same ordering and root filter on integer values.
 @entity model Station {
   @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
   @minLength(1) @maxLength(40) region:string;
   @minValue(0) @maxValue(10000) elevation:int32;
 }
 model StationInput {...Station;}
 model StationRow {code:string; region:string; elevation:int32;}
 model StationDetail {station:StationRow;}
 model Stations {stations:StationRow[]; total:int32;}
 @route("/api/stations") @post @behavior("create","Station") @capability("stations.write")
 op createStation(@body input:StationInput):{@statusCode _:201;@body result:Station;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/stations/{code}") @delete @behavior("delete","Station") @capability("stations.write")
 op deleteStation(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/api/stations/{code}") @get @behavior("get","Station") @capability("public")
 @readResponse("station","code,region,elevation")
 op station(@path code:string):StationDetail|Missing|Unauthenticated|Forbidden|Invalid;
 @route("/api/stations") @get @behavior("listPage","Station") @capability("public")
 @readResponse("stations","code,region,elevation","total") @queryOrder("elevation","desc")
 op stations(@query @minValue(1) @maxValue(50) limit?:int32=2,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0,
    @query @queryFilter("region","eq") @minLength(1) @maxLength(40) region?:string):Stations|Invalid|Unauthenticated|Forbidden;
@entity model Author {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) username:string; bio:string | null; image:string | null; @minLength(1) @maxLength(80) internalNote:string;}
model AuthorInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) username:string; bio:string | null; image:string | null; @minLength(1) @maxLength(80) internalNote:string;}
model AuthorSummary {username:string; bio:string | null; image:string | null;following:boolean;}
model AuthorDetail {username:string; bio:string | null; image:string | null;following:boolean;followersCount:int32;}
model AuthorResponse {author:AuthorDetail;}
model AuthorPage {authors:AuthorDetail[];authorCount:int32;}
@route("/api/authors") @post @behavior("create","Author") @capability("author.write") op createAuthor(@body input:AuthorInput):{@statusCode _:201;@body result:Author;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/authors/{code}") @delete @behavior("delete","Author") @capability("author.write") op deleteAuthor(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/authors/{code}") @get @behavior("get","Author") @readResponse("author","username,bio,image") @readCount("followersCount","Follow","authorCode","memberCode") @readPrincipalMembership("following","https://issuer.protocolia.test") @capability("public") op getAuthor(@path code:string):AuthorResponse|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/authors") @get @queryOrder("username","asc") @behavior("listPage","Author") @readResponse("authors","username,bio,image","authorCount") @readCount("followersCount","Follow","authorCode","memberCode") @readPrincipalMembership("following","https://issuer.protocolia.test") @capability("public") op listAuthor(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("username","eq") @minLength(1) @maxLength(80) name?:string):AuthorPage|Invalid|Unauthenticated|Forbidden;
@entity model Article {@publicIdentity @unique @minLength(1) @maxLength(40) slug:string; @minLength(1) @maxLength(200) title:string; @minLength(1) @maxLength(400) description:string; @minLength(1) @maxLength(10000) body:string; @reference("Author","restrict") @minLength(1) @maxLength(40) authorCode:string; @serverTimestamp createdAt:utcDateTime; @serverTimestamp("update") updatedAt:utcDateTime;}
model ArticleInput {@minLength(1) @maxLength(40) slug:string; @minLength(1) @maxLength(200) title:string; @minLength(1) @maxLength(400) description:string; @minLength(1) @maxLength(10000) body:string; @minLength(1) @maxLength(40) authorCode:string;}
@entity model Tag {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) label:string; @minLength(1) @maxLength(80) internalNote:string;}
model TagInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) label:string; @minLength(1) @maxLength(80) internalNote:string;}
@maxCardinality(3,"entryCode") @uniqueTogether("entryCode,tagCode") @entity model EntryTag {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Article","restrict") @minLength(1) @maxLength(40) entryCode:string; @reference("Tag","restrict") @minLength(1) @maxLength(40) tagCode:string;}
model EntryTagInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) entryCode:string; @minLength(1) @maxLength(40) tagCode:string;}
model TagSummary {label:string;}
model TagResponse {tag:TagSummary;}
model TagPage {tags:TagSummary[];tagCount:int32;}
model ArticleDetail {...EntrySummary; body:string;}
model EntrySummary {slug:string; title:string; description:string; createdAt:utcDateTime; updatedAt:utcDateTime; author:AuthorSummary; favoritesCount:int32; favorited:boolean; @maxItems(3) tagList:string[];}
model EntryResponse {article:ArticleDetail;}
model EntryPage {articles:EntrySummary[];articlesCount:int32;}
model EntryTagPage {items:EntryTag[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
model TitlePatch {@minLength(1) @maxLength(200) title:string;}
@route("/api/articles/{slug}") @patch @behavior("patchFields","Article","title","title") @capability("articles.write") op updateTitle(@path slug:string,@body input:TitlePatch):Article|Invalid|Missing|Unauthenticated|Forbidden;
@route("/api/articles") @post @behavior("create","Article") @capability("articles.write") op createArticle(@body input:ArticleInput):{@statusCode _:201;@body result:Article;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/articles/{slug}") @delete @behavior("delete","Article") @capability("articles.write") op deleteArticle(@path slug:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/articles/{slug}") @get @behavior("get","Article") @readResponse("article","slug,title,description,body,createdAt,updatedAt") @readRelated("author","authorCode","username,bio,image","following") @readThrough("tagList","EntryTag","entryCode","tagCode","label","scalar") @readCount("favoritesCount","Favorite","entryCode","memberCode") @readPrincipalMembership("favorited","https://issuer.protocolia.test") @capability("public") op getArticle(@path slug:string):EntryResponse|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/articles") @get @behavior("listPage","Article") @queryOrder("createdAt","desc") @readResponse("articles","slug,title,description,createdAt,updatedAt","articlesCount") @readRelated("author","authorCode","username,bio,image","following") @readThrough("tagList","EntryTag","entryCode","tagCode","label","scalar") @readCount("favoritesCount","Favorite","entryCode","memberCode") @readPrincipalMembership("favorited","https://issuer.protocolia.test") @capability("public") op listArticle(@query @minValue(1) @maxValue(50) limit?:int32=20,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("tagList","eq") @minLength(1) @maxLength(80) tag?:string,@query @queryFilter("author.username","eq") @minLength(1) @maxLength(80) author?:string):EntryPage|Invalid|Unauthenticated|Forbidden;
@route("/api/tags") @post @behavior("create","Tag") @capability("tag.write") op createTag(@body input:TagInput):{@statusCode _:201;@body result:Tag;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/tags/{code}") @delete @behavior("delete","Tag") @capability("tag.write") op deleteTag(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/tags/{code}") @get @behavior("get","Tag") @readResponse("tag","label") @capability("public") op getTag(@path code:string):TagResponse|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/tags") @get @queryOrder("label","asc") @behavior("listPage","Tag") @readResponse("tags","label","tagCount") @capability("public") op listTag(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("label","eq") @minLength(1) @maxLength(80) label?:string):TagPage|Invalid|Unauthenticated|Forbidden;
@route("/api/entry-tags") @post @behavior("create","EntryTag") @capability("link.write") op createEntryTag(@body input:EntryTagInput):{@statusCode _:201;@body result:EntryTag;}|Invalid|Conflict|Unauthenticated|Forbidden;
@route("/api/entry-tags/{code}") @delete @behavior("delete","EntryTag") @capability("link.write") op deleteEntryTag(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
@route("/api/entry-tags/{code}") @get @behavior("get","EntryTag")  @capability("link.read") op getEntryTag(@path code:string):EntryTag|Missing|Unauthenticated|Forbidden|Invalid;
@route("/api/entry-tags") @get @behavior("listPage","EntryTag")  @capability("link.read") op listEntryTag(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EntryTagPage|Invalid|Unauthenticated|Forbidden;
@entity model Member {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) secret:string;}
model MemberInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(80) secret:string;}
model MemberPage {items:Member[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
@maxCardinality(3,"entryCode") @uniqueTogether("entryCode,memberCode") @entity model Favorite {@publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Article","restrict") @minLength(1) @maxLength(40) entryCode:string; @reference("Member","restrict") @minLength(1) @maxLength(40) memberCode:string;}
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
 @route("/health") @get @behavior("health","Article") @capability("public") op health():Health;
}

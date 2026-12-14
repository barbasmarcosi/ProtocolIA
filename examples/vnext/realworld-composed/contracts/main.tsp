import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Executable composition candidate for the pinned RealWorld API; see README for deviations.
// No app-specific generator code or replacement of the original acceptance contract.
@service(#{title:"RealWorld Conduit — composed candidate"})
namespace RealWorldComposed {
 @entity @account("email","users.self,articles.write,articles.edit,articles.favorite,articles.comment,articles.feed","Token","generated")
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
 @entity @resourceAlias("slug","title","digestSuffix","forbidden") @resourceTags("tagList",10,40) @resourceMembership("Favorite","favorited","favoritesCount") @resourceChildren("Comment","comment","comments","id","body",500,"createdAt","updatedAt","author") model ArticleRecord {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @unique @minLength(1) @maxLength(128) slug:string;
  @minLength(1) @maxLength(80) title:string;
  @minLength(1) @maxLength(400) description:string;
  @minLength(1) @maxLength(10000) body:string;
  @serverTimestamp createdAt:utcDateTime;
  @serverTimestamp("update") updatedAt:utcDateTime;
  @ownerIdentity("writes") @reference("Member","restrict") @minLength(1) @maxLength(128) authorKey:string;
 }
 model ArticleInput {@minLength(1) @maxLength(80) title:string; @minLength(1) @maxLength(400) description:string; @minLength(1) @maxLength(10000) body:string; @maxItems(10) tagList?:string[];}
 model ArticleEdit {@minLength(1) @maxLength(80) title?:string; @minLength(1) @maxLength(400) description?:string; @minLength(1) @maxLength(10000) body?:string; @maxItems(10) tagList?:string[];}
 model CommentInput {@minLength(1) @maxLength(500) body:string;}
 model Comment {id:int32;body:string;createdAt:utcDateTime;updatedAt:utcDateTime;author:Profile;}
 model CommentResponse {comment:Comment;}
 model CommentsResponse {comments:Comment[];}
 model TagsResponse {tags:string[];}
 @route("/api/tags") @get @behavior("resourceTagList","ArticleRecord","tags") @capability("public")
 op tags():TagsResponse|Invalid;
 model ArticleSummary {slug:string;title:string;description:string;createdAt:utcDateTime;updatedAt:utcDateTime;@maxItems(10) tagList:string[];favorited:boolean;favoritesCount:int32;author:Profile;}
 model Article {slug:string;title:string;description:string;body:string;createdAt:utcDateTime;updatedAt:utcDateTime;@maxItems(10) tagList:string[];favorited:boolean;favoritesCount:int32;author:Profile;}
 model ArticleResponse {article:Article;}
 model ArticlesResponse {articles:ArticleSummary[];articlesCount:int32;}
 @error model GeneralInvalid {@statusCode _:400;message:string;}
 @error model GeneralConflict {@statusCode _:409;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @route("/api/articles") @post @behavior("create","ArticleRecord") @requestEnvelope("article") @respondWith("article") @capability("articles.write")
 op createArticle(@body input:{article:ArticleInput}):{@statusCode _:201;@body result:ArticleResponse;}|GeneralInvalid|GeneralConflict|Unauthorized|Forbidden;
 @route("/api/articles/{slug}") @delete @behavior("delete","ArticleRecord") @capability("articles.write")
 op deleteArticle(@path slug:string):{@statusCode _:204;}|Missing|GeneralConflict|Unauthorized|Forbidden;
 @route("/api/articles/{slug}") @put @behavior("patchFields","ArticleRecord","title","title") @editFields("title,description,body,tagList") @requestEnvelope("article") @respondWith("article") @capability("articles.edit")
 op updateArticle(@path slug:string,@body input:{article:ArticleEdit}):ArticleResponse|Missing|GeneralInvalid|GeneralConflict|Unauthorized|Forbidden;
 @route("/api/articles/{slug}/comments") @post @behavior("resourceChildCreate","ArticleRecord") @requestEnvelope("comment") @capability("articles.comment")
 op createComment(@path slug:string,@body input:{comment:CommentInput}):{@statusCode _:201;@body result:CommentResponse;}|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/articles/{slug}/comments") @get @behavior("resourceChildList","ArticleRecord") @capability("public")
 op comments(@path slug:string):CommentsResponse|Missing|GeneralInvalid|Unauthorized;
 @route("/api/articles/{slug}/comments/{id}") @delete @behavior("resourceChildDelete","ArticleRecord") @capability("articles.comment")
 op deleteComment(@path slug:string,@path id:int32):{@statusCode _:204;}|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/articles/{slug}/favorite") @post @behavior("resourceRelate","ArticleRecord") @respondWith("article") @capability("articles.favorite")
 op favorite(@path slug:string):ArticleResponse|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/articles/{slug}/favorite") @delete @behavior("resourceUnrelate","ArticleRecord") @respondWith("article") @capability("articles.favorite")
 op unfavorite(@path slug:string):ArticleResponse|Missing|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/articles/{slug}") @get @behavior("get","ArticleRecord") @readResponse("article","slug,title,description,body,createdAt,updatedAt") @readRelated("author","authorKey","username,bio,image","following") @capability("public")
 op article(@path slug:string):ArticleResponse|Missing|Unauthorized|Forbidden|GeneralInvalid;
 @route("/api/articles/feed") @get @behavior("resourceFeed","ArticleRecord","articles") @capability("articles.feed")
 op feed(@query @minValue(1) @maxValue(50) limit?:int32=20,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ArticlesResponse|GeneralInvalid|Unauthorized|Forbidden;
 @route("/api/articles") @get @behavior("listPage","ArticleRecord") @queryOrder("createdAt","desc") @readResponse("articles","slug,title,description,createdAt,updatedAt","articlesCount") @readRelated("author","authorKey","username,bio,image","following") @capability("public")
 op articles(@query @minValue(1) @maxValue(50) limit?:int32=20,@query @minValue(0) @maxValue(1000000) offset?:int32=0,
  @query @queryFilter("tagList","eq") @minLength(1) @maxLength(40) tag?:string,
  @query @queryFilter("author.username","eq") @minLength(1) @maxLength(40) author?:string,
  @query @queryFilter("Favorite.username","eq") @minLength(1) @maxLength(40) favorited?:string):ArticlesResponse|GeneralInvalid|Unauthorized|Forbidden;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"RealWorld Conduit — external contract attempt"})
namespace Conduit {
 @entity model ArticleRecord {
  @publicIdentity @unique @minLength(1) @maxLength(120) slug:string;
  @minLength(1) @maxLength(200) title:string;
  @minLength(1) @maxLength(400) description:string;
  @minLength(1) @maxLength(10000) body:string;
 }
 // External wire models separate from persisted fields. No pretend behavior
 // annotation for requirements we cannot yet bind faithfully.
 model User {email:string;token:string;username:string;bio:string|null;image:string|null;}
 model Profile {username:string;bio:string|null;image:string|null;following:boolean;}
 model Article {slug:string;title:string;description:string;body:string;tagList:string[];createdAt:utcDateTime;updatedAt:utcDateTime;favorited:boolean;favoritesCount:int32;author:Profile;}
 model Comment {id:int32;createdAt:utcDateTime;updatedAt:utcDateTime;body:string;author:Profile;}
 model Login {email:string;password:string;}
 model Registration {username:string;email:string;password:string;}
 model UserUpdate {email?:string;password?:string;username?:string;bio?:string|null;image?:string|null;}
 model ArticleNew {title:string;description:string;body:string;tagList?:string[];}
 model ArticleUpdate {title?:string;description?:string;body?:string;tagList?:string[];}
 model UserResponse {user:User;}
 model ProfileResponse {profile:Profile;}
 model ArticleResponse {article:Article;}
 model ArticleSummary {slug:string;title:string;description:string;tagList:string[];createdAt:utcDateTime;updatedAt:utcDateTime;favorited:boolean;favoritesCount:int32;author:Profile;}
 model ArticlesResponse {articles:ArticleSummary[];articlesCount:int32;}
 model CommentResponse {comment:Comment;}
 model CommentsResponse {comments:Comment[];}
 model TagsResponse {tags:string[];}
 model ErrorBody {errors:Record<string[]>;}
 @error model Invalid {@statusCode _:422;@body error:ErrorBody;}
 @error model Unauthorized {@statusCode _:401;}
 @error model Forbidden {@statusCode _:403;}
 @error model Missing {@statusCode _:404;}
 @error model Conflict {@statusCode _:409;@body error:ErrorBody;}
 model Deleted {@statusCode _:204;}
 model CreatedUser {@statusCode _:201;@body result:UserResponse;}
 model CreatedArticle {@statusCode _:201;@body result:ArticleResponse;}
 model CreatedComment {@statusCode _:201;@body result:CommentResponse;}
 @route("/api/users/login") @post op login(@body input:{user:Login}):UserResponse|Unauthorized|Invalid;
 @route("/api/users") @post op register(@body input:{user:Registration}):CreatedUser|Conflict|Invalid;
 @route("/api/user") @get op currentUser():UserResponse|Unauthorized|Invalid;
 @route("/api/user") @put op updateUser(@body input:{user:UserUpdate}):UserResponse|Unauthorized|Invalid;
 @route("/api/profiles/{username}") @get op profile(@path username:string):ProfileResponse|Unauthorized|Missing|Invalid;
 @route("/api/profiles/{username}/follow") @post op follow(@path username:string):ProfileResponse|Unauthorized|Missing|Invalid;
 @route("/api/profiles/{username}/follow") @delete op unfollow(@path username:string):ProfileResponse|Unauthorized|Missing|Invalid;
 @route("/api/articles/feed") @get op feed(@query offset?:int32=0,@query limit?:int32=20):ArticlesResponse|Unauthorized|Invalid;
 @route("/api/articles") @get @behavior("listPage","ArticleRecord") @capability("public") op articles(@query tag?:string,@query author?:string,@query favorited?:string,@query offset?:int32=0,@query limit?:int32=20):ArticlesResponse|Unauthorized|Invalid;
 @route("/api/articles") @post @behavior("create","ArticleRecord") @capability("articles.write") op createArticle(@body input:{article:ArticleNew}):CreatedArticle|Unauthorized|Conflict|Invalid;
 @route("/api/articles/{slug}") @get @behavior("get","ArticleRecord") @capability("public") op article(@path slug:string):ArticleResponse|Missing|Invalid;
 @route("/api/articles/{slug}") @put op updateArticle(@path slug:string,@body input:{article:ArticleUpdate}):ArticleResponse|Unauthorized|Forbidden|Missing|Invalid;
 @route("/api/articles/{slug}") @delete @behavior("delete","ArticleRecord") @capability("articles.write") op deleteArticle(@path slug:string):Deleted|Unauthorized|Forbidden|Missing|Invalid;
 @route("/api/articles/{slug}/comments") @get op comments(@path slug:string):CommentsResponse|Unauthorized|Missing|Invalid;
 @route("/api/articles/{slug}/comments") @post op createComment(@path slug:string,@body input:{comment:{body:string}}):CreatedComment|Unauthorized|Missing|Invalid;
 @route("/api/articles/{slug}/comments/{id}") @delete op deleteComment(@path slug:string,@path id:int32):Deleted|Unauthorized|Forbidden|Missing|Invalid;
 @route("/api/articles/{slug}/favorite") @post op favorite(@path slug:string):ArticleResponse|Unauthorized|Missing|Invalid;
 @route("/api/articles/{slug}/favorite") @delete op unfavorite(@path slug:string):ArticleResponse|Unauthorized|Missing|Invalid;
 @route("/api/tags") @get op tags():TagsResponse|Invalid;
}

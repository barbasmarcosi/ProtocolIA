import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S26: local accounts. Members sign up and sign in with e-mail and password,
// requests carry "Authorization: Token <token>", and each member's notes are
// private to that member (S18 owner identity bound to the account).
@service(#{title:"S26 account notes"})
namespace AccountNotes {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity @account("email","members.read,notes.read,notes.write,articles.write,articles.title.write,favorites.read,favorites.write","Token")
 model Member { @publicIdentity @unique @minLength(1) @maxLength(40) username:string; @unique @minLength(3) @maxLength(120) email:string; @maxLength(500) bio?:string; }
 model Registration { @minLength(1) @maxLength(40) username:string; @minLength(3) @maxLength(120) email:string; @password password:string; @maxLength(500) bio?:string; }
 model Credentials { @minLength(3) @maxLength(120) email:string; @password password:string; }
 model SignedIn { username:string; email:string; bio?:string; token:string; }
 model MemberPage {items:Member[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/users") @post @behavior("create","Member") @requestEnvelope("user") @responseEnvelope("user") @issueToken("token") @capability("public")
 op register(@body body:{user:Registration}):{@statusCode _:201;@body body:{user:SignedIn};}|Invalid|Conflict;
 @route("/api/users/login") @post @behavior("login","Member") @requestEnvelope("user") @responseEnvelope("user") @issueToken("token") @capability("public")
 op signIn(@body body:{user:Credentials}):{user:SignedIn}|Invalid|Unauthorized;
 @route("/api/user") @get @behavior("currentAccount","Member") @responseEnvelope("user") @issueToken("token") @capability("members.read")
 op currentUser():{user:SignedIn}|Unauthorized|Forbidden;
 @route("/api/members/{username}") @get @behavior("get","Member") @capability("members.read")
 op getMember(@path username:string):Member|Missing|Unauthorized|Forbidden;
 @route("/api/members") @get @behavior("listPage","Member") @capability("members.read")
 op listMembers(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):MemberPage|Invalid|Unauthorized|Forbidden;

 @entity model Note { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @ownerIdentity @minLength(1) @maxLength(128) owner:string; @minLength(1) @maxLength(200) text:string; }
 model NoteInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(200) text:string; }
 model NotePage {items:Note[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/notes") @post @behavior("create","Note") @capability("notes.write")
 op createNote(@body input:NoteInput):{@statusCode _:201;@body result:Note;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/notes/{code}") @get @behavior("get","Note") @capability("notes.read")
 op getNote(@path code:string):Note|Missing|Unauthorized|Forbidden;
 @route("/api/notes") @get @behavior("listPage","Note") @capability("notes.read")
 op listNotes(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):NotePage|Invalid|Unauthorized|Forbidden;
 // Articles: anyone may read them; only the author may change or delete one.
 @entity model Article { @publicIdentity @unique @minLength(1) @maxLength(60) slug:string; @ownerIdentity("writes") @minLength(1) @maxLength(128) author:string; @minLength(1) @maxLength(120) title:string; }
 model ArticleInput { @minLength(1) @maxLength(60) slug:string; @minLength(1) @maxLength(120) title:string; }
 model TitleInput { @minLength(1) @maxLength(120) title:string; }
 model ArticlePage {items:Article[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/articles") @post @behavior("create","Article") @capability("articles.write")
 op createArticle(@body input:ArticleInput):{@statusCode _:201;@body result:Article;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/articles/{slug}") @get @behavior("get","Article") @capability("public")
 op getArticle(@path slug:string):Article|Missing;
 @route("/api/articles") @get @behavior("listPage","Article") @capability("public")
 op listArticles(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ArticlePage|Invalid;
 @route("/api/articles/{slug}/title") @patch @behavior("patchFields","Article","title","title") @capability("articles.title.write")
 op retitle(@path slug:string,@body input:TitleInput):Article|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/articles/{slug}") @delete @behavior("delete","Article") @capability("articles.write")
 op deleteArticle(@path slug:string):{@statusCode _:204;}|Missing|Conflict|Unauthorized|Forbidden;
 // Favorites (S25): a member relates to an article; one junction row per pair.
 @entity @uniqueTogether("member,article") model Favorite { @publicIdentity @unique @minLength(1) @maxLength(64) code:string; @ownerIdentity @minLength(1) @maxLength(128) member:string; @reference("Article","restrict") @minLength(1) @maxLength(60) article:string; }
 model FavoritePage {items:Favorite[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/favorites/{code}") @get @behavior("get","Favorite") @capability("favorites.read")
 op getFavorite(@path code:string):Favorite|Missing|Unauthorized|Forbidden;
 @route("/api/favorites") @get @behavior("listPage","Favorite") @capability("favorites.read")
 op listFavorites(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):FavoritePage|Invalid|Unauthorized|Forbidden;
 // S29b: both favorite toggles are also entries of the generated task menu.
 @route("/api/articles/{slug}/favorite") @post @behavior("relate","Favorite") @respondWith("getArticle") @capability("favorites.write") @uiTask("Marcar favorito", 10)
 op favorite(@path slug:string):Article|Missing|Unauthorized|Forbidden;
 @route("/api/articles/{slug}/favorite") @delete @behavior("unrelate","Favorite") @respondWith("getArticle") @capability("favorites.write") @uiTask("Desmarcar favorito", 20)
 op unfavorite(@path slug:string):Article|Missing|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Note") @capability("public") op health():Health;
}

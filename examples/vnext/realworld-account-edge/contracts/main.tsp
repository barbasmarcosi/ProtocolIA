import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// First faithful transport slice of the pinned RealWorld specification.
// No invented member-list or arbitrary account-read routes.
@service(#{title:"RealWorld — account transport candidate"})
namespace RealWorldAccount {
 @entity @account("email","users.self","Token","generated")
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
}

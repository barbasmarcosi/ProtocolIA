import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S33 (GEN-9) translation of Vikunja v1.0.0 (commit 3ba5192) with the frozen engine 0469ced.
// Written only from pkg/swagger/swagger.json, the functional documentation, the inventories
// and observations/OBSERVATIONS.md. Attempt 2: one declaration for every operation that some
// existing behaviour could carry, with the source's method, path and status.
// Attempt 4 keeps only declarations the compiler can accept with the source's method, path and
// status. Every entity owned by a user needs a create, and the engine binds create to POST with
// 201 while Vikunja creates with PUT (and registers with POST 200), so no owned entity remains.
// The rejected declarations and their diagnostics are in attempts/ and TRANSLATION.md.
@service(#{title:"Vikunja (S33 translation)"})
namespace VikunjaS33 {
 model Message {message:string;}
 model Deleted {message:"Successfully deleted.";}
 @error @refusal("validation") model Invalid {@statusCode _:400; @errorField("message") message:string;}
 @error @refusal("unauthenticated") model Unauthorized {@statusCode _:401; @errorField("message") message:string;}
 @error @refusal("forbidden") model Forbidden {@statusCode _:403; @errorField("message") message:string;}
 @error @refusal("missing") model Missing {@statusCode _:404; @errorField("message") message:string;}
 @error model Conflict {@statusCode _:409; message:string;}

 // ── Accounts ───────────────────────────────────────────────────────────────
 @entity @account("username","users.self,vikunja.use","Bearer","generated")
 model Account {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(1) @maxLength(250) username:string;
  @unique @minLength(3) @maxLength(250) email:string;
  @maxLength(250) name?:string;
 }
 model UserRegister {@minLength(1) @maxLength(250) username:string; @minLength(3) @maxLength(250) email:string; @password @minLength(8) @maxLength(250) password:string;}
 model Login {@minLength(1) @maxLength(250) username:string; @password password:string; @maxLength(6) totp_passcode?:string; long_token?:boolean;}
 model Token {token:string;}
 model Profile {username:string; email:string;}
 model Settings {@maxLength(250) name?:string;}
 model PasswordChange {@password old_password:string; @password new_password:string;}
 @route("/api/v1/login") @post @behavior("login","Account") @loginBy("username","username,email") @issueToken("token") @capability("public")
 op OP015_login(@body input:Login):Token|Unauthorized|Invalid;
 @route("/api/v1/user") @get @behavior("currentAccount","Account") @capability("users.self")
 op OP114_user(): Profile|Unauthorized;
 @route("/api/v1/users") @get @behavior("listPage","Account") @capability("users.self")
 op OP140_users(@query s?:string):Account[]|Unauthorized;

}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S33 (GEN-9) translation of Vikunja v1.0.0 (commit 3ba5192) with the frozen engine 0469ced.
// Written only from pkg/swagger/swagger.json, the functional documentation, the inventories
// and observations/OBSERVATIONS.md. Attempt 2: one declaration for every operation that some
// existing behaviour could carry, with the source's method, path and status.
// Attempt 3 keeps only the declarations the compiler accepted; the rejected ones and their
// diagnostics are in attempts/ and TRANSLATION.md.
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
 model Login {@minLength(1) @maxLength(250) username:string; @password password:string;}
 model Token {token:string;}
 model Profile {username:string; email:string;}
 model Settings {@maxLength(250) name?:string;}
 model PasswordChange {@password old_password:string; @password new_password:string;}
 @route("/api/v1/login") @post @behavior("login","Account") @loginBy("username","username,email") @issueToken("token") @capability("public")
 op OP011_login(@body input:Login):Token|Unauthorized|Invalid;
 @route("/api/v1/user") @get @behavior("currentAccount","Account") @capability("users.self")
 op OP112_user(): Profile|Unauthorized;
 @route("/api/v1/users") @get @behavior("listPage","Account") @capability("users.self")
 op OP142_users(@query s?:string):Account[]|Unauthorized;

 // ── Projects (private to their owner) ──────────────────────────────────────
 @entity model Project {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(10000) description?:string;
  @maxLength(10) identifier?:string;
  @maxLength(7) hex_color?:string;
  is_archived?:boolean=false;
 }
 model ProjectInput {@minLength(1) @maxLength(250) title:string; @maxLength(10000) description?:string; @maxLength(10) identifier?:string; @maxLength(7) hex_color?:string; is_archived?:boolean;}
 @route("/api/v1/projects") @get @behavior("listPage","Project") @capability("vikunja.use")
 op OP030_listProjects(@query page?:int32, @query per_page?:int32, @query s?:string, @query is_archived?:boolean):Project[]|Invalid|Unauthorized;
 @route("/api/v1/projects/{id}") @get @behavior("get","Project") @capability("vikunja.use")
 op OP032_getProject(@path id:int32):Project|Missing|Unauthorized|Forbidden;

 // ── Tasks ──────────────────────────────────────────────────────────────────
 @entity model Task {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) created_by:string;
  @reference("Project","restrict") project_id:int32;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(100000) description?:string;
  done?:boolean=false;
  @minValue(0) @maxValue(5) priority?:int32=0;
  due_date?:utcDateTime;
  start_date?:utcDateTime;
  end_date?:utcDateTime;
  @minValue(0) repeat_after?:int32=0;
  @maxLength(7) hex_color?:string;
 }
 model TaskInput {@minLength(1) @maxLength(250) title:string; @maxLength(100000) description?:string; done?:boolean; @minValue(0) @maxValue(5) priority?:int32; due_date?:utcDateTime; start_date?:utcDateTime; end_date?:utcDateTime; @minValue(0) repeat_after?:int32; @maxLength(7) hex_color?:string;}
 @route("/api/v1/tasks") @get @behavior("queryPage","Task") @queryOrder("id","asc") @capability("vikunja.use")
 op OP078_tasks(@query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50, @query @queryFilter("done","eq") done?:boolean, @query @queryFilter("priority","eq") priority?:int32):Task[]|Invalid|Unauthorized;
 @route("/api/v1/tasks/{id}") @get @behavior("get","Task") @capability("vikunja.use")
 op OP080_getTask(@path id:int32):Task|Missing|Unauthorized|Forbidden;

 // ── Labels (private to their creator; readable through attached tasks) ─────
 @entity model Label {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) created_by:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(10000) description?:string;
  @maxLength(7) hex_color?:string;
 }
 model LabelInput {@minLength(1) @maxLength(250) title:string; @maxLength(10000) description?:string; @maxLength(7) hex_color?:string;}
 @route("/api/v1/labels") @get @behavior("listPage","Label") @capability("vikunja.use")
 op OP009_listLabels(@query page?:int32, @query per_page?:int32, @query s?:string):Label[]|Invalid|Unauthorized;
 @route("/api/v1/labels/{id}") @get @behavior("get","Label") @capability("vikunja.use")
 op OP012_getLabel(@path id:int32):Label|Missing|Unauthorized|Forbidden;

 // ── Teams (created_by administers; shared reads not expressible) ───────────
 @entity model Team {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) created_by:string;
  @minLength(1) @maxLength(250) name:string;
  @maxLength(10000) description?:string;
  is_public?:boolean=false;
 }
 model TeamInput {@minLength(1) @maxLength(250) name:string; @maxLength(10000) description?:string; is_public?:boolean;}
 @route("/api/v1/teams") @get @behavior("listPage","Team") @capability("vikunja.use")
 op OP100_listTeams(@query page?:int32, @query per_page?:int32, @query s?:string):Team[]|Invalid|Unauthorized;
 @route("/api/v1/teams/{id}") @get @behavior("get","Team") @capability("vikunja.use")
 op OP102_getTeam(@path id:int32):Team|Missing|Unauthorized|Forbidden;

 // ── Saved filters ──────────────────────────────────────────────────────────
 @entity model SavedFilter {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(10000) description?:string;
  is_favorite?:boolean=false;
 }
 model SavedFilterInput {@minLength(1) @maxLength(250) title:string; @maxLength(10000) description?:string; is_favorite?:boolean;}
 @route("/api/v1/filters/{id}") @get @behavior("get","SavedFilter") @capability("vikunja.use")
 op OP006_getFilter(@path id:int32):SavedFilter|Missing|Unauthorized|Forbidden;

 // ── API tokens ─────────────────────────────────────────────────────────────
 @entity model ApiToken {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  expires_at:utcDateTime;
 }
 model ApiTokenInput {@minLength(1) @maxLength(250) title:string; expires_at:utcDateTime;}
 @route("/api/v1/tokens") @get @behavior("listPage","ApiToken") @capability("vikunja.use")
 op OP108_listTokens(@query page?:int32, @query per_page?:int32, @query s?:string):ApiToken[]|Invalid|Unauthorized;
}

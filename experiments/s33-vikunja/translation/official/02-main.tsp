import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S33 (GEN-9) translation of Vikunja v1.0.0 (commit 3ba5192) with the frozen engine 0469ced.
// Written only from pkg/swagger/swagger.json, the functional documentation, the inventories
// and observations/OBSERVATIONS.md. Attempt 2: one declaration for every operation that some
// existing behaviour could carry, with the source's method, path and status.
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
 model Settings {@maxLength(250) name?:string;}
 model PasswordChange {@password old_password:string; @password new_password:string;}
 @route("/api/v1/register") @post @behavior("create","Account") @capability("public")
 op OP070_register(@body input:UserRegister):{@statusCode _:200; @body result:Account;}|Invalid|Conflict;
 @route("/api/v1/login") @post @behavior("login","Account") @loginBy("username","username") @issueToken("token") @capability("public")
 op OP011_login(@body input:Login):Token|Unauthorized|Invalid;
 @route("/api/v1/user") @get @behavior("currentAccount","Account") @capability("users.self")
 op OP112_user(): Account|Unauthorized;
 @route("/api/v1/user/settings/general") @post @behavior("updateAccount","Account") @capability("users.self")
 op OP129_settingsGeneral(@body input:Settings):Message|Invalid|Unauthorized;
 @route("/api/v1/user/password") @post @behavior("managedPasswordChange","Account") @capability("users.self")
 op OP120_password(@body input:PasswordChange):Message|Invalid|Unauthorized;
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
 @route("/api/v1/projects") @put @behavior("create","Project") @capability("vikunja.use")
 op OP031_createProject(@body input:ProjectInput):{@statusCode _:201; @body result:Project;}|Invalid|Unauthorized;
 @route("/api/v1/projects") @get @behavior("listPage","Project") @capability("vikunja.use")
 op OP030_listProjects(@query page?:int32, @query per_page?:int32, @query s?:string, @query is_archived?:boolean):Project[]|Invalid|Unauthorized;
 @route("/api/v1/projects/{id}") @get @behavior("get","Project") @capability("vikunja.use")
 op OP032_getProject(@path id:int32):Project|Missing|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}") @post @behavior("patchFields","Project") @editFields("title,description,identifier,hex_color,is_archived") @capability("vikunja.use")
 op OP033_updateProject(@path id:int32, @body input:ProjectInput):Project|Missing|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}") @delete @behavior("delete","Project") @capability("vikunja.use")
 op OP034_deleteProject(@path id:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Conflict|Unauthorized|Forbidden;

 // ── Tasks ──────────────────────────────────────────────────────────────────
 @entity model Task {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) created_by:string;
  @reference("Project","cascade") project_id:int32;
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
 @route("/api/v1/projects/{id}/tasks") @put @behavior("create","Task") @capability("vikunja.use")
 op OP041_createTask(@path @parentPath("project_id") id:int32, @body input:TaskInput):{@statusCode _:201; @body result:Task;}|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks") @get @behavior("queryPage","Task") @queryOrder("id","asc") @capability("vikunja.use")
 op OP078_tasks(@query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50, @query @queryFilter("done","eq") done?:boolean, @query @queryFilter("priority","eq") priority?:int32):Task[]|Invalid|Unauthorized;
 @route("/api/v1/tasks/{id}") @get @behavior("get","Task") @capability("vikunja.use")
 op OP080_getTask(@path id:int32):Task|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{id}") @post @behavior("patchFields","Task") @editFields("title,description,done,priority,due_date,start_date,end_date,repeat_after,hex_color") @capability("vikunja.use")
 op OP081_updateTask(@path id:int32, @body input:TaskInput):Task|Missing|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{id}") @delete @behavior("delete","Task") @capability("vikunja.use")
 op OP082_deleteTask(@path id:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Unauthorized|Forbidden;

 // ── Labels (private to their creator; readable through attached tasks) ─────
 @entity model Label {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) created_by:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(10000) description?:string;
  @maxLength(7) hex_color?:string;
 }
 model LabelInput {@minLength(1) @maxLength(250) title:string; @maxLength(10000) description?:string; @maxLength(7) hex_color?:string;}
 @route("/api/v1/labels") @put @behavior("create","Label") @capability("vikunja.use")
 op OP010_createLabel(@body input:LabelInput):{@statusCode _:201; @body result:Label;}|Invalid|Unauthorized;
 @route("/api/v1/labels") @get @behavior("listPage","Label") @capability("vikunja.use")
 op OP009_listLabels(@query page?:int32, @query per_page?:int32, @query s?:string):Label[]|Invalid|Unauthorized;
 @route("/api/v1/labels/{id}") @get @behavior("get","Label") @capability("vikunja.use")
 op OP012_getLabel(@path id:int32):Label|Missing|Unauthorized|Forbidden;
 @route("/api/v1/labels/{id}") @put @behavior("patchFields","Label") @editFields("title,description,hex_color") @capability("vikunja.use")
 op OP013_updateLabel(@path id:int32, @body input:LabelInput):Label|Missing|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/labels/{id}") @delete @behavior("delete","Label") @capability("vikunja.use")
 op OP014_deleteLabel(@path id:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Unauthorized|Forbidden;

 // ── Teams (created_by administers; shared reads not expressible) ───────────
 @entity model Team {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) created_by:string;
  @minLength(1) @maxLength(250) name:string;
  @maxLength(10000) description?:string;
  is_public?:boolean=false;
 }
 model TeamInput {@minLength(1) @maxLength(250) name:string; @maxLength(10000) description?:string; is_public?:boolean;}
 @route("/api/v1/teams") @put @behavior("create","Team") @capability("vikunja.use")
 op OP101_createTeam(@body input:TeamInput):{@statusCode _:201; @body result:Team;}|Invalid|Unauthorized;
 @route("/api/v1/teams") @get @behavior("listPage","Team") @capability("vikunja.use")
 op OP100_listTeams(@query page?:int32, @query per_page?:int32, @query s?:string):Team[]|Invalid|Unauthorized;
 @route("/api/v1/teams/{id}") @get @behavior("get","Team") @capability("vikunja.use")
 op OP102_getTeam(@path id:int32):Team|Missing|Unauthorized|Forbidden;
 @route("/api/v1/teams/{id}") @post @behavior("patchFields","Team") @editFields("name,description,is_public") @capability("vikunja.use")
 op OP103_updateTeam(@path id:int32, @body input:TeamInput):Team|Missing|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/teams/{id}") @delete @behavior("delete","Team") @capability("vikunja.use")
 op OP104_deleteTeam(@path id:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Unauthorized|Forbidden;

 // ── Saved filters ──────────────────────────────────────────────────────────
 @entity model SavedFilter {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(10000) description?:string;
  is_favorite?:boolean=false;
 }
 model SavedFilterInput {@minLength(1) @maxLength(250) title:string; @maxLength(10000) description?:string; is_favorite?:boolean;}
 @route("/api/v1/filters") @put @behavior("create","SavedFilter") @capability("vikunja.use")
 op OP005_createFilter(@body input:SavedFilterInput):{@statusCode _:201; @body result:SavedFilter;}|Invalid|Unauthorized;
 @route("/api/v1/filters/{id}") @get @behavior("get","SavedFilter") @capability("vikunja.use")
 op OP006_getFilter(@path id:int32):SavedFilter|Missing|Unauthorized|Forbidden;
 @route("/api/v1/filters/{id}") @post @behavior("patchFields","SavedFilter") @editFields("title,description,is_favorite") @capability("vikunja.use")
 op OP007_updateFilter(@path id:int32, @body input:SavedFilterInput):SavedFilter|Missing|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/filters/{id}") @delete @behavior("delete","SavedFilter") @capability("vikunja.use")
 op OP008_deleteFilter(@path id:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Unauthorized|Forbidden;

 // ── Comments (children of a task) ──────────────────────────────────────────
 @entity model TaskComment {
  @publicIdentity @unique @serverIdentity id:int32;
  @reference("Task","restrict") task_id:int32;
  @ownerIdentity("writes") @minLength(1) @maxLength(128) author:string;
  @minLength(1) @maxLength(100000) comment:string;
 }
 model CommentInput {@minLength(1) @maxLength(100000) comment:string;}
 @route("/api/v1/tasks/{taskID}/comments") @put @behavior("create","TaskComment") @capability("vikunja.use")
 op OP093_createComment(@path @parentPath("task_id") taskID:int32, @body input:CommentInput):{@statusCode _:201; @body result:TaskComment;}|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{taskID}/comments") @get @behavior("queryPage","TaskComment") @queryOrder("id","asc") @capability("vikunja.use")
 op OP092_listComments(@path @parentPath("task_id") taskID:int32, @query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50):TaskComment[]|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{taskID}/comments/{commentID}") @get @behavior("get","TaskComment") @capability("vikunja.use")
 op OP094_getComment(@path @parentPath("task_id") taskID:int32, @path commentID:int32):TaskComment|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{taskID}/comments/{commentID}") @post @behavior("patchFields","TaskComment") @editFields("comment") @capability("vikunja.use")
 op OP095_updateComment(@path @parentPath("task_id") taskID:int32, @path commentID:int32, @body input:CommentInput):TaskComment|Missing|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{taskID}/comments/{commentID}") @delete @behavior("delete","TaskComment") @capability("vikunja.use")
 op OP096_deleteComment(@path @parentPath("task_id") taskID:int32, @path commentID:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Unauthorized|Forbidden;

 // ── API tokens ─────────────────────────────────────────────────────────────
 @entity model ApiToken {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  expires_at:utcDateTime;
 }
 model ApiTokenInput {@minLength(1) @maxLength(250) title:string; expires_at:utcDateTime;}
 @route("/api/v1/tokens") @put @behavior("create","ApiToken") @capability("vikunja.use")
 op OP109_createToken(@body input:ApiTokenInput):{@statusCode _:200; @body result:ApiToken;}|Invalid|Unauthorized;
 @route("/api/v1/tokens") @get @behavior("listPage","ApiToken") @capability("vikunja.use")
 op OP108_listTokens(@query page?:int32, @query per_page?:int32, @query s?:string):ApiToken[]|Invalid|Unauthorized;
 @route("/api/v1/tokens/{tokenID}") @delete @behavior("delete","ApiToken") @capability("vikunja.use")
 op OP110_deleteToken(@path tokenID:int32):{@statusCode _:200; @body result:Deleted;}|Missing|Unauthorized|Forbidden;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S33 (GEN-9) DIAGNOSTIC nearest-form variant. NOT the official translation and never counted in
// M1-M8. It keeps Vikunja's resources and fields but rebinds every operation to the HTTP form the
// frozen engine accepts (POST + 201 creates, PUT/PATCH edits, DELETE + 204, /health), and gives up
// sharing, so it shows which limits remain once the HTTP binding is taken out.
@service(#{title:"Vikunja S33 diagnostic"})
namespace VikunjaS33Diagnostic {
 model Health {status:string;}
 @error model Invalid {@statusCode _:400; message:string;}
 @error model Unauthorized {@statusCode _:401; message:string;}
 @error model Forbidden {@statusCode _:403; message:string;}
 @error model Missing {@statusCode _:404; message:string;}
 @error model Conflict {@statusCode _:409; message:string;}

 @entity @account("username","users.self,vikunja.read,vikunja.write","Bearer","generated")
 model Account {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(1) @maxLength(250) username:string;
  @unique @minLength(3) @maxLength(250) email:string;
 }
 model Register {@minLength(1) @maxLength(250) username:string; @minLength(3) @maxLength(250) email:string; @password @minLength(8) @maxLength(250) password:string;}
 model Registered {username:string; email:string;}
 model Login {username:string; @password password:string;}
 model Token {token:string;}
 model Me {username:string; email:string;}
 @route("/api/v1/register") @post @behavior("create","Account") @capability("public")
 op register(@body input:Register):{@statusCode _:201;@body result:Registered;}|Conflict|Invalid;
 @route("/api/v1/login") @post @behavior("login","Account") @loginBy("username","username,email") @issueToken("token") @capability("public")
 op login(@body input:Login):Token|Unauthorized|Invalid;
 @route("/api/v1/user") @get @behavior("currentAccount","Account") @capability("users.self")
 op me():Me|Unauthorized;

 @entity model Project {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(4000) description?:string;
  is_archived?:boolean=false;
 }
 model ProjectIn {@minLength(1) @maxLength(250) title:string; @maxLength(4000) description?:string; is_archived:boolean;}
 model ProjectTitle {@minLength(1) @maxLength(250) title:string;}
 model ProjectPage {@pageRole("items") content:Project[]; @pageRole("index") page:int32; @pageRole("size") size:int32; @pageRole("total") total:int32; @pageRole("pages") pages:int32; @pageRole("last") last:boolean;}
 @route("/api/v1/projects") @post @behavior("create","Project") @capability("vikunja.write")
 op createProject(@body input:ProjectIn):{@statusCode _:201;@body result:Project;}|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/projects") @get @behavior("listPage","Project") @capability("vikunja.read")
 op listProjects(@query @pageRole("index",1) @minValue(1) @maxValue(1000) page?:int32=1, @query @pageRole("size") @minValue(1) @maxValue(50) per_page?:int32=50):ProjectPage|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}") @get @behavior("get","Project") @capability("vikunja.read")
 op getProject(@path id:int32):Project|Missing|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}") @put @behavior("patchFields","Project") @editFields("title") @capability("vikunja.write")
 op renameProject(@path id:int32, @body input:ProjectTitle):Project|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}/archive") @post @behavior("transition","Project","is_archived") @transition("false","true") @capability("vikunja.write")
 op archiveProject(@path id:int32):Project|Conflict|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}/unarchive") @post @behavior("transition","Project","is_archived") @transition("true","false") @capability("vikunja.write")
 op unarchiveProject(@path id:int32):Project|Conflict|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/projects/{id}") @delete @behavior("delete","Project") @capability("vikunja.write")
 op deleteProject(@path id:int32):{@statusCode _:204;}|Missing|Unauthorized|Forbidden;

 @entity model Task {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  project_id:int32;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(4000) description?:string;
  done?:boolean=false;
  @minValue(0) @maxValue(5) priority?:int32;
  due_date?:utcDateTime;
 }
 model TaskIn {project_id:int32; @minLength(1) @maxLength(250) title:string; @maxLength(4000) description?:string; done:boolean; @minValue(0) @maxValue(5) priority?:int32; due_date?:utcDateTime;}
 model TaskTitle {@minLength(1) @maxLength(250) title:string;}
 model TaskPage {@pageRole("items") content:Task[]; @pageRole("index") page:int32; @pageRole("size") size:int32; @pageRole("total") total:int32; @pageRole("pages") pages:int32; @pageRole("last") last:boolean;}
 @route("/api/v1/tasks") @post @behavior("create","Task") @capability("vikunja.write")
 op createTask(@body input:TaskIn):{@statusCode _:201;@body result:Task;}|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks") @get @behavior("listPage","Task") @capability("vikunja.read")
 op listTasks(@query @pageRole("index",1) @minValue(1) @maxValue(1000) page?:int32=1, @query @pageRole("size") @minValue(1) @maxValue(50) per_page?:int32=50):TaskPage|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{id}") @get @behavior("get","Task") @capability("vikunja.read")
 op getTask(@path id:int32):Task|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{id}") @put @behavior("patchFields","Task") @editFields("title") @capability("vikunja.write")
 op retitleTask(@path id:int32, @body input:TaskTitle):Task|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{id}/done") @post @behavior("transition","Task","done") @transition("false","true") @capability("vikunja.write")
 op markDone(@path id:int32):Task|Conflict|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/tasks/{id}") @delete @behavior("delete","Task") @capability("vikunja.write")
 op deleteTask(@path id:int32):{@statusCode _:204;}|Missing|Unauthorized|Forbidden;

 @entity model Label {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) title:string;
  @maxLength(7) hex_color?:string;
 }
 model LabelIn {@minLength(1) @maxLength(250) title:string; @maxLength(7) hex_color?:string;}
 model LabelTitle {@minLength(1) @maxLength(250) title:string;}
 model LabelPage {@pageRole("items") content:Label[]; @pageRole("index") page:int32; @pageRole("size") size:int32; @pageRole("total") total:int32; @pageRole("pages") pages:int32; @pageRole("last") last:boolean;}
 @route("/api/v1/labels") @post @behavior("create","Label") @capability("vikunja.write")
 op createLabel(@body input:LabelIn):{@statusCode _:201;@body result:Label;}|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/labels") @get @behavior("listPage","Label") @capability("vikunja.read")
 op listLabels(@query @pageRole("index",1) @minValue(1) @maxValue(1000) page?:int32=1, @query @pageRole("size") @minValue(1) @maxValue(50) per_page?:int32=50):LabelPage|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/labels/{id}") @get @behavior("get","Label") @capability("vikunja.read")
 op getLabel(@path id:int32):Label|Missing|Unauthorized|Forbidden;
 @route("/api/v1/labels/{id}") @put @behavior("patchFields","Label") @editFields("title") @capability("vikunja.write")
 op retitleLabel(@path id:int32, @body input:LabelTitle):Label|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/labels/{id}") @delete @behavior("delete","Label") @capability("vikunja.write")
 op deleteLabel(@path id:int32):{@statusCode _:204;}|Missing|Unauthorized|Forbidden;

 @entity model Team {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) owner:string;
  @minLength(1) @maxLength(250) name:string;
  @maxLength(4000) description?:string;
 }
 model TeamIn {@minLength(1) @maxLength(250) name:string; @maxLength(4000) description?:string;}
 model TeamName {@minLength(1) @maxLength(250) name:string;}
 model TeamPage {@pageRole("items") content:Team[]; @pageRole("index") page:int32; @pageRole("size") size:int32; @pageRole("total") total:int32; @pageRole("pages") pages:int32; @pageRole("last") last:boolean;}
 @route("/api/v1/teams") @post @behavior("create","Team") @capability("vikunja.write")
 op createTeam(@body input:TeamIn):{@statusCode _:201;@body result:Team;}|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/teams") @get @behavior("listPage","Team") @capability("vikunja.read")
 op listTeams(@query @pageRole("index",1) @minValue(1) @maxValue(1000) page?:int32=1, @query @pageRole("size") @minValue(1) @maxValue(50) per_page?:int32=50):TeamPage|Invalid|Unauthorized|Forbidden;
 @route("/api/v1/teams/{id}") @get @behavior("get","Team") @capability("vikunja.read")
 op getTeam(@path id:int32):Team|Missing|Unauthorized|Forbidden;
 @route("/api/v1/teams/{id}") @put @behavior("patchFields","Team") @editFields("name") @capability("vikunja.write")
 op renameTeam(@path id:int32, @body input:TeamName):Team|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/v1/teams/{id}") @delete @behavior("delete","Team") @capability("vikunja.write")
 op deleteTeam(@path id:int32):{@statusCode _:204;}|Missing|Unauthorized|Forbidden;

 @route("/health") @get @behavior("health","Project") @capability("public") op health():Health;
}

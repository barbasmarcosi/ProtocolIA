import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S33 (GEN-9) attempt 5: per-family probes. Not part of the official contract.
// Each declaration keeps Vikunja's method, path and status and uses the nearest existing
// behaviour, so the compiler states the reason for each operation family it refuses.
// Entities here have no owner, so the owner-only rule (attempt 3) does not hide other reasons.
@service(#{title:"Vikunja S33 probes"})
namespace VikunjaS33Probes {
 @error @refusal("validation") model Invalid {@statusCode _:400; @errorField("message") message:string;}
 @error @refusal("unauthenticated") model Unauthorized {@statusCode _:401; @errorField("message") message:string;}
 @error @refusal("forbidden") model Forbidden {@statusCode _:403; @errorField("message") message:string;}
 @error @refusal("missing") model Missing {@statusCode _:404; @errorField("message") message:string;}
 @entity @recipientIdentity @account("username","users.self,vikunja.use","Bearer","generated")
 model Account {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(1) @maxLength(250) username:string;
  @unique @minLength(3) @maxLength(250) email:string;
 }
 @entity model Task {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @minLength(1) @maxLength(250) title:string; done?:boolean;}
 @entity model Project {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @minLength(1) @maxLength(250) title:string;}
 @entity model Label {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @minLength(1) @maxLength(250) title:string;}
 @entity model Team {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @minLength(1) @maxLength(250) name:string;}

 // Assignees: another account linked to a task (OP088 add, OP090 remove).
 @entity @uniqueTogether("user_id,task_id") model TaskAssignee {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @ownerIdentity @minLength(1) @maxLength(64) user_id:string; @reference("Task","restrict") @minLength(1) @maxLength(64) task_id:string;}
 model AssigneeIn {user_id:string;}
 @route("/api/v1/tasks/{taskID}/assignees") @put @behavior("relate","TaskAssignee") @capability("vikunja.use")
 op OP088_addAssignee(@path taskID:string, @body input:AssigneeIn):{@statusCode _:201; user_id:string;}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/tasks/{taskID}/assignees/{userID}") @delete @behavior("unrelate","TaskAssignee") @capability("vikunja.use")
 op OP090_removeAssignee(@path taskID:string, @path userID:string):{message:string;}|Unauthorized|Forbidden|Missing;

 // Labels on a task (OP100 add, OP101 remove).
 @entity @uniqueTogether("owner,label_id") model LabelTask {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @ownerIdentity @minLength(1) @maxLength(64) owner:string; @reference("Label","restrict") @minLength(1) @maxLength(64) label_id:string;}
 model LabelIn {label_id:string;}
 @route("/api/v1/tasks/{task}/labels") @put @behavior("relate","LabelTask") @capability("vikunja.use")
 op OP100_addLabel(@path task:string, @body input:LabelIn):{@statusCode _:201; label_id:string;}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/tasks/{task}/labels/{label}") @delete @behavior("unrelate","LabelTask") @capability("vikunja.use")
 op OP101_removeLabel(@path task:string, @path label:string):{message:string;}|Unauthorized|Forbidden|Missing;

 // Sharing a project with a user (OP046, OP057, OP058) and a team (OP044, OP055, OP056).
 @entity @uniqueTogether("username,project_id") model ProjectUser {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @ownerIdentity @minLength(1) @maxLength(64) username:string; @reference("Project","restrict") @minLength(1) @maxLength(64) project_id:string; @minValue(0) @maxValue(2) permission?:int32;}
 model ShareUserIn {username:string; permission?:int32;}
 @route("/api/v1/projects/{id}/users") @put @behavior("relate","ProjectUser") @capability("vikunja.use")
 op OP046_shareUser(@path id:string, @body input:ShareUserIn):{@statusCode _:201; username:string;}|Invalid|Unauthorized|Forbidden|Missing;
 model PermissionIn {permission?:int32;}
 @route("/api/v1/projects/{projectID}/users/{userID}") @post @behavior("patchFields","ProjectUser","permission","permission") @capability("vikunja.use")
 op OP057_updateUserShare(@path projectID:string, @path userID:string, @body input:PermissionIn):ProjectUser|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/projects/{projectID}/users/{userID}") @delete @behavior("unrelate","ProjectUser") @capability("vikunja.use")
 op OP058_unshareUser(@path projectID:string, @path userID:string):{message:string;}|Unauthorized|Forbidden|Missing;
 @route("/api/v1/projects/{id}/users") @get @behavior("resourceChildList","Project") @capability("vikunja.use")
 op OP045_listUserShares(@path id:string):ProjectUser[]|Unauthorized|Forbidden|Missing;

 // Team membership (OP107 add, OP108 toggle admin, OP109 remove).
 @entity @uniqueTogether("username,team_id") model TeamMember {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @ownerIdentity @minLength(1) @maxLength(64) username:string; @reference("Team","restrict") @minLength(1) @maxLength(64) team_id:string; admin?:boolean;}
 model MemberIn {username:string; admin?:boolean;}
 @route("/api/v1/teams/{id}/members") @put @behavior("relate","TeamMember") @capability("vikunja.use")
 op OP107_addMember(@path id:string, @body input:MemberIn):{@statusCode _:201; username:string;}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/teams/{id}/members/{userID}/admin") @post @behavior("transition","TeamMember") @capability("vikunja.use")
 op OP108_toggleAdmin(@path id:string, @path userID:string):{message:string;}|Unauthorized|Forbidden|Missing;
 @route("/api/v1/teams/{id}/members/{username}") @delete @behavior("unrelate","TeamMember") @capability("vikunja.use")
 op OP109_removeMember(@path id:string, @path username:string):{message:string;}|Unauthorized|Forbidden|Missing;

 // Task relations (OP097 create, OP098 delete).
 @entity @uniqueTogether("task_id,other_task_id,relation_kind") model TaskRelation {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @ownerIdentity @minLength(1) @maxLength(64) task_id:string; @reference("Task","restrict") @minLength(1) @maxLength(64) other_task_id:string; @minLength(1) @maxLength(20) relation_kind:string;}
 model RelationIn {other_task_id:string; relation_kind:string;}
 @route("/api/v1/tasks/{taskID}/relations") @put @behavior("relate","TaskRelation") @capability("vikunja.use")
 op OP097_relate(@path taskID:string, @body input:RelationIn):{@statusCode _:201; other_task_id:string;}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/tasks/{taskID}/relations/{relationKind}/{otherTaskID}") @delete @behavior("unrelate","TaskRelation") @capability("vikunja.use")
 op OP098_unrelate(@path taskID:string, @path relationKind:string, @path otherTaskID:string):{message:string;}|Invalid|Unauthorized|Forbidden|Missing;

 // Notifications (OP029 list, OP031 mark one).
 @route("/api/v1/notifications") @get @behavior("inboxPage","Account") @capability("vikunja.use")
 op OP029_notifications(@query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50):{name:string;}[]|Unauthorized|Forbidden;
 @route("/api/v1/notifications/{id}") @post @behavior("ackNotification","Account") @capability("vikunja.use")
 op OP031_markNotification(@path id:string):{name:string;}|Unauthorized|Forbidden|Missing;

 // Static server reads (OP009 info) and the plain task list (OP076).
 @route("/api/v1/info") @get @behavior("health","Project") @capability("public")
 op OP009_info():{version:string;}; 
 @route("/api/v1/tasks") @get @behavior("listPage","Task") @capability("vikunja.use")
 op OP076_tasks(@query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50, @query s?:string, @query sort_by?:string, @query order_by?:string, @query filter?:string, @query filter_timezone?:string, @query filter_include_nulls?:boolean):Task[]|Unauthorized|Forbidden;

 // Creates with PUT and updates with POST on entities without an owner (OP011, OP013 labels).
 @route("/api/v1/labels") @put @behavior("create","Label") @capability("vikunja.use")
 op OP011_createLabel(@body input:{@minLength(1) @maxLength(250) title:string;}):{@statusCode _:201; ...Label;}|Invalid|Unauthorized;
 @route("/api/v1/labels/{id}") @put @behavior("patchFields","Label","title","title") @capability("vikunja.use")
 op OP013_updateLabel(@path id:string, @body input:{@minLength(1) @maxLength(250) title?:string;}):Label|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/labels/{id}") @delete @behavior("delete","Label") @capability("vikunja.use")
 op OP014_deleteLabel(@path id:string):{message:"Successfully deleted.";}|Unauthorized|Forbidden|Missing;

 // Remaining members of the families above.
 @entity @uniqueTogether("team_id,project_id") model TeamProject {@publicIdentity @unique @minLength(40) @maxLength(64) id:string; @ownerIdentity @minLength(1) @maxLength(128) team_id:string; @reference("Project","restrict") @minLength(1) @maxLength(64) project_id:string; @minValue(0) @maxValue(2) permission?:int32;}
 model ShareTeamIn {team_id:string; permission?:int32;}
 @route("/api/v1/projects/{id}/teams") @put @behavior("relate","TeamProject") @capability("vikunja.use")
 op OP044_shareTeam(@path id:string, @body input:ShareTeamIn):{@statusCode _:201; team_id:string;}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/projects/{projectID}/teams/{teamID}") @post @behavior("patchFields","TeamProject","permission","permission") @capability("vikunja.use")
 op OP055_updateTeamShare(@path projectID:string, @path teamID:string, @body input:PermissionIn):TeamProject|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/projects/{projectID}/teams/{teamID}") @delete @behavior("unrelate","TeamProject") @capability("vikunja.use")
 op OP056_unshareTeam(@path projectID:string, @path teamID:string):{message:string;}|Unauthorized|Forbidden|Missing;
 @route("/api/v1/projects/{id}/teams") @get @behavior("resourceChildList","Project") @capability("vikunja.use")
 op OP043_listTeamShares(@path id:string):TeamProject[]|Unauthorized|Forbidden|Missing;
 @route("/api/v1/tasks/{taskID}/assignees") @get @behavior("resourceChildList","Task") @capability("vikunja.use")
 op OP087_listAssignees(@path taskID:string, @query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50, @query s?:string):Account[]|Unauthorized|Forbidden|Missing;
 model BulkAssigneesIn {assignees:AssigneeIn[];}
 @route("/api/v1/tasks/{taskID}/assignees/bulk") @post @behavior("relate","TaskAssignee") @capability("vikunja.use")
 op OP089_bulkAssign(@path taskID:string, @body input:BulkAssigneesIn):{@statusCode _:201; assignees:AssigneeIn[];}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/tasks/{task}/labels") @get @behavior("resourceChildList","Task") @capability("vikunja.use")
 op OP099_listTaskLabels(@path task:string, @query @minValue(1) page?:int32=1, @query @minValue(1) @maxValue(1000) per_page?:int32=50, @query s?:string):Label[]|Unauthorized|Forbidden|Missing;
 model BulkLabelsIn {labels:LabelIn[];}
 @route("/api/v1/tasks/{taskID}/labels/bulk") @post @behavior("relate","LabelTask") @capability("vikunja.use")
 op OP096_bulkLabels(@path taskID:string, @body input:BulkLabelsIn):{@statusCode _:201; labels:LabelIn[];}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/v1/notifications") @post @behavior("ackNotification","Account") @capability("vikunja.use")
 op OP030_markAllRead():{message:string;}|Unauthorized|Forbidden;
 @route("/api/v1/user/token") @post @behavior("login","Account") @capability("vikunja.use")
 op OP139_renewToken():{token:string;}|Invalid|Unauthorized;
}

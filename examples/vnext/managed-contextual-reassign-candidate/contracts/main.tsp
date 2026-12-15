import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Managed identity — closed candidate"})
namespace ManagedContextualReassignCandidate {
 enum Role { patient:"patient", hcp:"hcp", optometrist:"optometrist", ophthalmologist:"ophthalmologist", admin:"admin", er:"er", labTech:"lab-tech" }
 @entity @account("mid","identity.patient,identity.session,record.read,record.self,record.request,record.amend,record.assigned,record.decide,record.reassign,identity.hcp,identity.optometrist,identity.ophthalmologist,accounts.manage,identity.er,identity.lab-tech","Bearer","generated")
 @managedIdentity("{\"administration\":\"accounts.manage\",\"roleField\":\"role\",\"enabledField\":\"enabled\",\"roles\":[{\"role\":\"patient\",\"capabilities\":[\"identity.patient\",\"identity.session\",\"record.read\",\"record.self\",\"record.request\",\"record.amend\"]},{\"role\":\"hcp\",\"capabilities\":[\"identity.hcp\",\"identity.session\",\"record.read\",\"record.assigned\",\"record.decide\",\"record.reassign\"]},{\"role\":\"optometrist\",\"capabilities\":[\"identity.optometrist\",\"identity.session\"]},{\"role\":\"ophthalmologist\",\"capabilities\":[\"identity.ophthalmologist\",\"identity.session\"]},{\"role\":\"admin\",\"capabilities\":[\"accounts.manage\",\"identity.session\"]},{\"role\":\"er\",\"capabilities\":[\"identity.er\",\"identity.session\"]},{\"role\":\"lab-tech\",\"capabilities\":[\"identity.lab-tech\",\"identity.session\"]}],\"session\":{\"idleSeconds\":600,\"absoluteSeconds\":86400,\"attempt\":{\"accountFailures\":3,\"originFailures\":6,\"lockSeconds\":3600,\"lockoutsToBan\":3,\"banWindowSeconds\":86400}}}")
 model Identity { @publicIdentity @unique @minLength(36) @maxLength(36) code:string; @unique @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; role:Role; @minValue(0) @maxValue(1) enabled:int32; }
 model Credentials { @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; @password @minLength(6) @maxLength(20) password:string; }
 model SessionReceipt { @minLength(43) @maxLength(43) token:string; }
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @route("/api/login") @post @behavior("login","Identity") @capability("public") @issueToken("token")
 op login(@body input:Credentials):SessionReceipt|Invalid|Unauthorized;
 model ProvisionInput { @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; role:Role; @minValue(0) @maxValue(1) enabled:int32; @minLength(6) @maxLength(20) password:string; @minLength(6) @maxLength(20) confirmPassword:string; }
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @route("/api/identities") @post @behavior("managedProvision","Identity") @capability("accounts.manage")
 op provision(@body input:ProvisionInput):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/logout") @post @behavior("managedLogout","Identity") @capability("identity.session")
 op logout():{@statusCode _:204;}|Invalid|Unauthorized|Forbidden;
 model AdminSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model AdminUpdate { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; role:Role; @minValue(0) @maxValue(1) enabled:int32; }
 model AdminWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(100) limit:int32; }
 model AdminIdentity { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") code:string; @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; role:Role; @minValue(0) @maxValue(1) enabled:int32; }
 model AdminPage { @maxItems(100) records:AdminIdentity[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 @error model Missing {@statusCode _:404;message:string;}
 @route("/api/identity-admin/view") @post @behavior("managedAdminView","Identity") @capability("accounts.manage")
 op adminView(@body input:AdminSelector):AdminIdentity|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/identity-admin/list") @post @behavior("managedAdminList","Identity") @capability("accounts.manage")
 op adminList(@body input:AdminWindow):AdminPage|Invalid|Unauthorized|Forbidden;
 @route("/api/identity-admin/update") @post @behavior("managedAdminUpdate","Identity") @capability("accounts.manage")
 op adminUpdate(@body input:AdminUpdate):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/identity-admin/delete") @post @behavior("managedAdminDelete","Identity") @capability("accounts.manage")
 op adminDelete(@body input:AdminSelector):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 enum RecordState { pending:"pending", approved:"approved", declined:"declined" }
 @entity model ProtectedRecord {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) subject:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) assigned:string;
  @minLength(1) @maxLength(80) summary:string;
  @minLength(1) @maxLength(80) internalNote:string;
  state:RecordState;
 }
 model ContextSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model ContextRecord { @minLength(36) @maxLength(36) code:string; @minLength(1) @maxLength(80) summary:string; state:RecordState; }
 @route("/api/records/read") @post @behavior("managedContextRead","ProtectedRecord") @capability("record.read")
 @managedContextualRead("{\"entity\":\"ProtectedRecord\",\"operation\":\"readRecord\",\"fields\":[\"code\",\"summary\",\"state\"],\"rules\":[{\"capability\":\"record.self\",\"reference\":\"subject\"},{\"capability\":\"record.assigned\",\"reference\":\"assigned\"}]}")
 op readRecord(@body input:ContextSelector):ContextRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/records/approve") @post @behavior("managedContextTransition","ProtectedRecord") @capability("record.decide")
 @managedContextualTransition("{\"entity\":\"ProtectedRecord\",\"operation\":\"approveRecord\",\"field\":\"state\",\"from\":\"pending\",\"to\":\"approved\",\"rules\":[{\"capability\":\"record.assigned\",\"reference\":\"assigned\"}]}")
 op approveRecord(@body input:ContextSelector):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/records/decline") @post @behavior("managedContextTransition","ProtectedRecord") @capability("record.decide")
 @managedContextualTransition("{\"entity\":\"ProtectedRecord\",\"operation\":\"declineRecord\",\"field\":\"state\",\"from\":\"pending\",\"to\":\"declined\",\"rules\":[{\"capability\":\"record.assigned\",\"reference\":\"assigned\"}]}")
 op declineRecord(@body input:ContextSelector):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 model ContextCreateInput {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") assigned:string;
  @minLength(1) @maxLength(80) summary:string;
  @minLength(1) @maxLength(80) internalNote:string;
 }
 model ContextCreated { @statusCode _:201; @body receipt:{ @minLength(36) @maxLength(36) code:string; }; }
 @route("/api/records/request") @post @behavior("managedContextCreate","ProtectedRecord") @capability("record.request")
 @managedContextualCreate("{\"entity\":\"ProtectedRecord\",\"operation\":\"requestRecord\",\"actor\":{\"capability\":\"record.self\",\"reference\":\"subject\"},\"assignee\":{\"capability\":\"record.assigned\",\"reference\":\"assigned\"},\"initial\":{\"field\":\"state\",\"value\":\"pending\"},\"inputs\":[\"summary\",\"internalNote\"]}")
 op requestRecord(@body input:ContextCreateInput):ContextCreated|Invalid|Unauthorized|Forbidden|Conflict;
 model ContextListInput { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model ContextListPage { @maxItems(50) records:ContextRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 @route("/api/records/list") @post @behavior("managedContextList","ProtectedRecord") @capability("record.read")
 @managedContextualList("{\"entity\":\"ProtectedRecord\",\"operation\":\"listRecords\",\"maximum\":50}")
 op listRecords(@body input:ContextListInput):ContextListPage|Invalid|Unauthorized|Forbidden;
 model ContextEditValues { @minLength(1) @maxLength(80) summary:string; }
 model ContextEditInput { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:ContextEditValues; values:ContextEditValues; }
 @route("/api/records/amend") @post @behavior("managedContextEdit","ProtectedRecord") @capability("record.amend")
 @managedContextualEdit("{\"entity\":\"ProtectedRecord\",\"operation\":\"amendRecord\",\"fields\":[\"summary\"],\"rules\":[{\"capability\":\"record.self\",\"reference\":\"subject\"}],\"when\":{\"field\":\"state\",\"values\":[\"pending\"]},\"concurrency\":\"compareEdited\"}")
 op amendRecord(@body input:ContextEditInput):ContextRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 model ContextReassignInput { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") expected:string; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") to:string; }
 @route("/api/records/reassign") @post @behavior("managedContextReassign","ProtectedRecord") @capability("record.reassign")
 @managedContextualReassign("{\"entity\":\"ProtectedRecord\",\"operation\":\"reassignRecord\",\"reference\":\"assigned\",\"rules\":[{\"capability\":\"record.assigned\",\"reference\":\"assigned\"}],\"when\":{\"field\":\"state\",\"values\":[\"pending\"]},\"concurrency\":\"compareReference\"}")
 op reassignRecord(@body input:ContextReassignInput):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Identity") @capability("public") op health():Health;
}

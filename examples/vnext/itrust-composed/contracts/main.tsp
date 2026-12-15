import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// iTrust2 composition, pinned source ncsu-csc326/iTrust2 @ e8b26ef: UC6
// appointment requests with the UC3 transaction log, the UC13 own access
// log and the UC11 own password change. Synthetic data only. The withdrawal of a pending request is modelled as
// a terminal state instead of a row delete, so the audit trail is kept.
@service(#{title:"iTrust2 — appointment requests with transaction log"})
namespace ITrustComposed {
 enum Role { patient:"patient", hcp:"hcp", admin:"admin" }
 @entity @account("mid","identity.patient,identity.hcp,identity.session,appointment.read,appointment.self,appointment.request,appointment.withdraw,appointment.assigned,appointment.decide,accounts.manage","Bearer","generated")
 @managedIdentity("{\"administration\":\"accounts.manage\",\"roleField\":\"role\",\"enabledField\":\"enabled\",\"roles\":[{\"role\":\"patient\",\"capabilities\":[\"identity.patient\",\"identity.session\",\"appointment.read\",\"appointment.self\",\"appointment.request\",\"appointment.withdraw\"]},{\"role\":\"hcp\",\"capabilities\":[\"identity.hcp\",\"identity.session\",\"appointment.read\",\"appointment.assigned\",\"appointment.decide\"]},{\"role\":\"admin\",\"capabilities\":[\"accounts.manage\",\"identity.session\"]}],\"session\":{\"idleSeconds\":600,\"absoluteSeconds\":86400,\"attempt\":{\"accountFailures\":3,\"originFailures\":6,\"lockSeconds\":3600,\"lockoutsToBan\":3,\"banWindowSeconds\":86400}}}")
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
 model PasswordChange { @minLength(6) @maxLength(20) currentPassword:string; @minLength(6) @maxLength(20) newPassword:string; @minLength(6) @maxLength(20) confirmPassword:string; }
 @route("/api/password") @post @behavior("managedPasswordChange","Identity") @capability("identity.session")
 op changePassword(@body input:PasswordChange):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden;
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
 enum AppointmentType { generalCheckup:"general-checkup", generalOphthalmology:"general-ophthalmology", ophthalmologySurgery:"ophthalmology-surgery" }
 enum RequestStatus { pending:"pending", approved:"approved", rejected:"rejected", withdrawn:"withdrawn" }
 @entity model AppointmentRequest {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) patient:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) hcp:string;
  appointmentType:AppointmentType;
  @minLength(16) @maxLength(16) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$") date:string;
  @minLength(1) @maxLength(50) comments:string;
  status:RequestStatus;
 }
 model RequestSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model RequestView {
  @minLength(36) @maxLength(36) code:string;
  appointmentType:AppointmentType;
  @minLength(16) @maxLength(16) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$") date:string;
  @minLength(1) @maxLength(50) comments:string;
  status:RequestStatus;
 }
 @route("/api/appointment-requests/read") @post @behavior("managedContextRead","AppointmentRequest") @capability("appointment.read")
 @managedContextualRead("{\"entity\":\"AppointmentRequest\",\"operation\":\"readRequest\",\"fields\":[\"code\",\"appointmentType\",\"date\",\"comments\",\"status\"],\"rules\":[{\"capability\":\"appointment.self\",\"reference\":\"patient\"},{\"capability\":\"appointment.assigned\",\"reference\":\"hcp\"}]}")
 op readRequest(@body input:RequestSelector):RequestView|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/appointment-requests/approve") @post @behavior("managedContextTransition","AppointmentRequest") @capability("appointment.decide")
 @managedContextualTransition("{\"entity\":\"AppointmentRequest\",\"operation\":\"approveRequest\",\"field\":\"status\",\"from\":\"pending\",\"to\":\"approved\",\"rules\":[{\"capability\":\"appointment.assigned\",\"reference\":\"hcp\"}]}")
 op approveRequest(@body input:RequestSelector):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/appointment-requests/reject") @post @behavior("managedContextTransition","AppointmentRequest") @capability("appointment.decide")
 @managedContextualTransition("{\"entity\":\"AppointmentRequest\",\"operation\":\"rejectRequest\",\"field\":\"status\",\"from\":\"pending\",\"to\":\"rejected\",\"rules\":[{\"capability\":\"appointment.assigned\",\"reference\":\"hcp\"}]}")
 op rejectRequest(@body input:RequestSelector):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/appointment-requests/withdraw") @post @behavior("managedContextTransition","AppointmentRequest") @capability("appointment.withdraw")
 @managedContextualTransition("{\"entity\":\"AppointmentRequest\",\"operation\":\"withdrawRequest\",\"field\":\"status\",\"from\":\"pending\",\"to\":\"withdrawn\",\"rules\":[{\"capability\":\"appointment.self\",\"reference\":\"patient\"}]}")
 op withdrawRequest(@body input:RequestSelector):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 model RequestInput {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") hcp:string;
  appointmentType:AppointmentType;
  @minLength(16) @maxLength(16) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$") date:string;
  @minLength(1) @maxLength(50) comments:string;
 }
 model RequestCreated { @statusCode _:201; @body receipt:{ @minLength(36) @maxLength(36) code:string; }; }
 @route("/api/appointment-requests/request") @post @behavior("managedContextCreate","AppointmentRequest") @capability("appointment.request")
 @managedContextualCreate("{\"entity\":\"AppointmentRequest\",\"operation\":\"submitRequest\",\"actor\":{\"capability\":\"appointment.self\",\"reference\":\"patient\"},\"assignee\":{\"capability\":\"appointment.assigned\",\"reference\":\"hcp\"},\"initial\":{\"field\":\"status\",\"value\":\"pending\"},\"inputs\":[\"appointmentType\",\"date\",\"comments\"]}")
 op submitRequest(@body input:RequestInput):RequestCreated|Invalid|Unauthorized|Forbidden|Conflict;
 model RequestWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model RequestPage { @maxItems(50) records:RequestView[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 @route("/api/appointment-requests/pending") @post @behavior("managedContextList","AppointmentRequest") @capability("appointment.read")
 @managedContextualList("{\"entity\":\"AppointmentRequest\",\"operation\":\"listPendingRequests\",\"maximum\":50,\"when\":{\"field\":\"status\",\"values\":[\"pending\"]}}")
 op listPendingRequests(@body input:RequestWindow):RequestPage|Invalid|Unauthorized|Forbidden;
 @route("/api/appointment-requests/upcoming") @post @behavior("managedContextList","AppointmentRequest") @capability("appointment.read")
 @managedContextualList("{\"entity\":\"AppointmentRequest\",\"operation\":\"listUpcomingAppointments\",\"maximum\":50,\"when\":{\"field\":\"status\",\"values\":[\"approved\"]}}")
 op listUpcomingAppointments(@body input:RequestWindow):RequestPage|Invalid|Unauthorized|Forbidden;
 model LogWindow { @minValue(1) @maxValue(2147483647) before?:int32; @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") from?:string; @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") to?:string; @minValue(1) @maxValue(50) limit:int32; }
 model LogEntry {
  @minValue(1) @maxValue(2147483647) event:int32;
  @minValue(1) @maxValue(9999) code:int32;
  @minLength(20) @maxLength(20) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$") at:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") actor:string;
  @minLength(1) @maxLength(40) actorRole:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") subject?:string;
 }
 model LogPage { @maxItems(50) records:LogEntry[]; @minValue(1) @maxValue(2147483647) next?:int32; }
 @route("/api/access-log") @post @behavior("managedTransactionLog","Identity") @capability("identity.session")
 @managedTransactionLog("{\"operation\":\"viewAccessLog\",\"code\":1301,\"maximum\":50,\"entries\":[{\"operation\":\"submitRequest\",\"code\":640,\"secondary\":\"hcp\",\"secondaryViewable\":true},{\"operation\":\"listPendingRequests\",\"code\":641,\"secondaryViewable\":false},{\"operation\":\"withdrawRequest\",\"code\":642,\"secondary\":\"hcp\",\"secondaryViewable\":true},{\"operation\":\"readRequest\",\"code\":643,\"secondary\":[\"patient\",\"hcp\"],\"secondaryViewable\":true},{\"operation\":\"approveRequest\",\"code\":650,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"rejectRequest\",\"code\":651,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"listUpcomingAppointments\",\"code\":611,\"secondaryViewable\":false}],\"identity\":[{\"event\":\"authentication.failure\",\"code\":1},{\"event\":\"authentication.success\",\"code\":2},{\"event\":\"session.logout\",\"code\":3},{\"event\":\"account.locked\",\"code\":4},{\"event\":\"origin.locked\",\"code\":5},{\"event\":\"account.banned\",\"code\":6},{\"event\":\"origin.banned\",\"code\":7},{\"event\":\"identity.created\",\"code\":100,\"secondaryViewable\":false},{\"event\":\"identity.viewed\",\"code\":101,\"secondaryViewable\":false},{\"event\":\"identity.listed\",\"code\":102,\"secondaryViewable\":false},{\"event\":\"identity.deleted\",\"code\":103,\"secondaryViewable\":false},{\"event\":\"identity.updated\",\"code\":104,\"secondaryViewable\":false},{\"event\":\"credential.rejected\",\"code\":1100},{\"event\":\"credential.changed\",\"code\":1101}]}")
 op viewAccessLog(@body input:LogWindow):LogPage|Invalid|Unauthorized|Forbidden;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Identity") @capability("public") op health():Health;
}

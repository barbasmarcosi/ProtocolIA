import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// iTrust2 composition, pinned source ncsu-csc326/iTrust2 @ e8b26ef: UC6
// appointment requests with the UC3 transaction log, the UC13 own access
// log, the UC11 own password change and reset, the UC14 email outbox and the UC5
// hospital catalog, the UC9 drug catalog, the UC10 ICD-10 code catalog, the UC7
// office visits with UC8 health metrics, UC10 diagnoses and UC9 prescriptions. Synthetic data only. The withdrawal of a pending request is modelled as
// a terminal state instead of a row delete, so the audit trail is kept.
@service(#{title:"iTrust2 — appointment requests with transaction log"})
namespace ITrustComposed {
 enum Role { patient:"patient", hcp:"hcp", od:"od", oph:"oph", admin:"admin", er:"er", lab:"lab" }
 @entity @account("mid","identity.patient,identity.hcp,identity.session,appointment.read,appointment.self,appointment.request,appointment.withdraw,appointment.assigned,appointment.decide,demographics.read,demographics.write,patients.read,patients.write,accounts.manage,hospitals.read,hospitals.manage,drugs.read,drugs.manage,diagnoses.read,diagnoses.manage,visits.read,visits.document,visits.own","Bearer","generated")
 @managedIdentity("{\"administration\":\"accounts.manage\",\"roleField\":\"role\",\"enabledField\":\"enabled\",\"roles\":[{\"role\":\"patient\",\"capabilities\":[\"identity.patient\",\"identity.session\",\"appointment.read\",\"appointment.self\",\"appointment.request\",\"appointment.withdraw\",\"demographics.read\",\"demographics.write\",\"hospitals.read\",\"drugs.read\",\"diagnoses.read\",\"visits.own\"]},{\"role\":\"hcp\",\"capabilities\":[\"identity.hcp\",\"identity.session\",\"appointment.read\",\"appointment.assigned\",\"appointment.decide\",\"demographics.read\",\"demographics.write\",\"patients.read\",\"patients.write\",\"hospitals.read\",\"drugs.read\",\"diagnoses.read\",\"visits.read\",\"visits.document\"]},{\"role\":\"od\",\"capabilities\":[\"identity.hcp\",\"identity.session\",\"appointment.read\",\"appointment.assigned\",\"appointment.decide\",\"demographics.read\",\"demographics.write\",\"patients.read\",\"patients.write\",\"hospitals.read\",\"drugs.read\",\"diagnoses.read\",\"visits.read\",\"visits.document\"]},{\"role\":\"oph\",\"capabilities\":[\"identity.hcp\",\"identity.session\",\"appointment.read\",\"appointment.assigned\",\"appointment.decide\",\"demographics.read\",\"demographics.write\",\"patients.read\",\"patients.write\",\"hospitals.read\",\"drugs.read\",\"diagnoses.read\",\"visits.read\",\"visits.document\"]},{\"role\":\"admin\",\"capabilities\":[\"accounts.manage\",\"identity.session\",\"hospitals.read\",\"hospitals.manage\",\"drugs.read\",\"drugs.manage\",\"diagnoses.read\",\"diagnoses.manage\"]},{\"role\":\"er\",\"capabilities\":[\"identity.session\",\"demographics.read\",\"demographics.write\",\"hospitals.read\",\"drugs.read\",\"diagnoses.read\"]},{\"role\":\"lab\",\"capabilities\":[\"identity.session\",\"demographics.read\",\"demographics.write\",\"hospitals.read\",\"drugs.read\",\"diagnoses.read\"]}],\"session\":{\"idleSeconds\":600,\"absoluteSeconds\":86400,\"attempt\":{\"accountFailures\":3,\"originFailures\":6,\"lockSeconds\":3600,\"lockoutsToBan\":3,\"banWindowSeconds\":86400}}}")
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
 // UC11 S2: a forgotten password is reset by a temporary password sent by email (UC14).
 @error model Expired {@statusCode _:410;message:string;}
 model PasswordResetRequest { @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; }
 model PasswordResetCompletion { @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; @minLength(6) @maxLength(20) currentPassword:string; @minLength(6) @maxLength(20) newPassword:string; @minLength(6) @maxLength(20) confirmPassword:string; }
 @route("/api/password/reset") @post @behavior("managedPasswordResetRequest","Identity") @capability("public")
 op requestPasswordReset(@body input:PasswordResetRequest):{@statusCode _:204;}|Invalid|Missing|Conflict;
 @route("/api/password/reset/complete") @post @behavior("managedPasswordResetComplete","Identity") @capability("public")
 op completePasswordReset(@body input:PasswordResetCompletion):{@statusCode _:204;}|Invalid|Unauthorized|Expired;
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
 // UC4 own demographics and UC12 an HCP on a patient's demographics: one profile per account, selected by its owner.
 enum Ethnicity { caucasian:"caucasian", africanAmerican:"african-american", hispanic:"hispanic", nativeAmerican:"native-american", asian:"asian", notSpecified:"not-specified" }
 enum Gender { male:"male", female:"female", other:"other", notSpecified:"not-specified" }
 @entity model Demographics {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("Identity","restrict") @unique @minLength(36) @maxLength(36) owner:string;
  @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") firstName:string;
  @minLength(1) @maxLength(30) @pattern("^[A-Za-z' -]+$") lastName:string;
  @minLength(0) @maxLength(30) preferredName:string;
  @minLength(0) @maxLength(20) mother:string;
  @minLength(0) @maxLength(20) father:string;
  @minLength(5) @maxLength(30) @pattern("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}([.][A-Za-z0-9-]{1,63}){1,8}$") email:string;
  @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address1:string;
  @minLength(0) @maxLength(50) address2:string;
  @minLength(1) @maxLength(15) @pattern("^[A-Za-z]+$") city:string;
  @minLength(2) @maxLength(2) @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") state:string;
  @minLength(5) @maxLength(10) @pattern("^[0-9]{5}(-[0-9]{4})?$") zip:string;
  @minLength(12) @maxLength(12) @pattern("^[0-9]{3}-[0-9]{3}-[0-9]{4}$") phone:string;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") dateOfBirth:string;
  ethnicity:Ethnicity;
  gender:Gender;
 }
 model DemographicsValues {
  @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") firstName:string;
  @minLength(1) @maxLength(30) @pattern("^[A-Za-z' -]+$") lastName:string;
  @minLength(0) @maxLength(30) preferredName:string;
  @minLength(0) @maxLength(20) mother:string;
  @minLength(0) @maxLength(20) father:string;
  @minLength(5) @maxLength(30) @pattern("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}([.][A-Za-z0-9-]{1,63}){1,8}$") email:string;
  @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address1:string;
  @minLength(0) @maxLength(50) address2:string;
  @minLength(1) @maxLength(15) @pattern("^[A-Za-z]+$") city:string;
  @minLength(2) @maxLength(2) @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") state:string;
  @minLength(5) @maxLength(10) @pattern("^[0-9]{5}(-[0-9]{4})?$") zip:string;
  @minLength(12) @maxLength(12) @pattern("^[0-9]{3}-[0-9]{3}-[0-9]{4}$") phone:string;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") dateOfBirth:string;
  ethnicity:Ethnicity;
  gender:Gender;
 }
 model OwnDemographicsRead {}
 model OwnDemographicsSave { values:DemographicsValues; expected?:DemographicsValues; }
 model PatientSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") account:string; }
 model PatientDemographicsSave { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") account:string; values:DemographicsValues; expected?:DemographicsValues; }
 @route("/api/demographics/own") @post @behavior("managedContextProfile","Demographics") @capability("demographics.read")
 @managedContextualProfile("{\"entity\":\"Demographics\",\"operation\":\"readOwnDemographics\",\"owner\":\"owner\",\"scope\":\"self\",\"fields\":[\"firstName\",\"lastName\",\"preferredName\",\"mother\",\"father\",\"email\",\"address1\",\"address2\",\"city\",\"state\",\"zip\",\"phone\",\"dateOfBirth\",\"ethnicity\",\"gender\"]}")
 op readOwnDemographics(@body input:OwnDemographicsRead):DemographicsValues|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/demographics/own/save") @post @behavior("managedContextUpsert","Demographics") @capability("demographics.write")
 @managedContextualUpsert("{\"entity\":\"Demographics\",\"operation\":\"saveOwnDemographics\",\"owner\":\"owner\",\"scope\":\"self\",\"fields\":[\"firstName\",\"lastName\",\"preferredName\",\"mother\",\"father\",\"email\",\"address1\",\"address2\",\"city\",\"state\",\"zip\",\"phone\",\"dateOfBirth\",\"ethnicity\",\"gender\"],\"concurrency\":\"compareEdited\"}")
 op saveOwnDemographics(@body input:OwnDemographicsSave):DemographicsValues|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/demographics/patient") @post @behavior("managedContextProfile","Demographics") @capability("patients.read")
 @managedContextualProfile("{\"entity\":\"Demographics\",\"operation\":\"readPatientDemographics\",\"owner\":\"owner\",\"scope\":{\"roles\":[\"patient\"]},\"fields\":[\"firstName\",\"lastName\",\"preferredName\",\"mother\",\"father\",\"email\",\"address1\",\"address2\",\"city\",\"state\",\"zip\",\"phone\",\"dateOfBirth\",\"ethnicity\",\"gender\"]}")
 op readPatientDemographics(@body input:PatientSelector):DemographicsValues|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/demographics/patient/save") @post @behavior("managedContextUpsert","Demographics") @capability("patients.write")
 @managedContextualUpsert("{\"entity\":\"Demographics\",\"operation\":\"savePatientDemographics\",\"owner\":\"owner\",\"scope\":{\"roles\":[\"patient\"]},\"fields\":[\"firstName\",\"lastName\",\"preferredName\",\"mother\",\"father\",\"email\",\"address1\",\"address2\",\"city\",\"state\",\"zip\",\"phone\",\"dateOfBirth\",\"ethnicity\",\"gender\"],\"concurrency\":\"compareEdited\"}")
 op savePatientDemographics(@body input:PatientDemographicsSave):DemographicsValues|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 // UC5 hospitals: an administered catalog. iTrust2 logs create, view, edit and delete
 // as 500-503 (source TransactionType); its list is not logged there, so 599 is a
 // ProtocolIA code for the list, needed because every operation here is logged.
 @entity model Hospital {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @unique @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") name:string;
  @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address:string;
  @minLength(2) @maxLength(2) @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") state:string;
  @minLength(5) @maxLength(10) @pattern("^[0-9]{5}(-[0-9]{4})?$") zip:string;
 }
 model HospitalValues {
  @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") name:string;
  @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address:string;
  @minLength(2) @maxLength(2) @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") state:string;
  @minLength(5) @maxLength(10) @pattern("^[0-9]{5}(-[0-9]{4})?$") zip:string;
 }
 model HospitalRecord {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") code:string;
  @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") name:string;
  @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address:string;
  @minLength(2) @maxLength(2) @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") state:string;
  @minLength(5) @maxLength(10) @pattern("^[0-9]{5}(-[0-9]{4})?$") zip:string;
 }
 model HospitalCreate { values:HospitalValues; }
 model HospitalCreated { @statusCode _:201; @body record:HospitalRecord; }
 model HospitalSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model HospitalWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model HospitalPage { @maxItems(50) records:HospitalRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 model HospitalEdit { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:HospitalValues; values:HospitalValues; }
 model HospitalDelete { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:HospitalValues; }
 @route("/api/hospitals/create") @post @behavior("managedCatalogCreate","Hospital") @capability("hospitals.manage")
 @managedCatalog("{\"entity\":\"Hospital\",\"operation\":\"createHospital\"}")
 op createHospital(@body input:HospitalCreate):HospitalCreated|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/hospitals/view") @post @behavior("managedCatalogView","Hospital") @capability("hospitals.read")
 @managedCatalog("{\"entity\":\"Hospital\",\"operation\":\"viewHospital\"}")
 op viewHospital(@body input:HospitalSelector):HospitalRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/hospitals/list") @post @behavior("managedCatalogList","Hospital") @capability("hospitals.read")
 @managedCatalog("{\"entity\":\"Hospital\",\"operation\":\"listHospitals\",\"maximum\":50}")
 op listHospitals(@body input:HospitalWindow):HospitalPage|Invalid|Unauthorized|Forbidden;
 @route("/api/hospitals/edit") @post @behavior("managedCatalogEdit","Hospital") @capability("hospitals.manage")
 @managedCatalog("{\"entity\":\"Hospital\",\"operation\":\"editHospital\"}")
 op editHospital(@body input:HospitalEdit):HospitalRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/hospitals/delete") @post @behavior("managedCatalogDelete","Hospital") @capability("hospitals.manage")
 @managedCatalog("{\"entity\":\"Hospital\",\"operation\":\"deleteHospital\"}")
 op deleteHospital(@body input:HospitalDelete):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 // UC9 drugs: a second administered catalog on the same generic family. iTrust2 logs
 // create, edit, delete and list as 900-903 and has no single-drug read, so none is declared.
 @entity model Drug {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(12) @maxLength(12) @pattern("^[0-9]{4}-[0-9]{4}-[0-9]{2}$") code:string;
  @minLength(1) @maxLength(64) name:string;
  @minLength(0) @maxLength(1024) description:string;
 }
 model DrugValues {
  @minLength(12) @maxLength(12) @pattern("^[0-9]{4}-[0-9]{4}-[0-9]{2}$") code:string;
  @minLength(1) @maxLength(64) name:string;
  @minLength(0) @maxLength(1024) description:string;
 }
 model DrugRecord {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") id:string;
  @minLength(12) @maxLength(12) @pattern("^[0-9]{4}-[0-9]{4}-[0-9]{2}$") code:string;
  @minLength(1) @maxLength(64) name:string;
  @minLength(0) @maxLength(1024) description:string;
 }
 model DrugCreate { values:DrugValues; }
 model DrugCreated { @statusCode _:201; @body record:DrugRecord; }
 model DrugWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model DrugPage { @maxItems(50) records:DrugRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 model DrugEdit { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:DrugValues; values:DrugValues; }
 model DrugDelete { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:DrugValues; }
 @route("/api/drugs/create") @post @behavior("managedCatalogCreate","Drug") @capability("drugs.manage")
 @managedCatalog("{\"entity\":\"Drug\",\"operation\":\"createDrug\"}")
 op createDrug(@body input:DrugCreate):DrugCreated|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/drugs/list") @post @behavior("managedCatalogList","Drug") @capability("drugs.read")
 @managedCatalog("{\"entity\":\"Drug\",\"operation\":\"listDrugs\",\"maximum\":50}")
 op listDrugs(@body input:DrugWindow):DrugPage|Invalid|Unauthorized|Forbidden;
 @route("/api/drugs/edit") @post @behavior("managedCatalogEdit","Drug") @capability("drugs.manage")
 @managedCatalog("{\"entity\":\"Drug\",\"operation\":\"editDrug\"}")
 op editDrug(@body input:DrugEdit):DrugRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/drugs/delete") @post @behavior("managedCatalogDelete","Drug") @capability("drugs.manage")
 @managedCatalog("{\"entity\":\"Drug\",\"operation\":\"deleteDrug\"}")
 op deleteDrug(@body input:DrugDelete):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 // UC10 ICD-10 codes: a third administered catalog. iTrust2 logs create, delete, edit,
 // view and list as 1001-1005. Its code format is the ASCII reading of the source check
 // (letter, digit, alphanumeric, then an optional '.' with up to four alphanumerics), and
 // the code is unique because the source looks codes up by code.
 @entity model DiagnosisCode {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(3) @maxLength(8) @pattern("^[A-Za-z][0-9][A-Za-z0-9]([.]|[.][A-Za-z0-9]{1,4})?$") code:string;
  @minLength(0) @maxLength(250) description:string;
 }
 model DiagnosisCodeValues {
  @minLength(3) @maxLength(8) @pattern("^[A-Za-z][0-9][A-Za-z0-9]([.]|[.][A-Za-z0-9]{1,4})?$") code:string;
  @minLength(0) @maxLength(250) description:string;
 }
 model DiagnosisCodeRecord {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") id:string;
  @minLength(3) @maxLength(8) @pattern("^[A-Za-z][0-9][A-Za-z0-9]([.]|[.][A-Za-z0-9]{1,4})?$") code:string;
  @minLength(0) @maxLength(250) description:string;
 }
 model DiagnosisCodeCreate { values:DiagnosisCodeValues; }
 model DiagnosisCodeCreated { @statusCode _:201; @body record:DiagnosisCodeRecord; }
 model DiagnosisCodeSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model DiagnosisCodeWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model DiagnosisCodePage { @maxItems(50) records:DiagnosisCodeRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 model DiagnosisCodeEdit { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:DiagnosisCodeValues; values:DiagnosisCodeValues; }
 model DiagnosisCodeDelete { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:DiagnosisCodeValues; }
 @route("/api/diagnosis-codes/create") @post @behavior("managedCatalogCreate","DiagnosisCode") @capability("diagnoses.manage")
 @managedCatalog("{\"entity\":\"DiagnosisCode\",\"operation\":\"createDiagnosisCode\"}")
 op createDiagnosisCode(@body input:DiagnosisCodeCreate):DiagnosisCodeCreated|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/diagnosis-codes/view") @post @behavior("managedCatalogView","DiagnosisCode") @capability("diagnoses.read")
 @managedCatalog("{\"entity\":\"DiagnosisCode\",\"operation\":\"viewDiagnosisCode\"}")
 op viewDiagnosisCode(@body input:DiagnosisCodeSelector):DiagnosisCodeRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/diagnosis-codes/list") @post @behavior("managedCatalogList","DiagnosisCode") @capability("diagnoses.read")
 @managedCatalog("{\"entity\":\"DiagnosisCode\",\"operation\":\"listDiagnosisCodes\",\"maximum\":50}")
 op listDiagnosisCodes(@body input:DiagnosisCodeWindow):DiagnosisCodePage|Invalid|Unauthorized|Forbidden;
 @route("/api/diagnosis-codes/edit") @post @behavior("managedCatalogEdit","DiagnosisCode") @capability("diagnoses.manage")
 @managedCatalog("{\"entity\":\"DiagnosisCode\",\"operation\":\"editDiagnosisCode\"}")
 op editDiagnosisCode(@body input:DiagnosisCodeEdit):DiagnosisCodeRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/diagnosis-codes/delete") @post @behavior("managedCatalogDelete","DiagnosisCode") @capability("diagnoses.manage")
 @managedCatalog("{\"entity\":\"DiagnosisCode\",\"operation\":\"deleteDiagnosisCode\"}")
 op deleteDiagnosisCode(@body input:DiagnosisCodeDelete):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 // UC7 office visits: an authored record. The HCP (author, from the session) documents a
 // visit of a patient (subject) at a catalog hospital; any HCP views and edits it, and the
 // patient sees only their own visits. iTrust2 logs create 800, HCP view 801, edit 802,
 // patient view 810 and every visit list 898; the HCP's own list is 897, a ProtocolIA
 // code, because each logged operation here has its own code. Basic health metrics (UC8)
 // are recorded on the visit; diagnoses (UC10) and prescriptions (UC9) are child records of it.
 // UC8 basic health metrics, recorded on the office visit. Each is null when not taken;
 // which ones a visit must carry depends on the patient's age in calendar years at the
 // visit (see the bands on createOfficeVisit). iTrust2 codes the smoking statuses 1-3
 // and 1-5, 9; the same choices are named here.
 enum HouseholdSmoking { nonSmoking:"non-smoking", outdoor:"outdoor-smokers", indoor:"indoor-smokers" }
 enum PatientSmoking { neverSmoked:"never", former:"former", someDays:"current-some-days", everyDay:"current-every-day", currentUnknown:"smoker-status-unknown", unknownIfEver:"unknown-if-ever" }
 model HealthMetrics {
  @encode(string) @exactDecimal(4,1,"0.1","999.9") height:decimal|null;
  @encode(string) @exactDecimal(5,1,"0.1","9999.9") weight:decimal|null;
  @encode(string) @exactDecimal(4,1,"0.1","999.9") headCircumference:decimal|null;
  @minValue(1) @maxValue(999) systolic:int32|null;
  @minValue(1) @maxValue(999) diastolic:int32|null;
  @minValue(0) @maxValue(90) hdl:int32|null;
  @minValue(0) @maxValue(600) ldl:int32|null;
  @minValue(100) @maxValue(600) tri:int32|null;
  householdSmoking:HouseholdSmoking|null;
  patientSmoking:PatientSmoking|null;
 }
 @entity model OfficeVisit {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) patient:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) hcp:string;
  @reference("Hospital","restrict") @minLength(36) @maxLength(36) hospital:string;
  @minLength(16) @maxLength(16) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$") date:string;
  type:AppointmentType;
  @minLength(0) @maxLength(500) notes:string;
  @minValue(0) @maxValue(1) prescheduled:int32;
  ...HealthMetrics;
 }
 model OfficeVisitValues {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") patient:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") hospital:string;
  @minLength(16) @maxLength(16) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$") date:string;
  type:AppointmentType;
  @minLength(0) @maxLength(500) notes:string;
  @minValue(0) @maxValue(1) prescheduled:int32;
  ...HealthMetrics;
 }
 model OfficeVisitRecord {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") code:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") hcp:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") patient:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") hospital:string;
  @minLength(16) @maxLength(16) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$") date:string;
  type:AppointmentType;
  @minLength(0) @maxLength(500) notes:string;
  @minValue(0) @maxValue(1) prescheduled:int32;
  ...HealthMetrics;
 }
 model OfficeVisitCreate { values:OfficeVisitValues; }
 model OfficeVisitCreated { @statusCode _:201; @body record:OfficeVisitRecord; }
 model OfficeVisitSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model OfficeVisitWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model OfficeVisitPage { @maxItems(50) records:OfficeVisitRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 model OfficeVisitEdit { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:OfficeVisitValues; values:OfficeVisitValues; }
 @route("/api/office-visits/create") @post @behavior("managedRecordCreate","OfficeVisit") @capability("visits.document")
 @managedRecord("{\"entity\":\"OfficeVisit\",\"operation\":\"createOfficeVisit\",\"author\":\"hcp\",\"subject\":\"patient\",\"subjectRoles\":[\"patient\"],\"bands\":{\"moment\":\"date\",\"birth\":{\"entity\":\"Demographics\",\"account\":\"owner\",\"field\":\"dateOfBirth\"},\"below\":[3,12],\"require\":[[\"height\",\"weight\",\"headCircumference\",\"householdSmoking\"],[\"height\",\"weight\",\"systolic\",\"diastolic\",\"householdSmoking\"],[\"height\",\"weight\",\"systolic\",\"diastolic\",\"householdSmoking\",\"patientSmoking\",\"hdl\",\"ldl\",\"tri\"]]}}")
 op createOfficeVisit(@body input:OfficeVisitCreate):OfficeVisitCreated|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/office-visits/view") @post @behavior("managedRecordView","OfficeVisit") @capability("visits.read")
 @managedRecord("{\"entity\":\"OfficeVisit\",\"operation\":\"viewOfficeVisit\",\"scope\":\"any\"}")
 op viewOfficeVisit(@body input:OfficeVisitSelector):OfficeVisitRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/office-visits/edit") @post @behavior("managedRecordEdit","OfficeVisit") @capability("visits.document")
 @managedRecord("{\"entity\":\"OfficeVisit\",\"operation\":\"editOfficeVisit\",\"scope\":\"any\"}")
 op editOfficeVisit(@body input:OfficeVisitEdit):OfficeVisitRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/office-visits/documented") @post @behavior("managedRecordList","OfficeVisit") @capability("visits.read")
 @managedRecord("{\"entity\":\"OfficeVisit\",\"operation\":\"listDocumentedOfficeVisits\",\"maximum\":50,\"scope\":\"author\"}")
 op listDocumentedOfficeVisits(@body input:OfficeVisitWindow):OfficeVisitPage|Invalid|Unauthorized|Forbidden;
 @route("/api/office-visits/own/view") @post @behavior("managedRecordView","OfficeVisit") @capability("visits.own")
 @managedRecord("{\"entity\":\"OfficeVisit\",\"operation\":\"viewOwnOfficeVisit\",\"scope\":\"subject\"}")
 op viewOwnOfficeVisit(@body input:OfficeVisitSelector):OfficeVisitRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/office-visits/own") @post @behavior("managedRecordList","OfficeVisit") @capability("visits.own")
 @managedRecord("{\"entity\":\"OfficeVisit\",\"operation\":\"listOwnOfficeVisits\",\"maximum\":50,\"scope\":\"subject\"}")
 op listOwnOfficeVisits(@body input:OfficeVisitWindow):OfficeVisitPage|Invalid|Unauthorized|Forbidden;
 // UC10 diagnoses: a child record of an office visit. The HCP (author) diagnoses the
 // visit's patient with a catalog ICD-10 code and a note; the patient is copied from the
 // visit, never chosen. Any HCP views, edits and deletes a diagnosis and lists those of one
 // visit; the patient lists their own. iTrust2 logs view 1006, by visit 1007, patient view
 // 1008, create 1009, edit 1010 and delete 1011.
 @entity model Diagnosis {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("OfficeVisit","restrict") @minLength(36) @maxLength(36) visit:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) patient:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) hcp:string;
  @reference("DiagnosisCode","restrict") @minLength(36) @maxLength(36) icd:string;
  @minLength(0) @maxLength(500) note:string;
 }
 model DiagnosisValues {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") visit:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") icd:string;
  @minLength(0) @maxLength(500) note:string;
 }
 model DiagnosisRecord {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") code:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") hcp:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") patient:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") visit:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") icd:string;
  @minLength(0) @maxLength(500) note:string;
 }
 model DiagnosisCreate { values:DiagnosisValues; }
 model DiagnosisCreated { @statusCode _:201; @body record:DiagnosisRecord; }
 model DiagnosisSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model DiagnosisWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model VisitDiagnosisWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") visit:string; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model DiagnosisPage { @maxItems(50) records:DiagnosisRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 model DiagnosisEdit { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:DiagnosisValues; values:DiagnosisValues; }
 model DiagnosisDelete { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:DiagnosisValues; }
 @route("/api/diagnoses/create") @post @behavior("managedRecordCreate","Diagnosis") @capability("visits.document")
 @managedRecord("{\"entity\":\"Diagnosis\",\"operation\":\"createDiagnosis\",\"author\":\"hcp\",\"subject\":\"patient\",\"subjectRoles\":[\"patient\"],\"parent\":{\"field\":\"visit\",\"subject\":\"patient\"}}")
 op createDiagnosis(@body input:DiagnosisCreate):DiagnosisCreated|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/diagnoses/view") @post @behavior("managedRecordView","Diagnosis") @capability("visits.read")
 @managedRecord("{\"entity\":\"Diagnosis\",\"operation\":\"viewDiagnosis\",\"scope\":\"any\"}")
 op viewDiagnosis(@body input:DiagnosisSelector):DiagnosisRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/diagnoses/by-visit") @post @behavior("managedRecordList","Diagnosis") @capability("visits.read")
 @managedRecord("{\"entity\":\"Diagnosis\",\"operation\":\"listVisitDiagnoses\",\"maximum\":50,\"scope\":\"any\",\"filter\":\"visit\"}")
 op listVisitDiagnoses(@body input:VisitDiagnosisWindow):DiagnosisPage|Invalid|Unauthorized|Forbidden;
 @route("/api/diagnoses/edit") @post @behavior("managedRecordEdit","Diagnosis") @capability("visits.document")
 @managedRecord("{\"entity\":\"Diagnosis\",\"operation\":\"editDiagnosis\",\"scope\":\"any\"}")
 op editDiagnosis(@body input:DiagnosisEdit):DiagnosisRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/diagnoses/delete") @post @behavior("managedRecordDelete","Diagnosis") @capability("visits.document")
 @managedRecord("{\"entity\":\"Diagnosis\",\"operation\":\"deleteDiagnosis\",\"scope\":\"any\"}")
 op deleteDiagnosis(@body input:DiagnosisDelete):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/diagnoses/own") @post @behavior("managedRecordList","Diagnosis") @capability("visits.own")
 @managedRecord("{\"entity\":\"Diagnosis\",\"operation\":\"listOwnDiagnoses\",\"maximum\":50,\"scope\":\"subject\"}")
 op listOwnDiagnoses(@body input:DiagnosisWindow):DiagnosisPage|Invalid|Unauthorized|Forbidden;
 // UC9 prescriptions: a second child record of an office visit. The HCP (author)
 // prescribes a catalog drug to the visit's patient with a dose in milligrams, a start
 // and an end date (the end never before the start) and a number of renewals. Any HCP
 // views, edits and deletes a prescription and lists those of one visit; the patient
 // lists their own. iTrust2 logs create 910, edit 911, delete 912, view 913 and the
 // patient's list 914; the list by visit is 915, a ProtocolIA code.
 @entity model Prescription {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("OfficeVisit","restrict") @minLength(36) @maxLength(36) visit:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) patient:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) hcp:string;
  @reference("Drug","restrict") @minLength(36) @maxLength(36) drug:string;
  @minValue(1) @maxValue(100000) dose:int32;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") startDate:string;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") endDate:string;
  @minValue(0) @maxValue(99) renewals:int32;
 }
 model PrescriptionValues {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") visit:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") drug:string;
  @minValue(1) @maxValue(100000) dose:int32;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") startDate:string;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") endDate:string;
  @minValue(0) @maxValue(99) renewals:int32;
 }
 model PrescriptionRecord {
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") code:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") hcp:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") patient:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") visit:string;
  @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") drug:string;
  @minValue(1) @maxValue(100000) dose:int32;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") startDate:string;
  @minLength(10) @maxLength(10) @pattern("^[0-9]{4}-[0-9]{2}-[0-9]{2}$") endDate:string;
  @minValue(0) @maxValue(99) renewals:int32;
 }
 model PrescriptionCreate { values:PrescriptionValues; }
 model PrescriptionCreated { @statusCode _:201; @body record:PrescriptionRecord; }
 model PrescriptionSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model PrescriptionWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model VisitPrescriptionWindow { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") visit:string; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") after?:string; @minValue(1) @maxValue(50) limit:int32; }
 model PrescriptionPage { @maxItems(50) records:PrescriptionRecord[]; @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") next?:string; }
 model PrescriptionEdit { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:PrescriptionValues; values:PrescriptionValues; }
 model PrescriptionDelete { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; expected:PrescriptionValues; }
 @route("/api/prescriptions/create") @post @behavior("managedRecordCreate","Prescription") @capability("visits.document")
 @managedRecord("{\"entity\":\"Prescription\",\"operation\":\"createPrescription\",\"author\":\"hcp\",\"subject\":\"patient\",\"subjectRoles\":[\"patient\"],\"parent\":{\"field\":\"visit\",\"subject\":\"patient\"},\"order\":[[\"startDate\",\"endDate\"]]}")
 op createPrescription(@body input:PrescriptionCreate):PrescriptionCreated|Invalid|Unauthorized|Forbidden|Conflict;
 @route("/api/prescriptions/view") @post @behavior("managedRecordView","Prescription") @capability("visits.read")
 @managedRecord("{\"entity\":\"Prescription\",\"operation\":\"viewPrescription\",\"scope\":\"any\"}")
 op viewPrescription(@body input:PrescriptionSelector):PrescriptionRecord|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/prescriptions/by-visit") @post @behavior("managedRecordList","Prescription") @capability("visits.read")
 @managedRecord("{\"entity\":\"Prescription\",\"operation\":\"listVisitPrescriptions\",\"maximum\":50,\"scope\":\"any\",\"filter\":\"visit\"}")
 op listVisitPrescriptions(@body input:VisitPrescriptionWindow):PrescriptionPage|Invalid|Unauthorized|Forbidden;
 @route("/api/prescriptions/edit") @post @behavior("managedRecordEdit","Prescription") @capability("visits.document")
 @managedRecord("{\"entity\":\"Prescription\",\"operation\":\"editPrescription\",\"scope\":\"any\"}")
 op editPrescription(@body input:PrescriptionEdit):PrescriptionRecord|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/prescriptions/delete") @post @behavior("managedRecordDelete","Prescription") @capability("visits.document")
 @managedRecord("{\"entity\":\"Prescription\",\"operation\":\"deletePrescription\",\"scope\":\"any\"}")
 op deletePrescription(@body input:PrescriptionDelete):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing|Conflict;
 @route("/api/prescriptions/own") @post @behavior("managedRecordList","Prescription") @capability("visits.own")
 @managedRecord("{\"entity\":\"Prescription\",\"operation\":\"listOwnPrescriptions\",\"maximum\":50,\"scope\":\"subject\"}")
 op listOwnPrescriptions(@body input:PrescriptionWindow):PrescriptionPage|Invalid|Unauthorized|Forbidden;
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
 @managedTransactionLog("{\"operation\":\"viewAccessLog\",\"code\":1301,\"maximum\":50,\"entries\":[{\"operation\":\"submitRequest\",\"code\":640,\"secondary\":\"hcp\",\"secondaryViewable\":true},{\"operation\":\"listPendingRequests\",\"code\":641,\"secondaryViewable\":false},{\"operation\":\"withdrawRequest\",\"code\":642,\"secondary\":\"hcp\",\"secondaryViewable\":true},{\"operation\":\"readRequest\",\"code\":643,\"secondary\":[\"patient\",\"hcp\"],\"secondaryViewable\":true},{\"operation\":\"approveRequest\",\"code\":650,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"rejectRequest\",\"code\":651,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"listUpcomingAppointments\",\"code\":611,\"secondaryViewable\":false},{\"operation\":\"readOwnDemographics\",\"code\":400,\"secondaryViewable\":false},{\"operation\":\"saveOwnDemographics\",\"code\":410,\"secondaryViewable\":false},{\"operation\":\"readPatientDemographics\",\"code\":1200,\"secondary\":\"owner\",\"secondaryViewable\":true},{\"operation\":\"savePatientDemographics\",\"code\":1210,\"secondary\":\"owner\",\"secondaryViewable\":true},{\"operation\":\"createHospital\",\"code\":500,\"secondaryViewable\":false},{\"operation\":\"viewHospital\",\"code\":501,\"secondaryViewable\":false},{\"operation\":\"editHospital\",\"code\":502,\"secondaryViewable\":false},{\"operation\":\"deleteHospital\",\"code\":503,\"secondaryViewable\":false},{\"operation\":\"listHospitals\",\"code\":599,\"secondaryViewable\":false},{\"operation\":\"createDrug\",\"code\":900,\"secondaryViewable\":false},{\"operation\":\"editDrug\",\"code\":901,\"secondaryViewable\":false},{\"operation\":\"deleteDrug\",\"code\":902,\"secondaryViewable\":false},{\"operation\":\"listDrugs\",\"code\":903,\"secondaryViewable\":false},{\"operation\":\"createDiagnosisCode\",\"code\":1001,\"secondaryViewable\":false},{\"operation\":\"deleteDiagnosisCode\",\"code\":1002,\"secondaryViewable\":false},{\"operation\":\"editDiagnosisCode\",\"code\":1003,\"secondaryViewable\":false},{\"operation\":\"viewDiagnosisCode\",\"code\":1004,\"secondaryViewable\":false},{\"operation\":\"listDiagnosisCodes\",\"code\":1005,\"secondaryViewable\":false},{\"operation\":\"createOfficeVisit\",\"code\":800,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"viewOfficeVisit\",\"code\":801,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"editOfficeVisit\",\"code\":802,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"viewOwnOfficeVisit\",\"code\":810,\"secondary\":\"hcp\",\"secondaryViewable\":true},{\"operation\":\"listDocumentedOfficeVisits\",\"code\":897,\"secondaryViewable\":false},{\"operation\":\"listOwnOfficeVisits\",\"code\":898,\"secondaryViewable\":false},{\"operation\":\"viewDiagnosis\",\"code\":1006,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"listVisitDiagnoses\",\"code\":1007,\"secondaryViewable\":false},{\"operation\":\"listOwnDiagnoses\",\"code\":1008,\"secondaryViewable\":false},{\"operation\":\"createDiagnosis\",\"code\":1009,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"editDiagnosis\",\"code\":1010,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"deleteDiagnosis\",\"code\":1011,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"createPrescription\",\"code\":910,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"editPrescription\",\"code\":911,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"deletePrescription\",\"code\":912,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"viewPrescription\",\"code\":913,\"secondary\":\"patient\",\"secondaryViewable\":true},{\"operation\":\"listOwnPrescriptions\",\"code\":914,\"secondaryViewable\":false},{\"operation\":\"listVisitPrescriptions\",\"code\":915,\"secondaryViewable\":false}],\"identity\":[{\"event\":\"authentication.failure\",\"code\":1},{\"event\":\"authentication.success\",\"code\":2},{\"event\":\"session.logout\",\"code\":3},{\"event\":\"account.locked\",\"code\":4},{\"event\":\"origin.locked\",\"code\":5},{\"event\":\"account.banned\",\"code\":6},{\"event\":\"origin.banned\",\"code\":7},{\"event\":\"identity.created\",\"code\":100,\"secondaryViewable\":false},{\"event\":\"identity.viewed\",\"code\":101,\"secondaryViewable\":false},{\"event\":\"identity.listed\",\"code\":102,\"secondaryViewable\":false},{\"event\":\"identity.deleted\",\"code\":103,\"secondaryViewable\":false},{\"event\":\"identity.updated\",\"code\":104,\"secondaryViewable\":false},{\"event\":\"credential.rejected\",\"code\":1100},{\"event\":\"credential.changed\",\"code\":1101},{\"event\":\"credential.reset\",\"code\":1102}],\"notifications\":{\"mailbox\":{\"entity\":\"Demographics\",\"owner\":\"owner\",\"address\":\"email\"},\"rules\":[{\"name\":\"passwordChangeEmail\",\"code\":1401,\"on\":[\"credential.changed\"],\"recipient\":\"primary\",\"subject\":\"Your iTrust2 password was changed\"},{\"name\":\"appointmentStatusEmail\",\"code\":1402,\"on\":[\"approveRequest\",\"rejectRequest\"],\"recipient\":\"secondary\",\"subject\":\"Your appointment request status changed\"},{\"name\":\"lockoutEmail\",\"code\":1403,\"on\":[\"account.locked\",\"account.banned\"],\"recipient\":\"primary\",\"subject\":\"Your iTrust2 account was locked\"},{\"name\":\"passwordResetEmail\",\"code\":1405,\"on\":[\"credential.reset\"],\"recipient\":\"primary\",\"subject\":\"Your iTrust2 temporary password\"}]}}")
 op viewAccessLog(@body input:LogWindow):LogPage|Invalid|Unauthorized|Forbidden;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Identity") @capability("public") op health():Health;
}

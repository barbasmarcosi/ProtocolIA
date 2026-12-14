import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Managed identity — closed candidate"})
namespace ManagedContextualReadCandidate {
 enum Role { patient:"patient", hcp:"hcp", optometrist:"optometrist", ophthalmologist:"ophthalmologist", admin:"admin", er:"er", labTech:"lab-tech" }
 @entity @account("mid","identity.patient,identity.session,record.read,record.self,record.assigned,identity.hcp,identity.optometrist,identity.ophthalmologist,accounts.manage,identity.er,identity.lab-tech","Bearer","generated")
 @managedIdentity("{\"administration\":\"accounts.manage\",\"roleField\":\"role\",\"enabledField\":\"enabled\",\"roles\":[{\"role\":\"patient\",\"capabilities\":[\"identity.patient\",\"identity.session\",\"record.read\",\"record.self\"]},{\"role\":\"hcp\",\"capabilities\":[\"identity.hcp\",\"identity.session\",\"record.read\",\"record.assigned\"]},{\"role\":\"optometrist\",\"capabilities\":[\"identity.optometrist\",\"identity.session\"]},{\"role\":\"ophthalmologist\",\"capabilities\":[\"identity.ophthalmologist\",\"identity.session\"]},{\"role\":\"admin\",\"capabilities\":[\"accounts.manage\",\"identity.session\"]},{\"role\":\"er\",\"capabilities\":[\"identity.er\",\"identity.session\"]},{\"role\":\"lab-tech\",\"capabilities\":[\"identity.lab-tech\",\"identity.session\"]}],\"session\":{\"idleSeconds\":600,\"absoluteSeconds\":86400,\"attempt\":{\"accountFailures\":3,\"originFailures\":6,\"lockSeconds\":3600,\"lockoutsToBan\":3,\"banWindowSeconds\":86400}}}")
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
 @entity model Record {
  @publicIdentity @unique @minLength(36) @maxLength(36) code:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) subject:string;
  @reference("Identity","restrict") @minLength(36) @maxLength(36) assigned:string;
  @minLength(1) @maxLength(80) summary:string;
  @minLength(1) @maxLength(80) internalNote:string;
 }
 model ContextSelector { @minLength(36) @maxLength(36) @pattern("^[0-9a-f-]+$") target:string; }
 model ContextRecord { @minLength(36) @maxLength(36) code:string; @minLength(1) @maxLength(80) summary:string; }
 @error model Missing {@statusCode _:404;message:string;}
 @route("/api/records/read") @post @behavior("managedContextRead","Record") @capability("record.read")
 @managedContextualRead("{\"entity\":\"Record\",\"operation\":\"readRecord\",\"fields\":[\"code\",\"summary\"],\"rules\":[{\"capability\":\"record.self\",\"reference\":\"subject\"},{\"capability\":\"record.assigned\",\"reference\":\"assigned\"}]}")
 op readRecord(@body input:ContextSelector):ContextRecord|Invalid|Unauthorized|Forbidden|Missing;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Identity") @capability("public") op health():Health;
}

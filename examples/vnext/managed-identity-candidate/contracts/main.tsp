import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Managed identity — closed candidate"})
namespace ManagedIdentityCandidate {
 enum Role { patient:"patient", hcp:"hcp", optometrist:"optometrist", ophthalmologist:"ophthalmologist", admin:"admin", er:"er", labTech:"lab-tech" }
 @entity @account("mid","identity.patient,identity.hcp,identity.optometrist,identity.ophthalmologist,accounts.manage,identity.er,identity.lab-tech","Bearer","generated")
 @managedIdentity("{\"administration\":\"accounts.manage\",\"roleField\":\"role\",\"enabledField\":\"enabled\",\"roles\":[{\"role\":\"patient\",\"capabilities\":[\"identity.patient\"]},{\"role\":\"hcp\",\"capabilities\":[\"identity.hcp\"]},{\"role\":\"optometrist\",\"capabilities\":[\"identity.optometrist\"]},{\"role\":\"ophthalmologist\",\"capabilities\":[\"identity.ophthalmologist\"]},{\"role\":\"admin\",\"capabilities\":[\"accounts.manage\"]},{\"role\":\"er\",\"capabilities\":[\"identity.er\"]},{\"role\":\"lab-tech\",\"capabilities\":[\"identity.lab-tech\"]}],\"session\":{\"idleSeconds\":600,\"absoluteSeconds\":86400,\"attempt\":{\"accountFailures\":3,\"originFailures\":6,\"lockSeconds\":3600,\"lockoutsToBan\":3,\"banWindowSeconds\":86400}}}")
 model Identity { @publicIdentity @unique @minLength(36) @maxLength(36) code:string; @unique @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; role:Role; @minValue(0) @maxValue(1) enabled:int32; }
 model Credentials { @minLength(6) @maxLength(20) @pattern("^[A-Za-z_-]+$") mid:string; @password @minLength(6) @maxLength(20) password:string; }
 model SessionReceipt { @minLength(43) @maxLength(43) token:string; }
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @route("/api/login") @post @behavior("login","Identity") @capability("public") @issueToken("token")
 op login(@body input:Credentials):SessionReceipt|Invalid|Unauthorized;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Identity") @capability("public") op health():Health;
}

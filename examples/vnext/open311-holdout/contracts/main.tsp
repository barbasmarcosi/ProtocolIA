import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

@service(#{title:"Municipal service requests — bounded Open311 adaptation"})
namespace MunicipalRequests {
 @entity @view("Servicios municipales")
 model ServiceType {
   @publicIdentity @unique @minLength(1) @maxLength(40) serviceCode:string;
   @minLength(1) @maxLength(120) name:string;
 }
 model ServiceTypeInput {
   @minLength(1) @maxLength(40) serviceCode:string;
   @minLength(1) @maxLength(120) name:string;
 }
 model ServiceTypePage {items:ServiceType[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
 @entity @view("Solicitudes vecinales")
 model CivicRequest {
   @publicIdentity @unique @minLength(1) @maxLength(40) requestId:string;
   @reference("ServiceType","restrict") @minLength(1) @maxLength(40) serviceCode:string;
   @minLength(1) @maxLength(180) address:string;
   @minLength(1) @maxLength(250) description:string;
   @initial("open") status:string;
 }
 model CivicRequestInput {
   @minLength(1) @maxLength(40) requestId:string;
   @minLength(1) @maxLength(40) serviceCode:string;
   @minLength(1) @maxLength(180) address:string;
   @minLength(1) @maxLength(250) description:string;
 }
 model CivicRequestPage {items:CivicRequest[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
 @error model Invalid {@statusCode _:400; message:string;}
 @error model Unauthenticated {@statusCode _:401; message:string;}
 @error model Forbidden {@statusCode _:403; message:string;}
 @error model Missing {@statusCode _:404; message:string;}
 @error model Conflict {@statusCode _:409; message:string;}
 model Health {status:string;}
 @route("/api/service-types") @post @behavior("create","ServiceType") @capability("services.write")
 op registerService(@body input:ServiceTypeInput):{@statusCode _:201; @body item:ServiceType;} | Invalid | Conflict | Unauthenticated | Forbidden;
 @route("/api/service-types/{serviceCode}") @get @behavior("get","ServiceType") @capability("services.read")
 op getService(@path serviceCode:string):ServiceType | Missing | Unauthenticated | Forbidden;
 @route("/api/service-types") @get @behavior("listPage","ServiceType") @capability("services.read")
 op listServices(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ServiceTypePage | Invalid | Unauthenticated | Forbidden;
 @route("/api/civic-requests") @post @behavior("create","CivicRequest") @capability("requests.write")
 op submitRequest(@body input:CivicRequestInput):{@statusCode _:201; @body item:CivicRequest;} | Invalid | Conflict | Unauthenticated | Forbidden;
 @route("/api/civic-requests/{requestId}") @get @behavior("get","CivicRequest") @capability("requests.read")
 op getRequest(@path requestId:string):CivicRequest | Missing | Unauthenticated | Forbidden;
 @route("/api/civic-requests") @get @behavior("listPage","CivicRequest") @capability("requests.read")
 op listRequests(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CivicRequestPage | Invalid | Unauthenticated | Forbidden;
 @route("/api/civic-requests/search") @get @behavior("queryPage","CivicRequest") @queryOrder("requestId","asc") @capability("requests.read")
 op searchRequests(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("serviceCode","eq") serviceCode?:string,@query @queryFilter("status","eq") status?:string):CivicRequestPage | Invalid | Unauthenticated | Forbidden;
 @route("/api/civic-requests/{requestId}/resolve") @post @behavior("transition","CivicRequest","status") @transition("open","closed") @audit("status") @capability("requests.write")
 op resolveRequest(@path requestId:string):CivicRequest | Missing | Conflict | Invalid | Unauthenticated | Forbidden;
 @route("/health") @get @behavior("health","ServiceType") @capability("public")
 op health():Health;
}

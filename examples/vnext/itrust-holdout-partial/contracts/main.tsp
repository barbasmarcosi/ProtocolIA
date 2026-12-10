import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"iTrust2 — administrative registry witness"}) namespace ITrustPartial {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model Hospital { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") name:string; @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address:string; @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") @minLength(2) @maxLength(2) state:string; @pattern("^[0-9]{5}(-[0-9]{4})?$") @minLength(5) @maxLength(10) zip:string; }
 model HospitalInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(20) @pattern("^[A-Za-z' -]+$") name:string; @minLength(1) @maxLength(50) @pattern("^[A-Za-z0-9. ]+$") address:string; @pattern("^(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$") @minLength(2) @maxLength(2) state:string; @pattern("^[0-9]{5}(-[0-9]{4})?$") @minLength(5) @maxLength(10) zip:string;}
 model HospitalPage {items:Hospital[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
 @route("/api/hospitals") @post @behavior("create","Hospital") @capability("hospitals.write") op createHospital(@body input:HospitalInput):{@statusCode _:201;@body result:Hospital;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/hospitals/{code}") @get @behavior("get","Hospital") @capability("hospitals.read") op getHospital(@path code:string):Hospital|Missing|Unauthenticated|Forbidden;
 @route("/api/hospitals") @get @behavior("listPage","Hospital") @capability("hospitals.read") op listHospital(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):HospitalPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/hospitals/{code}") @delete @behavior("delete","Hospital") @capability("hospitals.write") op deleteHospital(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @entity model Drug { @publicIdentity @unique @pattern("^[0-9]{4}-[0-9]{4}-[0-9]{2}$") @minLength(12) @maxLength(12) code:string; @minLength(1) @maxLength(50) name:string; @maxLength(1024) description:string; }
 model DrugInput {@pattern("^[0-9]{4}-[0-9]{4}-[0-9]{2}$") @minLength(12) @maxLength(12) code:string; @minLength(1) @maxLength(50) name:string; @maxLength(1024) description:string;}
 model DrugPage {items:Drug[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
 @route("/api/drugs") @post @behavior("create","Drug") @capability("drugs.write") op createDrug(@body input:DrugInput):{@statusCode _:201;@body result:Drug;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/drugs/{code}") @get @behavior("get","Drug") @capability("drugs.read") op getDrug(@path code:string):Drug|Missing|Unauthenticated|Forbidden;
 @route("/api/drugs") @get @behavior("listPage","Drug") @capability("drugs.read") op listDrug(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DrugPage|Invalid|Unauthenticated|Forbidden;
 
 @route("/health") @get @behavior("health","Hospital") @capability("public") op health():Health;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// GEN-0: a coworking member signs in with either of two unique account fields
// (handle or e-mail) and receives only a bearer token, not the profile.
// Independent of RealWorld/Blog: different routes, field names and scheme.
// Desk bookings reuse the existing owner identity: each member sees only theirs.
@service(#{title:"Coworking members — account lifecycle"})
namespace CoworkAccount {
 @entity @account("email","members.self,bookings.read,bookings.write","Bearer","generated")
 model Member {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(2) @maxLength(30) @pattern("^[a-z0-9_]+$") handle:string;
  @unique @minLength(3) @maxLength(120) email:string;
  @maxLength(80) displayName?:string|null;
 }
 model MemberView {handle:string;email:string;displayName:string|null;accessToken:string;}
 model Enrolment {@minLength(2) @maxLength(30) @pattern("^[a-z0-9_]+$") handle:string; @minLength(3) @maxLength(120) email:string; @maxLength(80) displayName?:string|null; @password secret:string;}
 model Credentials {identifier:string; @password secret:string;}
 model SessionToken {accessToken:string; tokenType:string;}
 @error model Invalid {@statusCode _:400; message:string;}
 @error model Conflict {@statusCode _:409; message:string;}
 @error model Unauthorized {@statusCode _:401; message:string;}
 @route("/api/members") @post @behavior("create","Member") @issueToken("accessToken") @capability("public")
 op enrol(@body input:Enrolment):{@statusCode _:201;@body result:MemberView;}|Conflict|Invalid;
 @route("/api/sessions") @post @behavior("login","Member") @loginBy("identifier","handle,email") @issueToken("accessToken","tokenType") @capability("public")
 op signIn(@body input:Credentials):SessionToken|Unauthorized|Invalid;
 @route("/api/me") @get @behavior("currentAccount","Member") @issueToken("accessToken") @capability("members.self")
 op me():MemberView|Unauthorized;
 @error model Missing {@statusCode _:404; message:string;}
 @error model Forbidden {@statusCode _:403; message:string;}
 @entity model Booking {
  @publicIdentity @unique @minLength(3) @maxLength(40) @pattern("^[a-z0-9-]+$") code:string;
  @ownerIdentity @minLength(1) @maxLength(128) holder:string;
  @minLength(1) @maxLength(20) desk:string;
 }
 model BookingInput {@minLength(3) @maxLength(40) @pattern("^[a-z0-9-]+$") code:string; @minLength(1) @maxLength(20) desk:string;}
 model BookingPage {items:Booking[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/bookings") @post @behavior("create","Booking") @capability("bookings.write")
 op book(@body input:BookingInput):{@statusCode _:201;@body result:Booking;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/bookings/{code}") @get @behavior("get","Booking") @capability("bookings.read")
 op getBooking(@path code:string):Booking|Missing|Unauthorized|Forbidden;
 @route("/api/bookings") @get @behavior("listPage","Booking") @capability("bookings.read")
 op listBookings(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):BookingPage|Invalid|Unauthorized|Forbidden;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Member") @capability("public") op health():Health;
}

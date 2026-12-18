import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// F1 witness, canonical transport profile. The same behaviour as
// binding-declared: members sign up, sign in and read their own profile, and
// keep private court bookings they create, read, edit and list. Every
// operation uses the canonical HTTP form (create: POST + 201; partial edit:
// PATCH; list: limit/offset).
@service(#{title:"F1 club bookings (canonical transport)"})
namespace ClubCanonical {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity @account("username","bookings.read,bookings.write","Bearer")
 model Member { @publicIdentity @unique @minLength(3) @maxLength(40) username:string; @minLength(1) @maxLength(80) name:string; }
 model Registration { @minLength(3) @maxLength(40) username:string; @minLength(1) @maxLength(80) name:string; @password password:string; }
 model Credentials { @minLength(3) @maxLength(40) username:string; @password password:string; }
 model Session { username:string; name:string; token:string; }
 @route("/api/members") @post @behavior("create","Member") @issueToken("token") @capability("public")
 op register(@body input:Registration):{@statusCode _:201;@body session:Session;}|Invalid|Conflict;
 @route("/api/login") @post @behavior("login","Member") @issueToken("token") @capability("public")
 op signIn(@body input:Credentials):Session|Invalid|Unauthorized;
 @route("/api/me") @get @behavior("currentAccount","Member") @issueToken("token") @capability("bookings.read")
 op me():Session|Unauthorized|Forbidden;

 @entity model Booking { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @ownerIdentity @minLength(1) @maxLength(128) owner:string; @minLength(1) @maxLength(20) court:string; @minValue(1) @maxValue(4) players:int32; }
 model BookingInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(20) court:string; @minValue(1) @maxValue(4) players:int32; }
 model BookingChange { @minLength(1) @maxLength(20) court?:string; @minValue(1) @maxValue(4) players?:int32; }
 model BookingPage {items:Booking[];@minValue(1) @maxValue(20) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/bookings") @post @behavior("create","Booking") @capability("bookings.write")
 op book(@body input:BookingInput):{@statusCode _:201;@body booking:Booking;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/bookings/{code}") @get @behavior("get","Booking") @capability("bookings.read")
 op getBooking(@path code:string):Booking|Missing|Unauthorized|Forbidden;
 @route("/api/bookings/{code}") @patch @behavior("patchFields","Booking") @editFields("court,players") @capability("bookings.write")
 op changeBooking(@path code:string,@body input:BookingChange):Booking|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/bookings") @get @behavior("listPage","Booking") @capability("bookings.read")
 op listBookings(@query @minValue(1) @maxValue(20) limit?:int32=5,@query @minValue(0) @maxValue(1000) offset?:int32=0):BookingPage|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Booking") @capability("public") op health():Health;
}

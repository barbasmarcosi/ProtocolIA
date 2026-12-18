import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// F1 witness, declared transport profile. The same behaviour as
// binding-canonical, served with another HTTP binding: sign-up answers 200,
// a booking is created by PUT (answering 200) and edited by POST, the row is
// addressed as {booking}, and the list takes page/size and answers its own
// envelope. Behaviour, authorization and storage are the canonical ones.
@service(#{title:"F1 club bookings (declared transport)"})
namespace ClubDeclared {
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
 op register(@body input:Registration):{@statusCode _:200;@body session:Session;}|Invalid|Conflict;
 @route("/api/login") @post @behavior("login","Member") @issueToken("token") @capability("public")
 op signIn(@body input:Credentials):Session|Invalid|Unauthorized;
 @route("/api/me") @get @behavior("currentAccount","Member") @issueToken("token") @capability("bookings.read")
 op me():Session|Unauthorized|Forbidden;

 @entity model Booking { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @ownerIdentity @minLength(1) @maxLength(128) owner:string; @minLength(1) @maxLength(20) court:string; @minValue(1) @maxValue(4) players:int32; }
 model BookingInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(20) court:string; @minValue(1) @maxValue(4) players:int32; }
 model BookingChange { @minLength(1) @maxLength(20) court?:string; @minValue(1) @maxValue(4) players?:int32; }
 model BookingSheet {
  @pageRole("items") bookings:Booking[];
  @pageRole("index") page:int32;
  @pageRole("size") perPage:int32;
  @pageRole("total") count:int32;
  @pageRole("pages") pages:int32;
 }
 @route("/api/bookings") @put @behavior("create","Booking") @capability("bookings.write")
 op book(@body input:BookingInput):{@statusCode _:200;@body booking:Booking;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/bookings/{booking}") @get @behavior("get","Booking") @capability("bookings.read")
 op getBooking(@path booking:string):Booking|Missing|Unauthorized|Forbidden;
 @route("/api/bookings/{booking}") @post @behavior("patchFields","Booking") @editFields("court,players") @capability("bookings.write")
 op changeBooking(@path booking:string,@body input:BookingChange):Booking|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/bookings") @get @behavior("listPage","Booking") @capability("bookings.read")
 op listBookings(@query @pageRole("index", 1) @minValue(1) @maxValue(50) page?:int32=1,@query @pageRole("size") @minValue(1) @maxValue(20) per_page?:int32=5):BookingSheet|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Booking") @capability("public") op health():Health;
}

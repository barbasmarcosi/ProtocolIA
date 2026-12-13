import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"iTrust2 UC6 — contextual authorization witness"})
namespace ITrustAppointment {
 @entity model Appointment {
  @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
  @ownerIdentity @minLength(1) @maxLength(128) patient:string;
  @assignedReviewer @minLength(1) @maxLength(128) provider:string;
  requestedAt:utcDateTime;
  @maxLength(50) comments?:string;
  @initial("pending") @minLength(1) @maxLength(20) status:string;
 }
 model AppointmentInput {
  @minLength(1) @maxLength(40) code:string;
  @minLength(1) @maxLength(128) provider:string;
  requestedAt:utcDateTime;
  @maxLength(50) comments?:string;
  @minLength(1) @maxLength(20) status:string;
 }
 model Page {items:Appointment[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @route("/api/appointments") @post @behavior("create","Appointment") @capability("appointments.write") @audit("provider,status")
 op requestAppointment(@body input:AppointmentInput):{@statusCode _:201;@body result:Appointment;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/appointments/{code}") @get @behavior("get","Appointment") @capability("appointments.read")
 op getAppointment(@path code:string):Appointment|Missing|Unauthorized|Forbidden;
 @route("/api/appointments") @get @behavior("listPage","Appointment") @capability("appointments.read")
 op listAppointments(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):Page|Invalid|Unauthorized|Forbidden;
 @route("/api/appointments/{code}/approve") @post @behavior("transition","Appointment","status") @transition("pending","approved") @audit("status") @capability("appointments.decide")
 op approve(@path code:string):Appointment|Missing|Conflict|Invalid|Unauthorized|Forbidden;
 @route("/api/appointments/{code}/decline") @post @behavior("transition","Appointment","status") @transition("pending","declined") @audit("status") @capability("appointments.decide")
 op decline(@path code:string):Appointment|Missing|Conflict|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Appointment") @capability("public") op health():Health;
}

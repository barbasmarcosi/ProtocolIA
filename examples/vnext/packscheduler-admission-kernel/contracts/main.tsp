import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"PackScheduler self-service admission"})
namespace PackSchedulerKernel;

model Health {status:string;}
@route("/health") @get @behavior("health","Course") @capability("public")
op health():Health;

@entity @view("Students")
model Student {
  @publicIdentity @unique @minLength(1) @maxLength(128) id:string;
  @minValue(3) @maxValue(18) maxCredits:int32;
}
model StudentInput {
  @minLength(1) @maxLength(128) id:string;
  @minValue(3) @maxValue(18) maxCredits:int32;
}
@entity @view("Course sections") @uniqueTogether("name,section")
@admissionPolicy(#{participantEntity:"Student",groupField:"name",sectionField:"section",
  capacityField:"capacity",costField:"credits",limitField:"maxCredits",daysField:"days",
  startField:"startMinute",endField:"endMinute",waitlistCapacity:10})
model Course {
  @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
  @minLength(4) @maxLength(8) name:string;
  @minLength(3) @maxLength(3) section:string;
  @minValue(10) @maxValue(250) capacity:int32;
  @minValue(1) @maxValue(5) credits:int32;
  @minValue(0) @maxValue(31) days:int32;
  @minValue(0) @maxValue(1439) startMinute:int32;
  @minValue(0) @maxValue(1439) @atLeastField("startMinute") endMinute:int32;
}
model CourseInput {
  @minLength(1) @maxLength(40) code:string;
  @minLength(4) @maxLength(8) name:string;
  @minLength(3) @maxLength(3) section:string;
  @minValue(10) @maxValue(250) capacity:int32;
  @minValue(1) @maxValue(5) credits:int32;
  @minValue(0) @maxValue(31) days:int32;
  @minValue(0) @maxValue(1439) startMinute:int32;
  @minValue(0) @maxValue(1439) endMinute:int32;
}
@error model Invalid { @statusCode _:400; message:string; }
@error model Unauthorized { @statusCode _:401; message:string; }
@error model Forbidden { @statusCode _:403; message:string; }
@error model Missing { @statusCode _:404; message:string; }
@error model Conflict { @statusCode _:409; message:string; }

model StudentPage { items:Student[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
@route("/api/students") @post @behavior("create","Student") @capability("registrar.students.write")
op createStudent(@body input:StudentInput): {@statusCode _:201; @body item:Student;} | Invalid | Unauthorized | Forbidden | Conflict;
@route("/api/students/{id}") @get @behavior("get","Student") @capability("registrar.students.read")
op getStudent(@path id:string): Student | Missing | Unauthorized | Forbidden;
@route("/api/students") @get @behavior("listPage","Student") @capability("registrar.students.read")
op listStudent(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): StudentPage | Invalid | Unauthorized | Forbidden;

model CoursePage { items:Course[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
@route("/api/courses") @post @behavior("create","Course") @capability("registrar.catalog.write")
op createCourse(@body input:CourseInput): {@statusCode _:201; @body item:Course;} | Invalid | Unauthorized | Forbidden | Conflict;
@route("/api/courses/{code}") @get @behavior("get","Course") @capability("catalog.read")
op getCourse(@path code:string): Course | Missing | Unauthorized | Forbidden;
@route("/api/courses") @get @behavior("listPage","Course") @capability("catalog.read")
op listCourse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): CoursePage | Invalid | Unauthorized | Forbidden;

// Explicit self-service authority. Operators must bind this capability to users;
// declaring it grants no production identity provider permissions.
model CourseSelector {
  @pattern("^[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?$") name:string;
  @pattern("^[0-9]{3}$") section:string;
}
enum MembershipState { enrolled, waitlisted }
model Membership { course:CourseSelector; state:MembershipState; }
@route("/api/me/enrollments") @post @behavior("admitSelf","Course") @capability("enrollment.self")
op enroll(@body input:CourseSelector): {@statusCode _:201; @body membership:Membership;} | Invalid | Unauthorized | Forbidden | Missing | Conflict;
@route("/api/me/enrollments/{name}/{section}") @delete @behavior("withdrawSelf","Course") @capability("enrollment.self")
op withdraw(@path @pattern("^[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?$") name:string,
  @path @pattern("^[0-9]{3}$") section:string): {@statusCode _:204;} | Invalid | Unauthorized | Forbidden | Missing;

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S23 synthetic control inspired by WolfScheduler's final view; not a translation.
@service(#{title:"S23 aggregate course plan"})
namespace AggregateCoursePlan {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @entity  model Plan { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(0) @maxLength(80) title:string; }
 model PlanInput { @minLength(1) @maxLength(30) code:string; @minLength(0) @maxLength(80) title:string; }
 model PlanPage {items:Plan[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/plans") @post @behavior("create","Plan") @capability("plans.write")
 op createPlan(@body input:PlanInput):{@statusCode _:201;@body result:Plan;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/plans/{code}") @get @behavior("get","Plan") @capability("plans.read")
 op getPlan(@path code:string):Plan|Missing|Unauthorized|Forbidden;
 @route("/api/plans") @get @behavior("listPage","Plan") @capability("plans.read")
 op listPlan(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PlanPage|Invalid|Unauthorized|Forbidden;
 @entity  model Course { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; @minValue(1) @maxValue(5) credits:int32; @minLength(1) @maxLength(30) instructor:string; @minLength(1) @maxLength(20) room?:string; }
 model CourseInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; @minValue(1) @maxValue(5) credits:int32; @minLength(1) @maxLength(30) instructor:string; @minLength(1) @maxLength(20) room?:string; }
 model CoursePage {items:Course[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/courses") @post @behavior("create","Course") @capability("courses.write")
 op createCourse(@body input:CourseInput):{@statusCode _:201;@body result:Course;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/courses/{code}") @get @behavior("get","Course") @capability("courses.read")
 op getCourse(@path code:string):Course|Missing|Unauthorized|Forbidden;
 @route("/api/courses") @get @behavior("listPage","Course") @capability("courses.read")
 op listCourse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CoursePage|Invalid|Unauthorized|Forbidden;
 @entity @maxCardinality(20,"planCode") @uniqueTogether("planCode,courseCode") model Enrollment { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Plan","restrict") @minLength(1) @maxLength(30) planCode:string; @reference("Course","restrict") @minLength(1) @maxLength(30) courseCode:string; @minValue(1) @maxValue(20) slot:int32; }
 model EnrollmentInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) planCode:string; @minLength(1) @maxLength(30) courseCode:string; @minValue(1) @maxValue(20) slot:int32; }
 model EnrollmentPage {items:Enrollment[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/enrollments") @post @behavior("create","Enrollment") @capability("enrollments.write")
 op createEnrollment(@body input:EnrollmentInput):{@statusCode _:201;@body result:Enrollment;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/enrollments/{code}") @get @behavior("get","Enrollment") @capability("enrollments.read")
 op getEnrollment(@path code:string):Enrollment|Missing|Unauthorized|Forbidden;
 @route("/api/enrollments") @get @behavior("listPage","Enrollment") @capability("enrollments.read")
 op listEnrollment(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EnrollmentPage|Invalid|Unauthorized|Forbidden;
 @entity @maxCardinality(20,"planCode") model Event { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Plan","restrict") @minLength(1) @maxLength(30) planCode:string; @minLength(1) @maxLength(80) title:string; @minValue(0) @maxValue(1439) startMinute:int32; }
 model EventInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) planCode:string; @minLength(1) @maxLength(80) title:string; @minValue(0) @maxValue(1439) startMinute:int32; }
 model EventPage {items:Event[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/events") @post @behavior("create","Event") @capability("events.write")
 op createEvent(@body input:EventInput):{@statusCode _:201;@body result:Event;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/events/{code}") @get @behavior("get","Event") @capability("events.read")
 op getEvent(@path code:string):Event|Missing|Unauthorized|Forbidden;
 @route("/api/events") @get @behavior("listPage","Event") @capability("events.read")
 op listEvent(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EventPage|Invalid|Unauthorized|Forbidden;
 model CourseItem { title:string; credits:int32; room:string|null; }
 model PlanSummary { code:string; title:string; @maxItems(20) courses:CourseItem[]; totalCredits:int32; eventCount:int32; instructors:int32; }
 model PlanSummaryResponse { plan:PlanSummary; }
 // Credits are summed once per enrolled course even when the plan has many events.
 @route("/api/plan-summaries/{code}") @get @behavior("get","Plan") @readResponse("plan","code,title")
 @readCollection("courses","Enrollment","planCode","courseCode.title,courseCode.credits,courseCode.room","slot","asc")
 @readAggregate("totalCredits","sum","Enrollment","planCode","courseCode.credits")
 @readAggregate("eventCount","count","Event","planCode")
 @readAggregate("instructors","countDistinct","Enrollment","planCode","courseCode.instructor")
 @capability("plans.read")
 op planSummary(@path code:string):PlanSummaryResponse|Missing|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Plan") @capability("public") op health():Health;
}

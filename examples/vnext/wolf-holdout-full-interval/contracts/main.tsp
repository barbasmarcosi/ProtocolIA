import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"WolfScheduler — full normalized interval contract attempt"})
namespace WolfFullIntervalAttempt {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity  model Schedule { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(0) @maxLength(120) title:string; }
 model ScheduleInput {@minLength(1) @maxLength(40) code:string; @minLength(0) @maxLength(120) title:string; }
 model SchedulePage {items:Schedule[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/schedules") @post @behavior("create","Schedule") @capability("schedules.write") op createSchedule(@body input:ScheduleInput):{@statusCode _:201;@body result:Schedule;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/schedules/{code}") @get @behavior("get","Schedule") @capability("schedules.read") op getSchedule(@path code:string):Schedule|Missing|Unauthenticated|Forbidden;
 @route("/api/schedules") @get @behavior("listPage","Schedule") @capability("schedules.read") op listSchedule(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SchedulePage|Invalid|Unauthenticated|Forbidden;
@entity  model Course { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(5) @maxLength(8) courseName:string; @minLength(3) @maxLength(3) section:string; @minLength(1) @maxLength(200) title:string; @minValue(1) @maxValue(5) credits:int32; @minLength(1) @maxLength(40) instructor:string; @minLength(1) @maxLength(5) meetingDays:string; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; }
 model CourseInput {@minLength(1) @maxLength(40) code:string; @minLength(5) @maxLength(8) courseName:string; @minLength(3) @maxLength(3) section:string; @minLength(1) @maxLength(200) title:string; @minValue(1) @maxValue(5) credits:int32; @minLength(1) @maxLength(40) instructor:string; @minLength(1) @maxLength(5) meetingDays:string; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; }
 model CoursePage {items:Course[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/courses") @post @behavior("create","Course") @capability("courses.write") op createCourse(@body input:CourseInput):{@statusCode _:201;@body result:Course;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/courses/{code}") @get @behavior("get","Course") @capability("courses.read") op getCourse(@path code:string):Course|Missing|Unauthenticated|Forbidden;
 @route("/api/courses") @get @behavior("listPage","Course") @capability("courses.read") op listCourse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CoursePage|Invalid|Unauthenticated|Forbidden;
@entity @uniqueTogether("scheduleCode,courseName") model ScheduledCourse { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Schedule","restrict") @minLength(1) @maxLength(40) scheduleCode:string; @reference("Course","restrict") @minLength(1) @maxLength(40) courseCode:string; @minLength(5) @maxLength(8) courseName:string; }
 model ScheduledCourseInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) scheduleCode:string; @minLength(1) @maxLength(40) courseCode:string; @minLength(5) @maxLength(8) courseName:string; }
 model ScheduledCoursePage {items:ScheduledCourse[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/scheduled-courses") @post @behavior("create","ScheduledCourse") @capability("scheduled-courses.write") op createScheduledCourse(@body input:ScheduledCourseInput):{@statusCode _:201;@body result:ScheduledCourse;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/scheduled-courses/{code}") @get @behavior("get","ScheduledCourse") @capability("scheduled-courses.read") op getScheduledCourse(@path code:string):ScheduledCourse|Missing|Unauthenticated|Forbidden;
 @route("/api/scheduled-courses") @get @behavior("listPage","ScheduledCourse") @capability("scheduled-courses.read") op listScheduledCourse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ScheduledCoursePage|Invalid|Unauthenticated|Forbidden;
@entity @uniqueTogether("scheduleCode,title") model Event { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Schedule","restrict") @minLength(1) @maxLength(40) scheduleCode:string; @minLength(1) @maxLength(120) title:string; @minLength(1) @maxLength(7) meetingDays:string; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; @maxLength(500) details?:string; }
 model EventInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) scheduleCode:string; @minLength(1) @maxLength(120) title:string; @minLength(1) @maxLength(7) meetingDays:string; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; @maxLength(500) details?:string; }
 model EventPage {items:Event[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/events") @post @behavior("create","Event") @capability("events.write") op createEvent(@body input:EventInput):{@statusCode _:201;@body result:Event;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/events/{code}") @get @behavior("get","Event") @capability("events.read") op getEvent(@path code:string):Event|Missing|Unauthenticated|Forbidden;
 @route("/api/events") @get @behavior("listPage","Event") @capability("events.read") op listEvent(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EventPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/scheduled-courses/{code}") @delete @behavior("delete","ScheduledCourse") @capability("scheduled-courses.write") op removeCourse(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/api/events/{code}") @delete @behavior("delete","Event") @capability("events.write") op removeEvent(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 model RenameInput { @minLength(0) @maxLength(120) title:string; }
 @route("/api/schedules/{code}/title") @patch @behavior("patchFields","Schedule","title","title") @capability("schedules.write")
 op rename(@path code:string,@body input:RenameInput):Schedule|Invalid|Missing|Unauthenticated|Forbidden;
 model CatalogText { text:string; }
 model ImportResult { courses:Course[]; skipped:int32; }
 model FinalSchedule { title:string; courses:Course[]; events:Event[]; totalCredits:int32; }
 @route("/api/catalog/import") @post op importCatalog(@body input:CatalogText):ImportResult|Invalid|Unauthenticated|Forbidden;
 @route("/api/schedules/{code}/reset") @post op reset(@path code:string):Schedule|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/api/schedules/{code}/final") @get op finalSchedule(@path code:string):FinalSchedule|Missing|Unauthenticated|Forbidden;
 @route("/api/schedules/{code}/export") @get op exportSchedule(@path code:string):string|Missing|Unauthenticated|Forbidden;
 @route("/health") @get @behavior("health","Schedule") @capability("public") op health():Health;
}

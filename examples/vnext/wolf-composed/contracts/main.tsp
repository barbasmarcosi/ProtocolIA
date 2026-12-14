import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Composed candidate: existing task, protected-view, reset, text records,
// canonical references and shared interval primitives. Arranged courses
// explicitly occupy no interval. No generated app source customization.
@service(#{title:"WolfScheduler — composed candidate"})
namespace WolfComposed {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity  model Schedule { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(0) @maxLength(120) title:string; }
 model ScheduleInput {@minLength(1) @maxLength(40) code:string; @minLength(0) @maxLength(120) title:string; }
 model SchedulePage {items:Schedule[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/schedules") @post @behavior("create","Schedule") @capability("schedules.write") @uiTask("Crear horario", 10) op createSchedule(@body input:ScheduleInput):{@statusCode _:201;@body result:Schedule;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/schedules/{code}") @get @behavior("get","Schedule") @capability("schedules.read") op getSchedule(@path code:string):Schedule|Missing|Unauthenticated|Forbidden;
 @route("/api/schedules") @get @behavior("listPage","Schedule") @capability("schedules.read") op listSchedule(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SchedulePage|Invalid|Unauthenticated|Forbidden;
@entity @uniqueTogether("courseName,section") model Course { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @pattern("^[A-Z]{1,4} [0-9]{3}$") @minLength(5) @maxLength(8) courseName:string; @pattern("^[0-9]{3}$") @minLength(3) @maxLength(3) section:string; @minLength(1) @maxLength(200) title:string; @minValue(1) @maxValue(5) credits:int32; @minLength(1) @maxLength(40) instructor:string; @pattern("^(A|M?T?W?H?F?)$") @minLength(1) @maxLength(5) meetingDays:string; @uiControl("clockMinute") @uiLabel("Inicio") @minValue(0) @maxValue(1439) startMinute?:int32; @uiControl("clockInclusiveEnd") @uiLabel("Fin") @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive?:int32; }
 model CourseInput { @minLength(1) @maxLength(40) code:string; @pattern("^[A-Z]{1,4} [0-9]{3}$") @minLength(5) @maxLength(8) courseName:string; @pattern("^[0-9]{3}$") @minLength(3) @maxLength(3) section:string; @minLength(1) @maxLength(200) title:string; @minValue(1) @maxValue(5) credits:int32; @minLength(1) @maxLength(40) instructor:string; @pattern("^(A|M?T?W?H?F?)$") @minLength(1) @maxLength(5) meetingDays:string; @minValue(0) @maxValue(1439) startMinute?:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive?:int32; }
 model CoursePage {items:Course[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/courses") @post @behavior("create","Course") @capability("courses.write") @uiTask("Agregar curso al catálogo", 80) op createCourse(@body input:CourseInput):{@statusCode _:201;@body result:Course;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/courses/{code}") @get @behavior("get","Course") @capability("courses.read") op getCourse(@path code:string):Course|Missing|Unauthenticated|Forbidden;
 @route("/api/courses") @get @behavior("listPage","Course") @capability("courses.read") @uiTask("Ver catálogo", 15) op listCourse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CoursePage|Invalid|Unauthenticated|Forbidden;
@entity @nonOverlapping("scheduleCode,courseCode.meetingDays","courseCode.startMinute","courseCode.endExclusive","occupancy","MTWHFSU","A") @uniqueTogether("scheduleCode,courseName") @referenceTogether("courseCode,courseName","Course","code,courseName","derive") model ScheduledCourse { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Schedule","restrict") @minLength(1) @maxLength(40) scheduleCode:string; @reference("Course","restrict") @minLength(1) @maxLength(40) courseCode:string; @pattern("^[A-Z]{1,4} [0-9]{3}$") @minLength(5) @maxLength(8) courseName:string; }
 model ScheduledCourseInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) scheduleCode:string; @minLength(1) @maxLength(40) courseCode:string; }
 model ScheduledCoursePage {items:ScheduledCourse[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/scheduled-courses") @post @behavior("create","ScheduledCourse") @capability("scheduled-courses.write") @uiTask("Agregar curso al horario", 20) op createScheduledCourse(@body input:ScheduledCourseInput):{@statusCode _:201;@body result:ScheduledCourse;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/scheduled-courses/{code}") @get @behavior("get","ScheduledCourse") @capability("courses.read") op getScheduledCourse(@path code:string):ScheduledCourse|Missing|Unauthenticated|Forbidden;
 @route("/api/scheduled-courses") @get @behavior("listPage","ScheduledCourse") @capability("courses.read") op listScheduledCourse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ScheduledCoursePage|Invalid|Unauthenticated|Forbidden;
@entity @nonOverlapping("scheduleCode,meetingDays","startMinute","endExclusive","occupancy","MTWHFSU") @uniqueTogether("scheduleCode,title") model Event { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Schedule","restrict") @minLength(1) @maxLength(40) scheduleCode:string; @minLength(1) @maxLength(120) title:string; @minLength(1) @maxLength(7) meetingDays:string; @uiControl("clockMinute") @uiLabel("Inicio") @minValue(0) @maxValue(1439) startMinute:int32; @uiControl("clockInclusiveEnd") @uiLabel("Fin") @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; @maxLength(500) details?:string; }
 model EventInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) scheduleCode:string; @minLength(1) @maxLength(120) title:string; @minLength(1) @maxLength(7) meetingDays:string; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; @maxLength(500) details?:string; }
 model EventPage {items:Event[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/events") @post @behavior("create","Event") @capability("scheduled-courses.write") @uiTask("Agregar evento", 30) op createEvent(@body input:EventInput):{@statusCode _:201;@body result:Event;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/events/{code}") @get @behavior("get","Event") @capability("courses.read") op getEvent(@path code:string):Event|Missing|Unauthenticated|Forbidden;
 @route("/api/events") @get @behavior("listPage","Event") @capability("courses.read") op listEvent(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EventPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/scheduled-courses/{code}") @delete @behavior("delete","ScheduledCourse") @capability("scheduled-courses.write") @uiTask("Quitar curso", 50) op removeCourse(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/api/events/{code}") @delete @behavior("delete","Event") @capability("scheduled-courses.write") @uiTask("Quitar evento", 55) op removeEvent(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 model RenameInput { @minLength(0) @maxLength(120) title:string; }
 @route("/api/schedules/{code}/title") @patch @behavior("patchFields","Schedule","title","title") @capability("schedules.write")
 @uiTask("Cambiar título", 40) op rename(@path code:string,@body input:RenameInput):Schedule|Invalid|Missing|Unauthenticated|Forbidden;
 // UC1: "name,title,section,credits,instructor,meetingDays,start,end" with 24-hour
 // HHMM times, omitted exactly for arranged ("A") courses; invalid lines are skipped.
 model CatalogText { text:string; }
 model ImportResult { courses:Course[]; skipped:int32; }
 // S29b: import and export are entries of the generated task menu too.
 @route("/api/catalog/import") @post @behavior("importRecords","Course") @uiTask("Importar catálogo", 5, "startupWhenEmpty")
 @textRecords("courseName,title,section,credits,instructor,meetingDays,startMinute:hhmm,endExclusive:hhmmInclusiveEnd","meetingDays=A","courseName,section")
 @capability("courses.write")
 op importCatalog(@body input:CatalogText):ImportResult|Invalid|Unauthenticated|Forbidden;
 // UC10: courses as "name,section,title,credits,instructor,meetingDays[,start,end]"
 // and events as "title,meetingDays,start,end,details".
 @route("/api/schedules/{code}/export") @get @behavior("exportRecords","Schedule") @uiTask("Exportar horario", 90, "saveFile")
 @textExport("ScheduledCourse","scheduleCode","courseCode.courseName,courseCode.section,courseCode.title,courseCode.credits,courseCode.instructor,courseCode.meetingDays,courseCode.startMinute:hhmm,courseCode.endExclusive:hhmmInclusiveEnd")
 @textExport("Event","scheduleCode","title,meetingDays,startMinute:hhmm,endExclusive:hhmmInclusiveEnd,details")
 @capability("schedules.read")
 op exportSchedule(@path code:string):string|Missing|Unauthenticated|Forbidden;
 @route("/health") @get @behavior("health","Schedule") @capability("public") op health():Health;

 // UC9 final view: title, every scheduled course and event, total credits
 // (the source lists the total; summing credit hours is our interpretation).
 // Wolf declares no maximum, so both collections publish every row ("all").
 // Credits count each distinct scheduled course once.
 model FinalCourse { code:string; courseName:string; section:string; title:string; credits:int32; instructor:string; meetingDays:string; startMinute:int32|null; endExclusive:int32|null; }
 model FinalEvent { code:string; title:string; meetingDays:string; startMinute:int32; endExclusive:int32; details:string|null; }
 model FinalScheduleView { code:string; title:string; courses:FinalCourse[]; events:FinalEvent[]; totalCredits:int32; }
 model FinalSchedule { schedule:FinalScheduleView; }
 @route("/api/schedules/{code}/final") @get @behavior("view","Schedule") @readResponse("schedule","code,title")
 @readCollection("courses","ScheduledCourse","scheduleCode","courseCode.code,courseCode.courseName,courseCode.section,courseCode.title,courseCode.credits,courseCode.instructor,courseCode.meetingDays,courseCode.startMinute,courseCode.endExclusive","courseName","asc","all")
 @readCollection("events","Event","scheduleCode","code,title,meetingDays,startMinute,endExclusive,details","title","asc","all")
 @readAggregate("totalCredits","sumDistinct","ScheduledCourse","scheduleCode","courseCode.credits")
 @capability("schedules.read")
 @uiTask("Ver horario final", 60) op finalSchedule(@path code:string):FinalSchedule|Missing|Invalid|Unauthenticated|Forbidden;
 // UC8: "removes all events and courses from the schedule and changes the title
 // of the schedule to the default “My Schedule”"; the catalog is untouched.
 @route("/api/schedules/{code}/reset") @post @behavior("reset","Schedule")
 @resetScope("ScheduledCourse","scheduleCode") @resetScope("Event","scheduleCode") @resetField("title","My Schedule")
 @capability("schedules.write")
 @uiTask("Reiniciar horario", 70) op reset(@path code:string):Schedule|Missing|Conflict|Unauthenticated|Forbidden;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S24 contrast domain: a schedule and its events form one versioned document,
// as in WolfScheduler. Synthetic; not a translation.
@service(#{title:"S24 versioned schedule"})
namespace VersionedSchedule {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Stale {@statusCode _:412;message:string;}
 @error model RevisionRequired {@statusCode _:428;message:string;}

 @versioned @entity model Schedule { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; @initial("open") @minLength(1) @maxLength(20) status:string; }
 model ScheduleInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; }
 model ScheduleView { code:string; title:string; status:string; documentVersion:int32; }
 model SchedulePage {items:ScheduleView[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 model TitleChange { @minLength(1) @maxLength(80) title:string; }
 @route("/api/schedules") @post @behavior("create","Schedule") @capability("schedules.write")
 op createSchedule(@body input:ScheduleInput):{@statusCode _:201;@body result:ScheduleView;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/schedules/{code}") @get @behavior("get","Schedule") @capability("schedules.read")
 op getSchedule(@path code:string):ScheduleView|Missing|Unauthorized|Forbidden;
 @route("/api/schedules") @get @behavior("listPage","Schedule") @capability("schedules.read")
 op listSchedule(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SchedulePage|Invalid|Unauthorized|Forbidden;
 @route("/api/schedules/{code}/title") @patch @behavior("patchFields","Schedule","title","title") @audit("title") @capability("schedules.write")
 op renameSchedule(@path code:string,@header("If-Match") ifMatch:string,@body input:TitleChange):ScheduleView|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/schedules/{code}/submit") @post @behavior("transition","Schedule","status") @transition("open","submitted") @audit("status") @capability("schedules.write")
 op submitSchedule(@path code:string,@header("If-Match") ifMatch:string):ScheduleView|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/schedules/{code}") @delete @behavior("delete","Schedule") @audit("title") @capability("schedules.write")
 op deleteSchedule(@path code:string,@header("If-Match") ifMatch:string):{@statusCode _:204;}|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;

 @versionedBy("scheduleCode") @entity model Meeting { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Schedule","restrict") @minLength(1) @maxLength(30) scheduleCode:string; @minLength(1) @maxLength(7) day:string; @minValue(0) @maxValue(1439) startMinute:int32; }
 model MeetingInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) scheduleCode:string; @minLength(1) @maxLength(7) day:string; @minValue(0) @maxValue(1439) startMinute:int32; }
 model MeetingPage {items:Meeting[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 model StartChange { @minValue(0) @maxValue(1439) startMinute:int32; }
 @route("/api/meetings") @post @behavior("create","Meeting") @capability("schedules.write")
 op createMeeting(@header("If-Match") ifMatch:string,@body input:MeetingInput):{@statusCode _:201;@body result:Meeting;}|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/meetings/{code}") @get @behavior("get","Meeting") @capability("schedules.read")
 op getMeeting(@path code:string):Meeting|Missing|Unauthorized|Forbidden;
 @route("/api/meetings") @get @behavior("listPage","Meeting") @capability("schedules.read")
 op listMeeting(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):MeetingPage|Invalid|Unauthorized|Forbidden;
 @route("/api/meetings/{code}/start") @patch @behavior("patchFields","Meeting","startMinute","startMinute") @audit("startMinute") @capability("schedules.write")
 op moveMeeting(@path code:string,@header("If-Match") ifMatch:string,@body input:StartChange):Meeting|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/meetings/{code}") @delete @behavior("delete","Meeting") @audit("startMinute") @capability("schedules.write")
 op deleteMeeting(@path code:string,@header("If-Match") ifMatch:string):{@statusCode _:204;}|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;

 @route("/health") @get @behavior("health","Schedule") @capability("public") op health():Health;
}

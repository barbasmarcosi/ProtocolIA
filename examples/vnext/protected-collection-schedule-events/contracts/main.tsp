import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"S21 diagnostic schedule-events"})
namespace RelatedLookup {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @entity model Schedule { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) title:string; }
 model ScheduleInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) title:string; }
 model SchedulePage {items:Schedule[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/parents") @post @behavior("create","Schedule") @capability("parents.write")
 op createSchedule(@body input:ScheduleInput):{@statusCode _:201;@body result:Schedule;}|Invalid|Conflict|Unauthorized|Forbidden;
 model ChildProjection { code:string; startMinute:int32; }
 model RootProjection { code:string; title:string; @maxItems(50) events:ChildProjection[]; }
 model RootResponse { schedule:RootProjection; }
 @route("/api/parents/{code}") @get @behavior("get","Schedule") @readResponse("schedule","code,title") @readCollection("events","Event","scheduleCode","code,startMinute","startMinute","asc") @capability("parents.read")
 op getSchedule(@path code:string):RootResponse|Missing|Unauthorized|Forbidden|Invalid;
 @route("/api/parents") @get @behavior("listPage","Schedule") @capability("parents.read")
 op listSchedule(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SchedulePage|Invalid|Unauthorized|Forbidden;
 @maxCardinality(50,"scheduleCode") @entity model Event { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Schedule","restrict") @minLength(1) @maxLength(40) scheduleCode:string; @minValue(0) @maxValue(1440) startMinute:int32; }
 model EventInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) scheduleCode:string; @minValue(0) @maxValue(1440) startMinute:int32; }
 model EventPage {items:Event[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/lines") @post @behavior("create","Event") @capability("lines.write")
 op createEvent(@body input:EventInput):{@statusCode _:201;@body result:Event;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/lines/{code}") @get @behavior("get","Event") @capability("lines.read")
 op getEvent(@path code:string):Event|Missing|Unauthorized|Forbidden;
 @route("/api/lines") @get @behavior("listPage","Event") @capability("lines.read")
 op listEvent(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EventPage|Invalid|Unauthorized|Forbidden;
 @route("/api/search") @get @behavior("queryPage","Event") @queryOrder("startMinute","asc") @capability("lines.read")
 op search(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("scheduleCode.title","eq") match?:string):EventPage|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Schedule") @capability("public") op health():Health;
}

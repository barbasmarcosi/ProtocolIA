import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Warehouse loading appointments capacity"})
namespace WarehouseCapacity {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity  model Warehouse { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(0) @maxLength(120) title:string; }
 model WarehouseInput {@minLength(1) @maxLength(40) code:string; @minLength(0) @maxLength(120) title:string; }
 model WarehousePage {items:Warehouse[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/warehouses") @post @behavior("create","Warehouse") @capability("warehouses.write") op createWarehouse(@body input:WarehouseInput):{@statusCode _:201;@body result:Warehouse;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/warehouses/{code}") @get @behavior("get","Warehouse") @capability("warehouses.read") op getWarehouse(@path code:string):Warehouse|Missing|Unauthenticated|Forbidden;
 @route("/api/warehouses") @get @behavior("listPage","Warehouse") @capability("warehouses.read") op listWarehouse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WarehousePage|Invalid|Unauthenticated|Forbidden;
 enum Day { Mon:"m", Tue:"t", Wed:"w", Thu:"h", Fri:"f", Sat:"s", Sun:"u" }
@entity @uniqueTogether("warehouseCode,title") @maxCardinality(2,"warehouseCode") model Appointment { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) warehouseCode:string; @minLength(1) @maxLength(120) title:string; meetingDays:Day; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; @maxLength(500) details?:string; }
 model AppointmentInput {@minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) warehouseCode:string; @minLength(1) @maxLength(120) title:string; meetingDays:Day; @minValue(0) @maxValue(1439) startMinute:int32; @minValue(1) @maxValue(1440) @greaterThanField("startMinute") endExclusive:int32; @maxLength(500) details?:string; }
 model AppointmentPage {items:Appointment[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/appointments") @post @behavior("create","Appointment") @capability("appointments.write") op createAppointment(@body input:AppointmentInput):{@statusCode _:201;@body result:Appointment;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/appointments/{code}") @get @behavior("get","Appointment") @capability("appointments.read") op getAppointment(@path code:string):Appointment|Missing|Unauthenticated|Forbidden;
 @route("/api/appointments") @get @behavior("listPage","Appointment") @capability("appointments.read") op listAppointment(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):AppointmentPage|Invalid|Unauthenticated|Forbidden;
 @route("/api/appointments/{code}") @delete @behavior("delete","Appointment") @capability("appointments.write") op removeAppointment(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/health") @get @behavior("health","Warehouse") @capability("public") op health():Health;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S22 contrast domain: the latest work order of a machine by opening time,
// with its ordered steps. Synthetic; not a translation of any source system.
@service(#{title:"S22 selected machine work"})
namespace SelectedMachineWork {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity model Machine { @publicIdentity @unique @minLength(1) @maxLength(30) serial:string; @minLength(1) @maxLength(60) site:string; }
 model MachineInput { @minLength(1) @maxLength(30) serial:string; @minLength(1) @maxLength(60) site:string; }
 model MachinePage {items:Machine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/machines") @post @behavior("create","Machine") @capability("machines.write")
 op createMachine(@body input:MachineInput):{@statusCode _:201;@body result:Machine;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/machines/{serial}") @get @behavior("get","Machine") @capability("machines.read")
 op getMachine(@path serial:string):Machine|Missing|Unauthorized|Forbidden;
 @route("/api/machines") @get @behavior("listPage","Machine") @capability("machines.read")
 op listMachine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):MachinePage|Invalid|Unauthorized|Forbidden;

 @entity model WorkOrder { @publicIdentity @unique @minLength(1) @maxLength(30) ref:string; @reference("Machine","restrict") @minLength(1) @maxLength(30) machineSerial:string; openedAt:utcDateTime; @minLength(1) @maxLength(80) summary:string; }
 model WorkOrderInput { @minLength(1) @maxLength(30) ref:string; @minLength(1) @maxLength(30) machineSerial:string; openedAt:utcDateTime; @minLength(1) @maxLength(80) summary:string; }
 model WorkOrderPage {items:WorkOrder[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/work-orders") @post @behavior("create","WorkOrder") @capability("work.write")
 op createWorkOrder(@body input:WorkOrderInput):{@statusCode _:201;@body result:WorkOrder;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/work-orders/{ref}") @get @behavior("get","WorkOrder") @capability("work.read")
 op getWorkOrder(@path ref:string):WorkOrder|Missing|Unauthorized|Forbidden;
 @route("/api/work-orders") @get @behavior("listPage","WorkOrder") @capability("work.read")
 op listWorkOrder(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WorkOrderPage|Invalid|Unauthorized|Forbidden;

 @maxCardinality(20,"workOrderRef") @entity model WorkStep { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("WorkOrder","restrict") @minLength(1) @maxLength(30) workOrderRef:string; @minValue(1) @maxValue(99) seq:int32; @minLength(1) @maxLength(80) action:string; }
 model WorkStepInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) workOrderRef:string; @minValue(1) @maxValue(99) seq:int32; @minLength(1) @maxLength(80) action:string; }
 model WorkStepPage {items:WorkStep[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/steps") @post @behavior("create","WorkStep") @capability("steps.write")
 op createWorkStep(@body input:WorkStepInput):{@statusCode _:201;@body result:WorkStep;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/steps/{code}") @get @behavior("get","WorkStep") @capability("steps.read")
 op getWorkStep(@path code:string):WorkStep|Missing|Unauthorized|Forbidden;
 @route("/api/steps") @get @behavior("listPage","WorkStep") @capability("steps.read")
 op listWorkStep(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WorkStepPage|Invalid|Unauthorized|Forbidden;

 model StepProjection { seq:int32; action:string; }
 model LatestWorkProjection { ref:string; summary:string; @maxItems(20) steps:StepProjection[]; }
 model LatestWorkResponse { work:LatestWorkProjection; }
 // Ascending by opening time; "last" is the most recently opened order.
 @route("/api/latest-work") @get @behavior("selectOne","WorkOrder") @selectOne("machineSerial","openedAt","asc","last")
 @readResponse("work","ref,summary") @readCollection("steps","WorkStep","workOrderRef","seq,action","seq","asc") @capability("work.read")
 op latestWork(@query @minLength(1) @maxLength(30) machineSerial:string):LatestWorkResponse|Missing|Invalid|Unauthorized|Forbidden;

 @route("/health") @get @behavior("health","Machine") @capability("public") op health():Health;
}

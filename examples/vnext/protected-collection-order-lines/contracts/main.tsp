import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"S21 diagnostic order-lines"})
namespace RelatedLookup {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @entity model OrderRecord { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) customer:string; }
 model OrderRecordInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) customer:string; }
 model OrderRecordPage {items:OrderRecord[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/parents") @post @behavior("create","OrderRecord") @capability("parents.write")
 op createOrderRecord(@body input:OrderRecordInput):{@statusCode _:201;@body result:OrderRecord;}|Invalid|Conflict|Unauthorized|Forbidden;
 model ChildProjection { code:string; lineNumber:int32; }
 model RootProjection { code:string; customer:string; @maxItems(50) lines:ChildProjection[]; }
 model RootResponse { order:RootProjection; }
 @route("/api/parents/{code}") @get @behavior("get","OrderRecord") @readResponse("order","code,customer") @readCollection("lines","OrderLine","orderCode","code,lineNumber","lineNumber","asc") @capability("parents.read")
 op getOrderRecord(@path code:string):RootResponse|Missing|Unauthorized|Forbidden|Invalid;
 @route("/api/parents") @get @behavior("listPage","OrderRecord") @capability("parents.read")
 op listOrderRecord(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderRecordPage|Invalid|Unauthorized|Forbidden;
 @maxCardinality(50,"orderCode") @entity model OrderLine { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("OrderRecord","restrict") @minLength(1) @maxLength(40) orderCode:string; @minValue(0) @maxValue(1440) lineNumber:int32; }
 model OrderLineInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) orderCode:string; @minValue(0) @maxValue(1440) lineNumber:int32; }
 model OrderLinePage {items:OrderLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/lines") @post @behavior("create","OrderLine") @capability("lines.write")
 op createOrderLine(@body input:OrderLineInput):{@statusCode _:201;@body result:OrderLine;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/lines/{code}") @get @behavior("get","OrderLine") @capability("lines.read")
 op getOrderLine(@path code:string):OrderLine|Missing|Unauthorized|Forbidden;
 @route("/api/lines") @get @behavior("listPage","OrderLine") @capability("lines.read")
 op listOrderLine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderLinePage|Invalid|Unauthorized|Forbidden;
 @route("/api/search") @get @behavior("queryPage","OrderLine") @queryOrder("lineNumber","asc") @capability("lines.read")
 op search(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("orderCode.customer","eq") match?:string):OrderLinePage|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","OrderRecord") @capability("public") op health():Health;
}

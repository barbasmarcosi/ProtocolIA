import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S22 synthetic control: district customers, their orders and order lines.
// Inspired by TPC-C clause 2.6 selections; not a translation of TPC-C.
@service(#{title:"S22 selected customer orders"})
namespace SelectedCustomerOrders {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity model District { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(40) name:string; }
 model DistrictInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(40) name:string; }
 model DistrictPage {items:District[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/districts") @post @behavior("create","District") @capability("districts.write")
 op createDistrict(@body input:DistrictInput):{@statusCode _:201;@body result:District;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/districts/{code}") @get @behavior("get","District") @capability("districts.read")
 op getDistrict(@path code:string):District|Missing|Unauthorized|Forbidden;
 @route("/api/districts") @get @behavior("listPage","District") @capability("districts.read")
 op listDistrict(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DistrictPage|Invalid|Unauthorized|Forbidden;

 @entity model Customer { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @reference("District","restrict") @minLength(1) @maxLength(20) districtCode:string; @minLength(1) @maxLength(16) last:string; @minLength(1) @maxLength(16) first:string; }
 model CustomerInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(20) districtCode:string; @minLength(1) @maxLength(16) last:string; @minLength(1) @maxLength(16) first:string; }
 model CustomerPage {items:Customer[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/customers") @post @behavior("create","Customer") @capability("customers.write")
 op createCustomer(@body input:CustomerInput):{@statusCode _:201;@body result:Customer;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/customers/{code}") @get @behavior("get","Customer") @capability("customers.read")
 op getCustomer(@path code:string):Customer|Missing|Unauthorized|Forbidden;
 @route("/api/customers") @get @behavior("listPage","Customer") @capability("customers.read")
 op listCustomer(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CustomerPage|Invalid|Unauthorized|Forbidden;

 model CustomerSelection { code:string; first:string; last:string; }
 model CustomerSelectionResponse { customer:CustomerSelection; }
 // Homonyms in a district: ascending first name, lower middle when even.
 @route("/api/customer-selection") @get @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","lowerMedian")
 @readResponse("customer","code,first,last") @capability("customers.read")
 op selectCustomer(@query @minLength(1) @maxLength(20) districtCode:string,@query @minLength(1) @maxLength(16) last:string):CustomerSelectionResponse|Missing|Invalid|Unauthorized|Forbidden;
 // The same selection as a read-only POST whose JSON body holds the criteria,
 // as source protocols such as TPC-C order-status define it (S22b).
 model CustomerCriteria { @minLength(1) @maxLength(20) districtCode:string; @minLength(1) @maxLength(16) last:string; }
 @route("/api/customer-lookup") @post @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","lowerMedian")
 @readResponse("customer","code,first,last") @capability("customers.read")
 op lookupCustomer(@body input:CustomerCriteria):CustomerSelectionResponse|Missing|Invalid|Unauthorized|Forbidden;
 // A criterion through the customer's district reference, with its own name.
 model DistrictNameCriteria { @minLength(1) @maxLength(40) districtName:string; @minLength(1) @maxLength(16) last:string; }
 @route("/api/customer-by-district-name") @post @behavior("selectOne","Customer") @selectOne("districtName=districtCode.name,last","first","asc","lowerMedian")
 @readResponse("customer","code,first,last") @capability("customers.read")
 op lookupByDistrictName(@body input:DistrictNameCriteria):CustomerSelectionResponse|Missing|Invalid|Unauthorized|Forbidden;
 // Exactly one customer by full name, otherwise 409 without disclosing any.
 @route("/api/customer-by-name") @get @behavior("selectOne","Customer") @selectOne("districtCode,last,first","code","asc","only")
 @readResponse("customer","code,first,last") @capability("customers.read")
 op customerByName(@query @minLength(1) @maxLength(20) districtCode:string,@query @minLength(1) @maxLength(16) last:string,@query @minLength(1) @maxLength(16) first:string):CustomerSelectionResponse|Missing|Invalid|Conflict|Unauthorized|Forbidden;

 @entity model OrderRecord { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @reference("Customer","restrict") @minLength(1) @maxLength(20) customerCode:string; @minValue(1) @maxValue(100000000) number:int32; }
 model OrderRecordInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(20) customerCode:string; @minValue(1) @maxValue(100000000) number:int32; }
 model OrderRecordPage {items:OrderRecord[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/orders") @post @behavior("create","OrderRecord") @capability("orders.write")
 op createOrderRecord(@body input:OrderRecordInput):{@statusCode _:201;@body result:OrderRecord;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/orders/{code}") @get @behavior("get","OrderRecord") @capability("orders.read")
 op getOrderRecord(@path code:string):OrderRecord|Missing|Unauthorized|Forbidden;
 @route("/api/orders") @get @behavior("listPage","OrderRecord") @capability("orders.read")
 op listOrderRecord(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderRecordPage|Invalid|Unauthorized|Forbidden;

 @maxCardinality(15,"orderCode") @entity model OrderLine { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @reference("OrderRecord","restrict") @minLength(1) @maxLength(20) orderCode:string; @minValue(1) @maxValue(15) lineNumber:int32; @minLength(1) @maxLength(20) item:string; }
 model OrderLineInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(20) orderCode:string; @minValue(1) @maxValue(15) lineNumber:int32; @minLength(1) @maxLength(20) item:string; }
 model OrderLinePage {items:OrderLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/lines") @post @behavior("create","OrderLine") @capability("lines.write")
 op createOrderLine(@body input:OrderLineInput):{@statusCode _:201;@body result:OrderLine;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/lines/{code}") @get @behavior("get","OrderLine") @capability("lines.read")
 op getOrderLine(@path code:string):OrderLine|Missing|Unauthorized|Forbidden;
 @route("/api/lines") @get @behavior("listPage","OrderLine") @capability("lines.read")
 op listOrderLine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderLinePage|Invalid|Unauthorized|Forbidden;

 model LineProjection { code:string; lineNumber:int32; item:string; }
 model LatestOrderProjection { code:string; number:int32; @maxItems(15) lines:LineProjection[]; }
 model LatestOrderResponse { order:LatestOrderProjection; }
 // The customer's latest order (highest number), not the globally latest one.
 @route("/api/latest-order") @get @behavior("selectOne","OrderRecord") @selectOne("customerCode","number","desc","first")
 @readResponse("order","code,number") @readCollection("lines","OrderLine","orderCode","code,lineNumber,item","lineNumber","asc") @capability("orders.read")
 op latestOrder(@query @minLength(1) @maxLength(20) customerCode:string):LatestOrderResponse|Missing|Invalid|Unauthorized|Forbidden;

 // S22b order status (TPC-C 2.6 shape, synthetic data): the lower-median
 // customer, that customer's latest order (or null) and its lines, in one snapshot.
 model StatusLine { lineNumber:int32; item:string; }
 model StatusOrder { code:string; number:int32; @maxItems(15) lines:StatusLine[]; lineCount:int32; }
 model StatusCustomer { code:string; first:string; last:string; order:StatusOrder|null; }
 model OrderStatusResponse { customer:StatusCustomer; }
 @route("/api/order-status") @post @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","lowerMedian")
 @readResponse("customer","code,first,last")
 @readNested("order","OrderRecord","customerCode","code,number","number","desc","first")
 @readCollection("order.lines","OrderLine","orderCode","lineNumber,item","lineNumber","asc")
 @readAggregate("order.lineCount","count","OrderLine","orderCode")
 @capability("customers.read")
 op orderStatus(@body input:CustomerCriteria):OrderStatusResponse|Missing|Invalid|Unauthorized|Forbidden;

 @route("/health") @get @behavior("health","District") @capability("public") op health():Health;
}

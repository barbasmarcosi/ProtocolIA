import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S27 candidate derived from tpcc-holdout (kept unchanged): the entity models,
// CustomerSelection, OrderResult and the Order-Status route are copied as they
// are; only ProtocolIA decorators are added, plus the 401/403/409 errors every
// protected selection declares. Create/get/list operations seed synthetic data.
// The other four transactions stay unbound here.
@service(#{title:"TPC-C 5.11 — Order-Status candidate"})
namespace TpccOrderStatus {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model Warehouse { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(10) name:string; @encode(string) @exactDecimal(4,4,"0.0000","0.2000") tax:decimal; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") ytd:decimal;}
 model WarehouseInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(10) name:string; @encode(string) @exactDecimal(4,4,"0.0000","0.2000") tax:decimal; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") ytd:decimal;}
 model WarehousePage {items:Warehouse[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/warehouses") @post @behavior("create","Warehouse") @capability("warehouses.write")
 op createWarehouse(@body input:WarehouseInput):{@statusCode _:201;@body result:Warehouse;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/warehouses/{code}") @get @behavior("get","Warehouse") @capability("warehouses.read")
 op getWarehouse(@path code:string):Warehouse|Missing|Unauthenticated|Forbidden;
 @route("/api/warehouses") @get @behavior("listPage","Warehouse") @capability("warehouses.read")
 op listWarehouse(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WarehousePage|Invalid|Unauthenticated|Forbidden;
 @entity @uniqueTogether("warehouse,districtNumber") model District { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) warehouse:string; @minValue(1) @maxValue(10) districtNumber:int32; @minValue(1) nextOrder:int32;}
 model DistrictInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) warehouse:string; @minValue(1) @maxValue(10) districtNumber:int32; @minValue(1) nextOrder:int32;}
 model DistrictPage {items:District[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/districts") @post @behavior("create","District") @capability("districts.write")
 op createDistrict(@body input:DistrictInput):{@statusCode _:201;@body result:District;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/districts/{code}") @get @behavior("get","District") @capability("districts.read")
 op getDistrict(@path code:string):District|Missing|Unauthenticated|Forbidden;
 @route("/api/districts") @get @behavior("listPage","District") @capability("districts.read")
 op listDistrict(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DistrictPage|Invalid|Unauthenticated|Forbidden;
 @entity @uniqueTogether("district,customerNumber") model Customer { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("District","restrict") @minLength(1) @maxLength(40) district:string; @minValue(1) @maxValue(3000) customerNumber:int32; @minLength(1) @maxLength(16) firstName:string; @minLength(1) @maxLength(16) lastName:string; @encode(string) @exactDecimal(12,2,"-9999999999.99","9999999999.99") balance:decimal;}
 model CustomerInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) district:string; @minValue(1) @maxValue(3000) customerNumber:int32; @minLength(1) @maxLength(16) firstName:string; @minLength(1) @maxLength(16) lastName:string; @encode(string) @exactDecimal(12,2,"-9999999999.99","9999999999.99") balance:decimal;}
 model CustomerPage {items:Customer[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/customers") @post @behavior("create","Customer") @capability("customers.write")
 op createCustomer(@body input:CustomerInput):{@statusCode _:201;@body result:Customer;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/customers/{code}") @get @behavior("get","Customer") @capability("customers.read")
 op getCustomer(@path code:string):Customer|Missing|Unauthenticated|Forbidden;
 @route("/api/customers") @get @behavior("listPage","Customer") @capability("customers.read")
 op listCustomer(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CustomerPage|Invalid|Unauthenticated|Forbidden;
 @entity model Item { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(24) name:string; @encode(string) @exactDecimal(5,2,"1.00","100.00") price:decimal;}
 model ItemInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(24) name:string; @encode(string) @exactDecimal(5,2,"1.00","100.00") price:decimal;}
 model ItemPage {items:Item[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/items") @post @behavior("create","Item") @capability("items.write")
 op createItem(@body input:ItemInput):{@statusCode _:201;@body result:Item;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/items/{code}") @get @behavior("get","Item") @capability("items.read")
 op getItem(@path code:string):Item|Missing|Unauthenticated|Forbidden;
 @route("/api/items") @get @behavior("listPage","Item") @capability("items.read")
 op listItem(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ItemPage|Invalid|Unauthenticated|Forbidden;
 @entity @uniqueTogether("district,orderNumber") model OrderRecord { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("District","restrict") @minLength(1) @maxLength(40) district:string; @reference("Customer","restrict") @minLength(1) @maxLength(40) customer:string; @minValue(1) orderNumber:int32; entryAt:utcDateTime; @minValue(1) @maxValue(10) carrier?:int32;}
 model OrderRecordInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) district:string; @minLength(1) @maxLength(40) customer:string; @minValue(1) orderNumber:int32; entryAt:utcDateTime; @minValue(1) @maxValue(10) carrier?:int32;}
 model OrderRecordPage {items:OrderRecord[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/orders") @post @behavior("create","OrderRecord") @capability("orders.write")
 op createOrderRecord(@body input:OrderRecordInput):{@statusCode _:201;@body result:OrderRecord;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/orders/{code}") @get @behavior("get","OrderRecord") @capability("orders.read")
 op getOrderRecord(@path code:string):OrderRecord|Missing|Unauthenticated|Forbidden;
 @route("/api/orders") @get @behavior("listPage","OrderRecord") @capability("orders.read")
 op listOrderRecord(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderRecordPage|Invalid|Unauthenticated|Forbidden;
 @entity @uniqueTogether("orderCode,lineNumber") model OrderLine { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("OrderRecord","restrict") @minLength(1) @maxLength(40) orderCode:string; @reference("Item","restrict") @minLength(1) @maxLength(40) item:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) supplyingWarehouse:string; @minValue(1) @maxValue(15) lineNumber:int32; @minValue(1) @maxValue(10) quantity:int32; @encode(string) @exactDecimal(6,2,"0.00","9999.99") amount:decimal; deliveryAt?:utcDateTime;}
 model OrderLineInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) orderCode:string; @minLength(1) @maxLength(40) item:string; @minLength(1) @maxLength(40) supplyingWarehouse:string; @minValue(1) @maxValue(15) lineNumber:int32; @minValue(1) @maxValue(10) quantity:int32; @encode(string) @exactDecimal(6,2,"0.00","9999.99") amount:decimal; deliveryAt?:utcDateTime;}
 model OrderLinePage {items:OrderLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/order-lines") @post @behavior("create","OrderLine") @capability("order-lines.write")
 op createOrderLine(@body input:OrderLineInput):{@statusCode _:201;@body result:OrderLine;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/order-lines/{code}") @get @behavior("get","OrderLine") @capability("order-lines.read")
 op getOrderLine(@path code:string):OrderLine|Missing|Unauthenticated|Forbidden;
 @route("/api/order-lines") @get @behavior("listPage","OrderLine") @capability("order-lines.read")
 op listOrderLine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderLinePage|Invalid|Unauthenticated|Forbidden;
 model CustomerSelection {warehouse:string;district:int32;customerNumber?:int32;lastName?:string;}
 model OrderResult {order:OrderRecord;lines:OrderLine[];@encode(string) total:decimal;}
 // Clause 2.6: the customer by number (exactly one) or by last name (ascending
 // first name, position ceil(n/2)); then that customer's most recent order, its
 // lines and their total, read in one snapshot.
 @route("/api/order-status") @post @behavior("selectOne","Customer")
 @selectOne("warehouse=district.warehouse,district=district.districtNumber,customerNumber","customerNumber","asc","only")
 @selectOne("warehouse=district.warehouse,district=district.districtNumber,lastName","firstName","asc","lowerMedian")
 @readResponse("customer","code")
 @readNested("order","OrderRecord","customer","code,district,customer,orderNumber,entryAt,carrier","orderNumber","desc","first")
 @readCollection("order.lines","OrderLine","orderCode","code,orderCode,item,supplyingWarehouse,lineNumber,quantity,amount,deliveryAt","lineNumber","asc","all")
 @readAggregate("order.total","sum","OrderLine","orderCode","amount")
 @readRoot("order")
 @capability("customers.read")
 op orderStatus(@body input:CustomerSelection):OrderResult|Invalid|Missing|Conflict|Unauthenticated|Forbidden;
 @route("/health") @get @behavior("health","Warehouse") @capability("public") op health():Health;
}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Composed bounded logical candidate; original holdout and Payment diagnostic stay frozen.
// New-Order core only: source brand/distribution and terminal semantics remain open.
@service(#{title:"TPC-C 5.11 — ordered New-Order composition candidate"})
namespace TpccOrderComposed {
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
 @entity @uniqueTogether("warehouse,districtNumber") model District { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) warehouse:string; @minValue(1) @maxValue(10) districtNumber:int32; @minValue(1) @maxValue(2147483647) nextOrder:int32; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") ytd:decimal; @encode(string) @exactDecimal(4,4,"0.0000","0.2000") tax:decimal;}
 model DistrictInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) warehouse:string; @minValue(1) @maxValue(10) districtNumber:int32; @minValue(1) @maxValue(2147483647) nextOrder:int32; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") ytd:decimal; @encode(string) @exactDecimal(4,4,"0.0000","0.2000") tax:decimal;}
 model DistrictPage {items:District[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/districts") @post @behavior("create","District") @capability("districts.write")
 op createDistrict(@body input:DistrictInput):{@statusCode _:201;@body result:District;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/districts/{code}") @get @behavior("get","District") @capability("districts.read")
 op getDistrict(@path code:string):District|Missing|Unauthenticated|Forbidden;
 @route("/api/districts") @get @behavior("listPage","District") @capability("districts.read")
 op listDistrict(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DistrictPage|Invalid|Unauthenticated|Forbidden;
 @entity @uniqueTogether("district,customerNumber") model Customer { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("District","restrict") @minLength(1) @maxLength(40) district:string; @minValue(1) @maxValue(3000) customerNumber:int32; @minLength(1) @maxLength(16) firstName:string; @minLength(1) @maxLength(16) lastName:string; @encode(string) @exactDecimal(12,2,"-9999999999.99","9999999999.99") balance:decimal; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") paid:decimal; @minValue(0) @maxValue(2147483647) paymentCount:int32; @minLength(2) @maxLength(2) @pattern("^(GC|BC)$") credit:string; @minLength(1) @maxLength(500) data:string; @encode(string) @exactDecimal(4,4,"0.0000","0.5000") discount:decimal;}
 model CustomerInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) district:string; @minValue(1) @maxValue(3000) customerNumber:int32; @minLength(1) @maxLength(16) firstName:string; @minLength(1) @maxLength(16) lastName:string; @encode(string) @exactDecimal(12,2,"-9999999999.99","9999999999.99") balance:decimal; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") paid:decimal; @minValue(0) @maxValue(2147483647) paymentCount:int32; @minLength(2) @maxLength(2) @pattern("^(GC|BC)$") credit:string; @minLength(1) @maxLength(500) data:string; @encode(string) @exactDecimal(4,4,"0.0000","0.5000") discount:decimal;}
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
 @entity @uniqueTogether("district,orderNumber") model OrderRecord { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("District","restrict") @minLength(1) @maxLength(40) district:string; @reference("Customer","restrict") @minLength(1) @maxLength(40) customer:string; @minValue(1) @maxValue(2147483646) orderNumber:int32; entryAt:utcDateTime; @minValue(1) @maxValue(10) carrier?:int32; @minValue(5) @maxValue(15) lineCount:int32; @minValue(0) @maxValue(1) allLocal:int32;}
 model OrderRecordPage {items:OrderRecord[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/orders/{code}") @get @behavior("get","OrderRecord") @capability("orders.read")
 op getOrderRecord(@path code:string):OrderRecord|Missing|Unauthenticated|Forbidden;
 @route("/api/orders") @get @behavior("listPage","OrderRecord") @capability("orders.read")
 op listOrderRecord(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderRecordPage|Invalid|Unauthenticated|Forbidden;
 @entity @uniqueTogether("orderCode,lineNumber") model OrderLine { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("OrderRecord","restrict") @minLength(1) @maxLength(40) orderCode:string; @reference("Item","restrict") @minLength(1) @maxLength(40) item:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) supplyingWarehouse:string; @minValue(1) @maxValue(15) lineNumber:int32; @minValue(1) @maxValue(10) quantity:int32; @encode(string) @exactDecimal(6,2,"0.00","1000.00") amount:decimal; deliveryAt?:utcDateTime;}
 model OrderLinePage {items:OrderLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/order-lines/{code}") @get @behavior("get","OrderLine") @capability("order-lines.read")
 op getOrderLine(@path code:string):OrderLine|Missing|Unauthenticated|Forbidden;
 @route("/api/order-lines") @get @behavior("listPage","OrderLine") @capability("order-lines.read")
 op listOrderLine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):OrderLinePage|Invalid|Unauthenticated|Forbidden;
 model CustomerSelection {warehouse:string;district:int32;customerNumber?:int32;lastName?:string;}
 model StatusOrder { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) district:string; @minLength(1) @maxLength(40) customer:string; @minValue(1) @maxValue(2147483646) orderNumber:int32; entryAt:utcDateTime; @minValue(1) @maxValue(10) carrier?:int32;}
 model OrderResult {order:StatusOrder;lines:OrderLine[];@encode(string) total:decimal;}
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
 @entity @uniqueTogether("warehouse,item") model Stock { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) warehouse:string; @reference("Item","restrict") @minLength(1) @maxLength(40) item:string; @minValue(0) @maxValue(100) quantity:int32; @minValue(0) @maxValue(2147483647) yearUnits:int32; @minValue(0) @maxValue(2147483647) orderCount:int32; @minValue(0) @maxValue(2147483647) remoteCount:int32;}
 model StockInput { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) warehouse:string; @minLength(1) @maxLength(40) item:string; @minValue(0) @maxValue(100) quantity:int32; @minValue(0) @maxValue(2147483647) yearUnits:int32; @minValue(0) @maxValue(2147483647) orderCount:int32; @minValue(0) @maxValue(2147483647) remoteCount:int32;}
 model StockPage {items:Stock[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/stocks") @post @behavior("create","Stock") @capability("stocks.write")
 op createStock(@body input:StockInput):{@statusCode _:201;@body result:Stock;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/stocks/{code}") @get @behavior("get","Stock") @capability("stocks.read")
 op getStock(@path code:string):Stock|Missing|Unauthenticated|Forbidden;
 @route("/api/stocks") @get @behavior("listPage","Stock") @capability("stocks.read")
 op listStock(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):StockPage|Invalid|Unauthenticated|Forbidden;
 model StockLevelInput {warehouse:string;district:int32;@minValue(10) @maxValue(20) threshold:int32;}
 model StockLevelResult {lowStock:int32;}
 @route("/api/stock-level") @post @behavior("windowedDistinctAggregate","District") @capability("districts.read")
 @windowedDistinctAggregate("{\"rootScope\":\"warehouse\",\"criteria\":[{\"field\":\"warehouse\",\"parameter\":\"warehouse\"},{\"field\":\"districtNumber\",\"parameter\":\"district\"}],\"anchor\":\"nextOrder\",\"sequence\":{\"entity\":\"OrderRecord\",\"rootRef\":\"district\",\"number\":\"orderNumber\"},\"detail\":{\"entity\":\"OrderLine\",\"sequenceRef\":\"orderCode\",\"key\":\"item\"},\"lookup\":{\"entity\":\"Stock\",\"scope\":\"warehouse\",\"key\":\"item\",\"measure\":\"quantity\"},\"threshold\":{\"parameter\":\"threshold\",\"min\":10,\"max\":20},\"window\":20,\"result\":\"lowStock\"}")
 op stockLevel(@body input:StockLevelInput):StockLevelResult|Invalid|Missing|Conflict|Unauthenticated|Forbidden;
 @entity model History { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Customer","restrict") @minLength(1) @maxLength(40) customer:string; @reference("District","restrict") @minLength(1) @maxLength(40) payingDistrict:string; at:utcDateTime; @encode(string) @exactDecimal(6,2,"1.00","5000.00") amount:decimal;}
 model HistoryPage {items:History[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/history/{code}") @get @behavior("get","History") @capability("history.read")
 op getHistory(@path code:string):History|Missing|Unauthenticated|Forbidden;
 @route("/api/history") @get @behavior("listPage","History") @capability("history.read")
 op listHistory(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):HistoryPage|Invalid|Unauthenticated|Forbidden;
 model PaymentCustomer { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(40) district:string; @minValue(1) @maxValue(3000) customerNumber:int32; @minLength(1) @maxLength(16) firstName:string; @minLength(1) @maxLength(16) lastName:string; @encode(string) balance:decimal;}
 model PaymentInput {payingWarehouse:string;payingDistrict:int32;customer:CustomerSelection;@encode(string) amount:decimal;}
 model PaymentResult {customer:PaymentCustomer;history:History;}
 @route("/api/payment") @post @behavior("rankedTransaction","Customer") @capability("payment.command")
 @rankedTransaction("{\"selection\":{\"roles\":[{\"alias\":\"payingDistrict\",\"entity\":\"District\",\"alternatives\":[{\"source\":\"body\",\"criteria\":[{\"parameter\":\"warehouse\",\"field\":\"warehouse\"},{\"parameter\":\"district\",\"field\":\"districtNumber\"}],\"order\":{\"field\":\"districtNumber\",\"direction\":\"asc\"},\"position\":\"only\"}]},{\"alias\":\"payingWarehouse\",\"entity\":\"Warehouse\",\"from\":{\"role\":\"payingDistrict\",\"field\":\"warehouse\"}},{\"alias\":\"customer\",\"entity\":\"Customer\",\"alternatives\":[{\"source\":\"body\",\"criteria\":[{\"parameter\":\"warehouse\",\"field\":\"district.warehouse\"},{\"parameter\":\"district\",\"field\":\"district.districtNumber\"},{\"parameter\":\"customerNumber\",\"field\":\"customerNumber\"}],\"order\":{\"field\":\"customerNumber\",\"direction\":\"asc\"},\"position\":\"only\"},{\"source\":\"body\",\"criteria\":[{\"parameter\":\"warehouse\",\"field\":\"district.warehouse\"},{\"parameter\":\"district\",\"field\":\"district.districtNumber\"},{\"parameter\":\"lastName\",\"field\":\"lastName\"}],\"order\":{\"field\":\"firstName\",\"direction\":\"asc\"},\"position\":\"lowerMedian\"}]},{\"alias\":\"customerDistrict\",\"entity\":\"District\",\"from\":{\"role\":\"customer\",\"field\":\"district\"}},{\"alias\":\"customerWarehouse\",\"entity\":\"Warehouse\",\"from\":{\"role\":\"customerDistrict\",\"field\":\"warehouse\"}}],\"parameters\":[{\"name\":\"amount\",\"precision\":6,\"scale\":2,\"min\":\"1.00\",\"max\":\"5000.00\"}],\"effects\":[{\"role\":\"payingWarehouse\",\"field\":\"ytd\",\"direction\":\"add\",\"amount\":{\"parameter\":\"amount\"}},{\"role\":\"payingDistrict\",\"field\":\"ytd\",\"direction\":\"add\",\"amount\":{\"parameter\":\"amount\"}},{\"role\":\"customer\",\"field\":\"balance\",\"direction\":\"sub\",\"amount\":{\"parameter\":\"amount\"}},{\"role\":\"customer\",\"field\":\"paid\",\"direction\":\"add\",\"amount\":{\"parameter\":\"amount\"}},{\"role\":\"customer\",\"field\":\"paymentCount\",\"direction\":\"add\",\"amount\":{\"one\":true}}],\"textEffects\":[{\"role\":\"customer\",\"field\":\"data\",\"maxLength\":500,\"when\":{\"field\":\"credit\",\"equals\":\"BC\"},\"parts\":[{\"role\":\"customer\",\"field\":\"customerNumber\"},{\"role\":\"customerDistrict\",\"field\":\"districtNumber\"},{\"role\":\"customerWarehouse\",\"field\":\"code\"},{\"role\":\"payingDistrict\",\"field\":\"districtNumber\"},{\"role\":\"payingWarehouse\",\"field\":\"code\"},{\"parameter\":\"amount\"}]}]},\"create\":{\"entity\":\"History\",\"fields\":[{\"field\":\"code\",\"value\":{\"kind\":\"uuid\"}},{\"field\":\"customer\",\"value\":{\"kind\":\"role\",\"role\":\"customer\"}},{\"field\":\"payingDistrict\",\"value\":{\"kind\":\"role\",\"role\":\"payingDistrict\"}},{\"field\":\"at\",\"value\":{\"kind\":\"transactionTime\"}},{\"field\":\"amount\",\"value\":{\"kind\":\"parameter\",\"parameter\":\"amount\"}}],\"serverOwned\":true},\"result\":{\"role\":\"customer\",\"roleKey\":\"customer\",\"createdKey\":\"history\",\"fields\":[\"code\",\"district\",\"customerNumber\",\"firstName\",\"lastName\",\"balance\"]},\"wire\":{\"roles\":{\"payingDistrict\":{\"warehouse\":[\"payingWarehouse\"],\"district\":[\"payingDistrict\"]},\"customer\":{\"warehouse\":[\"customer\",\"warehouse\"],\"district\":[\"customer\",\"district\"],\"customerNumber\":[\"customer\",\"customerNumber\"],\"lastName\":[\"customer\",\"lastName\"]}},\"amounts\":{\"amount\":[\"amount\"]}}}")
 op payment(@body input:PaymentInput):PaymentResult|Invalid|Conflict|Unauthenticated|Forbidden|Missing;
 @route("/health") @get @behavior("health","Warehouse") @capability("public") op health():Health;

 @entity model NewOrder { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("OrderRecord","restrict") @unique @minLength(1) @maxLength(40) orderCode:string; }
 model NewOrderPage {items:NewOrder[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/new-orders/{code}") @get @behavior("get","NewOrder") @capability("new-orders.read")
 op getNewOrder(@path code:string):NewOrder|Missing|Unauthenticated|Forbidden;
 @route("/api/new-orders") @get @behavior("listPage","NewOrder") @capability("new-orders.read")
 op listNewOrder(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):NewOrderPage|Invalid|Unauthenticated|Forbidden;
 model OrderItemInput { @minLength(1) @maxLength(40) item:string; @minLength(1) @maxLength(40) supplyingWarehouse:string; @minValue(1) @maxValue(10) quantity:int32; }
 model NewOrderInput { @minLength(1) @maxLength(40) warehouse:string; @minValue(1) @maxValue(10) district:int32; @minValue(1) @maxValue(3000) customer:int32; @minItems(5) @maxItems(15) lines:OrderItemInput[]; }
 model NewOrderResult {order:OrderRecord;lines:OrderLine[];@encode(string) total:decimal;}
 @route("/api/new-order") @post @behavior("rankedCollectionTransaction","OrderRecord") @capability("new-order.command")
 @rankedCollectionTransaction("{\"transaction\":{\"sequence\":{\"entity\":\"District\",\"criteria\":[{\"field\":\"warehouse\",\"parameter\":\"warehouse\"},{\"field\":\"districtNumber\",\"parameter\":\"district\"}],\"field\":\"nextOrder\"},\"roots\":[{\"alias\":\"home\",\"entity\":\"Warehouse\",\"from\":{\"role\":\"sequence\",\"field\":\"warehouse\"}},{\"alias\":\"customer\",\"entity\":\"Customer\",\"criteria\":[{\"field\":\"district\",\"source\":{\"kind\":\"identity\",\"role\":\"sequence\"}},{\"field\":\"customerNumber\",\"source\":{\"kind\":\"input\",\"name\":\"customer\"}}]}],\"collection\":{\"rowsField\":\"lines\",\"minRows\":5,\"maxRows\":15,\"parameters\":[{\"name\":\"quantity\",\"type\":\"int32\",\"min\":1,\"max\":10}],\"selections\":[{\"alias\":\"item\",\"entity\":\"Item\",\"criteria\":[{\"field\":\"code\",\"parameter\":\"item\"}]},{\"alias\":\"supply\",\"entity\":\"Warehouse\",\"criteria\":[{\"field\":\"code\",\"parameter\":\"supplyingWarehouse\"}]},{\"alias\":\"stock\",\"entity\":\"Stock\",\"criteria\":[{\"field\":\"warehouse\",\"parameter\":\"supplyingWarehouse\"},{\"field\":\"item\",\"parameter\":\"item\"}]}],\"adjustments\":[{\"role\":\"stock\",\"field\":\"quantity\",\"amount\":\"quantity\",\"whenBelow\":{\"minimum\":10,\"add\":91}},{\"role\":\"stock\",\"field\":\"yearUnits\",\"amount\":\"quantity\",\"direction\":\"add\"},{\"role\":\"stock\",\"field\":\"orderCount\",\"amount\":{\"one\":true},\"direction\":\"add\"},{\"role\":\"stock\",\"field\":\"remoteCount\",\"amount\":{\"one\":true},\"direction\":\"add\",\"whenDifferent\":{\"rowParameter\":\"supplyingWarehouse\",\"rootParameter\":\"warehouse\"}}]}},\"create\":[{\"alias\":\"order\",\"entity\":\"OrderRecord\",\"phase\":\"header\",\"fields\":[{\"field\":\"code\",\"value\":{\"kind\":\"uuid\"}},{\"field\":\"district\",\"value\":{\"kind\":\"root\"}},{\"field\":\"customer\",\"value\":{\"kind\":\"rootRole\",\"alias\":\"customer\"}},{\"field\":\"orderNumber\",\"value\":{\"kind\":\"sequence\"}},{\"field\":\"entryAt\",\"value\":{\"kind\":\"transactionTime\"}},{\"field\":\"lineCount\",\"value\":{\"kind\":\"rowCount\"}},{\"field\":\"allLocal\",\"value\":{\"kind\":\"allEqual\",\"rowParameter\":\"supplyingWarehouse\",\"rootParameter\":\"warehouse\"}}]},{\"alias\":\"pending\",\"entity\":\"NewOrder\",\"phase\":\"header\",\"fields\":[{\"field\":\"code\",\"value\":{\"kind\":\"uuid\"}},{\"field\":\"orderCode\",\"value\":{\"kind\":\"created\",\"alias\":\"order\"}}]},{\"alias\":\"line\",\"entity\":\"OrderLine\",\"phase\":\"detail\",\"fields\":[{\"field\":\"code\",\"value\":{\"kind\":\"uuid\"}},{\"field\":\"orderCode\",\"value\":{\"kind\":\"created\",\"alias\":\"order\"}},{\"field\":\"item\",\"value\":{\"kind\":\"rowRole\",\"alias\":\"item\"}},{\"field\":\"supplyingWarehouse\",\"value\":{\"kind\":\"rowRole\",\"alias\":\"supply\"}},{\"field\":\"lineNumber\",\"value\":{\"kind\":\"ordinal\"}},{\"field\":\"quantity\",\"value\":{\"kind\":\"rowParameter\",\"name\":\"quantity\"}},{\"field\":\"amount\",\"value\":{\"kind\":\"rowProduct\",\"role\":\"item\",\"field\":\"price\",\"parameter\":\"quantity\"}}]}],\"result\":{\"header\":{\"alias\":\"order\",\"key\":\"order\",\"fields\":[\"code\",\"district\",\"customer\",\"orderNumber\",\"entryAt\",\"carrier\",\"lineCount\",\"allLocal\"]},\"detail\":{\"alias\":\"line\",\"key\":\"lines\",\"parent\":\"orderCode\",\"order\":\"lineNumber\",\"fields\":[\"code\",\"orderCode\",\"item\",\"supplyingWarehouse\",\"lineNumber\",\"quantity\",\"amount\",\"deliveryAt\"]},\"total\":{\"key\":\"total\",\"field\":\"amount\",\"precision\":8,\"scale\":2,\"min\":\"0.00\",\"max\":\"21000.00\",\"adjustment\":{\"discount\":{\"role\":\"customer\",\"field\":\"discount\"},\"taxes\":[{\"role\":\"sequence\",\"field\":\"tax\"},{\"role\":\"home\",\"field\":\"tax\"}]}}}}")
 op newOrder(@body input:NewOrderInput):NewOrderResult|Invalid|Conflict|Unauthenticated|Forbidden;
}

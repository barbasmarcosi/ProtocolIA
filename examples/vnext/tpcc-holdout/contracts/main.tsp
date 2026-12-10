import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Initial logical model and five transaction signatures. No fabricated binding.
@service(#{title:"TPC-C 5.11 — logical transaction contract attempt"})
namespace TpccHoldout {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model Warehouse { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(10) name:string; @encode(string) @exactDecimal(4,4,"0.0000","0.2000") tax:decimal; @encode(string) @exactDecimal(12,2,"0.00","9999999999.99") ytd:decimal;}
 @entity @uniqueTogether("warehouse,districtNumber") model District { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) warehouse:string; @minValue(1) @maxValue(10) districtNumber:int32; @minValue(1) nextOrder:int32;}
 @entity @uniqueTogether("district,customerNumber") model Customer { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("District","restrict") @minLength(1) @maxLength(40) district:string; @minValue(1) @maxValue(3000) customerNumber:int32; @minLength(1) @maxLength(16) firstName:string; @minLength(1) @maxLength(16) lastName:string; @encode(string) @exactDecimal(12,2,"-9999999999.99","9999999999.99") balance:decimal;}
 @entity model Item { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(24) name:string; @encode(string) @exactDecimal(5,2,"1.00","100.00") price:decimal;}
 @entity @uniqueTogether("warehouse,item") model Stock { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) warehouse:string; @reference("Item","restrict") @minLength(1) @maxLength(40) item:string; @minValue(0) @maxValue(1000000) quantity:int32;}
 @entity @uniqueTogether("district,orderNumber") model OrderRecord { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("District","restrict") @minLength(1) @maxLength(40) district:string; @reference("Customer","restrict") @minLength(1) @maxLength(40) customer:string; @minValue(1) orderNumber:int32; entryAt:utcDateTime; @minValue(1) @maxValue(10) carrier?:int32;}
 @entity model NewOrder { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("OrderRecord","restrict") @unique @minLength(1) @maxLength(40) orderCode:string;}
 @entity @uniqueTogether("orderCode,lineNumber") model OrderLine { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("OrderRecord","restrict") @minLength(1) @maxLength(40) orderCode:string; @reference("Item","restrict") @minLength(1) @maxLength(40) item:string; @reference("Warehouse","restrict") @minLength(1) @maxLength(40) supplyingWarehouse:string; @minValue(1) @maxValue(15) lineNumber:int32; @minValue(1) @maxValue(10) quantity:int32; @encode(string) @exactDecimal(6,2,"0.00","9999.99") amount:decimal; deliveryAt?:utcDateTime;}
 @entity model History { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @reference("Customer","restrict") @minLength(1) @maxLength(40) customer:string; @reference("District","restrict") @minLength(1) @maxLength(40) payingDistrict:string; at:utcDateTime; @encode(string) @exactDecimal(6,2,"1.00","5000.00") amount:decimal;}
 model OrderItemInput {item:string; supplyingWarehouse:string; @minValue(1) @maxValue(10) quantity:int32;}
 model NewOrderInput {warehouse:string;district:int32;customer:int32;@minItems(5) @maxItems(15) lines:OrderItemInput[];}
 model CustomerSelection {warehouse:string;district:int32;customerNumber?:int32;lastName?:string;}
 model PaymentInput {payingWarehouse:string;payingDistrict:int32;customer:CustomerSelection;@encode(string) amount:decimal;}
 model DeliveryInput {warehouse:string;@minValue(1) @maxValue(10) carrier:int32;}
 model StockLevelInput {warehouse:string;district:int32;@minValue(10) @maxValue(20) threshold:int32;}
 model OrderResult {order:OrderRecord;lines:OrderLine[];@encode(string) total:decimal;}
 model PaymentResult {customer:Customer;history:History;}
 model DeliveryQueued {@statusCode _:202;@body result:{job:string;};}
 model StockLevelResult {lowStock:int32;}
 @route("/api/new-order") @post op newOrder(@body input:NewOrderInput):OrderResult|Invalid|Conflict;
 @route("/api/payment") @post op payment(@body input:PaymentInput):PaymentResult|Invalid|Conflict;
 @route("/api/order-status") @post op orderStatus(@body input:CustomerSelection):OrderResult|Invalid|Missing;
 @route("/api/delivery") @post op delivery(@body input:DeliveryInput):DeliveryQueued|Invalid;
 @route("/api/stock-level") @post op stockLevel(@body input:StockLevelInput):StockLevelResult|Invalid;
}

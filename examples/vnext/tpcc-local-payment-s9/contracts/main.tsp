import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Selected TPC-C 2.5 local payment delta witness, NOT the full TPC-C system.
// Scope registry and normalized IDs are diagnostic bindings; fixtures are
// inserted through test setup only. Money is represented in integer cents.
@service(#{title:"TPC-C S9 local payment witness"})
namespace TpccLocalPayment {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model WarehouseScope {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @minLength(1) @maxLength(40) name:string;}
 @entity model WarehouseLedger {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @reference("WarehouseScope","restrict") @minLength(1) @maxLength(40) warehouse_scope_id:string; @encode(string) @exactDecimal(13,0,"0","9999999999999") ytd_cents:decimal;}
 @entity model DistrictLedger {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @reference("WarehouseScope","restrict") @minLength(1) @maxLength(40) warehouse_scope_id:string; @encode(string) @exactDecimal(13,0,"0","9999999999999") ytd_cents:decimal;}
 @entity model PaymentCustomer {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @reference("WarehouseScope","restrict") @minLength(1) @maxLength(40) warehouse_scope_id:string; @reference("WarehouseLedger","restrict") @minLength(1) @maxLength(40) warehouse_id:string; @reference("DistrictLedger","restrict") @minLength(1) @maxLength(40) district_id:string; @encode(string) @exactDecimal(13,0,"-9999999999999","9999999999999") balance_cents:decimal; @encode(string) @exactDecimal(13,0,"0","9999999999999") paid_cents:decimal; @minValue(0) @maxValue(2147483647) payment_count:int32;}
  model WarehouseScopePage {items:WarehouseScope[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/warehouse-scopes/{id}") @get @behavior("get","WarehouseScope") @capability("scopes.read")
 op getWarehouseScope(@path id:string):WarehouseScope|Missing|Unauthenticated|Forbidden;
 @route("/api/warehouse-scopes") @get @behavior("listPage","WarehouseScope") @capability("scopes.read")
 op listWarehouseScope(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WarehouseScopePage|Invalid|Unauthenticated|Forbidden;
  model WarehouseLedgerPage {items:WarehouseLedger[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/warehouse-ledgers/{id}") @get @behavior("get","WarehouseLedger") @capability("warehouses.read")
 op getWarehouseLedger(@path id:string):WarehouseLedger|Missing|Unauthenticated|Forbidden;
 @route("/api/warehouse-ledgers") @get @behavior("listPage","WarehouseLedger") @capability("warehouses.read")
 op listWarehouseLedger(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WarehouseLedgerPage|Invalid|Unauthenticated|Forbidden;
  model DistrictLedgerPage {items:DistrictLedger[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/district-ledgers/{id}") @get @behavior("get","DistrictLedger") @capability("districts.read")
 op getDistrictLedger(@path id:string):DistrictLedger|Missing|Unauthenticated|Forbidden;
 @route("/api/district-ledgers") @get @behavior("listPage","DistrictLedger") @capability("districts.read")
 op listDistrictLedger(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DistrictLedgerPage|Invalid|Unauthenticated|Forbidden;
  model PaymentCustomerPage {items:PaymentCustomer[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/payment-customers/{id}") @get @behavior("get","PaymentCustomer") @capability("customers.read")
 op getPaymentCustomer(@path id:string):PaymentCustomer|Missing|Unauthenticated|Forbidden;
 @route("/api/payment-customers") @get @behavior("listPage","PaymentCustomer") @capability("customers.read")
 op listPaymentCustomer(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PaymentCustomerPage|Invalid|Unauthenticated|Forbidden;
 model PaymentInput {@pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) customer_id:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) district_id:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) warehouse_id:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) amount_cents:string;}
 model CustomerEffects {@minLength(1) @maxLength(40) balance_cents:string; @minLength(1) @maxLength(40) paid_cents:string; @minLength(1) @maxLength(40) payment_count:string;}
 model LedgerEffects {@minLength(1) @maxLength(40) ytd_cents:string;}
 model PaymentEffects {customer:CustomerEffects;district:LedgerEffects;warehouse:LedgerEffects;}
 model HistoryRow {@pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) amount_cents:string;}
 model Collections {@minItems(1) @maxItems(1) payment_history:HistoryRow[];}
 model PaymentResult {@pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string; effects:PaymentEffects;collections:Collections;}
 @route("/api/local-payment") @post @behavior("atomicCommand","PaymentCustomer") @capability("payments.command")
 @atomicCommand("{\"version\":\"atomic-command/v2\",\"name\":\"local_payment\",\"scopeEntity\":\"WarehouseScope\",\"parameters\":[{\"name\":\"customer_id\",\"type\":\"id\"},{\"name\":\"district_id\",\"type\":\"id\"},{\"name\":\"warehouse_id\",\"type\":\"id\"},{\"name\":\"amount_cents\",\"type\":\"int\",\"min\":\"100\",\"max\":\"500000\"}],\"resources\":[{\"alias\":\"customer\",\"entity\":\"PaymentCustomer\",\"scope\":\"warehouse_scope_id\",\"parameter\":\"customer_id\",\"fields\":[\"district_id\",\"warehouse_id\",\"balance_cents\",\"paid_cents\",\"payment_count\"]},{\"alias\":\"district\",\"entity\":\"DistrictLedger\",\"scope\":\"warehouse_scope_id\",\"parameter\":\"district_id\",\"fields\":[\"ytd_cents\"]},{\"alias\":\"warehouse\",\"entity\":\"WarehouseLedger\",\"scope\":\"warehouse_scope_id\",\"parameter\":\"warehouse_id\",\"fields\":[\"ytd_cents\"]}],\"links\":[{\"from\":\"customer\",\"field\":\"district_id\",\"to\":\"district\"},{\"from\":\"customer\",\"field\":\"warehouse_id\",\"to\":\"warehouse\"}],\"guards\":[{\"op\":\"gte\",\"a\":{\"op\":\"param\",\"name\":\"amount_cents\"},\"b\":{\"op\":\"integer\",\"value\":\"100\"}}],\"effects\":[{\"row\":\"customer\",\"field\":\"balance_cents\",\"value\":{\"op\":\"sub\",\"a\":{\"op\":\"field\",\"row\":\"customer\",\"field\":\"balance_cents\"},\"b\":{\"op\":\"param\",\"name\":\"amount_cents\"}}},{\"row\":\"customer\",\"field\":\"paid_cents\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"customer\",\"field\":\"paid_cents\"},\"b\":{\"op\":\"param\",\"name\":\"amount_cents\"}}},{\"row\":\"customer\",\"field\":\"payment_count\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"customer\",\"field\":\"payment_count\"},\"b\":{\"op\":\"integer\",\"value\":\"1\"}}},{\"row\":\"district\",\"field\":\"ytd_cents\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"district\",\"field\":\"ytd_cents\"},\"b\":{\"op\":\"param\",\"name\":\"amount_cents\"}}},{\"row\":\"warehouse\",\"field\":\"ytd_cents\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"warehouse\",\"field\":\"ytd_cents\"},\"b\":{\"op\":\"param\",\"name\":\"amount_cents\"}}}],\"appends\":[{\"collection\":\"payment_history\",\"projection\":{\"version\":\"exact-table/v1\",\"parameters\":[{\"name\":\"count\",\"min\":\"1\",\"max\":\"1\"},{\"name\":\"amount\",\"min\":\"100\",\"max\":\"500000\"}],\"count\":\"count\",\"guards\":[],\"columns\":[{\"name\":\"amount_cents\",\"min\":\"100\",\"max\":\"500000\",\"expression\":{\"op\":\"param\",\"name\":\"amount\"}}]},\"bindings\":{\"count\":{\"op\":\"integer\",\"value\":\"1\"},\"amount\":{\"op\":\"param\",\"name\":\"amount_cents\"}},\"invariants\":[{\"column\":\"amount_cents\",\"equals\":{\"op\":\"param\",\"name\":\"amount_cents\"}}]}]}")
 op localPayment(@body input:PaymentInput):PaymentResult|Invalid|Unauthenticated|Forbidden|Missing|Conflict;
 @route("/health") @get @behavior("health","WarehouseScope") @capability("public") op health():Health;
}

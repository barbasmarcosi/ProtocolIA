import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Selected TPC-C 2.4 stock line update (local supply only). Not New-Order.
@service(#{title:"TPC-C S10 conditional stock line"})
namespace TpccConditionalStock {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model WarehouseScope {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @minLength(1) @maxLength(40) name:string;}
 @entity model StockItem {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @reference("WarehouseScope","restrict") @minLength(1) @maxLength(40) warehouse_scope_id:string; @minValue(100) @maxValue(10000) price_cents:int32;}
 @entity model Stock {@publicIdentity @unique @minLength(1) @maxLength(40) id:string; @reference("WarehouseScope","restrict") @minLength(1) @maxLength(40) warehouse_scope_id:string; @reference("StockItem","restrict") @minLength(1) @maxLength(40) item_id:string; @minValue(0) @maxValue(100) quantity:int32; @minValue(0) @maxValue(2147483647) ytd_units:int32; @minValue(0) @maxValue(2147483647) order_count:int32;}
  model WarehouseScopePage {items:WarehouseScope[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/warehouse-scopes/{id}") @get @behavior("get","WarehouseScope") @capability("scopes.read")
 op getWarehouseScope(@path id:string):WarehouseScope|Missing|Unauthenticated|Forbidden;
 @route("/api/warehouse-scopes") @get @behavior("listPage","WarehouseScope") @capability("scopes.read")
 op listWarehouseScope(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):WarehouseScopePage|Invalid|Unauthenticated|Forbidden;
  model StockItemPage {items:StockItem[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/stock-items/{id}") @get @behavior("get","StockItem") @capability("items.read")
 op getStockItem(@path id:string):StockItem|Missing|Unauthenticated|Forbidden;
 @route("/api/stock-items") @get @behavior("listPage","StockItem") @capability("items.read")
 op listStockItem(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):StockItemPage|Invalid|Unauthenticated|Forbidden;
  model StockPage {items:Stock[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/stocks/{id}") @get @behavior("get","Stock") @capability("stocks.read")
 op getStock(@path id:string):Stock|Missing|Unauthenticated|Forbidden;
 @route("/api/stocks") @get @behavior("listPage","Stock") @capability("stocks.read")
 op listStock(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):StockPage|Invalid|Unauthenticated|Forbidden;
 model StockInput {@pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) stock_id:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) item_id:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) ordered:string;}
 model StockEffects {@minLength(1) @maxLength(40) quantity:string; @minLength(1) @maxLength(40) ytd_units:string; @minLength(1) @maxLength(40) order_count:string;}
 model Effects {stock:StockEffects;}
 model StockResult {@pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string; effects:Effects;}
 @route("/api/apply-stock-line") @post @behavior("atomicCommand","Stock") @capability("stocks.command")
 @atomicCommand("{\"version\":\"atomic-command/v1\",\"name\":\"apply_stock_line\",\"scopeEntity\":\"WarehouseScope\",\"parameters\":[{\"name\":\"stock_id\",\"type\":\"id\"},{\"name\":\"item_id\",\"type\":\"id\"},{\"name\":\"ordered\",\"type\":\"int\",\"min\":\"1\",\"max\":\"10\"}],\"resources\":[{\"alias\":\"stock\",\"entity\":\"Stock\",\"scope\":\"warehouse_scope_id\",\"parameter\":\"stock_id\",\"fields\":[\"item_id\",\"quantity\",\"ytd_units\",\"order_count\"]},{\"alias\":\"item\",\"entity\":\"StockItem\",\"scope\":\"warehouse_scope_id\",\"parameter\":\"item_id\",\"fields\":[\"price_cents\"]}],\"links\":[{\"from\":\"stock\",\"field\":\"item_id\",\"to\":\"item\"}],\"guards\":[{\"op\":\"gte\",\"a\":{\"op\":\"param\",\"name\":\"ordered\"},\"b\":{\"op\":\"integer\",\"value\":\"1\"}}],\"effects\":[{\"row\":\"stock\",\"field\":\"quantity\",\"value\":{\"op\":\"if\",\"condition\":{\"op\":\"gte\",\"a\":{\"op\":\"field\",\"row\":\"stock\",\"field\":\"quantity\"},\"b\":{\"op\":\"add\",\"a\":{\"op\":\"param\",\"name\":\"ordered\"},\"b\":{\"op\":\"integer\",\"value\":\"10\"}}},\"then\":{\"op\":\"sub\",\"a\":{\"op\":\"field\",\"row\":\"stock\",\"field\":\"quantity\"},\"b\":{\"op\":\"param\",\"name\":\"ordered\"}},\"else\":{\"op\":\"add\",\"a\":{\"op\":\"sub\",\"a\":{\"op\":\"field\",\"row\":\"stock\",\"field\":\"quantity\"},\"b\":{\"op\":\"param\",\"name\":\"ordered\"}},\"b\":{\"op\":\"integer\",\"value\":\"91\"}}}},{\"row\":\"stock\",\"field\":\"ytd_units\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"stock\",\"field\":\"ytd_units\"},\"b\":{\"op\":\"param\",\"name\":\"ordered\"}}},{\"row\":\"stock\",\"field\":\"order_count\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"stock\",\"field\":\"order_count\"},\"b\":{\"op\":\"integer\",\"value\":\"1\"}}}]}")
 op applyStockLine(@body input:StockInput):StockResult|Invalid|Unauthenticated|Forbidden|Missing|Conflict;
 @route("/health") @get @behavior("health","WarehouseScope") @capability("public") op health():Health;
}

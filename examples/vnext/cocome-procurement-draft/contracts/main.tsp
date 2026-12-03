import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// Local order preparation only. No supplier dispatch or receipt posting.
@service(#{title: "CoCoME — local procurement draft"})
namespace CocomeProcurementDraft {
  @entity @view("Stores")
  model Store {
    @publicIdentity @unique @minLength(1) @maxLength(40) code: string;
    @minLength(1) @maxLength(120) name: string;
  }
  model StoreInput {
    @minLength(1) @maxLength(40) code: string;
    @minLength(1) @maxLength(120) name: string;
  }
  model StorePage { items: Store[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }

  @entity @view("Stock") @uniqueTogether("storeCode,productCode")
  model StockEntry {
    @publicIdentity @unique @minLength(1) @maxLength(40) entryCode: string;
    @reference("Store","restrict") @minLength(1) @maxLength(40) storeCode: string;
    @minLength(1) @maxLength(40) productCode: string;
    @minLength(1) @maxLength(120) description: string;
    @minValue(0) @maxValue(1000000) quantity: int32;
    @minValue(1) @maxValue(100000000) priceMinor: int32;
  }
  model StockInput {
    @minLength(1) @maxLength(40) entryCode: string;
    @minLength(1) @maxLength(40) storeCode: string;
    @minLength(1) @maxLength(40) productCode: string;
    @minLength(1) @maxLength(120) description: string;
    @minValue(0) @maxValue(1000000) quantity: int32;
    @minValue(1) @maxValue(100000000) priceMinor: int32;
  }
  model StockPage { items: StockEntry[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model PriceChange {
    @minValue(1) @maxValue(100000000) expected: int32;
    @minValue(1) @maxValue(100000000) priceMinor: int32;
  }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  model Health { status: string; }

  @route("/api/stores") @post @behavior("create","Store") @capability("stores.write")
  op createStore(@body input: StoreInput): { @statusCode _: 201; @body item: Store; } | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/stores/{code}") @get @behavior("get","Store") @capability("stores.read")
  op getStore(@path code: string): Store | NotFound | Unauthorized | Forbidden;
  @route("/api/stores") @get @behavior("listPage","Store") @capability("stores.read")
  op listStore(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0): StorePage | BadRequest | Unauthorized | Forbidden;

  @route("/api/stock") @post @behavior("create","StockEntry") @capability("stock.write")
  op createStock(@body input: StockInput): { @statusCode _: 201; @body item: StockEntry; } | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/stock/{entryCode}") @get @behavior("get","StockEntry") @capability("stock.read")
  op getStock(@path entryCode: string): StockEntry | NotFound | Unauthorized | Forbidden;
  @route("/api/stock") @get @behavior("listPage","StockEntry") @capability("stock.read")
  op listStock(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0): StockPage | BadRequest | Unauthorized | Forbidden;
  @route("/api/stock/search") @get @behavior("queryPage","StockEntry") @queryOrder("entryCode","asc") @capability("stock.read")
  op searchStock(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0, @query @queryFilter("storeCode","eq") storeCode?: string, @query @queryFilter("productCode","eq") productCode?: string): StockPage | BadRequest | Unauthorized | Forbidden;
  @route("/api/stock/{entryCode}/price") @patch @behavior("patchFields","StockEntry","priceMinor","priceMinor") @audit("priceMinor") @capability("stock.write")
  op changePrice(@path entryCode: string,@body input: PriceChange): StockEntry | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
  @route("/health") @get @behavior("health","Store") @capability("public")
  op health(): Health;

  @entity @view("Proveedores")
  model Supplier {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(120) name:string;
  }
  model SupplierInput {
    @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(120) name:string;
  }
  model SupplierPage { items:Supplier[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
  @route("/api/suppliers") @post @behavior("create","Supplier") @capability("suppliers.write")
  op createSupplier(@body input:SupplierInput): { @statusCode _:201; @body item:Supplier; } | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/suppliers/{code}") @get @behavior("get","Supplier") @capability("suppliers.read")
  op getSupplier(@path code:string):Supplier | NotFound | Unauthorized | Forbidden;
  @route("/api/suppliers") @get @behavior("listPage","Supplier") @capability("suppliers.read")
  op listSuppliers(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SupplierPage | BadRequest | Unauthorized | Forbidden;

  @entity @view("Órdenes")
  model PurchaseOrder {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @reference("Store","restrict") @minLength(1) @maxLength(40) storeCode:string;
    @reference("Supplier","restrict") @minLength(1) @maxLength(40) supplierCode:string;
    @minLength(1) @maxLength(120) title:string;
    @initial("draft") status:string;
  }
  @entity @view("Renglones")
  model OrderLine {
    @publicIdentity @unique @minLength(1) @maxLength(40) lineCode:string;
    @reference("PurchaseOrder","restrict") @minLength(1) @maxLength(40) orderCode:string;
    @minLength(1) @maxLength(120) product:string;
    @minValue(1) @maxValue(100) units:int32;
  }
  model OrderLineInput {
    @minLength(1) @maxLength(40) lineCode:string;
    @minLength(1) @maxLength(120) product:string;
    @minValue(1) @maxValue(100) units:int32;
  }
  model ReplaceOrderLines {
    @minItems(1) @maxItems(20) lines:OrderLineInput[];
  }
  model PurchaseOrderRequest {
    @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(40) storeCode:string;
    @minLength(1) @maxLength(40) supplierCode:string;
    @minLength(1) @maxLength(120) title:string;
    @minItems(1) @maxItems(20) lines:OrderLineInput[];
  }
  model ProductChange {
    @minLength(1) @maxLength(120) product:string;
    @minLength(1) @maxLength(120) expected:string;
  }
  model QuantityChange { @minValue(1) @maxValue(100) units:int32;
    @minValue(1) @maxValue(100) expected:int32; }
  model OrderTotal { totalUnits:string; }
  model OrderLineRequest {
    @minLength(1) @maxLength(40) lineCode:string;
    @minLength(1) @maxLength(40) orderCode:string;
    @minLength(1) @maxLength(120) product:string;
    @minValue(1) @maxValue(100) units:int32;
  }
  model VersionedPurchaseOrder {code:string;storeCode:string;supplierCode:string;title:string;status:string;documentVersion:int32;}
  model PurchaseOrderPage {items:PurchaseOrder[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  model OrderLinePage {items:OrderLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @error model Missing {@statusCode _:404;message:string;}
  @error model Invalid {@statusCode _:400;message:string;}
  @route("/api/orders")
  @post @behavior("create","PurchaseOrder")
  @createDetails("OrderLine","orderCode","lines")
  @versionedDetails("status","closed")
  @capability("orders.write")
  op createPurchaseOrder(@body input:PurchaseOrderRequest):
    {@statusCode _:201;@body result:VersionedPurchaseOrder;} | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/orders/{code}/close")
  @post @behavior("transition","PurchaseOrder","status")
  @transition("draft","closed") @audit("status") @capability("orders.write")
  op closePurchaseOrder(@path code:string,@header("If-Match") ifMatch:string):
    VersionedPurchaseOrder | Invalid | Conflict | Missing | Unauthorized | Forbidden;
  @route("/api/orders/{code}/lines")
  @put @behavior("replaceDetails","PurchaseOrder") @replaceDetails
  @capability("orders.write")
  op replaceOrderLines(@path code:string,@header("If-Match") ifMatch:string,
    @body input:ReplaceOrderLines):
    VersionedPurchaseOrder | Invalid | Conflict | Missing | Unauthorized | Forbidden;
  @route("/api/orders/{code}/total")
  @get @behavior("sumDetails","PurchaseOrder")
  @detailSum("OrderLine","orderCode","units") @capability("orders.read")
  op totalUnits(@path code:string):OrderTotal | Missing | Unauthorized | Forbidden;
  @route("/api/orders/{code}")
  @get @behavior("get","PurchaseOrder") @capability("orders.read")
  op getPurchaseOrder(@path code:string):VersionedPurchaseOrder | Missing | Unauthorized | Forbidden;
  @route("/api/orders")
  @get @behavior("listPage","PurchaseOrder") @capability("orders.read")
  op listPurchaseOrders(@query @minValue(1) @maxValue(50) limit?:int32=25,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0):
    PurchaseOrderPage | Invalid | Unauthorized | Forbidden;
  @route("/api/order-lines")
  @post @behavior("create","OrderLine") @audit("orderCode,product,units") @capability("lines.write")
  op createOrderLine(@header("If-Match") ifMatch:string,@body input:OrderLineRequest):
    {@statusCode _:201;@body result:OrderLine;} | Invalid | Conflict | Unauthorized | Forbidden;
  // B16: second independently authorized audited edit on the same child.
  @route("/api/order-lines/{lineCode}/product")
  @patch @behavior("patchFields","OrderLine","product","product")
  @audit("product") @capability("lines.product.write")
  op patchLineProduct(@path lineCode:string,@header("If-Match") ifMatch:string,@body input:ProductChange):
    OrderLine | Invalid | Conflict | Missing | Unauthorized | Forbidden;
  @route("/api/order-lines/{lineCode}/units")
  @patch @behavior("patchFields","OrderLine","units","units")
  @audit("units") @capability("lines.write")
  op patchLineUnits(@path lineCode:string,@header("If-Match") ifMatch:string,@body input:QuantityChange):
    OrderLine | Invalid | Conflict | Missing | Unauthorized | Forbidden;
  @route("/api/order-lines/{lineCode}")
  @delete @behavior("delete","OrderLine") @audit("orderCode,product,units")
  @capability("lines.write")
  op deleteOrderLine(@path lineCode:string,@header("If-Match") ifMatch:string):
    {@statusCode _:204;} | Invalid | Conflict | Missing | Unauthorized | Forbidden;
  @route("/api/order-lines/{lineCode}")
  @get @behavior("get","OrderLine") @capability("lines.read")
  op getOrderLine(@path lineCode:string):OrderLine | Missing | Unauthorized | Forbidden;
  @route("/api/order-lines")
  @get @behavior("listPage","OrderLine") @capability("lines.read")
  op listOrderLines(@query @minValue(1) @maxValue(50) limit?:int32=25,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0):
    OrderLinePage | Invalid | Unauthorized | Forbidden;
  // B13: indexed, deterministic, identity-scoped rows within one PurchaseOrder.
  @route("/api/order-lines/query/by-order")
  @get @behavior("queryPage","OrderLine") @queryOrder("lineCode","asc")
  @capability("lines.read")
  op queryOrderLines(
    @query @minValue(1) @maxValue(50) limit?:int32=25,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0,
    @query @queryFilter("orderCode","eq") orderCode?:string
  ): OrderLinePage | Invalid | Unauthorized | Forbidden;

}

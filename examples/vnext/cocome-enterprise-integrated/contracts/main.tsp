import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// B0 capability probe only. See ../README.md for unresolved domain decisions.
@service(#{title: "CoCoME — integrated enterprise, sales and procurement"})
namespace CocomeEnterpriseIntegrated {
  @entity @view("Stores")
  model Store {
    @publicIdentity @unique @minLength(1) @maxLength(40) code: string;
    @reference("Enterprise","restrict") @minLength(1) @maxLength(40) enterpriseCode:string;
    @minLength(1) @maxLength(120) name: string;
  }
  model StoreInput {
    @minLength(1) @maxLength(40) code: string;
    @minLength(1) @maxLength(40) enterpriseCode:string;
    @minLength(1) @maxLength(120) name: string;
  }
  model StorePage { items: Store[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }

  @entity @view("Stock") @uniqueTogether("storeCode,productCode")
  model StockEntry {
    @publicIdentity @unique @minLength(1) @maxLength(40) entryCode: string;
    @uiLabel("Sucursal") @reference("Store","restrict") @minLength(1) @maxLength(40) storeCode: string;
    @uiLabel("Producto") @minLength(1) @maxLength(40) productCode: string;
    @uiLabel("Descripción") @minLength(1) @maxLength(120) description: string;
    @uiLabel("Existencias") @minValue(0) @maxValue(1000000) quantity: int32;
    @uiLabel("Precio (unidad mínima)") @minValue(1) @maxValue(100000) priceMinor: int32;
  }
  model StockInput {
    @minLength(1) @maxLength(40) entryCode: string;
    @minLength(1) @maxLength(40) storeCode: string;
    @minLength(1) @maxLength(40) productCode: string;
    @minLength(1) @maxLength(120) description: string;
    @minValue(0) @maxValue(1000000) quantity: int32;
    @minValue(1) @maxValue(100000) priceMinor: int32;
  }
  model StockPage { items: StockEntry[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model PriceChange {
    @minValue(1) @maxValue(100000) expected: int32;
    @minValue(1) @maxValue(100000) priceMinor: int32;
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
  op searchStock(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0, @query @queryFilter("storeCode","eq") storeCode?: string, @query @queryFilter("productCode","eq") productCode?: string, @query @queryFilter("quantity","lte") @minValue(0) @maxValue(1000000) maxQuantity?: int32): StockPage | BadRequest | Unauthorized | Forbidden;
  @route("/api/stock/{entryCode}/price") @patch @behavior("patchFields","StockEntry","priceMinor","priceMinor") @audit("priceMinor") @capability("stock.write")
  op changePrice(@path entryCode: string,@body input: PriceChange): StockEntry | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
  @route("/health") @get @behavior("health","Store") @capability("public")
  op health(): Health;

  @entity @view("Sales")
  model Sale {
    @publicIdentity @unique @minLength(1) @maxLength(40) saleCode:string;
    @reference("Store","restrict") @minLength(1) @maxLength(40) storeCode:string;
    @minValue(0) @maxValue(2000000000) tenderMinor:int32;
    @minValue(1) @maxValue(2000000000) totalMinor:int32;
    @minValue(0) @maxValue(2000000000) changeMinor:int32;
  }
  @entity @view("Sale lines") @uniqueTogether("saleCode,entryCode")
  model SaleLine {
    @publicIdentity @unique @minLength(1) @maxLength(40) lineCode:string;
    @reference("Sale","restrict") @minLength(1) @maxLength(40) saleCode:string;
    @reference("StockEntry","restrict") @minLength(1) @maxLength(40) entryCode:string;
    @minValue(1) @maxValue(1000) units:int32;
    @minValue(1) @maxValue(100000) snapshotPrice:int32;
    @minValue(1) @maxValue(100000000) subtotalMinor:int32;
  }
  model SaleInputLine {
    @minLength(1) @maxLength(40) entryCode:string;
    @minValue(1) @maxValue(1000) units:int32;
    @minValue(1) @maxValue(100000) expectedPriceMinor:int32;
  }
  model SaleInput {
    @minLength(1) @maxLength(40) saleCode:string;
    @minLength(1) @maxLength(40) storeCode:string;
    @minValue(0) @maxValue(2000000000) tenderMinor:int32;
    @minItems(1) @maxItems(20) lines:SaleInputLine[];
  }
  model SalePage { items:Sale[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
  model SaleLinePage { items:SaleLine[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
  @route("/api/sales") @post @behavior("commitPricedDocument","Sale")
  @pricedDocument("StockEntry","SaleLine","storeCode,quantity,priceMinor,storeCode,tenderMinor,totalMinor,changeMinor,saleCode,entryCode,units,snapshotPrice,subtotalMinor,lines,expectedPriceMinor")
  @capability("sales.commit")
  op commitSale(@body input:SaleInput): { @statusCode _:201; @body item:Sale; } | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/sales/{saleCode}") @get @behavior("get","Sale") @capability("sales.read")
  op getSale(@path saleCode:string): Sale | NotFound | Unauthorized | Forbidden;
  @route("/api/sales") @get @behavior("listPage","Sale") @capability("sales.read")
  op listSales(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): SalePage | BadRequest | Unauthorized | Forbidden;
  @route("/api/sale-lines/{lineCode}") @get @behavior("get","SaleLine") @capability("sale-lines.read")
  op getSaleLine(@path lineCode:string): SaleLine | NotFound | Unauthorized | Forbidden;
  @route("/api/sale-lines") @get @behavior("listPage","SaleLine") @capability("sale-lines.read")
  op listSaleLines(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): SaleLinePage | BadRequest | Unauthorized | Forbidden;
  @route("/api/sale-lines/search") @get @behavior("queryPage","SaleLine") @queryOrder("lineCode","asc") @capability("sale-lines.read")
  op searchSaleLines(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("saleCode","eq") saleCode?:string): SaleLinePage | BadRequest | Unauthorized | Forbidden;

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


  @entity @view("Recepciones")
  model GoodsReceipt {
    @publicIdentity @unique @minLength(1) @maxLength(40) receiptCode:string;
    @unique @reference("PurchaseOrder","restrict") @minLength(1) @maxLength(40) orderCode:string;
    @minValue(1) @maxValue(2147483647) reviewedVersion:int32;
    receivedAt:utcDateTime;
  }
  model GoodsReceiptInput {
    @minLength(1) @maxLength(40) receiptCode:string;
    @minLength(1) @maxLength(40) orderCode:string;
    @minValue(1) @maxValue(2147483647) reviewedVersion:int32;
    confirmation:"complete";
  }
  model GoodsReceiptPage {items:GoodsReceipt[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/receipts") @post @behavior("receiveFrozenOrder","GoodsReceipt")
  @frozenReceipt("PurchaseOrder,OrderLine,StockEntry,Store,storeCode,storeCode,orderCode,product,productCode,units,quantity,status,orderCode,reviewedVersion,receivedAt,confirmation")
  @capability("receipts.write")
  op receiveGoods(@body input:GoodsReceiptInput): { @statusCode _:201; @body item:GoodsReceipt; } | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/receipts/{receiptCode}") @get @behavior("get","GoodsReceipt") @capability("receipts.read")
  op getReceipt(@path receiptCode:string): GoodsReceipt | NotFound | Unauthorized | Forbidden;
  @route("/api/receipts") @get @behavior("listPage","GoodsReceipt") @capability("receipts.read")
  op listReceipts(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): GoodsReceiptPage | BadRequest | Unauthorized | Forbidden;

  @entity @view("Empresas")
  model Enterprise {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(120) name:string;
  }
  model EnterpriseInput {
    @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(120) name:string;
  }
  model EnterprisePage {items:Enterprise[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/enterprises") @post @behavior("create","Enterprise") @capability("enterprises.write")
  op createEnterprise(@body input:EnterpriseInput):{@statusCode _:201;@body item:Enterprise;} | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/enterprises/{code}") @get @behavior("get","Enterprise") @capability("enterprises.read")
  op getEnterprise(@path code:string):Enterprise | NotFound | Unauthorized | Forbidden;
  @route("/api/enterprises") @get @behavior("listPage","Enterprise") @capability("enterprises.read")
  op listEnterprise(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):EnterprisePage | BadRequest | Unauthorized | Forbidden;
  model StockGroup {product:string;units:string;}
  model GroupedStockPage {items:StockGroup[];total:string;limit:int32;offset:int32;}
  @route("/api/enterprises/{code}/stock-report") @get @behavior("groupedStockPage","Enterprise")
  @groupedStock("Enterprise,Store,StockEntry,enterpriseCode,storeCode,productCode,quantity")
  @capability("enterprises.read")
  op reportEnterpriseStock(@path code:string,@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):GroupedStockPage | BadRequest | Unauthorized | Forbidden | NotFound;
}

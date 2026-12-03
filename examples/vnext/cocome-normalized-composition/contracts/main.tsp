import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// B0 capability probe only. See ../README.md for unresolved domain decisions.
@service(#{title: "CoCoME — completed order duration"})
namespace CocomeNormalizedComposition {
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
    @reference("Store","restrict") @minLength(1) @maxLength(40) storeCode: string;
    @reference("Product","restrict") @minLength(1) @maxLength(40) productCode: string;
    @minLength(1) @maxLength(120) description: string;
    @minValue(0) @maxValue(1000000) quantity: int32;
    @minValue(0) @maxValue(999999) minStock:int32;
    @greaterThanField("minStock") @minValue(1) @maxValue(1000000) maxStock:int32;
    @minValue(1) @maxValue(100000) priceMinor: int32;
  }
  model StockInput {
    @minLength(1) @maxLength(40) entryCode: string;
    @minLength(1) @maxLength(40) storeCode: string;
    @minLength(1) @maxLength(40) productCode: string;
    @minLength(1) @maxLength(120) description: string;
    @minValue(0) @maxValue(1000000) quantity: int32;
    @minValue(0) @maxValue(999999) minStock:int32;
    @minValue(1) @maxValue(1000000) maxStock:int32;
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
  model SupplierPage {items:Supplier[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/suppliers") @post @behavior("create","Supplier") @capability("suppliers.write")
  op createSupplier(@body input:SupplierInput):{@statusCode _:201;@body item:Supplier;} | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/suppliers/{code}") @get @behavior("get","Supplier") @capability("suppliers.read")
  op getSupplier(@path code:string):Supplier | NotFound | Unauthorized | Forbidden;
  @route("/api/suppliers") @get @behavior("listPage","Supplier") @capability("suppliers.read")
  op listSupplier(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SupplierPage | BadRequest | Unauthorized | Forbidden;


  @entity @view("Productos")
  model Product {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @reference("Supplier","restrict") @minLength(1) @maxLength(40) supplierCode:string;
    @minLength(1) @maxLength(120) name:string;
  }
  model ProductInput {
    @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(40) supplierCode:string;
    @minLength(1) @maxLength(120) name:string;
  }
  model ProductPage {items:Product[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/products") @post @behavior("create","Product") @capability("products.write")
  op createProduct(@body input:ProductInput):{@statusCode _:201;@body item:Product;} | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/products/{code}") @get @behavior("get","Product") @capability("products.read")
  op getProduct(@path code:string):Product | NotFound | Unauthorized | Forbidden;
  @route("/api/products") @get @behavior("listPage","Product") @capability("products.read")
  op listProduct(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ProductPage | BadRequest | Unauthorized | Forbidden;


  @entity @view("Proveedores habilitados") @uniqueTogether("enterpriseCode,supplierCode")
  model SupplierEnrollment {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @reference("Enterprise","restrict") @minLength(1) @maxLength(40) enterpriseCode:string;
    @reference("Supplier","restrict") @minLength(1) @maxLength(40) supplierCode:string;
  }
  model SupplierEnrollmentInput {
    @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(40) enterpriseCode:string;
    @minLength(1) @maxLength(40) supplierCode:string;
  }
  model SupplierEnrollmentPage {items:SupplierEnrollment[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/supplier-enrollments") @post @behavior("create","SupplierEnrollment") @capability("enrollments.write")
  op createSupplierEnrollment(@body input:SupplierEnrollmentInput):{@statusCode _:201;@body item:SupplierEnrollment;} | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/supplier-enrollments/{code}") @get @behavior("get","SupplierEnrollment") @capability("enrollments.read")
  op getSupplierEnrollment(@path code:string):SupplierEnrollment | NotFound | Unauthorized | Forbidden;
  @route("/api/supplier-enrollments") @get @behavior("listPage","SupplierEnrollment") @capability("enrollments.read")
  op listSupplierEnrollment(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SupplierEnrollmentPage | BadRequest | Unauthorized | Forbidden;

  @entity @view("Pedidos colocados") @uniqueTogether("batchCode,supplierCode")
  model PlacedOrder {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(40) batchCode:string;
    @reference("Store","restrict") @minLength(1) @maxLength(40) storeCode:string;
    @reference("Supplier","restrict") @minLength(1) @maxLength(40) supplierCode:string;
    orderedAt:utcDateTime;
  }
  @entity @view("Renglones colocados") @uniqueTogether("orderCode,productCode")
  model PlacedLine {
    @publicIdentity @unique @minLength(1) @maxLength(40) lineCode:string;
    @reference("PlacedOrder","restrict") @minLength(1) @maxLength(40) orderCode:string;
    @reference("Product","restrict") @minLength(1) @maxLength(40) productCode:string;
    @minValue(1) @maxValue(100) units:int32;
  }
  model PlacementInputLine {@minLength(1) @maxLength(40) product:string; @minValue(1) @maxValue(100) units:int32;}
  model PlacementInput {
    @minLength(1) @maxLength(40) batchCode:string;
    @minLength(1) @maxLength(40) storeCode:string;
    @minItems(1) @maxItems(20) lines:PlacementInputLine[];
  }
  model PlacementResult {items:PlacedOrder[];}
  model PlacedOrderPage {items:PlacedOrder[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  model PlacedLinePage {items:PlacedLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/placements") @post @behavior("placeGroupedDocument","PlacedOrder")
  @groupedPlacement("Enterprise,Store,Supplier,Product,SupplierEnrollment,StockEntry,enterpriseCode,supplierCode,enterpriseCode,supplierCode,storeCode,productCode,quantity,minStock,maxStock,PlacedLine,batchCode,storeCode,supplierCode,orderedAt,orderCode,productCode,units")
  @capability("placements.write")
  op placeOrders(@body input:PlacementInput):{@statusCode _:201;@body result:PlacementResult;} | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/placed-orders/{code}") @get @behavior("get","PlacedOrder") @capability("placements.read")
  op getPlacedOrder(@path code:string):PlacedOrder | NotFound | Unauthorized | Forbidden;
  @route("/api/placed-orders") @get @behavior("listPage","PlacedOrder") @capability("placements.read")
  op listPlacedOrders(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PlacedOrderPage | BadRequest | Unauthorized | Forbidden;
  @route("/api/placed-orders/search") @get @behavior("queryPage","PlacedOrder") @queryOrder("code","asc") @capability("placements.read")
  op searchPlacedOrders(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("batchCode","eq") batchCode?:string):PlacedOrderPage | BadRequest | Unauthorized | Forbidden;
  @route("/api/placed-lines/{lineCode}") @get @behavior("get","PlacedLine") @capability("placement-lines.read")
  op getPlacedLine(@path lineCode:string):PlacedLine | NotFound | Unauthorized | Forbidden;
  @route("/api/placed-lines") @get @behavior("listPage","PlacedLine") @capability("placement-lines.read")
  op listPlacedLines(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PlacedLinePage | BadRequest | Unauthorized | Forbidden;
  @route("/api/placed-lines/search") @get @behavior("queryPage","PlacedLine") @queryOrder("lineCode","asc") @capability("placement-lines.read")
  op searchPlacedLines(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("orderCode","eq") orderCode?:string):PlacedLinePage | BadRequest | Unauthorized | Forbidden;

  @entity @view("Recepciones")
  model GoodsReceipt {
    @publicIdentity @unique @minLength(1) @maxLength(40) receiptCode:string;
    @unique @reference("PlacedOrder","restrict") @minLength(1) @maxLength(40) orderCode:string;
    receivedAt:utcDateTime;
  }
  model GoodsReceiptInput {
    @minLength(1) @maxLength(40) receiptCode:string;
    @minLength(1) @maxLength(40) orderCode:string;
    confirmation:"complete";
  }
  model GoodsReceiptPage {items:GoodsReceipt[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @route("/api/receipts") @post @behavior("receiveFrozenOrder","GoodsReceipt")
  @frozenReceipt("PlacedOrder,PlacedLine,StockEntry,Store,storeCode,storeCode,orderCode,productCode,productCode,units,quantity,orderedAt,orderCode,receivedAt,confirmation")
  @capability("receipts.write")
  op receiveGoods(@body input:GoodsReceiptInput):{@statusCode _:201;@body item:GoodsReceipt;} | BadRequest | Unauthorized | Forbidden | Conflict;
  @route("/api/receipts/{receiptCode}") @get @behavior("get","GoodsReceipt") @capability("receipts.read")
  op getReceipt(@path receiptCode:string):GoodsReceipt | NotFound | Unauthorized | Forbidden;
  @route("/api/receipts") @get @behavior("listPage","GoodsReceipt") @capability("receipts.read")
  op listReceipts(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):GoodsReceiptPage | BadRequest | Unauthorized | Forbidden;

  // Exact local elapsed time, not supplier acknowledgement or transport tracking.
  model DurationRow {supplier:string;sampleCount:string;elapsedMicroseconds:string;averageSeconds:string;}
  model DurationPage {items:DurationRow[];total:string;limit:int32;offset:int32;}
  @route("/api/enterprises/{code}/completed-order-duration") @get @behavior("completedOrderDurationPage","Enterprise")
  @completedOrderDuration("placeOrders","receiveGoods") @capability("reports.read")
  op completedDuration(@path code:string,@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DurationPage | BadRequest | Unauthorized | Forbidden | NotFound | Conflict;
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

}

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// B0 capability probe only. See ../README.md for unresolved domain decisions.
@service(#{title: "CoCoME — bounded local cash and catalog"})
namespace CocomeCashLocal {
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
}

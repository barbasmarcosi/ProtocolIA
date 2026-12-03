import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// B0 capability probe only. See ../README.md for unresolved domain decisions.
@service(#{title: "CoCoME — local supplier routing and replenishment"})
namespace CocomeReplenishment {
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
    @minValue(1) @maxValue(100000000) priceMinor: int32;
  }
  model StockInput {
    @minLength(1) @maxLength(40) entryCode: string;
    @minLength(1) @maxLength(40) storeCode: string;
    @minLength(1) @maxLength(40) productCode: string;
    @minLength(1) @maxLength(120) description: string;
    @minValue(0) @maxValue(1000000) quantity: int32;
    @minValue(0) @maxValue(999999) minStock:int32;
    @minValue(1) @maxValue(1000000) maxStock:int32;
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
}

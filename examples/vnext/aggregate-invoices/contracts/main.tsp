import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S23 contrast domain: invoices with product lines. Synthetic; not a translation.
@service(#{title:"S23 aggregate invoices"})
namespace AggregateInvoices {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @entity  model Customer { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) name:string; }
 model CustomerInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) name:string; }
 model CustomerPage {items:Customer[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/customers") @post @behavior("create","Customer") @capability("customers.write")
 op createCustomer(@body input:CustomerInput):{@statusCode _:201;@body result:Customer;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/customers/{code}") @get @behavior("get","Customer") @capability("customers.read")
 op getCustomer(@path code:string):Customer|Missing|Unauthorized|Forbidden;
 @route("/api/customers") @get @behavior("listPage","Customer") @capability("customers.read")
 op listCustomer(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CustomerPage|Invalid|Unauthorized|Forbidden;
 @entity  model Product { @publicIdentity @unique @minLength(1) @maxLength(30) sku:string; @minLength(1) @maxLength(80) label:string; }
 model ProductInput { @minLength(1) @maxLength(30) sku:string; @minLength(1) @maxLength(80) label:string; }
 model ProductPage {items:Product[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/products") @post @behavior("create","Product") @capability("products.write")
 op createProduct(@body input:ProductInput):{@statusCode _:201;@body result:Product;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/products/{sku}") @get @behavior("get","Product") @capability("products.read")
 op getProduct(@path sku:string):Product|Missing|Unauthorized|Forbidden;
 @route("/api/products") @get @behavior("listPage","Product") @capability("products.read")
 op listProduct(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ProductPage|Invalid|Unauthorized|Forbidden;
 @entity  model Invoice { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Customer","restrict") @minLength(1) @maxLength(30) customerCode:string; @minValue(1) @maxValue(1000000) number:int32; }
 model InvoiceInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) customerCode:string; @minValue(1) @maxValue(1000000) number:int32; }
 model InvoicePage {items:Invoice[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/invoices") @post @behavior("create","Invoice") @capability("invoices.write")
 op createInvoice(@body input:InvoiceInput):{@statusCode _:201;@body result:Invoice;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/invoices/{code}") @get @behavior("get","Invoice") @capability("invoices.read")
 op getInvoice(@path code:string):Invoice|Missing|Unauthorized|Forbidden;
 @route("/api/invoices") @get @behavior("listPage","Invoice") @capability("invoices.read")
 op listInvoice(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):InvoicePage|Invalid|Unauthorized|Forbidden;
 @entity @maxCardinality(30,"invoiceCode") model InvoiceLine { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Invoice","restrict") @minLength(1) @maxLength(30) invoiceCode:string; @reference("Product","restrict") @minLength(1) @maxLength(30) productSku:string; @minValue(1) @maxValue(30) position:int32; @minValue(1) @maxValue(10000) units:int32; }
 model InvoiceLineInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) invoiceCode:string; @minLength(1) @maxLength(30) productSku:string; @minValue(1) @maxValue(30) position:int32; @minValue(1) @maxValue(10000) units:int32; }
 model InvoiceLinePage {items:InvoiceLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/lines") @post @behavior("create","InvoiceLine") @capability("lines.write")
 op createInvoiceLine(@body input:InvoiceLineInput):{@statusCode _:201;@body result:InvoiceLine;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/lines/{code}") @get @behavior("get","InvoiceLine") @capability("lines.read")
 op getInvoiceLine(@path code:string):InvoiceLine|Missing|Unauthorized|Forbidden;
 @route("/api/lines") @get @behavior("listPage","InvoiceLine") @capability("lines.read")
 op listInvoiceLine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):InvoiceLinePage|Invalid|Unauthorized|Forbidden;
 model LineItem { position:int32; label:string; units:int32; }
 model InvoiceSummary { code:string; number:int32; @maxItems(30) lines:LineItem[]; lineCount:int32; totalUnits:int32; distinctProducts:int32; }
 model InvoiceSummaryResponse { invoice:InvoiceSummary; }
 @route("/api/invoice-summaries/{code}") @get @behavior("get","Invoice") @readResponse("invoice","code,number")
 @readCollection("lines","InvoiceLine","invoiceCode","position,productSku.label,units","position","asc")
 @readAggregate("lineCount","count","InvoiceLine","invoiceCode")
 @readAggregate("totalUnits","sum","InvoiceLine","invoiceCode","units")
 @readAggregate("distinctProducts","countDistinct","InvoiceLine","invoiceCode","productSku")
 @capability("invoices.read")
 op invoiceSummary(@path code:string):InvoiceSummaryResponse|Missing|Invalid|Unauthorized|Forbidden;
 model LatestInvoice { code:string; number:int32; totalUnits:int32; distinctProducts:int32; }
 model LatestInvoiceResponse { invoice:LatestInvoice; }
 // S22 selection composed with S23 aggregates, no collection.
 @route("/api/latest-invoice") @get @behavior("selectOne","Invoice") @selectOne("customerCode","number","desc","first")
 @readResponse("invoice","code,number")
 @readAggregate("totalUnits","sum","InvoiceLine","invoiceCode","units")
 @readAggregate("distinctProducts","countDistinct","InvoiceLine","invoiceCode","productSku")
 @capability("invoices.read")
 op latestInvoice(@query @minLength(1) @maxLength(30) customerCode:string):LatestInvoiceResponse|Missing|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","Customer") @capability("public") op health():Health;
}

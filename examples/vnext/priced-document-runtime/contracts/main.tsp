import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

@service(#{title:"Local priced-document candidate — disposable runtime experiment"})
namespace PricedDocumentCandidate {
  @entity @view("Catalog")
  model CatalogEntry {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(40) scopeCode:string;
    @minValue(0) @maxValue(1000000) available:int32;
    @minValue(1) @maxValue(100000) priceMinor:int32;
  }
  @entity @view("Documents")
  model PricedRecord {
    @publicIdentity @unique @minLength(1) @maxLength(40) number:string;
    @minLength(1) @maxLength(40) scopeCode:string;
    @minValue(0) @maxValue(2000000000) tenderMinor:int32;
    @minValue(1) @maxValue(2000000000) totalMinor:int32;
    @minValue(0) @maxValue(2000000000) changeMinor:int32;
  }
  @entity @view("Lines") @uniqueTogether("documentNumber,catalogCode")
  model PricedLine {
    @publicIdentity @unique @minLength(1) @maxLength(40) lineCode:string;
    @reference("PricedRecord","restrict") @minLength(1) @maxLength(40) documentNumber:string;
    @reference("CatalogEntry","restrict") @minLength(1) @maxLength(40) catalogCode:string;
    @minValue(1) @maxValue(1000) units:int32;
    @minValue(1) @maxValue(100000) snapshotPrice:int32;
    @minValue(1) @maxValue(100000000) subtotalMinor:int32;
  }
  model LineInput {
    @minLength(1) @maxLength(40) catalogCode:string;
    @minValue(1) @maxValue(1000) units:int32;
  }
  model CommitInput {
    @minLength(1) @maxLength(40) number:string;
    @minLength(1) @maxLength(40) scopeCode:string;
    @minValue(0) @maxValue(2000000000) tenderMinor:int32;
    @minItems(1) @maxItems(20) lines:LineInput[];
  }
  @error model Invalid { @statusCode _:400; message:string; }
  @error model Unauthorized { @statusCode _:401; message:string; }
  @error model Forbidden { @statusCode _:403; message:string; }
  @error model Conflict { @statusCode _:409; message:string; }
  @route("/api/priced-documents") @post
  @behavior("commitPricedDocument","PricedRecord")
  @pricedDocument("CatalogEntry","PricedLine","scopeCode,available,priceMinor,scopeCode,tenderMinor,totalMinor,changeMinor,documentNumber,catalogCode,units,snapshotPrice,subtotalMinor,lines")
  @capability("documents.commit")
  op commitDocument(@body input:CommitInput): { @statusCode _:201; @body record:PricedRecord; } | Invalid | Unauthorized | Forbidden | Conflict;

  model CatalogInput {
    @minLength(1) @maxLength(40) code:string;
    @minLength(1) @maxLength(40) scopeCode:string;
    @minValue(0) @maxValue(1000000) available:int32;
    @minValue(1) @maxValue(100000) priceMinor:int32;
  }
  model CatalogPage { items:CatalogEntry[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
  model DocumentPage { items:PricedRecord[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
  model LinePage { items:PricedLine[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32; }
  model PriceInput { @minValue(1) @maxValue(100000) expected:int32; @minValue(1) @maxValue(100000) priceMinor:int32; }
  @error model NotFound { @statusCode _:404; message:string; }
  model Health { status:string; }
  @route("/api/catalog") @post @behavior("create","CatalogEntry") @capability("catalog.write")
  op addCatalog(@body input:CatalogInput): { @statusCode _:201; @body item:CatalogEntry; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/catalog/{code}") @get @behavior("get","CatalogEntry") @capability("catalog.read")
  op getCatalog(@path code:string): CatalogEntry | Unauthorized | Forbidden | NotFound;
  @route("/api/catalog") @get @behavior("listPage","CatalogEntry") @capability("catalog.read")
  op listCatalog(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): CatalogPage | Invalid | Unauthorized | Forbidden;
  @route("/api/catalog/{code}/price") @patch @behavior("patchFields","CatalogEntry","priceMinor","priceMinor") @audit("priceMinor") @capability("catalog.write")
  op changePrice(@path code:string,@body input:PriceInput): CatalogEntry | Invalid | Unauthorized | Forbidden | NotFound | Conflict;
  @route("/api/priced-documents/{number}") @get @behavior("get","PricedRecord") @capability("documents.read")
  op getDocument(@path number:string): PricedRecord | Unauthorized | Forbidden | NotFound;
  @route("/api/priced-documents") @get @behavior("listPage","PricedRecord") @capability("documents.read")
  op listDocuments(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): DocumentPage | Invalid | Unauthorized | Forbidden;
  @route("/api/priced-lines/{lineCode}") @get @behavior("get","PricedLine") @capability("lines.read")
  op getLine(@path lineCode:string): PricedLine | Unauthorized | Forbidden | NotFound;
  @route("/api/priced-lines") @get @behavior("listPage","PricedLine") @capability("lines.read")
  op listLines(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0): LinePage | Invalid | Unauthorized | Forbidden;
  @route("/health") @get @behavior("health","CatalogEntry") @capability("public")
  op health():Health;
}

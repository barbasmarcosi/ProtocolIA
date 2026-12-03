import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

@service(#{title:"Local priced-document candidate — no runtime support"})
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
}

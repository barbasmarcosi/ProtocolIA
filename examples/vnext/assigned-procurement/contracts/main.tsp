import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Purchase requests"})
namespace Procurement {
 @entity model PurchaseRequest {
  @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
  @ownerIdentity @minLength(1) @maxLength(128) requester:string;
  @assignedReviewer @minLength(1) @maxLength(128) approver:string;
  @minValue(1) @maxValue(1000000) amount:int32;
  @maxLength(50) purpose?:string;
  @initial("queued") @minLength(1) @maxLength(20) status:string;
 }
 model PurchaseRequestInput {
  @minLength(1) @maxLength(40) code:string;
  @minLength(1) @maxLength(128) approver:string;
  @minValue(1) @maxValue(1000000) amount:int32;
  @maxLength(50) purpose?:string;
  @minLength(1) @maxLength(20) status:string;
 }
 model Page {items:PurchaseRequest[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @route("/api/purchases") @post @behavior("create","PurchaseRequest") @capability("purchases.write") @audit("approver,status")
 op requestPurchaseRequest(@body input:PurchaseRequestInput):{@statusCode _:201;@body result:PurchaseRequest;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/purchases/{code}") @get @behavior("get","PurchaseRequest") @capability("purchases.read")
 op getPurchaseRequest(@path code:string):PurchaseRequest|Missing|Unauthorized|Forbidden;
 @route("/api/purchases") @get @behavior("listPage","PurchaseRequest") @capability("purchases.read")
 op listPurchaseRequests(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):Page|Invalid|Unauthorized|Forbidden;
 @route("/api/purchases/{code}/approve") @post @behavior("transition","PurchaseRequest","status") @transition("queued","accepted") @audit("status") @capability("purchases.decide")
 op approve(@path code:string):PurchaseRequest|Missing|Conflict|Invalid|Unauthorized|Forbidden;
 @route("/api/purchases/{code}/decline") @post @behavior("transition","PurchaseRequest","status") @transition("queued","rejected") @audit("status") @capability("purchases.decide")
 op decline(@path code:string):PurchaseRequest|Missing|Conflict|Invalid|Unauthorized|Forbidden;
 @route("/health") @get @behavior("health","PurchaseRequest") @capability("public") op health():Health;
}

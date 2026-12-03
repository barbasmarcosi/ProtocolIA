import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Native contract boundary only. No route is generated until authenticated
// command authority and protected persistence are implemented and verified.
@service(#{title:"Synthetic guarded allocation boundary"})
namespace CreditAtomicBoundary {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 model Health {status:string;}
 enum AllocationState { approved:"approved", active:"active" }
 @entity model Branch {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @minLength(1) @maxLength(120) name:string;
 }
 @entity model CashPool {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @reference("Branch","restrict") @minLength(1) @maxLength(40) branch:string;
  @encode(string) @exactDecimal(16,0,"0","1000000000000000") available:decimal;
 }
 @entity model CreditCase {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @reference("Branch","restrict") @minLength(1) @maxLength(40) branch:string;
  @reference("CashPool","restrict") @minLength(1) @maxLength(40) pool:string;
  @minLength(1) @maxLength(40) state:AllocationState;
  @encode(string) @exactDecimal(13,0,"1","1000000000000") amount:decimal;
  @encode(string) @exactDecimal(13,0,"0","1000000000000") allocated:decimal;
 }
 model BranchPage {items:Branch[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/branches/{id}") @get @behavior("get","Branch") @capability("branches.read")
 op getBranch(@path id:string):Branch | Missing | Unauthenticated | Forbidden;
 @route("/api/branches") @get @behavior("listPage","Branch") @capability("branches.read")
 op listBranch(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):BranchPage | Invalid | Unauthenticated | Forbidden;
 model CashPoolPage {items:CashPool[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/cash-pools/{id}") @get @behavior("get","CashPool") @capability("pools.read")
 op getCashPool(@path id:string):CashPool | Missing | Unauthenticated | Forbidden;
 @route("/api/cash-pools") @get @behavior("listPage","CashPool") @capability("pools.read")
 op listCashPool(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CashPoolPage | Invalid | Unauthenticated | Forbidden;
 model CreditCasePage {items:CreditCase[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/credit-cases/{id}") @get @behavior("get","CreditCase") @capability("cases.read")
 op getCreditCase(@path id:string):CreditCase | Missing | Unauthenticated | Forbidden;
 @route("/api/credit-cases") @get @behavior("listPage","CreditCase") @capability("cases.read")
 op listCreditCase(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CreditCasePage | Invalid | Unauthenticated | Forbidden;
 model AllocationInput {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) case_id:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) pool_id:string;
 }
 model CreditEffects {
  @minLength(1) @maxLength(40) state:string;
  @minLength(1) @maxLength(40) allocated:string;
 }
 model PoolEffects {
  @minLength(1) @maxLength(40) available:string;
 }
 model AllocationEffects {credit:CreditEffects;pool:PoolEffects;}
 model AllocationResult {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string;
  effects:AllocationEffects;
 }
 @route("/api/allocate-credit") @post @behavior("atomicCommand","CreditCase") @capability("credit.command")
 @atomicCommand("{\"version\":\"atomic-command/v1\",\"name\":\"allocate_credit\",\"scopeEntity\":\"Branch\",\"parameters\":[{\"name\":\"case_id\",\"type\":\"id\"},{\"name\":\"pool_id\",\"type\":\"id\"}],\"resources\":[{\"alias\":\"credit\",\"entity\":\"CreditCase\",\"scope\":\"branch\",\"parameter\":\"case_id\",\"fields\":[\"state\",\"amount\",\"allocated\",\"pool\"]},{\"alias\":\"pool\",\"entity\":\"CashPool\",\"scope\":\"branch\",\"parameter\":\"pool_id\",\"fields\":[\"available\"]}],\"links\":[{\"from\":\"credit\",\"field\":\"pool\",\"to\":\"pool\"}],\"guards\":[{\"op\":\"eq\",\"a\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"state\"},\"b\":{\"op\":\"text\",\"value\":\"approved\"}},{\"op\":\"eq\",\"a\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"allocated\"},\"b\":{\"op\":\"integer\",\"value\":\"0\"}},{\"op\":\"gte\",\"a\":{\"op\":\"field\",\"row\":\"pool\",\"field\":\"available\"},\"b\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}}],\"effects\":[{\"row\":\"credit\",\"field\":\"state\",\"value\":{\"op\":\"text\",\"value\":\"active\"}},{\"row\":\"credit\",\"field\":\"allocated\",\"value\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}},{\"row\":\"pool\",\"field\":\"available\",\"value\":{\"op\":\"sub\",\"a\":{\"op\":\"field\",\"row\":\"pool\",\"field\":\"available\"},\"b\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}}}]}")
 op allocateCredit(@body input:AllocationInput):AllocationResult | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 @route("/health") @get @behavior("health","Branch") @capability("public")
 op health():Health;
}

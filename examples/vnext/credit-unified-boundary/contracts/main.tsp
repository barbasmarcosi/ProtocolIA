import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Native contract boundary only. No route is generated until authenticated
// command authority and protected persistence are implemented and verified.
@service(#{title:"Synthetic unified credit composition"})
namespace UnifiedCreditBoundary {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 model Health {status:string;}
 enum AllocationState { approved:"approved", active:"active", closed:"closed" }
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
  state:AllocationState;
  @encode(string) @exactDecimal(13,0,"1","1000000000000") amount:decimal;
  @encode(string) @exactDecimal(13,0,"0","1000000000000") allocated:decimal;
  @minValue(1) @maxValue(60) count:int32;
  @minValue(1) @maxValue(90) period:int32;
  @minValue(0) @maxValue(1000) rate:int32;
  @minValue(0) @maxValue(100000000) fee:int32;
  @minValue(0) @maxValue(100000) day:int32;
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
 model AppendRow0 {
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) number:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) principal:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) interest:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) fee:string;
 }
 model AppendRow1 {
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) account_code:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) signed_amount:string;
 }
 model AppendCollections {
  @minItems(1) @maxItems(60) installment:AppendRow0[];
  @minItems(1) @maxItems(2) posting:AppendRow1[];
 }
 model AllocationResult {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string;
  effects:AllocationEffects;
  collections:AppendCollections;
 }
 @route("/api/disburse-credit") @post @behavior("atomicCommand","CreditCase") @capability("credit.command")
 @atomicCommand("{\"version\":\"atomic-command/v3\",\"name\":\"disburse_credit\",\"scopeEntity\":\"Branch\",\"parameters\":[{\"name\":\"case_id\",\"type\":\"id\"},{\"name\":\"pool_id\",\"type\":\"id\"}],\"resources\":[{\"alias\":\"credit\",\"entity\":\"CreditCase\",\"scope\":\"branch\",\"parameter\":\"case_id\",\"fields\":[\"state\",\"amount\",\"allocated\",\"pool\",\"count\",\"period\",\"rate\",\"fee\",\"day\"]},{\"alias\":\"pool\",\"entity\":\"CashPool\",\"scope\":\"branch\",\"parameter\":\"pool_id\",\"fields\":[\"available\"]}],\"links\":[{\"from\":\"credit\",\"field\":\"pool\",\"to\":\"pool\"}],\"guards\":[{\"op\":\"eq\",\"a\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"state\"},\"b\":{\"op\":\"text\",\"value\":\"approved\"}},{\"op\":\"eq\",\"a\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"allocated\"},\"b\":{\"op\":\"integer\",\"value\":\"0\"}},{\"op\":\"gte\",\"a\":{\"op\":\"field\",\"row\":\"pool\",\"field\":\"available\"},\"b\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}}],\"effects\":[{\"row\":\"credit\",\"field\":\"state\",\"value\":{\"op\":\"text\",\"value\":\"active\"}},{\"row\":\"credit\",\"field\":\"allocated\",\"value\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}},{\"row\":\"pool\",\"field\":\"available\",\"value\":{\"op\":\"sub\",\"a\":{\"op\":\"field\",\"row\":\"pool\",\"field\":\"available\"},\"b\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}}}],\"appends\":[{\"collection\":\"installment\",\"projection\":{\"version\":\"exact-table/v1\",\"parameters\":[{\"name\":\"principal\",\"min\":\"1\",\"max\":\"1000000000000\"},{\"name\":\"count\",\"min\":\"1\",\"max\":\"60\"},{\"name\":\"period\",\"min\":\"1\",\"max\":\"90\"},{\"name\":\"rate\",\"min\":\"0\",\"max\":\"1000\"},{\"name\":\"fee\",\"min\":\"0\",\"max\":\"100000000\"},{\"name\":\"day\",\"min\":\"0\",\"max\":\"100000\"}],\"count\":\"count\",\"guards\":[{\"op\":\"lte\",\"a\":{\"op\":\"add\",\"a\":{\"op\":\"param\",\"name\":\"day\"},\"b\":{\"op\":\"mul\",\"a\":{\"op\":\"param\",\"name\":\"count\"},\"b\":{\"op\":\"param\",\"name\":\"period\"}}},\"b\":{\"op\":\"literal\",\"value\":\"100000\"}}],\"columns\":[{\"name\":\"number\",\"min\":\"1\",\"max\":\"60\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}}},{\"name\":\"day\",\"min\":\"0\",\"max\":\"100000\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"param\",\"name\":\"day\"},\"b\":{\"op\":\"mul\",\"a\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}},\"b\":{\"op\":\"param\",\"name\":\"period\"}}}},{\"name\":\"principal\",\"min\":\"0\",\"max\":\"1000000000000\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"div\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"sub\",\"a\":{\"op\":\"min\",\"a\":{\"op\":\"rem\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}}},\"b\":{\"op\":\"min\",\"a\":{\"op\":\"rem\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"index\"}}}}},{\"name\":\"interest\",\"min\":\"0\",\"max\":\"100000000000\",\"expression\":{\"op\":\"half_up\",\"a\":{\"op\":\"mul\",\"a\":{\"op\":\"sub\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"add\",\"a\":{\"op\":\"mul\",\"a\":{\"op\":\"div\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"index\"}},\"b\":{\"op\":\"min\",\"a\":{\"op\":\"rem\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"index\"}}}},\"b\":{\"op\":\"param\",\"name\":\"rate\"}},\"b\":{\"op\":\"literal\",\"value\":\"10000\"}}},{\"name\":\"fee\",\"min\":\"0\",\"max\":\"100000000\",\"expression\":{\"op\":\"mul\",\"a\":{\"op\":\"param\",\"name\":\"fee\"},\"b\":{\"op\":\"max\",\"a\":{\"op\":\"literal\",\"value\":\"0\"},\"b\":{\"op\":\"sub\",\"a\":{\"op\":\"literal\",\"value\":\"1\"},\"b\":{\"op\":\"index\"}}}}}]},\"bindings\":{\"principal\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"},\"count\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"count\"},\"period\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"period\"},\"rate\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"rate\"},\"fee\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"fee\"},\"day\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"day\"}},\"invariants\":[{\"column\":\"principal\",\"equals\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}}]},{\"collection\":\"posting\",\"projection\":{\"version\":\"exact-table/v1\",\"parameters\":[{\"name\":\"count\",\"min\":\"2\",\"max\":\"2\"},{\"name\":\"amount\",\"min\":\"1\",\"max\":\"1000000000000\"}],\"count\":\"count\",\"guards\":[],\"columns\":[{\"name\":\"account_code\",\"min\":\"1\",\"max\":\"2\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}}},{\"name\":\"signed_amount\",\"min\":\"-1000000000000\",\"max\":\"1000000000000\",\"expression\":{\"op\":\"mul\",\"a\":{\"op\":\"param\",\"name\":\"amount\"},\"b\":{\"op\":\"sub\",\"a\":{\"op\":\"literal\",\"value\":\"1\"},\"b\":{\"op\":\"mul\",\"a\":{\"op\":\"literal\",\"value\":\"2\"},\"b\":{\"op\":\"index\"}}}}}]},\"bindings\":{\"count\":{\"op\":\"integer\",\"value\":\"2\"},\"amount\":{\"op\":\"field\",\"row\":\"credit\",\"field\":\"amount\"}},\"invariants\":[{\"column\":\"signed_amount\",\"equals\":{\"op\":\"integer\",\"value\":\"0\"}}]}],\"composition\":{\"version\":\"stream-composition/v1\",\"stream\":{\"resource\":\"credit\",\"day\":\"day\",\"state\":\"state\",\"initial\":\"approved\",\"active\":\"active\",\"settled\":\"closed\",\"principal\":\"amount\",\"allocated\":\"allocated\"},\"balance\":{\"resource\":\"pool\",\"amount\":\"available\"},\"demand\":{\"collection\":\"installment\",\"ordinal\":\"number\",\"day\":\"day\",\"components\":[\"principal\",\"interest\",\"fee\"],\"priority\":[\"fee\",\"interest\",\"principal\"],\"principal\":\"principal\"},\"journal\":{\"collection\":\"posting\",\"accountColumn\":\"account_code\",\"amountColumn\":\"signed_amount\",\"debitCode\":\"1\",\"creditCode\":\"2\",\"accounts\":{\"supply\":\"CASH\",\"principal\":\"RECEIVABLE\",\"interest\":\"INTEREST\",\"fee\":\"FEES\"},\"equity\":\"EQUITY\"},\"limits\":{\"maxEvents\":1024,\"maxStreams\":1000},\"routes\":{\"payment\":{\"operation\":\"recordPayment\",\"capability\":\"credit.pay.command\"},\"reversal\":{\"operation\":\"reversePayment\",\"capability\":\"credit.reverse.command\"},\"close\":{\"operation\":\"closeDay\",\"capability\":\"branch.close.command\"}}}}")
 op disburseCredit(@body input:AllocationInput):AllocationResult | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 model PaymentInput {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) stream:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) amount:string;
 }
 model ReversalInput {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) stream:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) target:string;
 }
 model CloseInput {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
 }
 model EventReceipt {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) sequence:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) cash:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) outstanding:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) received:string;
 }
 model CloseReceipt {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) next_day:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) cash:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) outstanding:string;
 }
 @route("/api/payments") @post @behavior("streamPayment","CreditCase") @capability("credit.pay.command")
 op recordPayment(@body input:PaymentInput):EventReceipt | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 @route("/api/reversals") @post @behavior("streamReversal","CreditCase") @capability("credit.reverse.command")
 op reversePayment(@body input:ReversalInput):EventReceipt | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 @route("/api/close-day") @post @behavior("streamClose","Branch") @capability("branch.close.command")
 op closeDay(@body input:CloseInput):CloseReceipt | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 @route("/health") @get @behavior("health","Branch") @capability("public")
 op health():Health;
}

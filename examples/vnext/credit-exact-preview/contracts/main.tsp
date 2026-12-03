import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Isolated synthetic master-data fixture only: no lending, fee,
 // balance, branch-sensitive PII or money command. NOT the full C01 gate.
@service(#{title:"Credit grand challenge — safe foundation only"})
namespace CreditFoundation {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 model Health {status:string;}
 @entity @view("Sucursales de prueba")
 model Branch {
   @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
   @minLength(1) @maxLength(120) name:string;
 }
 model BranchInput {
   @minLength(1) @maxLength(40) code:string;
   @minLength(1) @maxLength(120) name:string;
 }
 model BranchPage {items:Branch[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/branches") @post @behavior("create","Branch") @capability("branches.write")
 op createBranch(@body input:BranchInput):{@statusCode _:201;@body item:Branch;} | Invalid | Conflict | Unauthenticated | Forbidden;
 @route("/api/branches/{code}") @get @behavior("get","Branch") @capability("branches.read")
 op getBranch(@path code:string):Branch | Missing | Unauthenticated | Forbidden;
 @route("/api/branches") @get @behavior("listPage","Branch") @capability("branches.read")
 op listBranch(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):BranchPage | Invalid | Unauthenticated | Forbidden;
 @entity @view("Clientes ficticios")
 model SyntheticCustomer {
   @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
   @reference("Branch","restrict") @minLength(1) @maxLength(40) branchCode:string;
   @minLength(1) @maxLength(120) displayName:string;
 }
 model SyntheticCustomerInput {
   @minLength(1) @maxLength(40) code:string;
   @minLength(1) @maxLength(40) branchCode:string;
   @minLength(1) @maxLength(120) displayName:string;
 }
 model SyntheticCustomerPage {items:SyntheticCustomer[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/customers") @post @behavior("create","SyntheticCustomer") @capability("customers.write")
 op createSyntheticCustomer(@body input:SyntheticCustomerInput):{@statusCode _:201;@body item:SyntheticCustomer;} | Invalid | Conflict | Unauthenticated | Forbidden;
 @route("/api/customers/{code}") @get @behavior("get","SyntheticCustomer") @capability("customers.read")
 op getSyntheticCustomer(@path code:string):SyntheticCustomer | Missing | Unauthenticated | Forbidden;
 @route("/api/customers") @get @behavior("listPage","SyntheticCustomer") @capability("customers.read")
 op listSyntheticCustomer(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SyntheticCustomerPage | Invalid | Unauthenticated | Forbidden;
 @entity @view("Borradores de políticas")
 model LoanPolicyDraft {
   @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
   @minLength(1) @maxLength(120) name:string;
   @minValue(1) @maxValue(60) installments:int32;
   @minValue(1) @maxValue(90) periodDays:int32;
   @minValue(0) @maxValue(1000) rateBps:int32;
 }
 model LoanPolicyDraftInput {
   @minLength(1) @maxLength(40) code:string;
   @minLength(1) @maxLength(120) name:string;
   @minValue(1) @maxValue(60) installments:int32;
   @minValue(1) @maxValue(90) periodDays:int32;
   @minValue(0) @maxValue(1000) rateBps:int32;
 }
 model LoanPolicyDraftPage {items:LoanPolicyDraft[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/loan-policy-drafts") @post @behavior("create","LoanPolicyDraft") @capability("policies.write")
 op createLoanPolicyDraft(@body input:LoanPolicyDraftInput):{@statusCode _:201;@body item:LoanPolicyDraft;} | Invalid | Conflict | Unauthenticated | Forbidden;
 @route("/api/loan-policy-drafts/{code}") @get @behavior("get","LoanPolicyDraft") @capability("policies.read")
 op getLoanPolicyDraft(@path code:string):LoanPolicyDraft | Missing | Unauthenticated | Forbidden;
 @route("/api/loan-policy-drafts") @get @behavior("listPage","LoanPolicyDraft") @capability("policies.read")
 op listLoanPolicyDraft(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):LoanPolicyDraftPage | Invalid | Unauthenticated | Forbidden;
 @route("/health") @get @behavior("health","Branch") @capability("public")
 op health():Health;

 // Preview only, no persisted loan or financial effects.
 model SchedulePreviewInput {
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) principal:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) count:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) period:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) rate:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) fee:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
 }
 model SchedulePreviewRow {
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) number:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) day:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) principal:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) interest:string;
   @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) fee:string;
 }
 model SchedulePreviewResult {
   @minItems(1) @maxItems(256) items:SchedulePreviewRow[];
 }
 @route("/api/schedule-preview") @post @behavior("exactTablePreview","LoanPolicyDraft") @capability("policies.read")
 @exactTable("{\"version\":\"exact-table/v1\",\"parameters\":[{\"name\":\"principal\",\"min\":\"1\",\"max\":\"1000000000000\"},{\"name\":\"count\",\"min\":\"1\",\"max\":\"60\"},{\"name\":\"period\",\"min\":\"1\",\"max\":\"90\"},{\"name\":\"rate\",\"min\":\"0\",\"max\":\"1000\"},{\"name\":\"fee\",\"min\":\"0\",\"max\":\"100000000\"},{\"name\":\"day\",\"min\":\"0\",\"max\":\"100000\"}],\"count\":\"count\",\"guards\":[{\"op\":\"lte\",\"a\":{\"op\":\"add\",\"a\":{\"op\":\"param\",\"name\":\"day\"},\"b\":{\"op\":\"mul\",\"a\":{\"op\":\"param\",\"name\":\"count\"},\"b\":{\"op\":\"param\",\"name\":\"period\"}}},\"b\":{\"op\":\"literal\",\"value\":\"100000\"}}],\"columns\":[{\"name\":\"number\",\"min\":\"1\",\"max\":\"60\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}}},{\"name\":\"day\",\"min\":\"0\",\"max\":\"100000\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"param\",\"name\":\"day\"},\"b\":{\"op\":\"mul\",\"a\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}},\"b\":{\"op\":\"param\",\"name\":\"period\"}}}},{\"name\":\"principal\",\"min\":\"0\",\"max\":\"1000000000000\",\"expression\":{\"op\":\"add\",\"a\":{\"op\":\"div\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"sub\",\"a\":{\"op\":\"min\",\"a\":{\"op\":\"rem\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"add\",\"a\":{\"op\":\"index\"},\"b\":{\"op\":\"literal\",\"value\":\"1\"}}},\"b\":{\"op\":\"min\",\"a\":{\"op\":\"rem\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"index\"}}}}},{\"name\":\"interest\",\"min\":\"0\",\"max\":\"100000000000\",\"expression\":{\"op\":\"half_up\",\"a\":{\"op\":\"mul\",\"a\":{\"op\":\"sub\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"add\",\"a\":{\"op\":\"mul\",\"a\":{\"op\":\"div\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"index\"}},\"b\":{\"op\":\"min\",\"a\":{\"op\":\"rem\",\"a\":{\"op\":\"param\",\"name\":\"principal\"},\"b\":{\"op\":\"param\",\"name\":\"count\"}},\"b\":{\"op\":\"index\"}}}},\"b\":{\"op\":\"param\",\"name\":\"rate\"}},\"b\":{\"op\":\"literal\",\"value\":\"10000\"}}},{\"name\":\"fee\",\"min\":\"0\",\"max\":\"100000000\",\"expression\":{\"op\":\"mul\",\"a\":{\"op\":\"param\",\"name\":\"fee\"},\"b\":{\"op\":\"max\",\"a\":{\"op\":\"literal\",\"value\":\"0\"},\"b\":{\"op\":\"sub\",\"a\":{\"op\":\"literal\",\"value\":\"1\"},\"b\":{\"op\":\"index\"}}}}}]}")
 op previewSchedule(@body input:SchedulePreviewInput):SchedulePreviewResult | Invalid | Unauthenticated | Forbidden;
}

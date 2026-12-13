import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S22b exact decimal sums: an expense report, its lines and their categories. Synthetic.
@service(#{title:"S22b expense report view"})
namespace ViewExpenseReport {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity model Report { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) owner:string; filedAt:utcDateTime; @encode(string) @exactDecimal(10,2,"0.00","100000.00") allowance:decimal; }
 model ReportInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) owner:string; filedAt:utcDateTime; @encode(string) @exactDecimal(10,2,"0.00","100000.00") allowance:decimal; }
 model ReportPage {items:Report[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/reports") @post @behavior("create","Report") @capability("reports.write")
 op createReport(@body input:ReportInput):{@statusCode _:201;@body result:Report;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/reports/{code}") @get @behavior("get","Report") @capability("reports.read")
 op getReport(@path code:string):Report|Missing|Unauthorized|Forbidden;
 @route("/api/reports") @get @behavior("listPage","Report") @capability("reports.read")
 op listReport(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ReportPage|Invalid|Unauthorized|Forbidden;

 @entity model Category { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) label:string; @encode(string) @exactDecimal(10,2,"0.00","100000.00") budget:decimal; }
 model CategoryInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) label:string; @encode(string) @exactDecimal(10,2,"0.00","100000.00") budget:decimal; }
 model CategoryPage {items:Category[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/categories") @post @behavior("create","Category") @capability("categories.write")
 op createCategory(@body input:CategoryInput):{@statusCode _:201;@body result:Category;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/categories/{code}") @get @behavior("get","Category") @capability("categories.read")
 op getCategory(@path code:string):Category|Missing|Unauthorized|Forbidden;
 @route("/api/categories") @get @behavior("listPage","Category") @capability("categories.read")
 op listCategory(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CategoryPage|Invalid|Unauthorized|Forbidden;

 @entity model Expense { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Report","restrict") @minLength(1) @maxLength(30) reportCode:string; @reference("Category","restrict") @minLength(1) @maxLength(30) categoryCode:string; @minValue(1) @maxValue(100000) position:int32; @encode(string) @exactDecimal(10,2,"0.01","50000.00") amount:decimal; spentAt:utcDateTime; }
 model ExpenseInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) reportCode:string; @minLength(1) @maxLength(30) categoryCode:string; @minValue(1) @maxValue(100000) position:int32; @encode(string) @exactDecimal(10,2,"0.01","50000.00") amount:decimal; spentAt:utcDateTime; }
 model ExpensePage {items:Expense[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/expenses") @post @behavior("create","Expense") @capability("expenses.write")
 op createExpense(@body input:ExpenseInput):{@statusCode _:201;@body result:Expense;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/expenses/{code}") @get @behavior("get","Expense") @capability("expenses.read")
 op getExpense(@path code:string):Expense|Missing|Unauthorized|Forbidden;
 @route("/api/expenses") @get @behavior("listPage","Expense") @capability("expenses.read")
 op listExpense(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ExpensePage|Invalid|Unauthorized|Forbidden;

 model ExpenseItem { position:int32; label:string; @encode(string) amount:decimal; spentAt:utcDateTime; }
 model LargestExpense { position:int32; @encode(string) amount:decimal; label:string; }
 model ReportViewBody { code:string; owner:string; filedAt:utcDateTime; @encode(string) allowance:decimal; largest:LargestExpense|null; expenses:ExpenseItem[]; @encode(string) total:decimal; @encode(string) budgets:decimal; categories:int32; }
 model ReportView { report:ReportViewBody; }
 // Total adds every expense exactly; budgets adds each distinct category once.
 @route("/api/reports/{code}/view") @get @behavior("view","Report") @readResponse("report","code,owner,filedAt,allowance")
 @readNested("largest","Expense","reportCode","position,amount,categoryCode.label","amount","desc","first")
 @readCollection("expenses","Expense","reportCode","position,categoryCode.label,amount,spentAt","position","asc","all")
 @readAggregate("total","sum","Expense","reportCode","amount")
 @readAggregate("budgets","sumDistinct","Expense","reportCode","categoryCode.budget")
 @readAggregate("categories","countDistinct","Expense","reportCode","categoryCode")
 @capability("reports.read")
 op reportView(@path code:string):ReportView|Missing|Invalid|Unauthorized|Forbidden;

 @route("/health") @get @behavior("health","Report") @capability("public") op health():Health;
}

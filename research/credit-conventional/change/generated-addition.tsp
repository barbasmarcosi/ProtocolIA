 model RepaymentEvidenceRow { @minLength(1) @maxLength(40) command:string; @minLength(1) @maxLength(40) actor:string; @minLength(1) @maxLength(40) account_code:string; @minLength(1) @maxLength(40) signed_amount:string; }
 model RepaymentEvidencePage { @maxItems(50) items:RepaymentEvidenceRow[]; hasMore:boolean; }
 @route("/api/credit-cases/{id}/repayment-postings") @get @behavior("atomicHistory","CreditCase","repay_credit","payment_posting") @capability("cases.read")
 op repaymentEvidence(@path @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) id:string,@query @minValue(1) @maxValue(50) limit:int32,@query @minValue(0) @maxValue(1000000) offset:int32):RepaymentEvidencePage | Invalid | Unauthenticated | Forbidden | Missing;

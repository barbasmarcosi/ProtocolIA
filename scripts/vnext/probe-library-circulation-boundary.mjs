import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {uniqueWhenSql} from '../../packages/adapters/conditional-uniqueness.mjs';

// A minimal compiler control, not a circulation application. No unsafe
// checkout endpoint is deployed. The SQL witness is run on a disposable DB.
const source=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Conditional uniqueness boundary"})
namespace BoundaryControl {
 @entity @uniqueWhen("copyCode,memberCode","status","active")
 model Loan {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @minLength(1) @maxLength(40) copyCode:string;
  @minLength(1) @maxLength(40) memberCode:string;
  @minValue(0) @maxValue(3) renewals:int32;
  @minValue(0) dueDay:int32;
  @initial("pending") status:string;
 }
 model LoanInput {
  @minLength(1) @maxLength(40) id:string;
  @minLength(1) @maxLength(40) copyCode:string;
  @minLength(1) @maxLength(40) memberCode:string;
  @minValue(0) @maxValue(3) renewals:int32;
  @minValue(0) dueDay:int32;
 }
 model LoanPage {items:Loan[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @route("/api/loans") @post @behavior("create","Loan") @capability("loans.write")
 op createLoan(@body input:LoanInput):{@statusCode _:201;@body item:Loan;} | Invalid | Conflict | Unauthorized | Forbidden;
 @route("/api/loans/{id}") @get @behavior("get","Loan") @capability("loans.read")
 op getLoan(@path id:string):Loan | Missing | Unauthorized | Forbidden;
 @route("/api/loans") @get @behavior("listPage","Loan") @capability("loans.read")
 op listLoans(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):LoanPage | Invalid | Unauthorized | Forbidden;
 @route("/api/loans/{id}/activate") @post @behavior("transition","Loan","status")
 @transition("pending","active") @audit("status") @capability("loans.write")
 op activate(@path id:string):Loan | Invalid | Conflict | Missing | Unauthorized | Forbidden;
 @route("/api/loans/{id}/return") @post @behavior("transition","Loan","status")
 @transition("active","returned") @audit("status") @capability("loans.write")
 op returnLoan(@path id:string):Loan | Invalid | Conflict | Missing | Unauthorized | Forbidden;
}
`;
const config=readFileSync('examples/vnext/cocome-normalized-composition/tspconfig.yaml','utf8');
function compile(text,diagnostic){
 const dir=mkdtempSync(resolve('examples/vnext/.library-boundary-'));
 try{
  mkdirSync(join(dir,'contracts'));writeFileSync(join(dir,'contracts/main.tsp'),text);writeFileSync(join(dir,'tspconfig.yaml'),config);
  const result=spawnSync(resolve('node_modules/.bin/tsp'),['compile',dir],{encoding:'utf8',timeout:60000});
  if(result.error)throw result.error;
  const log=(result.stdout??'')+(result.stderr??'');
  if(diagnostic){assert.notEqual(result.status,0,log);assert.ok(log.includes('protocolia-'+diagnostic),log);console.log('EXPECTED_REJECTION '+diagnostic);return;}
  assert.equal(result.status,0,log);
  return JSON.parse(readFileSync(join(dir,'tsp-output/@protocolia/compiler/ir.json'),'utf8'));
 }finally{rmSync(dir,{recursive:true,force:true});}
}
const ir=compile(source);
const entity=ir.entities.find(e=>e.name==='Loan');
assert.deepEqual(entity.uniqueWhen,{fields:['copyCode','memberCode'],stateField:'status',activeState:'active'});
const [index]=uniqueWhenSql(entity,ir.operations);
assert.equal(index,"CREATE UNIQUE INDEX uq_loan_active ON loan (copy_code,member_code) WHERE status = 'active';");
function mutate(from,to,diagnostic){assert.ok(source.includes(from));compile(source.replace(from,to),diagnostic);}
mutate('@uniqueWhen("copyCode,memberCode","status","active")','@uniqueWhen("copyCode","status","active")','invalid-unique-when');
mutate('@initial("pending")','@initial("active")','invalid-unique-when');
mutate('@transition("active","returned")','@transition("pending","returned")','unique-when-lifecycle');
mutate('op activate(@path id:string)','op activate(@path id:string,@body input:LoanInput)','invalid-transition');
mutate('@transition("active","returned")','@transition("active","returned") @patchTogether("renewals,dueDay")','orphan-patch-together');
const changed=structuredClone(entity);changed.uniqueWhen.fields=['copyCode'];
assert.throws(()=>uniqueWhenSql(changed,ir.operations),/Unsupported partial business uniqueness/);
const out=process.argv[2];assert.ok(out);
// Execute the actual emitted index, not an invented weaker substitute.
// Same pair conflicts, distinct members on the same physical copy do not.
writeFileSync(out,[
 'BEGIN;',
 'CREATE TEMP TABLE loan (id text PRIMARY KEY, copy_code text NOT NULL, member_code text NOT NULL, status text NOT NULL);',
 index,
 "INSERT INTO loan VALUES ('A','COPY1','MEMBER1','active');",
 "DO $$ BEGIN BEGIN INSERT INTO loan VALUES ('B','COPY1','MEMBER1','active'); RAISE EXCEPTION 'expected conflict'; EXCEPTION WHEN unique_violation THEN NULL; END; END $$;",
 "INSERT INTO loan VALUES ('C','COPY1','MEMBER2','active');",
 "DO $$ BEGIN IF (SELECT count(*) FROM loan WHERE copy_code='COPY1' AND status='active')<>2 THEN RAISE EXCEPTION 'witness absent'; END IF; END $$;",
 'ROLLBACK;'
].join('\n')+'\n',{flag:'wx'});
console.log('LIBRARY_COMPILER_BOUNDARY_PASS (positive control, five exact diagnostic rejections, independent adapter guard, compound-index SQL witness emitted; no circulation case accepted)');

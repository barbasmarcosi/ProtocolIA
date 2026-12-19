import {Controller,Get,Post,Inject,Injectable,Module,NestModule,RequestMapping,RequestMethod,Req,Res} from "@nestjs/common";
import {NestFactory} from "@nestjs/core";
import {NestExpressApplication} from "@nestjs/platform-express";
import {createHash,createHmac,pbkdf2,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {promisify} from "node:util";
import {AsyncLocalStorage} from "node:async_hooks";
import {createRemoteJWKSet,jwtVerify} from "jose";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {Pool,type PoolClient} from "pg";
import {installBff,installBffSecurityHeaders} from "./BffSession";
import {verifyProviderEnvelope,parseSandboxProviderKeys} from "./ProviderWebhookVerifier";
import "reflect-metadata";
import contract from "./manifest.json";

// S26 local accounts. Passwords are kept only as salted PBKDF2-SHA256 hashes
// (the same format in both generated runtimes); sessions use a short HS256
// token signed with PROTOCOLIA_ACCOUNT_SECRET and are revoked with the account.
const PBKDF2_ITERATIONS=600000;
const derive=promisify(pbkdf2);
const b64url=(b:Buffer)=>b.toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function hashPassword(password:string):Promise<string>{
  const salt=randomBytes(16),key=await derive(password,salt,PBKDF2_ITERATIONS,32,"sha256");
  return "pbkdf2-sha256$"+PBKDF2_ITERATIONS+"$"+salt.toString("base64")+"$"+key.toString("base64");
}
async function verifyPassword(password:string,stored:string|undefined):Promise<boolean>{
  // Unknown accounts still pay for one derivation, so timing does not reveal them.
  const parts=(stored??"pbkdf2-sha256$"+PBKDF2_ITERATIONS+"$AAAAAAAAAAAAAAAAAAAAAA==$").split("$");
  const iterations=Number(parts[1]);
  if(parts.length!==4||parts[0]!=="pbkdf2-sha256"||!Number.isSafeInteger(iterations)||iterations<100000||iterations>10000000)return false;
  const expected=Buffer.from(parts[3],"base64"),key=await derive(password,Buffer.from(parts[2],"base64"),iterations,32,"sha256");
  return stored!==undefined&&expected.length===key.length&&timingSafeEqual(expected,key);
}
function accountSecret():Buffer{
  const secret=process.env.PROTOCOLIA_ACCOUNT_SECRET??"";
  if([...secret].length<32)throw Error("PROTOCOLIA_ACCOUNT_SECRET must have at least 32 characters");
  return Buffer.from(secret,"utf8");
}
function signAccountToken(subject:string):string{
  const now=Math.floor(Date.now()/1000);
  const head=b64url(Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})));
  const body=b64url(Buffer.from(JSON.stringify({sub:subject,iat:now,exp:now+86400,typ:"protocolia-account"})));
  return head+"."+body+"."+b64url(createHmac("sha256",accountSecret()).update(head+"."+body).digest());
}
function verifyAccountToken(token:string):string{
  const parts=token.split(".");
  if(parts.length!==3||parts.some(x=>!/^[A-Za-z0-9_-]+$/.test(x)))throw Error("token shape");
  const expected=createHmac("sha256",accountSecret()).update(parts[0]+"."+parts[1]).digest();
  const given=Buffer.from(parts[2].replace(/-/g,"+").replace(/_/g,"/"),"base64");
  if(given.length!==expected.length||!timingSafeEqual(given,expected))throw Error("signature");
  const head=JSON.parse(Buffer.from(parts[0],"base64").toString("utf8")),body=JSON.parse(Buffer.from(parts[1],"base64").toString("utf8"));
  const now=Math.floor(Date.now()/1000);
  if(head?.alg!=="HS256"||body?.typ!=="protocolia-account"||typeof body.sub!=="string"||!body.sub||body.sub.length>255||
     !Number.isSafeInteger(body.exp)||body.exp<=now||!Number.isSafeInteger(body.iat)||body.iat>now+30)throw Error("claims");
  return body.sub;
}
function accountPassword(value:unknown,field?:string,bounds:{min:number;max:number}={min:8,max:256}):string{
  const length=typeof value==="string"?[...value].length:0;
  if(typeof value!=="string"||length<bounds.min||length>bounds.max||value.includes("\u0000"))throw new Problem(400,"Password must have "+bounds.min+" to "+bounds.max+" characters",field?[{field,code:"invalid_format",wireCode:value==null||value===""?"blank":"invalid_format"}]:undefined);
  return value;
}

// GEN-6: structured values (embedded objects, lists, reference lists).
type ValueScalar={type:string;minLength?:number;maxLength?:number;pattern?:string;min?:number;max?:number;choices?:{value:string}[]};
type ValueProp=ValueScalar&{name:string;required:boolean;nullable:boolean;shape?:ValueProp[]};
type ValueSpec={kind:"object";shape:ValueProp[]}|{kind:"list";items:ValueScalar;maxItems:number;minItems?:number;distinct?:true};
type LinkPlan={field:string;read:string;mode:"existing"|"create";keyType:string;table:string;ownerColumn:string;targetColumn:string;positionColumn:string;
  ownerTable:string;ownerIdentity:string;targetTable:string;targetIdentity:string;targetType:string;targetKey:string;readCapability?:string;createCapability?:string};
type Field={name:string;column:string;value?:ValueSpec;link?:LinkPlan;serverIdentity?:true;default?:boolean|number|string;portableTimestamp?:boolean;serverTimestamp?:true|"update";allowEmptyText?:boolean;ownerManaged?:boolean;ownerScope?:"writes";readCapability?:string;type:string;required:boolean;nullable:boolean;unique:boolean;computedSum?:string[];computedProduct?:[string,string];computedRoundedProduct?:{left:string;right:string;mode:"half_up"};computedDiscountedTotal?:{price:string;quantity:string;discount:string;mode:"half_up"};min?:number;max?:number;minLength?:number;maxLength?:number;pattern?:string;choices?:Array<{value:string;label:string}>;reference?:{target:string;onDelete:string};initial?:string;fixedInitial?:boolean;requiredWhen?:{field:string;equals:string};forbidWhen?:{field:string;equals:string};decimal?:{precision:number;scale:number;min?:string;max?:string};afterField?:string;greaterThanField?:string};
type Entity={name:string;table:string;publicIdentity:string;identityColumn:string;fields:Field[];sharedAccess?:SharedLevel&{named:NamedRow[];tree?:SharedTree;callerLevel?:string;hidden?:Record<string,number>};ownerComposition?:{createReads:{field:string;capability:string}[];namedRows?:NamedRow[];override?:string};transitionStates?:string[];versioned?:boolean;localAccountOwner?:boolean;resourceAlias?:{field:string;column:string;source:string;digestPrefixMax?:number;ownerDenial?:"forbidden"};resourceTags?:{name:string;maximum:number;maxLength:number;catalog:string;link:string};
 derivedReference?:{key:string;table:string;identity:string;readCapability:string;fields:string[];columns:string[]};
 review?:{column:string;read:string;decide:string};
 ownerRelation?:{field:string;parentTable:string;parentKey:string;parentOwnerColumn:string;parentReadCapability:string}};
type Reserve={stockTable:string;stockKeyColumn:string;availableColumn:string;referenceField:string;quantityField:string;stockWriteCapability:string};
type MoveUnits={stockTable:string;stockKeyColumn:string;availableColumn:string;sourceField:string;targetField:string;quantityField:string;maxBalance:number;parentWriteCapability:string};
type MoveBatch={stockTable:string;stockKeyColumn:string;availableColumn:string;maxBalance:number;parentWriteCapability:string;legs:{sourceField:string;targetField:string;quantityField:string}[]};
type CreateDetails={childEntity:string;parentField:string;rowsField:string;maxRows:number;childWriteCapability:string;versioned?:boolean;closeField?:string;closeState?:string;chargeAmountField?:string;chargeTotalField?:string};
type ReverseUnits={stockTable:string;stockKeyColumn:string;availableColumn:string;sourceColumn:string;targetColumn:string;amountColumn:string;maxBalance:number;parentWriteCapability:string};
type ExactDebit={balanceTable:string;balanceKey:string;balanceColumn:string;referenceField:string;amountField:string;parentWriteCapability:string};
type ExactReverse=ExactDebit&{referenceColumn:string;amountColumn:string;maxBalance:string};
type Release={stockTable:string;stockKeyColumn:string;availableColumn:string;referenceColumn:string;amountColumn:string;stockWriteCapability:string};
type QueryFilter={name:string;expression?:string;comparator?:string;predicate?:string;type:string;minLength:number|null;maxLength:number|null;min:number|null;max:number|null;pattern:string|null;choices?:string[];group?:string;default?:string};
// GEN-4: a parent or a link named on the path; resolve uses :parent, member :id and :parent.
type PathKey={type:string;minLength:number|null;maxLength:number|null;min:number|null;max:number|null;pattern:string|null};
type QueryScope=PathKey&{name:string;resolve:string;predicate:string};
type ParentScope=PathKey&{parameter:string;field:string;column:string;requiredRead:string[];resolve:string;member?:string};
type QuerySpec={requiredRead:string[];projection:string;source:string;order:string;filters:QueryFilter[];scope?:QueryScope;
  sortable?:{name:string;fields:Record<string,string>;tie:string;max:number};access?:{function:string;column:string}};
type RelatedSum={sqlNest:string;sqlSpring:string;childReadCapability:string};
type ExactReconciliation=RelatedSum&{openingField:string;availableField:string;chargeSources:string[];serverOnly?:boolean;
  adjustmentJournal?:{table:string;parentTable:string;parentColumn:string;precision:number;scale:number;max:string}};
type PricedDocument={functionName:string;scope:string;tender:string;rows:string;catalogRef:string;units:string;catalogWrite:string;requiredRead:string[];expectedPrice:string};
type FrozenReceipt={functionName:string;order:string;version:string|null;confirmation:string;required:string[]};
type GroupedStock={sqlNest:string;requiredRead:string[]};
type GroupedPlacement={functionName:string;batch:string;store:string;required:string[]};
type ExactBound={name:string;min:string;max:string};
type ExactTable={sql:string;parameters:ExactBound[];columns:ExactBound[];count:string};
type SelectedParameter={name:string;type:"string"|"int32";minLength?:number;maxLength?:number;min?:number;max?:number};
type WirePage={index:string;size:string;base:0|1;indexMax:number;sizeMin:number;sizeMax:number;sizeDefault:number;items:string;number?:string;sizeField?:string;total?:string;pages?:string;first?:string;last?:string};
// F2: a referenced row the writer must be allowed to write (its owner or the override).
type NamedRow={field:string;column:string;lock:string;override?:string;need?:number};
// GEN-5: a write guarded by row ownership, run in one transaction.
type GuardedWrite={entity:string;table:string;identity:string;identityType:string;mode:"edit"|"transition"|"delete";
  fields?:{name:string;column:string;type:string}[];replace?:boolean;referenceReads?:{field:string;capability:string}[];namedRows?:NamedRow[];
  field?:string;fieldType?:string;from?:unknown;to?:unknown;owner?:{column:string;denial:403|404;override?:string;parent?:{sql:string}};access?:SharedLevel&{need:number;read?:number};lock:string;write?:string};
// F2: the access level of a row under shared access, computed by its schema function.
type SharedLevel={function:string;override?:string};
// F2: a hierarchy of shared records: moves serialized per kind, no cycle, bounded depth.
type SharedTree={field:string;column:string;lock:string;move:string};
type Operation={compute?:Compute;accessLevel?:{level:number;field?:string};document?:{function:string;rowsField?:string;childEntity?:string;maxRows?:number;derived:string[]};recompute?:{function:string};guardedWrite?:GuardedWrite;batch?:{of:string;mode:"edit"|"transition"|"delete";ids:string;changes?:string;max:number;identityType:"string"|"int32"};parentScope?:ParentScope;integerPath?:string[];pathIdentity?:{parameter:string;key:string};wirePage?:WirePage;wireAcknowledgment?:Record<string,string|number|boolean>;rankedTransaction?:{functionName:string;requiredCapabilities:string[]};accountProjection?:{table:string;accountTable:string;keyColumn:string;lookupColumn:string;lookup:string;membership:string;envelope:string;select:string};textRecords?:{fields:{name:string;codec?:"hhmm"|"hhmmInclusiveEnd"}[];tailWhen?:{field:string;equals:string};identityFrom?:string[];list:string;skipped:string;request:string};textExport?:{table:string;referenceColumn:string;identityColumn:string;requiredReads:string[];columns:{path:string;codec?:"hhmm"|"hhmmInclusiveEnd";column:string;join?:{table:string;alias:string;on:string;key:string}}[]}[];respondWith?:string;resourceChildren?:{table:string;resourceTable:string;resourceKey:string;alias:string;identity:string;single:string;body:string;maxLength:number;createStatus:number};resourceMembership?:{table:string;resourceTable:string;resourceKey:string;alias:string};projectedMutation?:boolean;editFields?:string[];password?:string;passwordBounds?:{min:number;max:number};signUpShape?:{fields:string[];required:string[];emptyToNull?:string[]};issueToken?:string;accountReply?:{fields?:string[];acknowledgment?:Record<string,string|number|boolean>};keyAvailability?:{parameter:string;response:string;minLength:number;maxLength:number;sql:string};accountAdmin?:{kind:"accountRole"|"accountDelete";keyParameter:string;status:200|204;acknowledgment?:Record<string,string|number|boolean>;value?:string;input?:string;roles?:string[];sql:Record<string,{text:string;params:string[]}>};accountLoginWire?:{loginInput?:string;loginColumns?:string[];tokenOnly?:boolean;schemeField?:string};requestEnvelope?:string;responseEnvelope?:string;reset?:{functionName:string;requiredWrites:string[]};precondition?:"ifMatch";selectedRead?:{alternatives:{sql:string;parameters:SelectedParameter[];position:"first"|"last"|"lowerMedian"|"only"|"windowed"}[];source:"query"|"body";requiredReads:string[]};principalIssuer?:string;relatedReadSql?:string;relatedReadCapabilities?:string[];relatedReadFilters?:{parameter:string;minLength:number;maxLength:number}[];responseMapping?:{envelope:string;fields:string[];count?:string};createIntegerBounds?:{field:string;min:number;max:number}[];ownedCollection?:{functionName:string;authorities:string[];input?:string};relatedDecrement?:{functionName:string;input:string;requiredRead:string[];difference?:{suppliedField:string;resultField:string}};batchIncrement?:{functionName:string};atomicHistory?:{sql:string;requiredRead:string[]};exactTable?:ExactTable;durationReport?:GroupedStock;groupedPlacement?:GroupedPlacement;groupedStock?:GroupedStock;frozenReceipt?:FrozenReceipt;pricedDocument?:PricedDocument;query?:QuerySpec;relatedSum?:RelatedSum;detailSum?:RelatedSum;exactReconciliation?:ExactReconciliation;name:string;method:string;wireMethod?:string;createdStatus?:200;path:string;entity:string;kind:string;capability:string;audit?:string[];reserve?:Reserve;moveUnits?:MoveUnits;moveBatch?:MoveBatch;createDetails?:CreateDetails;reverseBatch?:MoveBatch;reverseUnits?:ReverseUnits;release?:Release;exactDebit?:ExactDebit;exactReverse?:ExactReverse;field?:string;input?:string;from?:string;to?:string;inputMin?:number;inputMax?:number;limitDefault?:number;limitMin?:number;limitMax?:number;offsetDefault?:number;offsetMax?:number;errorBodies?:DeclaredErrorBody[]};
type AtomicCommand={name:string;functionName:string;parameters:{name:string;type:string}[];scopeColumns:Record<string,string>;requiredRead:string[]};
type Manifest={managedTransactionLogs?:Record<string,string>;managedContextEdits?:Record<string,string>;managedContextReassigns?:Record<string,string>;managedContextProfiles?:Record<string,string>;managedContextUpserts?:Record<string,string>;managedCatalogs?:Record<string,string>;managedRecords?:Record<string,string>;managedContextLists?:Record<string,string>;managedContextCreates?:Record<string,string>;managedContextTransitions?:Record<string,string>;managedContextReads?:Record<string,string>;managedIdentity?:{passwordMin:number;passwordMax:number;roleField:string;enabledField:string;administration:string;reset?:{secretLength:number;login:{field:string;min:number;max:number;pattern?:string}}};uiPagePaths?:string[];deferred?:{entity:string;functionName:string;requiredWrites:string[];clientDenied:string[];isolation?:"serializable"}[];account?:{entity:string;login:string;table:string;identityColumn:string;loginColumn:string;capabilities:string[];scheme:"Bearer"|"Token";identityMode?:"generated";roles?:{field:string;column:string;initial:string;grants:Record<string,string[]>;bootstrap?:string}};contextualReads?:Record<string,string>;atomicCommand?:AtomicCommand;atomicCommands?:AtomicCommand[];entities:Entity[];operations:Operation[];readCapabilities:string[];writeCapabilities:string[];auditCapabilities:string[];assignmentCapabilities:string[];fieldReadCapabilities?:string[];hasOverdueRules?:boolean;providerInboxEnabled?:boolean};
const spec=contract as Manifest;
// node-postgres emits an error on the pool when an idle connection dies.
// Register this before the first connection: pg evicts the failed client,
// and a later request can acquire a new one. Never replay an uncertain write.
function managedPool(config:ConstructorParameters<typeof Pool>[0]):Pool{
  const pool=new Pool(config);
  pool.on("error",(error:Error&{code?:string})=>{
    const code=typeof error.code==="string"&&/^[A-Z0-9_]{1,40}$/.test(error.code)?error.code:"UNKNOWN";
    console.warn("PROTOCOLIA_NEST_IDLE_DB_CONNECTION_LOST",code);
  });
  // A checked-out client emits its socket errors on itself, not on the pool.
  // Without a listener the process exits on an unhandled 'error' event when the
  // database dies mid-request. The pending query still rejects (and is answered
  // as unavailable); pg discards the broken client on release.
  pool.on("connect",client=>{
    client.on("error",(error:Error&{code?:string})=>{
      const code=typeof error.code==="string"&&/^[A-Z0-9_]{1,40}$/.test(error.code)?error.code:"UNKNOWN";
      console.warn("PROTOCOLIA_NEST_DB_CONNECTION_LOST",code);
    });
  });
  return pool;
}
type FieldIssue={field:string;code:string;wireCode?:string};
type RefusalCause="unauthenticated"|"forbidden"|"owner"|"missing"|"validation"|"conflict";
class Problem extends Error{
  // GEN-7: every independent field issue of one input, for a declared body
  // that lists issues; the other renderings keep the first issue only.
  allIssues?:FieldIssue[];
  constructor(public readonly status:number,message:string,public readonly issues?:FieldIssue[],public readonly refund?:number,public readonly refusal?:RefusalCause){super(message);}
}
// GEN-7: a refusal because the actor does not own the row.
function ownerRefusal(status:403|404=403):Problem{
  return new Problem(status,status===404?"Not found":"Forbidden",undefined,undefined,status===403?"owner":undefined);
}
// S27c: an external contract may declare the exact error body
// ({"errors":{"field":["message"]}}) and status of its refusals.
type DeclaredErrorBody={status:number;envelope:string;messages?:{key:string;message:string;code?:string}[];
  cause?:RefusalCause;fields?:{name:string;role?:"status"|"reason"|"message"|"path"|"timestamp"|"issues";value?:string|number|boolean}[]};
const DEFAULT_REFUSAL:Record<number,RefusalCause>={400:"validation",401:"unauthenticated",403:"forbidden",404:"missing",409:"conflict",422:"validation"};
const REASON_PHRASE:Record<number,string>={400:"Bad Request",401:"Unauthorized",403:"Forbidden",404:"Not Found",409:"Conflict",422:"Unprocessable Entity"};
// GEN-7: the shaped body that answers this refusal's cause, if declared.
function shapedErrorBody(declared:DeclaredErrorBody[]|undefined,error:Problem):DeclaredErrorBody|undefined{
  const cause=error.refusal??DEFAULT_REFUSAL[error.status];
  return cause?declared?.find(b=>b.fields&&b.cause===cause):undefined;
}
function shapedIssue(body:DeclaredErrorBody,issue:FieldIssue):string{
  const code=issue.wireCode??issue.code;
  const rule=body.messages?.find(m=>m.key===issue.field&&(m.code===code||m.code===issue.code))??body.messages?.find(m=>m.key==="*"&&(m.code===code||m.code===issue.code));
  return rule?.message??issue.field+" - "+code;
}
function sendShaped(res:any,body:DeclaredErrorBody,error:Problem):void{
  if(!body.fields!.length){res.status(body.status).end();return;}
  const out:Record<string,unknown>={};
  for(const f of body.fields!){
    if(f.role===undefined)out[f.name]=f.value;
    else if(f.role==="status")out[f.name]=body.status;
    else if(f.role==="reason")out[f.name]=REASON_PHRASE[body.status];
    else if(f.role==="message")out[f.name]=body.messages?.find(m=>m.key===f.name&&m.code===body.cause)?.message??error.message;
    else if(f.role==="path")out[f.name]=String(res.req?.originalUrl??res.req?.url??"").split("?")[0];
    else if(f.role==="timestamp")out[f.name]=new Date().toISOString();
    else{const all=error.allIssues??error.issues;out[f.name]=all?.length?all.map(i=>shapedIssue(body,i)):[error.message];}
  }
  res.status(body.status).json(out);
}
function declaredErrorBody(declared:DeclaredErrorBody[]|undefined,error:Problem):DeclaredErrorBody|undefined{
  declared=declared?.filter(b=>!b.fields);
  if(!declared?.length)return undefined;
  const exact=declared.find(b=>b.status===error.status);
  // A validation refusal is 400 internally; the contract may publish it as 422.
  if(exact)return exact;
  if(error.status===400)return declared.find(b=>b.status===422);
  return undefined;
}
function invalidField(field:Field,code:string,wireCode?:string):Problem{
  return new Problem(400,"Validation failed",[{field:field.name,code,...(wireCode?{wireCode}:{})}]);
}
function sendProblem(res:any,error:unknown,declared?:DeclaredErrorBody[],authCode?:string):void{
  if(error instanceof Problem){
    const shaped=shapedErrorBody(declared,error);
    if(shaped){sendShaped(res,shaped,error);return;}
    const external=declaredErrorBody(declared,error);
    if(external){
      // Each field name maps to its messages, exactly as the contract declares.
      const grouped:Record<string,string[]>=Object.create(null);
      for(const issue of error.issues??[]){
        const code=issue.wireCode??issue.code;
        const wire=external.messages?.find(m=>m.code===code&&m.key===issue.field)??external.messages?.find(m=>m.code===code&&m.key==="*")??external.messages?.find(m=>m.code===issue.code&&m.key===issue.field)??external.messages?.find(m=>m.code===issue.code&&m.key==="*");
        (grouped[issue.field]??=[]).push(wire?.message??issue.code);
      }
      if(!error.issues?.length){
        const wire=(error.status===401&&authCode?external.messages?.find(m=>m.code===authCode&&m.key!=="*"):undefined)??external.messages?.find(m=>m.code===undefined);
        (grouped[wire?.key??"base"]??=[]).push(wire?.message??error.message);
      }
      res.status(external.status).json({[external.envelope]:grouped});
      return;
    }
    res.status(error.status).json({statusCode:error.status,message:error.message,
      ...(error.issues?{issues:error.issues.map(({field,code})=>({field,code}))}:{}),...(error.refund!==undefined?{refund:error.refund}:{})});
    return;
  }
  const pgError=error as {code?:string};
  // A lost or unreachable database is a server-side outcome with an unknown
  // commit state: answer 503, the same refusal as the Spring runtime.
  if(databaseUnavailable(error)){res.setHeader("Cache-Control","no-store");res.status(503).json({statusCode:503,message:"Database unavailable"});return;}
  // S24 document revisions are decided by PostgreSQL triggers.
  if(pgError?.code==="PZ412"){res.status(412).json({statusCode:412,message:"Stale document revision"});return;}
  if(pgError?.code==="PZ428"){res.status(428).json({statusCode:428,message:"Document revision required"});return;}
  const status=["23505","23P01","PZ409"].includes(pgError?.code??"")?409:
    pgError?.code==="23503"?400:
    ["23502","23514","22P02","22008"].includes(pgError?.code??"")?400:500;
  if(status===500)console.error("PROTOCOLIA_NEST_UNEXPECTED_ERROR",error);
  const problem=new Problem(status,status===500?"Internal server error":"Database constraint violation");
  if(status!==500&&(declaredErrorBody(declared,problem)||shapedErrorBody(declared,problem))){sendProblem(res,problem,declared,authCode);return;}
  res.status(status).json({statusCode:status,message:problem.message});
}
function databaseUnavailable(error:unknown):boolean{
  for(let cause=error,depth=0;cause&&typeof cause==="object"&&depth<32;cause=(cause as {cause?:unknown}).cause,depth++){
    const {code,message}=cause as {code?:unknown;message?:unknown};
    if(typeof code==="string"&&(code.startsWith("08")||["57P01","57P02","57P03","ECONNREFUSED","ECONNRESET","EPIPE","ETIMEDOUT"].includes(code)))return true;
    if(typeof message==="string"&&/^(Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error and is not queryable|Client was closed and is not queryable)/.test(message))return true;
  }
  return false;
}
// F3: a pure typed calculation by an owner-provided implementation
// (extensions/nestjs/<name>.mjs). The declared input is checked before the
// call and the declared output after it; the implementation sees only the
// input values and holds no database handle. It refuses an input by throwing
// an error with refusal true (422, its message); any other failure is a 500.
type ComputeField={name:string;type:"string"|"int32"|"boolean";required:boolean;min?:number;max?:number;minLength?:number;maxLength?:number;pattern?:string;choices?:string[]};
type Compute={name:string;version:string;file:string;input:ComputeField[];output:ComputeField[]};
type ComputeImplementation={name:string;version:string;compute:(input:Readonly<Record<string,unknown>>)=>unknown};
function computeValues(fields:ComputeField[],value:unknown):{values?:Record<string,unknown>;issue?:string}{
  if(!isRecord(value)||Array.isArray(value))return {issue:"body"};
  const known=new Set(fields.map(f=>f.name));
  const unknown=Object.keys(value).find(k=>!known.has(k));
  if(unknown!==undefined)return {issue:unknown};
  const out:Record<string,unknown>={};
  for(const f of fields){
    const v=value[f.name];
    if(v===undefined||v===null){if(f.required||v===null)return {issue:f.name};continue;}
    if(f.type==="boolean"){if(typeof v!=="boolean")return {issue:f.name};}
    else if(f.type==="int32"){
      if(typeof v!=="number"||!Number.isInteger(v)||v<(f.min??-2147483648)||v>(f.max??2147483647))return {issue:f.name};
    }else{
      if(typeof v!=="string"||v.includes("\u0000"))return {issue:f.name};
      const n=[...v].length;
      if((f.minLength!==undefined&&n<f.minLength)||(f.maxLength!==undefined&&n>f.maxLength)||(f.choices&&!f.choices.includes(v))||
         (f.pattern!==undefined&&new RegExp(f.pattern).exec(v)?.[0]!==v))return {issue:f.name};
    }
    out[f.name]=v;
  }
  return {values:out};
}
function isRecord(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value);
}
// GEN-3: declared page/size transport over the canonical limit/offset page.
// Only the successful wire changes; bounds failures answer like the canonical form.
function wirePageQuery(p:WirePage,query:Record<string,unknown>):Record<string,unknown>{
  const out:Record<string,unknown>={};
  for(const [k,v] of Object.entries(query))if(k!==p.index&&k!==p.size){
    if(k==="limit"||k==="offset")throw new Problem(400,"Invalid page bounds");
    out[k]=v;
  }
  const integer=(value:unknown,def:number,min:number,max:number)=>{
    if(value===undefined)return def;
    if(typeof value!=="string"||!/^-?[0-9]+$/.test(value))throw new Problem(400,"Invalid page bounds");
    const n=Number(value);
    if(!Number.isSafeInteger(n)||n<min||n>max)throw new Problem(400,"Invalid page bounds");
    return n;
  };
  const index=integer(query[p.index],p.base,p.base,p.indexMax),size=integer(query[p.size],p.sizeDefault,p.sizeMin,p.sizeMax);
  out.limit=String(size);out.offset=String((index-p.base)*size);
  return out;
}
function wirePageBody(p:WirePage,page:unknown):Record<string,unknown>{
  if(!isRecord(page)||!Array.isArray(page.items)||!Number.isSafeInteger(page.total)||!Number.isSafeInteger(page.limit)||!Number.isSafeInteger(page.offset))
    throw new Error("Invalid canonical page");
  const total=page.total as number,size=page.limit as number,offset=page.offset as number,index=offset/size+p.base;
  const body:Record<string,unknown>={[p.items]:page.items};
  if(p.number)body[p.number]=index;
  if(p.sizeField)body[p.sizeField]=size;
  if(p.total)body[p.total]=total;
  if(p.pages)body[p.pages]=Math.ceil(total/size);
  if(p.first)body[p.first]=offset===0;
  if(p.last)body[p.last]=offset+size>=total;
  return body;
}
function safeIdentifier(value:string):string{
  if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(value))throw Error("Unsafe SQL identifier: "+value);
  return value;
}
// GEN-6: a structured value is checked whole before any SQL; the first issue
// names its path (contact.address.city, tags[2]) and nothing is written.
function valueScalarIssue(v:ValueScalar,value:unknown):string|null{
  if(v.type==="boolean")return typeof value==="boolean"?null:"invalid_type";
  if(v.type==="int32"){
    if(!Number.isInteger(value))return "invalid_type";
    const n=value as number;
    return n<-2147483648||n>2147483647||(v.min!==undefined&&n<v.min)||(v.max!==undefined&&n>v.max)?"out_of_range":null;
  }
  if(typeof value!=="string")return "invalid_type";
  if(v.choices?.length)return v.choices.some(c=>c.value===value)?null:"invalid_choice";
  return value.trim().length>0&&value.length>=(v.minLength??0)&&value.length<=(v.maxLength??255)&&
    (v.pattern===undefined||new RegExp(v.pattern).exec(value)?.[0]===value)?null:"invalid_format";
}
function valueShapeIssue(shape:ValueProp[],value:unknown,path:string):FieldIssue|null{
  if(!isRecord(value))return {field:path,code:"invalid_type"};
  for(const key of Object.keys(value))if(!shape.some(p=>p.name===key))return {field:path+"."+key,code:"unknown_field"};
  for(const p of shape){
    const where=path+"."+p.name;
    if(!Object.hasOwn(value,p.name)){if(p.required)return {field:where,code:"required"};continue;}
    const v=value[p.name];
    if(v===null){if(!p.nullable)return {field:where,code:"required"};continue;}
    if(p.type==="object"){const issue=valueShapeIssue(p.shape!,v,where);if(issue)return issue;continue;}
    const code=valueScalarIssue(p,v);if(code)return {field:where,code};
  }
  return null;
}
function structuredIssue(f:Field,value:unknown):FieldIssue|null{
  const v=f.value!;
  if(v.kind==="object")return valueShapeIssue(v.shape,value,f.name);
  if(!Array.isArray(value))return {field:f.name,code:"invalid_type"};
  if(value.length>v.maxItems||value.length<(v.minItems??0))return {field:f.name,code:"out_of_range"};
  for(let i=0;i<value.length;i++){const code=valueScalarIssue(v.items,value[i]);if(code)return {field:f.name+"["+i+"]",code};}
  if(v.distinct&&new Set(value).size!==value.length)return {field:f.name,code:"duplicate_item"};
  return null;
}
// Stored in declared order (JSON keeps it), so both targets read the same order.
function canonicalValue(shape:ValueProp[],value:Record<string,unknown>):Record<string,unknown>{
  const out:Record<string,unknown>={};
  for(const p of shape)if(Object.hasOwn(value,p.name)){
    const v=value[p.name];
    out[p.name]=p.type==="object"&&v!==null?canonicalValue(p.shape!,v as Record<string,unknown>):v;
  }
  return out;
}
function valueParam(f:Field,value:unknown):unknown{
  if(!f.value||f.link)return value;
  if(value===null||value===undefined)return null;
  return JSON.stringify(f.value.kind==="object"?canonicalValue(f.value.shape,value as Record<string,unknown>):value);
}
function checkString(value:unknown,f:Field):boolean{
  return typeof value==="string"&&(value.trim().length>0||(f.allowEmptyText===true&&value===""))&&
    value.length>=(f.minLength??0)&&value.length<=(f.maxLength??255)&&
    (f.pattern===undefined||new RegExp(f.pattern).exec(value)?.[0]===value);
}
// GEN-4: a parent or link key from the path, bounded like the field it names (400 otherwise).
function pathKey(raw:unknown,key:PathKey,name:string):string|number{
  if(typeof raw!=="string")throw new Problem(400,"Validation failed",[{field:name,code:"invalid_type"}]);
  if(key.type==="int32"){
    if(!/^(0|-?[1-9][0-9]{0,9})$/.test(raw))throw new Problem(400,"Validation failed",[{field:name,code:"invalid_type"}]);
    const n=Number(raw);
    if(n<-2147483648||n>2147483647||key.min!=null&&n<key.min||key.max!=null&&n>key.max)throw new Problem(400,"Validation failed",[{field:name,code:"out_of_range"}]);
    return n;
  }
  if(key.type!=="string")throw new Error("Invalid generated path key");
  if(!raw.trim()||key.minLength!=null&&raw.length<key.minLength||key.maxLength!=null&&raw.length>key.maxLength||
     key.pattern!=null&&new RegExp(key.pattern).exec(raw)?.[0]!==raw)
    throw new Problem(400,"Validation failed",[{field:name,code:"invalid_format"}]);
  return raw;
}
// Generated SQL names its values (:parent, :id); bind them positionally.
function namedSql(sql:string,names:string[]):string{
  return sql.replace(/:([a-z]+)\b/g,(_,name)=>{const i=names.indexOf(name);if(i<0)throw new Error("Unbound generated parameter");return "$"+(i+1);});
}
// Exact base-10 wire values are strings; never convert via IEEE-754 Number.
function decimalUnits(value:string,scale:number):bigint{
  const neg=value.startsWith("-");
  const [whole,fraction=""]=(neg?value.slice(1):value).split(".");
  return BigInt((neg?"-":"")+whole+fraction.padEnd(scale,"0"));
}
function exactStringFromUnits(units:bigint,scale:number):string{
  const sign=units<0n?"-":"",digits=(units<0n?-units:units).toString();
  if(scale===0)return sign+digits;
  const padded=digits.padStart(scale+1,"0");
  return sign+padded.slice(0,-scale)+"."+padded.slice(-scale);
}
function decimalIssue(value:unknown,f:Field):string|null{
  if(typeof value!=="string")return "invalid_type";
  const d=f.decimal;
  if(!d||value.length>d.precision+d.scale+4||
    !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value))return "invalid_format";
  const unsigned=value.replace(/^-/,"");
  const [whole,fraction=""]=unsigned.split(".");
  if(whole.replace(/^0+/,"").length>d.precision-d.scale)return "out_of_range";
  if(fraction.length>d.scale)return "invalid_format";
  const scaled=decimalUnits(value,d.scale);
  if(d.min!==undefined&&scaled<decimalUnits(d.min,d.scale))return "out_of_range";
  if(d.max!==undefined&&scaled>decimalUnits(d.max,d.scale))return "out_of_range";
  return null;
}
function parseTimestamp(value:unknown):string{
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))
    throw new Problem(400,"Invalid date-time");
  const date=new Date(value);
  if(!Number.isFinite(date.valueOf()))throw new Problem(400,"Invalid date-time");
  return date.toISOString();
}
// Public mapped timestamps use one strict cross-target input profile.
function parsePortableTimestamp(value:unknown):string{
  if(typeof value!=="string")throw new Problem(400,"Invalid date-time");
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!m||value.includes("\n")||value.includes("\r"))throw new Problem(400,"Invalid date-time");
  const [y,month,day,h,min,sec]=m.slice(1,7).map(Number);
  const zone=m[8],zh=zone==="Z"?0:Number(zone.slice(1,3)),zm=zone==="Z"?0:Number(zone.slice(4,6));
  const leap=y%4===0&&(y%100!==0||y%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||month<1||month>12||day<1||day>days[month-1]||h>23||min>59||sec>59||zh>18||zm>59||(zh===18&&zm!==0))
    throw new Problem(400,"Invalid date-time");
  const normalized=parseTimestamp(value);
  if(!/^\d{4}-/.test(normalized)||normalized.startsWith("0000-"))throw new Problem(400,"Invalid date-time");
  return normalized;
}
function validateInput(e:Entity,body:unknown,writable:string[],create:boolean):Record<string,unknown>{
  if(!isRecord(body))throw new Problem(400,"Expected JSON object");
  if(Object.keys(body).some(key=>!writable.includes(key)))throw new Problem(400,"Unknown field");
  // GEN-7: field checks that do not depend on each other are collected, so a
  // declared issue list can name all of them; cross-field rules run after.
  const collected:Problem[]=[];
  const settle=()=>{if(collected.length){const first=collected[0];first.allIssues=collected.flatMap(p=>p.issues!);throw first;}};
  const note=(fn:()=>void)=>{try{fn();}catch(error){if(error instanceof Problem&&error.issues?.length)collected.push(error);else{settle();throw error;}}};
  if(create)for(const f of e.fields)
    if(f.required&&!f.serverIdentity&&!f.serverTimestamp&&f.initial===undefined&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!Object.hasOwn(body,f.name))
      collected.push(invalidField(f,"required"));
  if(create)for(const f of e.fields){
    if(!f.requiredWhen||body[f.requiredWhen.field]!==f.requiredWhen.equals)continue;
    const candidate=body[f.name];
    if(typeof candidate!=="string"||!candidate.trim())collected.push(invalidField(f,"required"));
  }
  if(create)for(const f of e.fields){
    if(f.forbidWhen&&body[f.forbidWhen.field]===f.forbidWhen.equals&&Object.hasOwn(body,f.name))
      collected.push(invalidField(f,"invalid_combination"));
  }
  for(const [key,value] of Object.entries(body))note(()=>{
    const f=e.fields.find(x=>x.name===key);
    if(!f)throw new Problem(400,"Unknown field");
    if(create&&f.initial!==undefined&&value!==f.initial)throw invalidField(f,"invalid_initial");
    if(value===null){if(!f.nullable)throw invalidField(f,"required");return;}
    if(f.value){const issue=structuredIssue(f,value);if(issue)throw new Problem(400,"Validation failed",[issue]);return;}
    if(f.type==="boolean"&&typeof value!=="boolean")throw invalidField(f,"invalid_type");
    if(f.type==="string"&&!checkString(value,f))throw invalidField(f,typeof value==="string"?"invalid_format":"invalid_type",typeof value==="string"&&!value.trim()?"blank":undefined);
    if(f.type==="string"&&f.choices?.length&&!f.choices.some(c=>c.value===value))
      throw invalidField(f,"invalid_choice");
    if(f.type==="int32"&&(!Number.isInteger(value)||(value as number)<-2147483648||
       (value as number)>2147483647||(f.min!==undefined&&(value as number)<f.min)||
       (f.max!==undefined&&(value as number)>f.max)))throw invalidField(f,Number.isInteger(value)?"out_of_range":"invalid_type");
    if(f.type==="decimal"){
      const error=decimalIssue(value,f);if(error)throw invalidField(f,error);
    }
    if(f.type==="utcDateTime"){
      try{if(f.portableTimestamp)parsePortableTimestamp(value);else parseTimestamp(value);}catch{throw invalidField(f,"invalid_format");}
    }
  });
  settle();
  if(create)for(const f of e.fields){
    if(!f.afterField)continue;
    const strict=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
    if(typeof body[f.afterField]!=="string"||!strict.test(body[f.afterField] as string))
      throw invalidField(e.fields.find(x=>x.name===f.afterField)!,"invalid_format");
    if(body[f.name]===undefined)continue;
    if(typeof body[f.name]!=="string"||!strict.test(body[f.name] as string))
      throw invalidField(f,"invalid_format");
    const end=parseTimestamp(body[f.name]);
    const start=parseTimestamp(body[f.afterField]);
    if(Date.parse(end)<=Date.parse(start))throw invalidField(f,"invalid_order");
  }
  if(create)for(const f of e.fields){
    if(!f.greaterThanField||body[f.name]===undefined)continue;
    const source=body[f.greaterThanField];
    const start=e.fields.find(x=>x.name===f.greaterThanField)!;
    if(f.type==="decimal"){
      const endValue=body[f.name] as string,startValue=source as string;
      const scale=Math.max(f.decimal!.scale,start.decimal!.scale);
      const end=decimalUnits(endValue,f.decimal!.scale)*10n**BigInt(scale-f.decimal!.scale);
      const begin=decimalUnits(startValue,start.decimal!.scale)*10n**BigInt(scale-start.decimal!.scale);
      if(end<=begin)throw invalidField(f,"invalid_comparison");
    }else{
      if(typeof source!=="number"||!Number.isInteger(source))throw invalidField(start,"invalid_type");
      if((body[f.name] as number)<=source)throw invalidField(f,"invalid_comparison");
    }
  }
  return body;
}
function equalSecrets(a:string,b:string):boolean{
  const aa=createHash("sha256").update(a).digest(),bb=createHash("sha256").update(b).digest();
  return timingSafeEqual(aa,bb);
}
@Injectable()
class RuntimeService{
  // F3: owner implementations, loaded once at startup and checked against
  // the declared name and version; a missing or different one stops the app.
  readonly extensions=new Map<string,ComputeImplementation>();
  loadExtensions():void{
    for(const op of spec.operations.filter(o=>o.kind==="compute")){
      const x=op.compute!;
      let mod:Partial<ComputeImplementation>|undefined;
      try{mod=require(join(__dirname,"..","extensions",x.file));}
      catch{throw Error("PROTOCOLIA_EXTENSION_MISSING "+x.name+" "+x.version);}
      if(!mod||mod.name!==x.name||mod.version!==x.version||typeof mod.compute!=="function")
        throw Error("PROTOCOLIA_EXTENSION_INCOMPATIBLE "+x.name+" "+x.version);
      this.extensions.set(x.name,mod as ComputeImplementation);
    }
  }
  private readonly pool:Pool;
  private readonly tenantSqlContext=new AsyncLocalStorage<Pool>();
  // S24: expected document revision of the current versioned write.
  private readonly revisionContext=new AsyncLocalStorage<{expected:string;revision?:string}>();
  private readonly tenantSqlEnabled:boolean;
  private readonly tenantSqlBeta:Pool|null;
  private readonly humanSqlEnabled:boolean;
  private readonly humanSqlPools:Map<string,Pool>;
  private readonly humanSqlBindings:Array<{tenant:string;subject:string;user:string}>;
  private readonly migrationPool:Pool|null;
  private readonly providerIngressPool:Pool|null;
  private readonly jwtConfig:{issuer:string;audience:string;verify:ReturnType<typeof createRemoteJWKSet>}|null;
  private readonly browserAuth:{mode:"demo"|"jwt";enabled:boolean;issuer?:string;authorizationEndpoint?:string;tokenEndpoint?:string;clientId?:string;redirectUri?:string;scope?:string;requireIssuerResponse?:boolean;requireIdToken?:boolean};
  private readonly scopedUser:{username:string;password:string;capabilities:string[]}|null=null;
  private readonly entities=new Map<string,Entity>(spec.entities.map(e=>[e.name,e]));
  constructor(){
    const source=(process.env.PROTOCOLIA_JDBC_URL??"").replace(/^jdbc:/,"");
    if(!/^postgres(?:ql)?:\/\//.test(source))throw Error("PostgreSQL connection required");
    const connection=new URL(source);
    if(!connection.username)connection.username=process.env.PROTOCOLIA_JDBC_USER??"";
    if(!connection.password)connection.password=process.env.PROTOCOLIA_JDBC_PASSWORD??"";
    if(!connection.username)throw Error("PostgreSQL username must be explicit");
    this.pool=managedPool({connectionString:connection.toString(),max:20});
    const migrationUser=process.env.PROTOCOLIA_MIGRATION_JDBC_USER??"";
    const migrationPassword=process.env.PROTOCOLIA_MIGRATION_JDBC_PASSWORD??"";
    if(Boolean(migrationUser)!==Boolean(migrationPassword))
      throw Error("Both explicit migration DB user and password must be configured together");
    if(migrationUser){
      if(migrationUser===connection.username)
        throw Error("Explicit migration DB principal must differ from runtime principal");
      const migration=new URL(source);
      migration.username=migrationUser;
      migration.password=migrationPassword;
      this.migrationPool=managedPool({connectionString:migration.toString(),max:2});
    }else this.migrationPool=null;
    const routing=process.env.PROTOCOLIA_TENANT_SQL_ROUTING??"";
    if(routing&&spec.operations.some(op=>op.capability==="public"&&op.kind!=="health"))throw Error("Public reads require ordinary SQL routing");
    if(!["","alpha-beta-v1","human-jwt-v1"].includes(routing))
      throw Error("Unsupported tenant SQL routing profile");
    this.tenantSqlEnabled=routing==="alpha-beta-v1";
    this.humanSqlEnabled=routing==="human-jwt-v1";
    if(this.tenantSqlEnabled){
      const alphaUser=process.env.PROTOCOLIA_TENANT_SQL_ALPHA_USER??"";
      const alphaPass=process.env.PROTOCOLIA_TENANT_SQL_ALPHA_PASSWORD??"";
      const betaUser=process.env.PROTOCOLIA_TENANT_SQL_BETA_USER??"";
      const betaPass=process.env.PROTOCOLIA_TENANT_SQL_BETA_PASSWORD??"";
      if(!this.tenantMakerApp()||spec.entities.length!==1||spec.operations.length!==7||
         process.env.PROTOCOLIA_EXECUTION_MODE!=="runtime"||
         process.env.PROTOCOLIA_BFF_ENABLED==="true"||
         process.env.PROTOCOLIA_ALERT_WORKER_ENABLED==="true"||
         process.env.PROTOCOLIA_PROVIDER_SANDBOX_ENABLED==="true"||migrationUser||
         !/^[a-z][a-z0-9_]{1,62}$/.test(alphaUser)||
         !/^[a-z][a-z0-9_]{1,62}$/.test(betaUser)||
         alphaUser===betaUser||alphaPass.length<16||betaPass.length<16||
         decodeURIComponent(connection.username)!==alphaUser||
         decodeURIComponent(connection.password)!==alphaPass)
        throw Error("Tenant SQL routing requires exact isolated v0.7 PostgreSQL identities");
      const beta=new URL(source);
      beta.username=betaUser;beta.password=betaPass;
      this.tenantSqlBeta=managedPool({connectionString:beta.toString(),max:8});
    }else{
      if(["PROTOCOLIA_TENANT_SQL_ALPHA_USER","PROTOCOLIA_TENANT_SQL_ALPHA_PASSWORD",
          "PROTOCOLIA_TENANT_SQL_BETA_USER","PROTOCOLIA_TENANT_SQL_BETA_PASSWORD"]
          .some(key=>(process.env[key]??"")!==""))
        throw Error("Tenant SQL credentials configured without verified routing profile");
      this.tenantSqlBeta=null;
    }
    this.humanSqlPools=new Map();
    this.humanSqlBindings=[];
    if(this.humanSqlEnabled){
      if(!this.tenantMakerApp()||spec.entities.length!==1||spec.operations.length!==7||
         process.env.PROTOCOLIA_EXECUTION_MODE!=="runtime"||
         process.env.PROTOCOLIA_AUTH_MODE!=="jwt"||
         process.env.PROTOCOLIA_ALLOW_DEMO_AUTH==="true"||
         process.env.PROTOCOLIA_BFF_ENABLED==="true"||
         process.env.PROTOCOLIA_ALERT_WORKER_ENABLED==="true"||
         process.env.PROTOCOLIA_PROVIDER_SANDBOX_ENABLED==="true"||migrationUser||
         process.env.PROTOCOLIA_PROVIDER_INGRESS_JDBC_USER||
         !process.env.PROTOCOLIA_S2_HUMAN_SQL_BINDINGS_JSON)
        throw Error("S2 human SQL routing requires reviewed isolated JWT runtime");
      let entries:unknown;
      try{entries=JSON.parse(process.env.PROTOCOLIA_S2_HUMAN_SQL_BINDINGS_JSON);}
      catch{throw Error("Invalid operator-managed S2 human SQL bindings JSON");}
      if(!Array.isArray(entries)||entries.length!==4)
        throw Error("S2 must explicitly bind four independent SQL human principals");
      const users=new Set<string>(),identityKeys=new Set<string>();
      const counts=new Map<string,number>();
      let baseMatched=0;
      for(const raw of entries){
        if(!isRecord(raw)||Object.keys(raw).sort().join(",")!=="password,subject,tenant,user"||
           typeof raw.tenant!=="string"||!["org_alpha","org_beta"].includes(raw.tenant)||
           typeof raw.subject!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_.-]{1,127}$/.test(raw.subject)||
           typeof raw.user!=="string"||!/^[a-z][a-z0-9_]{1,62}$/.test(raw.user)||
           typeof raw.password!=="string"||raw.password.length<16||
           users.has(raw.user)||identityKeys.has(raw.tenant+"|"+raw.subject))
          throw Error("Invalid or repeated S2 verified SQL subject binding");
        users.add(raw.user);
        const key=raw.tenant+"|"+raw.subject;
        identityKeys.add(key);
        counts.set(raw.tenant,(counts.get(raw.tenant)??0)+1);
        const sameBase=decodeURIComponent(connection.username)===raw.user;
        if(sameBase&&!equalSecrets(decodeURIComponent(connection.password),raw.password))
          throw Error("S2 base runtime credential is not a bound human principal");
        const pool=sameBase?this.pool:(()=>{
          const credential=new URL(source);
          credential.username=raw.user;credential.password=raw.password;
          return managedPool({connectionString:credential.toString(),max:5});
        })();
        if(sameBase)baseMatched++;
        this.humanSqlPools.set(key,pool);
        this.humanSqlBindings.push({tenant:raw.tenant,subject:raw.subject,user:raw.user});
      }
      if(baseMatched!==1||counts.get("org_alpha")!==2||counts.get("org_beta")!==2)
        throw Error("S2 requires two humans per tenant and one bound base SQL role");
    }else if(process.env.PROTOCOLIA_S2_HUMAN_SQL_BINDINGS_JSON)
      throw Error("Human SQL credentials configured without S2 JWT routing");
    // Opt-in: HMAC-verified sandbox HTTP must never reuse the ordinary runtime
    // or privileged migrator SQL identity after operator-applied journal ACLs.
    const ingressUser=process.env.PROTOCOLIA_PROVIDER_INGRESS_JDBC_USER??"";
    const ingressPassword=process.env.PROTOCOLIA_PROVIDER_INGRESS_JDBC_PASSWORD??"";
    if(Boolean(ingressUser)!==Boolean(ingressPassword))
      throw Error("Provider ingress requires both DB user and password");
    if(ingressUser){
      if(process.env.PROTOCOLIA_EXECUTION_MODE==="migrate"||
         !spec.providerInboxEnabled||process.env.PROTOCOLIA_PROVIDER_SANDBOX_ENABLED!=="true"||
         process.env.PROTOCOLIA_AUTH_MODE!=="demo"||
         ingressUser===connection.username||ingressUser===migrationUser||
         ingressPassword.length<16)
        throw Error("Unsafe or unsupported provider ingress SQL identity");
      const ingress=new URL(source);
      ingress.username=ingressUser;
      ingress.password=ingressPassword;
      this.providerIngressPool=managedPool({connectionString:ingress.toString(),max:3});
    }else this.providerIngressPool=null;
    const mode=process.env.PROTOCOLIA_AUTH_MODE??"demo";
    if(!["demo","jwt"].includes(mode))throw Error("Unsupported ProtocolIA authentication mode");
    if(spec.operations.some(op=>op.principalIssuer&&(op.principalIssuer==="local-account"?(!spec.account||spec.account.identityMode!=="generated"||process.env.PROTOCOLIA_BFF_ENABLED==="true"):(mode!=="jwt"||op.principalIssuer!==process.env.PROTOCOLIA_JWT_ISSUER||process.env.PROTOCOLIA_BFF_ENABLED==="true"))))throw Error("Contextual read requires its declared principal namespace and no BFF");
    if(mode==="jwt"){
      if(process.env.PROTOCOLIA_ALLOW_DEMO_AUTH==="true")throw Error("JWT mode cannot enable demo credentials");
      const issuer=process.env.PROTOCOLIA_JWT_ISSUER??"",audience=process.env.PROTOCOLIA_JWT_AUDIENCE??"";
      const jwks=process.env.PROTOCOLIA_JWT_JWKS_URI??"";
      let issuerUrl:URL,jwksUrl:URL;
      try{issuerUrl=new URL(issuer);jwksUrl=new URL(jwks);}catch{throw Error("JWT issuer and JWKS URL required");}
      const testHttp=process.env.PROTOCOLIA_JWT_ALLOW_TEST_HTTP==="true";
      if(!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{2,190}$/.test(audience)||
        !["https:",...(testHttp?["http:"]:[])].includes(issuerUrl.protocol)||
        !["https:",...(testHttp?["http:"]:[])].includes(jwksUrl.protocol)||
        issuerUrl.username||issuerUrl.password||jwksUrl.username||jwksUrl.password||
        issuerUrl.hash||issuerUrl.search||jwksUrl.hash||jwksUrl.search||issuer.length>300||jwks.length>500)
        throw Error("Invalid JWT issuer, audience or trusted JWKS URL");
      this.jwtConfig={issuer,audience,verify:createRemoteJWKSet(jwksUrl,{
        timeoutDuration:5000,cacheMaxAge:60000,cooldownDuration:1000})};
    }else this.jwtConfig=null;
    this.browserAuth=this.browserAuthConfig(mode);
    if(process.env.PROTOCOLIA_ALLOW_DEMO_AUTH==="true")
      for(const key of ["PROTOCOLIA_READER_USERNAME","PROTOCOLIA_READER_PASSWORD",
        "PROTOCOLIA_MANAGER_USERNAME","PROTOCOLIA_MANAGER_PASSWORD"])
        if(!process.env[key])throw Error("Missing demo credential: "+key);
    if(process.env.PROTOCOLIA_ALLOW_DEMO_AUTH==="true"&&process.env.PROTOCOLIA_READER_USERNAME?.toLowerCase()===process.env.PROTOCOLIA_MANAGER_USERNAME?.toLowerCase())
      throw Error("Demo subjects must be distinct");
    if(spec.account)accountSecret();
    if(spec.managedIdentity&&(mode!=="demo"||process.env.PROTOCOLIA_ALLOW_DEMO_AUTH==="true"||process.env.PROTOCOLIA_BFF_ENABLED==="true"||!!process.env.PROTOCOLIA_TENANT_SQL_ROUTING))throw Error("Managed identity requires exclusive local authentication and ordinary SQL routing");
    const scopedKeys=["PROTOCOLIA_SCOPED_USERNAME","PROTOCOLIA_SCOPED_PASSWORD","PROTOCOLIA_SCOPED_CAPABILITIES"] as const;
    if(scopedKeys.some(key=>(process.env[key]??"").trim().length>0)){
      if(process.env.PROTOCOLIA_ALLOW_DEMO_AUTH!=="true"||
        scopedKeys.some(key=>!(process.env[key]??"").trim()))
        throw Error("Incomplete test-only scoped credentials");
      const username=process.env.PROTOCOLIA_SCOPED_USERNAME!,password=process.env.PROTOCOLIA_SCOPED_PASSWORD!;
      if(password.length<16||[process.env.PROTOCOLIA_READER_USERNAME,process.env.PROTOCOLIA_MANAGER_USERNAME]
        .some(name=>name!.toLowerCase()===username.toLowerCase()))
        throw Error("Unsafe scoped test credential");
      const capabilities=process.env.PROTOCOLIA_SCOPED_CAPABILITIES!.split(",").map(x=>x.trim());
      const known=new Set([...spec.readCapabilities,...spec.writeCapabilities,...
        (spec.auditCapabilities??[]),...(spec.assignmentCapabilities??[]),...(spec.fieldReadCapabilities??[])]);
      if(capabilities.length>16||new Set(capabilities).size!==capabilities.length||
        capabilities.some(cap=>cap==="public"||!known.has(cap)))
        throw Error("Invalid scoped test authority allowlist");
      this.scopedUser={username,password,capabilities:capabilities.sort()};
    }
    for(const e of spec.entities){
      safeIdentifier(e.table);safeIdentifier(e.identityColumn);
      for(const f of e.fields)safeIdentifier(f.column);
    }
  }
  // Opt-in in-process poller. Persisted inbox/outbox survive process downtime;
  // hosting which sleeps needs an external wake-up source for delivery SLAs.
  async tickOverdueInbox():Promise<void>{
    const result=await this.pool.query(
      "SELECT enqueued,dispatched FROM protocolia_tick_notifications($1::timestamptz,$2::integer)",
      [new Date().toISOString(),25]);
    console.log("PROTOCOLIA_ALERT_TICK "+JSON.stringify(result.rows[0]));
  }
  private async verifyOidcDiscovery():Promise<void>{
    const policy=process.env.PROTOCOLIA_OIDC_DISCOVERY_REQUIRED??"false";
    if(policy!=="true"&&policy!=="false")throw Error("Invalid OIDC discovery policy");
    if(policy==="false")return;
    if(!this.jwtConfig||!this.browserAuth.enabled)
      throw Error("OIDC discovery requires configured JWT browser PKCE");
    const issuer=this.jwtConfig.issuer,base=new URL(issuer);
    if(base.search||base.hash||base.username||base.password)
      throw Error("Unsafe OIDC issuer");
    // The discovery URL comes only from the operator-pinned issuer, never user input.
    const discovery=issuer.replace(/\/$/,"")+"/.well-known/openid-configuration";
    let document:any;
    try{
      const response=await fetch(discovery,{method:"GET",redirect:"error",
        headers:{Accept:"application/json"},signal:AbortSignal.timeout(4000),cache:"no-store"});
      if(!response.ok||!response.headers.get("content-type")?.toLowerCase().includes("application/json"))
        throw Error("Invalid OIDC discovery response");
      const reader=response.body?.getReader();
      if(!reader)throw Error("Empty OIDC discovery document");
      const fragments:Uint8Array[]=[];let length=0;
      try{
        while(true){
          const next=await reader.read();
          if(next.done)break;
          length+=next.value.byteLength;
          if(length>32768)throw Error("Oversized OIDC metadata");
          fragments.push(next.value);
        }
      }finally{await reader.cancel().catch(()=>{});}
      const bytes=new Uint8Array(length);let offset=0;
      for(const fragment of fragments){bytes.set(fragment,offset);offset+=fragment.length;}
      document=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    }catch{throw Error("OIDC discovery unavailable or invalid; refusing startup");}
    if(!document||Array.isArray(document)||typeof document!=="object")
      throw Error("Invalid OIDC discovery document");
    const expected={
      issuer,authorization_endpoint:this.browserAuth.authorizationEndpoint!,
      token_endpoint:this.browserAuth.tokenEndpoint!,
      jwks_uri:process.env.PROTOCOLIA_JWT_JWKS_URI!
    };
    for(const [field,value] of Object.entries(expected))
      if(typeof document[field]!=="string"||document[field]!==value)
        throw Error("OIDC discovery metadata mismatch: "+field);
    if(!Array.isArray(document.response_types_supported)||
       !document.response_types_supported.includes("code")||
       !Array.isArray(document.code_challenge_methods_supported)||
       !document.code_challenge_methods_supported.includes("S256")||
       document.authorization_response_iss_parameter_supported!==true)
      throw Error("OIDC provider does not advertise required PKCE/issuer response support");
    this.browserAuth.requireIssuerResponse=true;
  }
  async init():Promise<void>{
    await this.verifyOidcDiscovery();
    const connection=await (this.migrationPool??this.pool).connect();
    try{
      await connection.query("BEGIN");
      await connection.query("SELECT pg_advisory_xact_lock(7219, 3006)");
      await connection.query("CREATE TABLE IF NOT EXISTS protocolia_schema_history (digest VARCHAR(64) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
      const sql=readFileSync(join(process.cwd(),"src/schema.sql"),"utf8");
      const digest=createHash("sha256").update(sql).digest("hex");
      const history=await connection.query("SELECT digest FROM protocolia_schema_history");
      if(history.rows.length===0){
        await connection.query(sql);
        await connection.query("INSERT INTO protocolia_schema_history (digest) VALUES ($1)",[digest]);
      }else if(history.rows.length!==1||history.rows[0].digest!==digest)
        throw Error("ProtocolIA Nest schema drift detected; refusing startup");
      // Migrations use a separate, immutable and checksummed journal.
      // Bootstrap/upgrade and its journal commit atomically under the same DB advisory lock.
      await connection.query("CREATE TABLE IF NOT EXISTS protocolia_nest_migration_history (version INTEGER PRIMARY KEY CHECK (version >= 2), checksum VARCHAR(64) NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
      const folder=join(process.cwd(),"src/migrations");
      const names=existsSync(folder)?readdirSync(folder):[];
      if(names.some(name=>!/^V(?:[2-9]|[1-9][0-9]+)__[A-Za-z0-9_-]+\.sql$/.test(name)))
        throw Error("Unsupported Nest migration file; refusing startup");
      const releases=names.map(name=>({
        name,version:Number(name.match(/^V([0-9]+)__/)[1])
      })).sort((a,b)=>a.version-b.version);
      const ledger=await connection.query("SELECT version,checksum FROM protocolia_nest_migration_history ORDER BY version");
      if(ledger.rows.length>releases.length)
        throw Error("Nest database is newer than this application's migrations");
      for(let i=0;i<releases.length;i++){
        const migration=releases[i];
        if(!Number.isSafeInteger(migration.version)||migration.version!==i+2)
          throw Error("Nonsequential Nest migration versions");
        const patch=readFileSync(join(folder,migration.name),"utf8");
        const checksum=createHash("sha256").update(patch).digest("hex");
        if(i<ledger.rows.length){
          if(ledger.rows[i].version!==migration.version||ledger.rows[i].checksum!==checksum)
            throw Error("ProtocolIA Nest migration checksum/history drift detected");
        }else{
          await connection.query(patch);
          await connection.query("INSERT INTO protocolia_nest_migration_history (version,checksum) VALUES ($1,$2)",[migration.version,checksum]);
          console.log("PROTOCOLIA_NEST_MIGRATION_APPLIED "+migration.version);
        }
      }
      if(process.env.PROTOCOLIA_MIGRATION_FAILPOINT==="before-commit")
        throw Error("PROTOCOLIA_TEST_MIGRATION_INTERRUPTED_BEFORE_COMMIT");
      await connection.query("COMMIT");
      if(process.env.PROTOCOLIA_MIGRATION_FAILPOINT==="after-commit")
        throw Error("PROTOCOLIA_TEST_MIGRATION_INTERRUPTED_AFTER_COMMIT");
      // Disposable CI SIGKILL barrier after the schema transaction is durable.
      // Timeout must fail without issuing a runtime handoff if no kill arrives.
      if(process.env.PROTOCOLIA_MIGRATION_FAILPOINT==="pause-after-commit"){
        console.log("PROTOCOLIA_TEST_MIGRATION_PAUSED_AFTER_COMMIT");
        await new Promise<void>(ok=>setTimeout(ok,120000));
        throw Error("PROTOCOLIA_TEST_MIGRATION_PAUSE_NOT_INTERRUPTED");
      }
      const handoff=(process.env.PROTOCOLIA_MIGRATION_HANDOFF_ID??"");
      if(handoff){
        if(!/^[0-9a-f]{64}$/.test(handoff))
          throw Error("Invalid one-shot handoff digest");
        const runtimeUser=process.env.PROTOCOLIA_HANDOFF_RUNTIME_USER??"";
        if(!/^[a-z][a-z0-9_]{1,62}$/.test(runtimeUser))
          throw Error("Invalid SQL runtime handoff principal");
        await connection.query("CREATE TABLE IF NOT EXISTS public.protocolia_migration_handoff_v1 "+
          "(image_digest varchar(64) PRIMARY KEY, completed_at timestamptz NOT NULL DEFAULT NOW())");
        await connection.query("INSERT INTO public.protocolia_migration_handoff_v1 (image_digest) "+
          "VALUES ($1) ON CONFLICT (image_digest) DO NOTHING",[handoff]);
        await connection.query("GRANT SELECT ON public.protocolia_migration_handoff_v1 TO "+runtimeUser);
        console.log("PROTOCOLIA_NEST_MIGRATION_HANDOFF_PUBLISHED");
      }
    }catch(e){await connection.query("ROLLBACK");throw e;}
    finally{
      connection.release();
      if(this.migrationPool)await this.migrationPool.end();
    }
    if(this.migrationPool){
      const runtime=await this.pool.connect();
      try{
        const who=await runtime.query("SELECT current_user AS principal");
        if(who.rows[0]?.principal===process.env.PROTOCOLIA_MIGRATION_JDBC_USER)
          throw Error("Runtime DB principal must never equal migration principal");
        console.log("PROTOCOLIA_NEST_SPLIT_DB_PRINCIPALS_OK");
      }finally{runtime.release();}
    }
  }
  async verifyRuntimeReady():Promise<void>{
    if(this.migrationPool||
       (process.env.PROTOCOLIA_MIGRATION_JDBC_USER??"")!==""||
       (process.env.PROTOCOLIA_MIGRATION_JDBC_PASSWORD??"")!=="")
      throw Error("HTTP runtime must never receive privileged migration credentials");
    const db=await this.pool.connect();
    try{
      const who=await db.query("SELECT rolsuper FROM pg_roles WHERE rolname=current_user");
      if(who.rows.length!==1||who.rows[0].rolsuper!==false)
        throw Error("HTTP runtime SQL principal must not be a superuser");
      const handoff=process.env.PROTOCOLIA_MIGRATION_HANDOFF_ID??"";
      if(!/^[0-9a-f]{64}$/.test(handoff))
        throw Error("Runtime missing exact staged image migration handoff");
      const release=await db.query(
        "SELECT image_digest FROM public.protocolia_migration_handoff_v1 WHERE image_digest=$1",
        [handoff]);
      if(release.rows.length!==1)
        throw Error("Runtime refused incomplete or different migration handoff");
      for(const entity of spec.entities){
        const result=await db.query(
          "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1",
          [entity.table]);
        const columns=new Set(result.rows.map((row:{column_name:string})=>row.column_name));
        for(const field of entity.fields)
          if(!field.link&&!columns.has(field.column))
            throw Error("Runtime schema is not migrated for "+entity.table+"."+field.column);
      }
      console.log("PROTOCOLIA_NEST_RUNTIME_SCHEMA_READY");
    }finally{db.release();}
  }
  async verifyProviderIngress():Promise<void>{
    if(!this.providerIngressPool)return;
    // Verify the *entire* provider journal capability matrix, not just inbox.
    // A partial ACL upgrade must fail at boot before accepting signed events.
    const writers=[
      "public.protocolia_record_provider_envelope_digest(text,text,text)",
      "public.protocolia_record_provider_receipt_candidate(text,text,text,text,text,numeric)",
      "public.protocolia_record_provider_lifecycle_observation(text,text,text,text,text,text,numeric,numeric,text)"
    ];
    const projections=[
      "public.protocolia_provider_lifecycle_causal_projection(text)",
      "public.protocolia_provider_receipt_integrity_projection(text)"
    ];
    const journals=[
      "public.protocolia_provider_envelope_inbox",
      "public.protocolia_provider_receipt_candidate",
      "public.protocolia_provider_lifecycle_observation"
    ];
    const ingressName=process.env.PROTOCOLIA_PROVIDER_INGRESS_JDBC_USER!;
    const check=async(pool:Pool,other:string,ingress:boolean):Promise<void>=>{
      const result=await pool.query(
        "SELECT current_user AS principal, "+
        "(SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls "+
        "FROM pg_roles WHERE rolname=current_user) AS elevated, "+
        "has_schema_privilege(current_user,'public','CREATE') AS schema_create, "+
        "pg_has_role(current_user,$1::name,'MEMBER') AS cross_member, "+
        "NOT EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles me ON me.oid=m.member "+
        "WHERE me.rolname=current_user) AS no_memberships, "+
        "NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname<>current_user "+
        "AND NOT r.rolsuper AND pg_has_role(r.oid,"+
        "(SELECT oid FROM pg_roles WHERE rolname=current_user),'MEMBER')) AS no_delegates",[other]);
      const role=result.rows[0];
      if(result.rows.length!==1||role.elevated!==false||
         role.schema_create!==false||role.cross_member!==false||
         role.no_memberships!==true||role.no_delegates!==true)
        throw Error("Provider SQL role is privileged or inherits another process identity");
      for(const signature of writers){
        const value=await pool.query(
          "SELECT has_function_privilege(current_user,$1::regprocedure,'EXECUTE') AS allowed",
          [signature]);
        if(value.rows.length!==1||value.rows[0].allowed!==ingress)
          throw Error("Provider writer ACL drift: "+signature);
      }
      for(const signature of projections){
        const value=await pool.query(
          "SELECT has_function_privilege(current_user,$1::regprocedure,'EXECUTE') AS allowed",
          [signature]);
        if(value.rows.length!==1||value.rows[0].allowed===ingress)
          throw Error("Provider projection ACL drift: "+signature);
      }
      for(const journal of journals){
        const value=await pool.query(
          "SELECT has_table_privilege(current_user,$1::regclass,"+
          "'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS table_allowed, "+
          "has_any_column_privilege(current_user,$1::regclass,"+
          "'SELECT,INSERT,UPDATE,REFERENCES') AS column_allowed",
          [journal]);
        if(value.rows.length!==1||value.rows[0].table_allowed!==false||
           value.rows[0].column_allowed!==false)
          throw Error("Provider direct journal ACL drift: "+journal);
      }
    };
    const ordinary=await this.pool.query("SELECT current_user AS principal");
    const ingress=await this.providerIngressPool.query("SELECT current_user AS principal");
    if(ordinary.rows.length!==1||ingress.rows.length!==1||
       ingress.rows[0].principal!==ingressName||
       ordinary.rows[0].principal===ingressName)
      throw Error("Provider ingress DB principal mismatch");
    await check(this.pool,ingressName,false);
    await check(this.providerIngressPool,ordinary.rows[0].principal,true);
    console.log("PROTOCOLIA_NEST_PROVIDER_INGRESS_PRINCIPAL_READY");
  }
  async closePools():Promise<void>{
    for(const pool of this.humanSqlPools.values())
      if(pool!==this.pool)await pool.end();
    if(this.tenantSqlBeta)await this.tenantSqlBeta.end();
    if(this.migrationPool)await this.migrationPool.end();
    if(this.providerIngressPool)await this.providerIngressPool.end();
    await this.pool.end();
  }
  private browserAuthConfig(mode:string):typeof this.browserAuth{
    if(mode!=="jwt")return {mode:"demo",enabled:false};
    const keys=["PROTOCOLIA_OIDC_AUTHORIZATION_ENDPOINT","PROTOCOLIA_OIDC_TOKEN_ENDPOINT",
      "PROTOCOLIA_OIDC_CLIENT_ID","PROTOCOLIA_OIDC_REDIRECT_URI"] as const;
    const vals=keys.map(key=>(process.env[key]??"").trim());
    if(vals.every(value=>!value))return {mode:"jwt",enabled:false};
    if(vals.some(value=>!value))throw Error("Incomplete OAuth2 PKCE browser configuration");
    const [authorizationEndpoint,tokenEndpoint,clientId,redirectUri]=vals;
    const permitted=["https:",...(process.env.PROTOCOLIA_JWT_ALLOW_TEST_HTTP==="true"?["http:"]:[])];
    const safe=(value:string,redirect=false)=>{
      let url:URL;try{url=new URL(value);}catch{throw Error("Invalid PKCE URL");}
      if(!permitted.includes(url.protocol)||!url.hostname||url.username||url.password||
        url.hash||url.search||value.length>500||(redirect&&url.pathname!=="/"))
        throw Error("Unsafe PKCE browser endpoint");
      return url;
    };
    safe(authorizationEndpoint);safe(tokenEndpoint);safe(redirectUri,true);
    const proofPolicy=process.env.PROTOCOLIA_OIDC_ID_TOKEN_REQUIRED??"false";
    if(!["true","false"].includes(proofPolicy))throw Error("Invalid OIDC ID token policy");
    if(proofPolicy==="true"&&process.env.PROTOCOLIA_OIDC_DISCOVERY_REQUIRED!=="true")
      throw Error("OIDC ID token proof requires strict issuer discovery");
    const scope=(process.env.PROTOCOLIA_OIDC_SCOPE??"openid profile").trim();
    if(!/^[A-Za-z0-9_.:-]+(?: [A-Za-z0-9_.:-]+){0,12}$/.test(scope)||
      !/^[A-Za-z0-9_.:-]{3,128}$/.test(clientId))throw Error("Invalid PKCE client or scope");
    if(proofPolicy==="true"&&!scope.split(" ").includes("openid"))
      throw Error("OIDC ID token proof requires openid scope");
    return {mode:"jwt",enabled:true,issuer:this.jwtConfig!.issuer,
      authorizationEndpoint,tokenEndpoint,clientId,redirectUri,scope,
      requireIdToken:proofPolicy==="true"};
  }
  oidcConfig():typeof this.browserAuth{return this.browserAuth;}
  bffPool():Pool{return this.pool;}
  authConfig():typeof this.browserAuth|{mode:"bff";enabled:true}{
    return process.env.PROTOCOLIA_BFF_ENABLED==="true"?{mode:"bff",enabled:true}:this.browserAuth;
  }
  private tenantApp():boolean{
    return !!spec.atomicCommand||spec.operations.some(op=>op.kind==="create"&&
      op.capability===op.entity.toLowerCase()+".write.tenant");
  }
  private tenantMakerApp():boolean{
    return this.tenantApp()&&spec.operations.some(op=>op.kind==="transition"&&
      op.capability===op.entity.toLowerCase()+".decide.checked");
  }
  private trustedTenant(raw:unknown):string{
    if(typeof raw!=="string"||!/^[a-z][a-z0-9_-]{1,63}$/.test(raw))
      throw new Problem(401,"Verified organization identity required");
    return raw;
  }
  // S24: the routed pool is unchanged; a versioned write only wraps it so
  // its connections carry the expected document revision.
  private sqlPool():Pool{
    const pool=this.routedPool();
    const revision=this.revisionContext.getStore();
    return revision===undefined?pool:this.revisionPool(pool,revision);
  }
  private routedPool():Pool{
    if(!this.tenantSqlEnabled&&!this.humanSqlEnabled)return this.pool;
    const pool=this.tenantSqlContext.getStore();
    if(!pool)throw Error("Tenant SQL query without authenticated routing context");
    return pool;
  }
  // Every connection lent during a versioned write carries the expected
  // revision for the database triggers and is cleared before it is returned.
  // Before every COMMIT the revision reached inside the transaction is kept,
  // so the response can carry the document's new revision.
  private revisionPool(base:Pool,context:{expected:string;revision?:string}):Pool{
    const lend=async()=>{
      const client=await base.connect();
      try{await client.query("SELECT set_config('protocolia.if_match',$1,false)",[context.expected]);}
      catch(error){client.release(true);throw error;}
      let released=false;
      return {
        query:async(text:any,values?:any)=>{
          if(text==="COMMIT"){
            const reached=await client.query("SELECT current_setting('protocolia.if_match',true) AS revision");
            // Read-only transactions (such as re-reading the row) keep the expected value.
            const value=reached.rows[0]?.revision;
            if(typeof value==="string"&&value!==context.expected)context.revision=value;
          }
          return client.query(text,values);
        },
        release:(error?:any)=>{
          if(released)return;released=true;
          if(error){client.release(error);return;}
          client.query("SELECT set_config('protocolia.if_match','',false)").then(()=>client.release(),()=>client.release(true));
        }
      };
    };
    const pool={
      connect:lend,
      // A single statement runs in its own explicit transaction (same atomicity)
      // so the revision it reached can be read before it commits.
      query:async(text:any,values?:any)=>{
        const client=await lend();
        try{
          await client.query("BEGIN");
          try{const result=await client.query(text,values);await client.query("COMMIT");return result;}
          catch(error){await client.query("ROLLBACK").catch(()=>{});throw error;}
        }finally{client.release();}
      }
    };
    return pool as unknown as Pool;
  }
  private async withTenantSql<T>(tenant:string|undefined,run:()=>Promise<T>,
    subject?:string):Promise<T>{
    if(this.humanSqlEnabled){
      const checked=this.trustedTenant(tenant);
      if(typeof subject!=="string"||!/^[A-Za-z0-9][A-Za-z0-9_.-]{1,127}$/.test(subject))
        throw new Problem(403,"Unrecognized authenticated human SQL subject");
      const human=this.humanSqlPools.get(checked+"|"+subject);
      if(!human)throw new Problem(403,"No SQL authority for authenticated human");
      // S2.2: consult the private operator-owned mapping on EACH authenticated
      // HTTP operation, even when the JWT and the SQL pool already exist.
      // RLS separately enforces the same live state for every data statement.
      // A compromised client cannot revive a revoked subject with a GUC.
      const authority=await human.query(
        "SELECT public.protocolia_s2_session_subject() AS subject,"+
        "public.protocolia_rls_session_tenant() AS tenant").catch(()=>{
        // An unreachable/invalid SQL authority service is not a revoked
        // identity. Still refuse all business SQL, but surface HTTP 503.
        throw new Problem(503,"SQL authority temporarily unavailable");
      });
      if(authority.rowCount!==1||authority.rows[0].subject!==subject||
         authority.rows[0].tenant!==checked)
        throw new Problem(403,"Authenticated human SQL authority revoked");
      return await this.tenantSqlContext.run(human,run);
    }
    if(!this.tenantSqlEnabled)return await run();
    const checked=this.trustedTenant(tenant);
    const pool=checked==="org_alpha"?this.pool:
      checked==="org_beta"?this.tenantSqlBeta:null;
    if(!pool)throw new Problem(403,"Organization has no provisioned SQL role");
    return await this.tenantSqlContext.run(pool,run);
  }
  async verifyTenantSqlReady():Promise<void>{
    if(!this.tenantSqlEnabled&&!this.humanSqlEnabled)return;
    const table=spec.entities[0].table;
    safeIdentifier(table);
    const sql="SELECT session_user AS login,current_user AS principal,"+
      "public.protocolia_rls_session_tenant() AS tenant,"+
      "(SELECT relrowsecurity AND relforcerowsecurity FROM pg_class "+
      "WHERE oid='public."+table+"'::regclass) AS entity_rls,"+
      "(SELECT relrowsecurity AND relforcerowsecurity FROM pg_class "+
      "WHERE oid='public.protocolia_audit_event'::regclass) AS audit_rls,"+
      "(SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication "+
      "FROM pg_roles WHERE rolname=current_user) AS privileged,"+
      "has_schema_privilege(current_user,'public','CREATE') AS can_create,"+
      "has_table_privilege(current_user,'public."+table+"','DELETE') AS can_delete,"+
      "has_table_privilege(current_user,'public.protocolia_audit_event','SELECT') AS audit_read,"+
      "EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member "+
      "WHERE r.rolname=current_user) AS member";
    if(this.humanSqlEnabled){
      // An RLS check is insufficient if privileged migrations disabled the
      // independent S2 maker or audit actor trigger. Verify exact enabled
      // BEFORE ROW events and trusted function owner before serving HTTP.
      const triggerSql=
        "EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid "+
        "JOIN pg_class c ON c.oid=t.tgrelid "+
        "WHERE c.oid='public."+table+"'::regclass "+
        "AND t.tgname='protocolia_s2_human_"+table+"_trigger' "+
        "AND t.tgenabled IN ('O','A') AND t.tgtype=19 "+
        "AND t.tgqual IS NULL AND NOT t.tgisinternal "+
        "AND p.proname='protocolia_s2_human_"+table+"_guard' "+
        "AND p.proowner=c.relowner AND p.pronamespace='public'::regnamespace) AS human_guard,"+
        "EXISTS(SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid "+
        "JOIN pg_class c ON c.oid=t.tgrelid "+
        "WHERE c.oid='public.protocolia_audit_event'::regclass "+
        "AND t.tgname='protocolia_s2_audit_actor_trigger' "+
        "AND t.tgenabled IN ('O','A') AND t.tgtype=7 "+
        "AND t.tgqual IS NULL AND NOT t.tgisinternal "+
        "AND p.proname='protocolia_s2_audit_actor_guard' "+
        "AND p.proowner=c.relowner AND p.pronamespace='public'::regnamespace) AS audit_guard,";
      const humanSql=sql.replace("SELECT session_user AS login,",
        "SELECT "+triggerSql+
        "public.protocolia_s2_session_subject() AS human,session_user AS login,");
      for(const binding of this.humanSqlBindings){
        const pool=this.humanSqlPools.get(binding.tenant+"|"+binding.subject);
        if(!pool)throw Error("S2 human SQL pool is absent");
        const result=await pool.query(humanSql),row=result.rows[0];
        if(result.rowCount!==1||row.login!==binding.user||
           row.principal!==binding.user||row.tenant!==binding.tenant||
           row.human!==binding.subject||row.entity_rls!==true||
           row.audit_rls!==true||row.human_guard!==true||
           row.audit_guard!==true||row.privileged!==false||
           row.can_create!==false||row.can_delete!==false||
           row.audit_read!==false||row.member!==false)
          throw Error("S2 human SQL connection/subject/RLS authority preflight failed");
      }
      console.log("PROTOCOLIA_NEST_S2_HUMAN_SQL_ROUTING_READY");
      return;
    }
    for(const [tenant,role,pool] of [
      ["org_alpha",process.env.PROTOCOLIA_TENANT_SQL_ALPHA_USER!,this.pool],
      ["org_beta",process.env.PROTOCOLIA_TENANT_SQL_BETA_USER!,this.tenantSqlBeta!]
    ] as const){
      const result=await pool.query(sql),row=result.rows[0];
      if(result.rowCount!==1||row.login!==role||row.principal!==role||row.tenant!==tenant||
         row.entity_rls!==true||row.audit_rls!==true||
         row.privileged!==false||row.can_create!==false||
         row.can_delete!==false||row.audit_read!==false||row.member!==false)
        throw Error("Tenant SQL connection/RLS authority preflight failed");
    }
    console.log("PROTOCOLIA_NEST_TENANT_SQL_ROUTING_READY");
  }
  private tenantEntity(e:Entity):boolean{
    return spec.operations.some(op=>op.entity===e.name&&op.kind==="create"&&
      op.capability===e.name.toLowerCase()+".write.tenant");
  }
  // GEN-1: the operator names existing accounts (primary login values) that
  // receive the declared bootstrap role at startup; nothing else assigns it
  // outside an administrative operation.
  async bootstrapAccountRoles():Promise<void>{
    const a=spec.account,raw=process.env.PROTOCOLIA_ACCOUNT_BOOTSTRAP??"";
    if(!raw.trim())return;
    if(!a?.roles?.bootstrap)throw Error("PROTOCOLIA_ACCOUNT_BOOTSTRAP requires a declared bootstrap role");
    const logins=raw.split(",").map(v=>v.trim());
    if(logins.some(v=>!v||[...v].length>255||v.includes("\u0000"))||logins.length>16)throw Error("Invalid PROTOCOLIA_ACCOUNT_BOOTSTRAP");
    const result=await this.sqlPool().query("UPDATE "+a.table+" SET "+a.roles.column+"=$2 WHERE "+a.loginColumn+"=ANY($1::text[]) AND "+a.roles.column+"=$3",[logins,a.roles.bootstrap,a.roles.initial]);
    console.log("PROTOCOLIA_ACCOUNT_BOOTSTRAP_APPLIED "+result.rowCount);
  }
  async login(req:any):Promise<{username:string;capabilities:string[];tenant?:string;localAccount?:true}>{
    const authorization=req.headers.authorization;
    if(spec.managedIdentity){
      if(typeof authorization!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(authorization))throw new Problem(401,"Authentication required");
      const digest=createHash("sha256").update(authorization.slice(7),"ascii").digest("hex");
      const result=await this.sqlPool().query("SELECT public.pia_managed_access($1,false) AS decision",[digest]);
      const d=result.rows[0]?.decision;
      if(!d?.admitted||typeof d.account!=="string"||!Array.isArray(d.capabilities)||d.capabilities.some((x:unknown)=>typeof x!=="string"||!spec.account!.capabilities.includes(x)))throw new Problem(401,"Invalid account token");
      return {username:d.account,capabilities:d.capabilities,localAccount:true};
    }
    if(spec.account&&typeof authorization==="string"&&authorization.startsWith(spec.account.scheme+" ")){
      const token=authorization.slice(spec.account.scheme.length+1);
      // An HS256 token is an account session; RS256 Bearer tokens stay with OIDC.
      let header:unknown;
      try{header=JSON.parse(Buffer.from(token.split(".")[0]??"","base64").toString("utf8"));}catch{header=null;}
      if(spec.account.scheme==="Token"||(isRecord(header)&&header.alg==="HS256")){
        let subject:string;
        try{subject=verifyAccountToken(token);}catch{throw new Problem(401,"Invalid account token");}
        const a=spec.account;
        // A deleted account's tokens stop working at once.
        // GEN-1: a declared role is read on every request, so a change applies at once.
        const found=await this.sqlPool().query("SELECT "+(a.roles?a.roles.column:"1")+" AS role FROM "+a.table+" WHERE "+a.identityColumn+"=$1",[subject]);
        if(found.rowCount!==1)throw new Problem(401,"Invalid account token");
        if(a.roles){const grants=a.roles.grants[found.rows[0].role];if(!Array.isArray(grants))throw new Problem(401,"Invalid account token");return {username:subject,capabilities:[...grants],localAccount:true};}
        return {username:subject,capabilities:[...a.capabilities],localAccount:true};
      }
    }
    if(this.jwtConfig){
      const auth=req.headers.authorization;
      const segments=typeof auth==="string"&&auth.startsWith("Bearer ")?auth.slice(7).split("."):[];
      if(segments.length!==3||segments.some(segment=>!/^[A-Za-z0-9_-]+$/.test(segment)))
        throw new Problem(401,"Bearer token required");
      try{
        const {payload,protectedHeader}=await jwtVerify(auth.slice(7),this.jwtConfig.verify,{
          issuer:this.jwtConfig.issuer,audience:this.jwtConfig.audience,algorithms:["RS256"],
          clockTolerance:30,requiredClaims:["exp","iat","sub"]});
        const subject=payload.sub,raw=payload.protocolia_capabilities;
        const allowed=new Set([...spec.readCapabilities,...spec.writeCapabilities,
          ...(spec.auditCapabilities??[]),...(spec.assignmentCapabilities??[]),...(spec.fieldReadCapabilities??[])]);
        if(protectedHeader.alg!=="RS256"||typeof subject!=="string"||!subject.trim()||
          subject.length>128||!Array.isArray(raw)||raw.length>16||
          new Set(raw).size!==raw.length||raw.some(v=>typeof v!=="string"||v==="public"||!allowed.has(v)))
          throw Error("Untrusted JWT capability or subject");
        return {username:subject,capabilities:[...raw].sort(),
          ...(this.tenantApp()?{tenant:this.trustedTenant(payload.protocolia_tenant)}:{})};
      }catch{throw new Problem(401,"Invalid bearer token");}
    }
    if(process.env.PROTOCOLIA_ALLOW_DEMO_AUTH!=="true")throw new Problem(401,"Authentication required");
    const auth=req.headers.authorization;
    if(typeof auth!=="string"||!/^Basic [A-Za-z0-9+/=]+$/.test(auth))
      throw new Problem(401,"Authentication required");
    let credential:string;
    try{credential=Buffer.from(auth.slice(6),"base64").toString("utf8");}
    catch{throw new Problem(401,"Invalid credentials");}
    const split=credential.indexOf(":");
    if(split<0)throw new Problem(401,"Invalid credentials");
    const username=credential.slice(0,split),password=credential.slice(split+1);
    const m=process.env.PROTOCOLIA_MANAGER_USERNAME!,r=process.env.PROTOCOLIA_READER_USERNAME!;
    const manager=equalSecrets(username,m)&&equalSecrets(password,process.env.PROTOCOLIA_MANAGER_PASSWORD!);
    const reader=equalSecrets(username,r)&&equalSecrets(password,process.env.PROTOCOLIA_READER_PASSWORD!);
    const scoped=this.scopedUser;
    const limited=!!scoped&&equalSecrets(username,scoped.username)&&equalSecrets(password,scoped.password);
    if(!manager&&!reader&&!limited)throw new Problem(401,"Invalid credentials");
    if(limited)return {username,capabilities:[...scoped!.capabilities],
      ...(this.tenantApp()?{tenant:this.trustedTenant(process.env.PROTOCOLIA_TEST_TENANT_SCOPED)}:{})};
    return {username,capabilities:manager?[...new Set([...spec.readCapabilities,...spec.writeCapabilities,...(spec.auditCapabilities??[]),...(spec.assignmentCapabilities??[]),...(spec.fieldReadCapabilities??[])])].sort():
      [...new Set([...spec.readCapabilities,...(this.tenantMakerApp()?
        spec.writeCapabilities.filter(c=>c.endsWith(".submit")):[])])].sort(),
      ...(this.tenantApp()?{tenant:this.trustedTenant(manager?
        process.env.PROTOCOLIA_TEST_TENANT_MANAGER:process.env.PROTOCOLIA_TEST_TENANT_READER)}:{})};
  }
  async me(req:any,res:any):Promise<void>{
    try{
      const session=await this.login(req);
      if(this.browserAuth.requireIdToken&&!req.protocoliaBffAuthenticated){
        const idToken=req.headers["x-protocolia-id-token"];
        const nonce=req.headers["x-protocolia-oidc-nonce"];
        if(typeof idToken!=="string"||idToken.length>16384||
           typeof nonce!=="string"||!/^[A-Za-z0-9_-]{43,}$/.test(nonce))
          throw new Problem(401,"OIDC identity proof required");
        try{
          const {payload,protectedHeader}=await jwtVerify(idToken,this.jwtConfig!.verify,{
            issuer:this.jwtConfig!.issuer,audience:this.browserAuth.clientId!,
            algorithms:["RS256"],requiredClaims:["exp","iat","sub"]
          });
          const audience=payload.aud;
          const audiences=typeof audience==="string"?[audience]:audience;
          // Constrain this profile to exactly the public SPA client_id as audience.
          // Identity and authorized API grants remain separate.
          if(protectedHeader.alg!=="RS256"||
             !Array.isArray(audiences)||audiences.length!==1||
             audiences[0]!==this.browserAuth.clientId||
             (payload.azp!==undefined&&payload.azp!==this.browserAuth.clientId)||
             payload.nonce!==nonce||payload.sub!==session.username||
             typeof payload.iat!=="number"||
             payload.iat<Math.floor(Date.now()/1000)-600||
             payload.iat>Math.floor(Date.now()/1000)+60)
            throw Error("Invalid OIDC ID token claims");
          // Optional at_hash is mandatory to verify when provided in code-flow ID Tokens.
          if(payload.at_hash!==undefined){
            const accessToken=req.headers.authorization?.slice(7);
            const hash=createHash("sha256").update(accessToken??"").digest().subarray(0,16).toString("base64url");
            if(payload.at_hash!==hash)throw Error("Invalid ID token access-token binding");
          }
        }catch{throw new Problem(401,"Invalid OIDC identity proof");}
      }
      res.status(200).json(session);
    }catch(e){sendProblem(res,e);}
  }
  private async inbox(e:Entity,op:Operation,req:any,subject:string):Promise<unknown>{
    const read=op.kind==="inboxPage",query=req.query??{};
    if(req.body!==undefined&&req.body!==null||Object.keys(query).some(k=>!read||!["limit","offset"].includes(k)))
      throw new Problem(400,"Unexpected inbox input");
    const values:unknown[]=["demo-basic",subject];
    let suffix:string;
    if(read){
      const integer=(raw:unknown,fallback:number)=>{
        if(raw===undefined)return fallback;
        if(typeof raw!=="string"||!/^[0-9]+$/.test(raw))throw new Problem(400,"Invalid pagination");
        const n=Number(raw);if(!Number.isSafeInteger(n))throw new Problem(400,"Invalid pagination");return n;
      };
      const limit=integer(query.limit,25),offset=integer(query.offset,0);
      if(limit<1||limit>50||offset<0||offset>1000000)throw new Problem(400,"Invalid pagination");
      values.push(limit,offset);suffix="_page($1::text,$2::text,$3::integer,$4::integer)";
    }else{
      const id=req.params?.notificationId;
      if(typeof id!=="string"||!/^[1-9][0-9]{0,18}$/.test(id)||BigInt(id)>9223372036854775807n)
        throw new Problem(400,"Invalid notification id");
      values.push(id);suffix="_ack($1::text,$2::text,$3::bigint)";
    }
    try{
      const result=await this.sqlPool().query("SELECT protocolia_inbox_"+e.table+suffix+" AS value",values);
      return result.rows[0].value;
    }catch(error){
      const code=(error as {code?:string}).code;
      if(code==="42501")throw new Problem(403,"Recipient identity is not provisioned");
      if(code==="P0002")throw new Problem(404,"Notification not found");
      if(code==="22023")throw new Problem(400,"Invalid inbox input");
      throw error;
    }
  }
  private columns(e:Entity):string{
    // GEN-6: a reference list reads as an ordered JSON array from its link table.
    return e.fields.map(f=>(f.link?f.link.read:f.column)+' AS "'+f.name+'"').join(",");
  }
  private select(e:Entity):string{
    const versioned=e.versioned===true||spec.operations.some(op=>op.entity===e.name&&op.createDetails?.versioned);
    return "SELECT "+this.columns(e)+
      (versioned?',document_version AS "documentVersion"':"")+" FROM "+e.table;
  }
  private parseDocumentVersion(ifMatch:unknown):number{
    if(typeof ifMatch!=="string"||!/^"[1-9][0-9]{0,9}"$/.test(ifMatch))
      throw new Problem(400,"Expected a strong If-Match document version");
    const version=Number(ifMatch.slice(1,-1));
    if(!Number.isInteger(version)||version>2147483647)
      throw new Problem(400,"Invalid document version");
    return version;
  }
  private async assertDocumentVersion(client:any,parent:Entity,id:string,ifMatch:unknown):Promise<void>{
    const expected=this.parseDocumentVersion(ifMatch);
    const plan=spec.operations.find(op=>op.entity===parent.name&&op.createDetails?.versioned)
      ?.createDetails;
    const field=plan?.closeField?parent.fields.find(f=>f.name===plan.closeField):undefined;
    const locked=await client.query("SELECT document_version"+
      (field?","+field.column+' AS "documentState"':"")+" FROM "+parent.table+
      " WHERE "+parent.identityColumn+"=$1 FOR UPDATE",[id]);
    if(locked.rowCount!==1)throw new Problem(404,"Versioned document not found");
    if(locked.rows[0].document_version!==expected)
      throw new Problem(409,"Stale document version");
    if(plan?.closeState&&locked.rows[0].documentState===plan.closeState)
      throw new Problem(409,"Document is closed");
  }
  private async bumpDocumentVersion(client:any,parent:Entity,id:string):Promise<void>{
    const changed=await client.query("UPDATE "+parent.table+
      " SET document_version=document_version+1 WHERE "+parent.identityColumn+
      "=$1 AND document_version<2147483647",[id]);
    if(changed.rowCount!==1)throw new Problem(409,"Document version exhausted");
  }
  private async row(e:Entity,id:string,subject?:string,tenant?:string,reviewer=false,access?:{username:string;capabilities:string[];level?:number}):Promise<Record<string,unknown>>{
    const owner=e.fields.find(f=>f.ownerManaged&&f.ownerScope!=="writes");
    if(owner&&!subject)throw new Problem(403,"Owner identity is required");
    const scopeColumn=spec.atomicCommand?.scopeColumns[e.name];
    const scoped=!!scopeColumn||this.tenantEntity(e);
    if(scoped)tenant=this.trustedTenant(tenant);
    const args:unknown[]=owner?[id,subject]:[id];
    let clause=(owner?" AND ("+owner.column+"=$2"+(reviewer&&e.review?" OR "+e.review.column+"=$2":"")+")":"")+
      (scoped?" AND "+safeIdentifier(scopeColumn??"protocolia_tenant_id")+"=$"+(args.length+1):"");
    if(scoped)args.push(tenant);
    const read=spec.contextualReads?.[e.name];
    if(read){if(!subject||!scoped)throw new Problem(403,"Contextual identity required");args.push(subject);clause+=" AND public."+safeIdentifier(read)+"($"+(args.length-1)+",$"+args.length+","+safeIdentifier(e.identityColumn)+")";}
    // F2: a row the caller may not read is answered as missing.
    if(e.sharedAccess&&access)clause+=" AND "+this.sharedReadPredicate(e,args,access);
    const response=await this.sqlPool().query(this.select(e)+" WHERE "+e.identityColumn+"=$1"+clause,args);
    if(!response.rows.length)throw new Problem(404,"Not found");
    return response.rows[0];
  }
  private async atomicHistory(op:Operation,id:string,query:Record<string,unknown>,session:{username:string;capabilities:string[];tenant?:string}):Promise<unknown>{
    const p=op.atomicHistory;if(!p)throw Error("Missing immutable history plan");
    if(p.requiredRead.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient related resource read authority");
    const scope=this.trustedTenant(session.tenant);
    if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,40}$/.test(id)||Object.keys(query).sort().join(",")!=="limit,offset")throw new Problem(400,"Invalid history input");
    const bound=(v:unknown,min:number,max:number):number=>{
      if(typeof v!=="string"||!/^(0|[1-9][0-9]{0,6})$/.test(v)||Number(v)<min||Number(v)>max)throw new Problem(400,"Invalid page bound");
      return Number(v);
    };
    const rows=await this.sqlPool().query(p.sql,[scope,id,bound(query.limit,1,50),bound(query.offset,0,1000000)]);
    const result=rows.rows[0]?.result;if(result==null)throw new Problem(404,"Not found");
    return result;
  }
  private async atomicCommand(op:Operation,body:unknown,query:Record<string,unknown>,session:{username:string;capabilities:string[];tenant?:string}):Promise<unknown>{
    const p=(spec.atomicCommands??(spec.atomicCommand?[spec.atomicCommand]:[])).find(c=>c.name===op.name);
    if(!p)throw Error("Missing atomic command plan");
    if(p.requiredRead.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient related resource read authority");
    const scope=this.trustedTenant(session.tenant);
    const validId=(v:unknown):v is string=>typeof v==="string"&&v.length>=1&&v.length<=40&&!/[^A-Za-z0-9_-]/.test(v);
    if(!validId(scope)||!validId(session.username))throw new Problem(401,"Unsupported authenticated command identity");
    if(!isRecord(body)||Object.keys(query).length||Object.keys(body).length!==p.parameters.length+1||!validId(body.command)||
       p.parameters.some(x=>!Object.hasOwn(body,x.name)))throw new Problem(400,"Invalid command input");
    const payload:Record<string,string>={};
    for(const x of p.parameters){
      const v=body[x.name];
      if(x.type==="id"){
        if(!validId(v))throw new Problem(400,"Invalid command input");
      }else if(typeof v!=="string"||v.length>32||!/^(0|-?[1-9][0-9]*)$/.test(v)||BigInt(v).toString()!==v)
        throw new Problem(400,"Invalid command integer");
      payload[x.name]=v as string;
    }
    try{
      const rows=await this.sqlPool().query("SELECT public."+safeIdentifier(p.functionName)+"($1,$2,$3,$4::jsonb) AS result",[scope,session.username,body.command,JSON.stringify(payload)]);
      return rows.rows[0].result;
    }catch(error){
      const pg=error as {code?:string;message?:string};
      if(pg.code==="PZ404")throw new Problem(404,"Not found");
      if(pg.code==="PZ409")throw new Problem(409,"Command conflict");
      if(pg.code==="PZ400")throw new Problem(400,"Invalid command input");
      throw error;
    }
  }
  private async exactTablePreview(op:Operation,body:unknown,query:Record<string,unknown>):Promise<unknown>{
    const p=op.exactTable;if(!p)throw Error("Missing exact table plan");
    if(!isRecord(body)||Object.keys(query).length!==0||Object.keys(body).length!==p.parameters.length||
       p.parameters.some(x=>!Object.hasOwn(body,x.name)))throw new Problem(400,"Invalid projection input");
    const checked=(value:unknown,bound:ExactBound):string=>{
      if(typeof value!=="string"||value.length>32||!/^(0|-?[1-9][0-9]*)$/.test(value))throw new Problem(400,"Invalid exact integer");
      const n=BigInt(value);
      if(n.toString()!==value||n<BigInt(bound.min)||n>BigInt(bound.max))throw new Problem(400,"Projection bound");
      return value;
    };
    const args=p.parameters.map(x=>checked(body[x.name],x));
    const expected=Number(args[p.parameters.findIndex(x=>x.name===p.count)]);
    const result=await this.sqlPool().query(p.sql,args);
    if(result.rows.length!==expected)throw new Problem(400,"Projection condition not satisfied");
    const items=result.rows.map(row=>{
      if(Object.keys(row).length!==p.columns.length)throw Error("Projection result shape");
      return Object.fromEntries(p.columns.map(x=>[x.name,checked(row[x.name],x)]));
    });
    return {items};
  }
  private async completedOrderDurationPage(op:Operation,id:string,query:Record<string,unknown>,caps:string[]):Promise<unknown>{
    const p=op.durationReport;if(!p)throw Error("Missing duration report plan");
    if(!p.requiredRead.every(c=>caps.includes(c)))throw new Problem(403,"Insufficient report authority");
    if(typeof id!=="string"||!id.trim()||id.length>40||Object.keys(query).some(k=>!["limit","offset"].includes(k)))throw new Problem(400,"Invalid report input");
    const integer=(v:unknown,def:number)=>{if(v===undefined)return def;if(typeof v!=="string"||!/^[-]?[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v)))throw new Problem(400,"Invalid report bounds");return Number(v);};
    const limit=integer(query.limit,25),offset=integer(query.offset,0);
    if(limit<1||limit>50||offset<0||offset>1000000)throw new Problem(400,"Invalid report bounds");
    const r=await this.sqlPool().query(p.sqlNest,[id,limit,offset]);
    const value=Object.values(r.rows[0]??{})[0];
    if(value==null)throw new Problem(404,"Enterprise not found");
    if(!isRecord(value))throw Error("Invalid duration result");
    if(value.status==="invalid-chronology")throw new Problem(409,"Invalid chronology");
    if(value.status!=="ready")throw Error("Invalid duration report status");
    const {status,...page}=value;return page;
  }
  private async groupedStockPage(op:Operation,id:string,query:Record<string,unknown>,caps:string[]):Promise<unknown>{
    const p=op.groupedStock;if(!p)throw Error("Missing grouped stock plan");
    if(!p.requiredRead.every(c=>caps.includes(c)))throw new Problem(403,"Insufficient report authority");
    if(typeof id!=="string"||!id.trim()||id.length>40||Object.keys(query).some(k=>!["limit","offset"].includes(k)))throw new Problem(400,"Invalid report input");
    const integer=(v:unknown,def:number)=>{if(v===undefined)return def;if(typeof v!=="string"||!/^[-]?[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v)))throw new Problem(400,"Invalid report bounds");return Number(v);};
    const limit=integer(query.limit,25),offset=integer(query.offset,0);
    if(limit<1||limit>50||offset<0||offset>1000000)throw new Problem(400,"Invalid report bounds");
    const r=await this.sqlPool().query(p.sqlNest,[id,limit,offset]);
    const value=Object.values(r.rows[0]??{})[0];if(value==null)throw new Problem(404,"Enterprise not found");return value;
  }
  private async sumDetails(op:Operation,id:string):Promise<{totalUnits:string}>{
    const plan=op.detailSum;
    if(!plan)throw new Error("Missing generated full detail sum");
    const result=await this.sqlPool().query(plan.sqlNest,[id]);
    if(!result.rows.length)throw new Problem(404,"Parent not found");
    return {totalUnits:String(result.rows[0].totalUnits)};
  }
  private async sumRelated(op:Operation,id:string):Promise<{totalUnits:string}>{
    const plan=op.relatedSum;
    if(!plan)throw new Error("Missing compiled related aggregate");
    // A single SELECT is an MVCC snapshot of parent plus active children.
    // No JS Number arithmetic, and SQL identifiers are validated by the generator.
    const result=await this.sqlPool().query(plan.sqlNest,[id]);
    if(!result.rows.length)throw new Problem(404,"Parent not found");
    return {totalUnits:String(result.rows[0].totalUnits)};
  }
  private async page(e:Entity,op:Operation,query:Record<string,unknown>,subject?:string,tenant?:string,reviewer=false,access?:{username:string;capabilities:string[];level?:number}):Promise<unknown>{
    if(Object.keys(query).some(k=>!["limit","offset"].includes(k)))throw new Problem(400,"Unknown query");
    function integer(value:unknown,def:number):number{
      if(value===undefined)return def;
      if(typeof value!=="string"||!/^[-]?[0-9]+$/.test(value))throw new Problem(400,"Invalid page bounds");
      const number=Number(value);
      if(!Number.isSafeInteger(number))throw new Problem(400,"Invalid page bounds");
      return number;
    }
    const limit=integer(query.limit,op.limitDefault??25),offset=integer(query.offset,op.offsetDefault??0);
    if(limit<(op.limitMin??1)||limit>(op.limitMax??50)||offset<0||offset>(op.offsetMax??1000000))
      throw new Problem(400,"Invalid page bounds");
    const owner=e.fields.find(f=>f.ownerManaged&&f.ownerScope!=="writes");
    if(owner&&!subject)throw new Problem(403,"Owner identity is required");
    const scopeColumn=spec.atomicCommand?.scopeColumns[e.name];
    const scoped=!!scopeColumn||this.tenantEntity(e);
    if(scoped)tenant=this.trustedTenant(tenant);
    const predicates:string[]=[];
    const args:unknown[]=[];
    if(owner){
      args.push(subject);
      const param="=$"+args.length;
      predicates.push("("+owner.column+param+(reviewer&&e.review?" OR "+e.review.column+param:"")+")");
    }
    if(scoped){args.push(tenant);predicates.push(safeIdentifier(scopeColumn??"protocolia_tenant_id")+"=$"+args.length);}
    // F2: the page and its total count only rows the caller may read.
    if(e.sharedAccess){if(!access)throw new Error("Shared access read without a session");predicates.push(this.sharedReadPredicate(e,args,access));}
    const read=spec.contextualReads?.[e.name];
    if(read){
      if(!subject||!scoped)throw new Problem(403,"Contextual identity required");
      args.push(subject);
      predicates.push("public."+safeIdentifier(read)+"($"+(args.length-1)+",$"+args.length+","+safeIdentifier(e.identityColumn)+")");
      const visible=this.select(e)+" WHERE "+predicates.join(" AND ");
      const identity='"'+e.publicIdentity+'"';
      const result=await this.sqlPool().query("WITH visible AS MATERIALIZED ("+visible+"), page AS (SELECT * FROM visible ORDER BY "+identity+" LIMIT $"+(args.length+1)+" OFFSET $"+(args.length+2)+") SELECT page.*, totals._pia_total FROM (SELECT count(*)::integer AS _pia_total FROM visible) totals LEFT JOIN page ON TRUE ORDER BY page."+identity,[...args,limit,offset]);
      return {items:result.rows.filter((r:any)=>r[e.publicIdentity]!=null).map(({_pia_total,...r}:any)=>r),total:result.rows[0]._pia_total,limit,offset};
    }
    const clause=predicates.length?" WHERE "+predicates.join(" AND "):"";
    // GEN-3: one statement snapshot, so the total always describes the rows
    // read; the order is the unique identity, so pages never overlap.
    const selected=this.select(e),from=" FROM "+e.table;
    if(!selected.endsWith(from))throw new Error("Unexpected generated projection");
    const result=await this.sqlPool().query("WITH page AS ("+selected.slice(0,-from.length)+",row_number() OVER (ORDER BY "+e.identityColumn+") AS _pia_pos"+from+clause+
      " ORDER BY "+e.identityColumn+" LIMIT $"+(args.length+1)+" OFFSET $"+(args.length+2)+
      ") SELECT page.*,totals._pia_total FROM (SELECT count(*)::integer AS _pia_total FROM "+e.table+clause+") totals LEFT JOIN page ON TRUE ORDER BY page._pia_pos",[...args,limit,offset]);
    const items=result.rows.filter((r:any)=>r._pia_pos!=null).map(({_pia_total,_pia_pos,...r}:any)=>r);
    return {items,total:result.rows[0]._pia_total,limit,offset};
  }
  private async queryPage(entity:Entity,op:Operation,query:Record<string,unknown>,params:Record<string,unknown>={},
    session?:{username:string;capabilities:string[]}):Promise<unknown>{
    const plan=op.query;
    if(!plan)throw new Error("Missing generated query plan");
    // GEN-4: the parent or linked row named on the path must exist (404); its identity scopes the rows.
    let scoped:unknown;
    if(plan.scope){
      const key=pathKey(params[plan.scope.name],plan.scope,plan.scope.name);
      const found=await this.sqlPool().query(namedSql(plan.scope.resolve,["parent"]),[key]);
      if(found.rowCount!==1)throw new Problem(404,"Not found");
      scoped=found.rows[0].k;
    }
    const allowed=new Set(["limit","offset",...plan.filters.map(f=>f.name),...(plan.sortable?[plan.sortable.name]:[])]);
    if(Object.keys(query).some(k=>!allowed.has(k)))throw new Problem(400,"Unknown query parameter");
    const intBound=(value:unknown,fallback:number)=>{
      if(value===undefined)return fallback;
      if(typeof value!=="string"||!/^[0-9]+$/.test(value))throw new Problem(400,"Invalid pagination");
      const number=Number(value);
      if(!Number.isSafeInteger(number))throw new Problem(400,"Invalid pagination");
      return number;
    };
    const limit=intBound(query.limit,op.limitDefault??25);
    const offset=intBound(query.offset,op.offsetDefault??0);
    if(limit<(op.limitMin??1)||limit>(op.limitMax??50)||offset<0||offset>(op.offsetMax??1000000))
      throw new Problem(400,"Invalid pagination");
    const values:unknown[]=[];
    let clause=" WHERE TRUE";
    if(plan.scope){values.push(scoped);clause+=" AND "+plan.scope.predicate.replace("?","$"+values.length);}
    // F2: under shared access, only rows the caller may read are paged and counted.
    if(plan.access){
      if(!session?.username||!entity.sharedAccess)throw new Problem(401,"Authentication required");
      values.push(session.username,!!entity.sharedAccess.override&&session.capabilities.includes(entity.sharedAccess.override));
      const need=op.accessLevel?.level===2||op.accessLevel?.level===3?op.accessLevel.level:1;
      clause+=" AND "+safeIdentifier(plan.access.function)+"($"+(values.length-1)+",$"+values.length+","+plan.access.column+") >= "+need;
    }
    const lower=new Map<string,number>(),upper=new Map<string,number>();
    // F2: filters of a group are alternatives (OR); groups and the rest all apply (AND).
    const groups=new Map<string,string[]>();
    const scalar=(filter:QueryFilter,raw:string):unknown=>{
      if(filter.type==="string"){
        if(!raw.trim()||(filter.minLength!=null&&raw.length<filter.minLength)||
           (filter.maxLength!=null&&raw.length>filter.maxLength)||
           (filter.pattern!=null&&new RegExp(filter.pattern).exec(raw)?.[0]!==raw)||
           (filter.choices&&filter.comparator!=="ILIKE"&&!filter.choices.includes(raw)))
          throw new Problem(400,"Invalid string filter");
        return raw;
      }else if(filter.type==="int32"){
        if(!/^-?[0-9]+$/.test(raw))throw new Problem(400,"Invalid integer filter");
        const num=Number(raw);
        if(!Number.isInteger(num)||num<-2147483648||num>2147483647||
           (filter.min!=null&&num<filter.min)||(filter.max!=null&&num>filter.max))
          throw new Problem(400,"Invalid integer filter");
        return num;
      }else if(filter.type==="utcDateTime"){
        return parseTimestamp(raw);
      }else if(filter.type==="boolean"){
        if(raw!=="true"&&raw!=="false")throw new Problem(400,"Invalid boolean filter");
        return raw==="true";
      }
      throw new Error("Invalid generated query type");
    };
    for(const filter of plan.filters){
      // F4: an absent filter with a declared default takes it.
      if(!Object.hasOwn(query,filter.name)&&filter.default===undefined)continue;
      const raw=Object.hasOwn(query,filter.name)?query[filter.name]:filter.default;
      if(typeof raw!=="string")throw new Problem(400,"Invalid filter input");
      let condition:string;
      if(filter.predicate){values.push(scalar(filter,raw));condition=filter.predicate.replace("?","$"+values.length);}
      else if(filter.comparator==="ISNULL"){
        condition=filter.expression+(scalar({...filter,type:"boolean"},raw)?" IS NULL":" IS NOT NULL");
      }else if(filter.comparator==="IN"){
        const items=raw.split(",");
        if(!items.length||items.length>20||new Set(items).size!==items.length)throw new Problem(400,"Invalid list filter");
        values.push(items.map(item=>scalar(filter,item)));
        condition=filter.expression+" = ANY($"+values.length+")";
      }else{
        let value=scalar(filter,raw);
        if(!filter.group){
          if(filter.comparator===">=")lower.set(filter.expression!,
            filter.type==="utcDateTime"?Date.parse(String(value)):Number(value));
          if(filter.comparator==="<=")upper.set(filter.expression!,
            filter.type==="utcDateTime"?Date.parse(String(value)):Number(value));
        }
        // A literal, case-insensitive substring; SQL wildcard characters are escaped.
        if(filter.comparator==="ILIKE")value="%"+raw.replace(/!/g,"!!").replace(/%/g,"!%").replace(/_/g,"!_")+"%";
        values.push(value);
        condition=filter.expression+" "+filter.comparator+" $"+values.length+
          (filter.comparator==="ILIKE"?" ESCAPE '!'":"");
      }
      if(filter.group)groups.set(filter.group,[...(groups.get(filter.group)??[]),condition]);
      else clause+=" AND "+condition;
    }
    for(const conditions of groups.values())clause+=" AND ("+conditions.join(" OR ")+")";
    for(const [column,start] of lower){
      if(upper.has(column)&&start>upper.get(column)!)throw new Problem(400,"Inverted query range");
    }
    // F2: a caller-chosen order among declared fields, the identity last.
    let order=plan.order;
    if(plan.sortable&&Object.hasOwn(query,plan.sortable.name)){
      const raw=query[plan.sortable.name];
      const keys=typeof raw==="string"?raw.split(","):[];
      const seen=new Set<string>();
      const parts=keys.map(key=>{
        const name=key.startsWith("-")?key.slice(1):key;
        if(!Object.hasOwn(plan.sortable!.fields,name)||seen.has(name))throw new Problem(400,"Invalid sort");
        seen.add(name);
        return plan.sortable!.fields[name]+(key.startsWith("-")?" DESC":" ASC")+" NULLS LAST";
      });
      if(!parts.length||parts.length>plan.sortable.max)throw new Problem(400,"Invalid sort");
      order=" ORDER BY "+parts.join(",")+","+plan.sortable.tie;
    }
    // One statement snapshot. Preserve the total even beyond the last page.
    const source=plan.source+clause;
    const sql="WITH page AS ("+plan.projection+",row_number() OVER ("+order+") AS _pia_pos"+
      source+order+" LIMIT $"+(values.length+1)+" OFFSET $"+(values.length+2)+
      ") SELECT page.*,counts._pia_total FROM (SELECT count(*)::integer AS _pia_total"+
      source+") counts LEFT JOIN page ON TRUE ORDER BY page._pia_pos";
    const {rows}=await this.sqlPool().query(sql,[...values,limit,offset]);
    const total=rows[0]._pia_total;
    const items=rows.filter(r=>r._pia_pos!=null);
    for(const item of items){delete item._pia_total;delete item._pia_pos;}
    return {items,total,limit,offset};
  }
  // For contract-backed exact ledgers, parent row serialization MUST precede
  // a fresh READ COMMITTED journal snapshot. A single UPDATE with a correlated
  // SUM can see a stale statement snapshot after waiting on another writer.
  private async requireConsistentExactLedger(client:any,table:string,balanceKey:string,key:string):Promise<void>{
    const parent=spec.entities.find(e=>e.table===table);
    const plan=spec.operations.find(op=>op.entity===parent?.name&&
      op.kind==="reconcileExact")?.exactReconciliation;
    if(!plan)return; // preexisting standalone exact debit/reverse contracts remain supported.
    const lock=await client.query("SELECT "+balanceKey+" FROM "+table+
      " WHERE "+balanceKey+"=$1 FOR UPDATE",[key]);
    if(!lock.rowCount)throw new Problem(400,"Balance resource not found");
    const snapshot=await client.query(plan.sqlNest,[key]);
    if(!snapshot.rowCount||snapshot.rows[0].balanced!==true)
      throw new Problem(409,"Exact ledger reconciliation conflict");
  }
  // S2c-1b1: authentication is checked by dispatch. The generated PostgreSQL
  // function locks parent first, then checks a fresh source+journal snapshot
  // and atomically persists one immutable signed adjustment, balances and audit.
  private async adjustExact(e:Entity,key:string,body:unknown,actor:string):Promise<Record<string,unknown>>{
    const ledger=spec.operations.find(x=>x.entity===e.name&&x.kind==="reconcileExact")
      ?.exactReconciliation;
    const j=ledger?.adjustmentJournal;
    if(!j||j.parentTable!==e.table||typeof key!=="string")
      throw new Error("Unbound exact adjustment operation");
    if(!isRecord(body)||Object.keys(body).length!==8||
      !["adjustmentId","delta","reason","expectedOpening","expectedAvailable",
        "expectedPostingCount","expectedReversedTotal","expectedAdjustmentCount"]
        .every(k=>Object.hasOwn(body,k)))
      throw new Problem(400,"Expected exact adjustment ID, delta and reason");
    const adjustmentId=body.adjustmentId,reason=body.reason,raw=body.delta;
    if(typeof adjustmentId!=="string"||adjustmentId.length<8||adjustmentId.length>64||
      !adjustmentId.trim()||
      typeof reason!=="string"||reason.trim().length<12||reason.trim().length>240||
      typeof raw!=="string"||!Number.isInteger(j.scale)||!Number.isInteger(j.precision)||
      !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(raw))
      throw new Problem(400,"Invalid signed adjustment payload");
    const unsigned=raw.replace(/^-/,""),[whole,fraction=""]=unsigned.split(".");
    if(fraction.length>j.scale||
      whole.replace(/^0+/,"").length>j.precision-j.scale)
      throw new Problem(400,"Invalid adjustment precision");
    const units=decimalUnits(raw,j.scale),max=decimalUnits(j.max,j.scale);
    if(units===0n||units>max||units< -max)
      throw new Problem(400,"Adjustment must be nonzero and bounded");
    const checkedMoney=(value:unknown):string=>{
      if(typeof value!=="string"||!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value))
        throw new Problem(400,"Invalid reviewed exact money");
      const [w,f=""]=value.split(".");
      if(f.length>j.scale||w.replace(/^0+/,"").length>j.precision-j.scale)
        throw new Problem(400,"Invalid reviewed exact precision");
      const units=decimalUnits(value,j.scale);
      if(units>max)throw new Problem(400,"Reviewed amount out of range");
      return exactStringFromUnits(units,j.scale);
    };
    const checkedCount=(value:unknown,maxDigits:number,maxValue:bigint):string=>{
      if(typeof value!=="string"||value.length>maxDigits||
        !/^(?:0|[1-9][0-9]*)$/.test(value)||BigInt(value)>maxValue)
        throw new Problem(400,"Invalid reviewed ledger count");
      return value;
    };
    const expected=[
      checkedMoney(body.expectedOpening),checkedMoney(body.expectedAvailable),
      checkedCount(body.expectedPostingCount,16,9999999999999999n),
      checkedMoney(body.expectedReversedTotal),
      checkedCount(body.expectedAdjustmentCount,3,100n)
    ];
    const func="protocolia_apply_exact_adjustment_"+e.table;
    try{
      await this.sqlPool().query("SELECT "+func+
        "($1,$2,$3::numeric,$4,$5,$6::numeric,$7::numeric,$8::bigint,$9::numeric,$10::bigint)",
        [key,adjustmentId,exactStringFromUnits(units,j.scale),reason,actor,...expected]);
    }catch(error){
      const code=(error as {code?:string}).code;
      if(code==="PZ409"||code==="23505")
        throw new Problem(409,"Adjustment conflicts with current balance or identity");
      if(code==="P0002")throw new Problem(404,"Work order not found");
      if(code==="23514"||code==="22003")throw new Problem(400,"Invalid adjustment data");
      throw error;
    }
    return this.row(e,key);
  }
  private async lookupExactAdjustment(e:Entity,key:string,adjustmentId:unknown,actor:string):Promise<Record<string,unknown>>{
    const ledger=spec.operations.find(x=>x.entity===e.name&&x.kind==="reconcileExact")
      ?.exactReconciliation;
    const j=ledger?.adjustmentJournal;
    if(!j||j.parentTable!==e.table||typeof key!=="string"||
      typeof adjustmentId!=="string"||adjustmentId.length<8||adjustmentId.length>64||
      !adjustmentId.trim())
      throw new Problem(400,"Invalid exact adjustment lookup identity");
    const result=await this.sqlPool().query(
      "SELECT adjustment_id AS \"adjustmentId\",delta::text AS \"delta\",reason,"+
      "'committed'::text AS \"status\" FROM "+j.table+
      " WHERE parent_id=$1 AND adjustment_id=$2 AND actor=$3",[key,adjustmentId,actor]);
    if(result.rowCount!==1)throw new Problem(404,"Committed adjustment not found for order");
    return result.rows[0];
  }
  private async reconcileExact(op:Operation,key:string):Promise<Record<string,unknown>>{
    if(typeof key!=="string")throw new Problem(400,"Invalid reconciliation identity");
    const plan=op.exactReconciliation;
    if(!plan)throw new Error("Missing generated reconciliation plan");
    const result=await this.sqlPool().query(plan.sqlNest,[key]);
    if(!result.rowCount)throw new Problem(404,"Not found");
    return result.rows[0];
  }
  private async auditPage(e:Entity,key:string,op:Operation,query:Record<string,unknown>):Promise<unknown>{
    if(typeof key!=="string"||Object.keys(query).some(x=>!["limit","offset"].includes(x)))
      throw new Problem(400,"Invalid audit query");
    const parse=(v:unknown,fallback:number)=>{
      if(v===undefined)return fallback;
      if(typeof v!=="string"||!/^[0-9]+$/.test(v))throw new Problem(400,"Invalid audit page bounds");
      const n=Number(v);
      if(!Number.isSafeInteger(n))throw new Problem(400,"Invalid audit page bounds");
      return n;
    };
    const limit=parse(query.limit,op.limitDefault??25),offset=parse(query.offset,op.offsetDefault??0);
    if(limit<(op.limitMin??1)||limit>(op.limitMax??50)||offset<0||offset>(op.offsetMax??1000000))
      throw new Problem(400,"Invalid audit page bounds");
    await this.row(e,key); // Enforce not-found only after audit capability authentication.
    const selection="SELECT id::text AS \"id\", actor, entity_name AS \"entityName\", "+
      "resource_id AS \"resourceId\", operation_name AS \"operationName\", "+
      "field_name AS \"fieldName\", before_value AS \"beforeValue\", "+
      "after_value AS \"afterValue\", "+
      "to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') || 'T' || "+
      "to_char(occurred_at AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') || 'Z' AS \"occurredAt\" "+
      "FROM protocolia_audit_event WHERE entity_name=$1 AND resource_id=$2";
    const [records,amount]=await Promise.all([
      this.sqlPool().query(selection+" ORDER BY id DESC LIMIT $3 OFFSET $4",[e.name,key,limit,offset]),
      this.sqlPool().query("SELECT COUNT(*)::integer AS total FROM protocolia_audit_event "+
        "WHERE entity_name=$1 AND resource_id=$2",[e.name,key])
    ]);
    return {items:records.rows,total:amount.rows[0].total,limit,offset};
  }
  private async recordAudit(client:any,e:Entity,op:Operation,key:string,actor:string,
    before:Record<string,unknown>|null,after:Record<string,unknown>):Promise<void>{
    for(const field of op.audit??[]){
      const old=before?.[field],next=after[field];
      await client.query("INSERT INTO protocolia_audit_event "+
        "(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) "+
        "VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [actor,e.name,key,op.name,field,old==null?null:String(old),next==null?null:String(next)]);
    }
  }
  private resourceSlug(value:unknown):string{
    if(typeof value!=="string")throw new Problem(400,"Invalid alias source");
    const slug=value.replace(/[^A-Za-z0-9]+/g,"-").replace(/^-+|-+$/g,"").toLowerCase();
    if(!slug)throw new Problem(400,"Alias source requires at least one ASCII letter or digit");
    return slug;
  }
  private resourceAliasValue(value:unknown,id:string,prefixMax?:number):string{
    const base=this.resourceSlug(value);
    if(prefixMax===undefined)return base;
    if(!Number.isInteger(prefixMax)||prefixMax<1||prefixMax>63||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))throw new Error("Invalid digest alias plan");
    return base.slice(0,prefixMax).replace(/-+$/g,"")+"-"+createHash("sha256").update(id,"utf8").digest("hex");
  }
  // Closed local-resource profile. The row lock from the write remains held
  // while the checked GET projection selects its immutable UUID. No response
  // can accidentally refer to a concurrently renamed or reused alias.
  private async resourceChildrenOperation(op:Operation,key:string|undefined,childKey:unknown,body:unknown,subject:string|null):Promise<unknown>{
    const p=op.resourceChildren;
    if(!p||!op.relatedReadSql||op.principalIssuer!=="local-account")throw new Problem(403,"Invalid child operation");
    if(typeof key!=="string"||!key||key.includes("\u0000"))throw new Problem(404,"Not found");
    const empty=body===undefined||body===null||isRecord(body)&&Object.keys(body).length===0;
    if(op.kind==="resourceChildList"){
      if(!empty)throw new Problem(400,"Unexpected child input");
      const rows=await this.sqlPool().query(op.relatedReadSql,[key,subject]);
      if(rows.rowCount!==1)throw new Problem(404,"Not found");
      return JSON.parse(rows.rows[0].result);
    }
    if(!subject)throw new Problem(401,"Account token required");
    const create=op.kind==="resourceChildCreate";
    if(!create&&op.kind!=="resourceChildDelete")throw new Problem(403,"Invalid child operation");
    let value="",id=0;
    if(create){
      if(!isRecord(body)||Object.keys(body).length!==1||!Object.hasOwn(body,p.body))throw new Problem(400,"Invalid child body");
      const v=body[p.body];
      if(typeof v!=="string"||[...v].length<1||[...v].length>p.maxLength||v.includes("\u0000"))throw new Problem(400,"Invalid child text",op.errorBodies?.some(b=>b.messages?.length)?[{field:p.body,code:"invalid_format",wireCode:v==null||v===""?"blank":"invalid_format"}]:undefined);
      value=v;
    }else{
      if(!empty||typeof childKey!=="string"||!/^[0-9]+$/.test(childKey)||!Number.isSafeInteger(Number(childKey))||Number(childKey)<1||Number(childKey)>2147483647)throw new Problem(400,"Invalid child identity");
      id=Number(childKey);
    }
    const table=safeIdentifier(p.table),resource=safeIdentifier(p.resourceTable),keyColumn=safeIdentifier(p.resourceKey),alias=safeIdentifier(p.alias);
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      const target=await client.query("SELECT "+keyColumn+" AS id FROM "+resource+" WHERE "+alias+"=$1 FOR UPDATE",[key]);
      if(target.rowCount!==1)throw new Problem(404,"Not found");
      const parent=target.rows[0].id;
      let result:unknown=null;
      if(create){
        const inserted=await client.query("INSERT INTO "+table+" (parent_id,author_id,body) VALUES ($1,$2,$3) RETURNING child_id",[parent,subject,value]);
        const projected=await client.query(op.relatedReadSql,[parent,inserted.rows[0].child_id,subject]);
        if(projected.rowCount!==1)throw new Error("Missing child projection");
        result=JSON.parse(projected.rows[0].result);
      }else{
        if(this.entities.get(op.entity)?.resourceAlias?.ownerDenial==="forbidden"){
          const child=await client.query("SELECT author_id FROM "+table+" WHERE parent_id=$1 AND child_id=$2 FOR UPDATE",[parent,id]);
          if(child.rowCount!==1)throw new Problem(404,"Not found",op.errorBodies?.some(b=>b.status===404&&b.messages?.some(m=>m.key===p.single&&m.code==="missing_child"))?[{field:p.single,code:"missing_child"}]:undefined);
          if(child.rows[0].author_id!==subject)throw ownerRefusal();
        }
        const deleted=await client.query("DELETE FROM "+table+" WHERE parent_id=$1 AND child_id=$2 AND author_id=$3",[parent,id,subject]);
        if(deleted.rowCount!==1)throw new Problem(404,"Not found");
      }
      await client.query("COMMIT");return result;
    }catch(error){await client.query("ROLLBACK");if((error as {code?:string})?.code==="23503")throw new Problem(401,"Account unavailable");throw error;}finally{client.release();}
  }
  private async resourceMembershipMutation(op:Operation,key:string|undefined,subject:string):Promise<unknown>{
    const p=op.resourceMembership;
    if(!p||!op.relatedReadSql||op.principalIssuer!=="local-account"||!subject)throw new Problem(403,"Invalid membership mutation");
    if(!key)throw new Problem(404,"Not found");
    const table=safeIdentifier(p.table),resource=safeIdentifier(p.resourceTable),idColumn=safeIdentifier(p.resourceKey),alias=safeIdentifier(p.alias);
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      // Serialize relation changes for the same target and hold it stable
      // against delete/rename until the contextual response is read.
      const target=await client.query("SELECT "+idColumn+" AS id FROM "+resource+" WHERE "+alias+"=$1 FOR UPDATE",[key]);
      if(target.rowCount!==1)throw new Problem(404,"Not found");
      const id=target.rows[0].id;
      if(op.kind==="resourceRelate")await client.query("INSERT INTO "+table+" (source_id,target_id) VALUES ($1,$2) ON CONFLICT (source_id,target_id) DO NOTHING",[subject,id]);
      else if(op.kind==="resourceUnrelate")await client.query("DELETE FROM "+table+" WHERE source_id=$1 AND target_id=$2",[subject,id]);
      else throw new Error("Invalid membership operation");
      const projection=await client.query(op.relatedReadSql,[id,subject]);
      if(projection.rowCount!==1)throw new Error("Missing membership projection");
      const result=JSON.parse(projection.rows[0].result);
      await client.query("COMMIT");return result;
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  private async projectedResourceMutation(e:Entity,op:Operation,key:string|undefined,body:unknown,subject:string):Promise<unknown>{
    const a=e.resourceAlias,owner=e.fields.find(f=>f.ownerManaged);
    if(!a||!owner||!e.localAccountOwner||!op.relatedReadSql||op.principalIssuer!=="local-account"||!subject)
      throw new Problem(403,"Invalid projected resource mutation");
    if(!isRecord(body))throw new Problem(400,"Expected JSON object");
    const create=op.kind==="create";
    if(!create&&op.kind!=="patchFields")throw new Error("Invalid projected operation");
    const tagPlan=create||e.resourceTags&&op.editFields?.includes(e.resourceTags.name)?e.resourceTags:undefined;
    const names=create?e.fields.filter(f=>f!==owner&&!f.serverTimestamp&&f.name!==e.publicIdentity&&f.name!==a.field).map(f=>f.name):(op.editFields??[]).filter(n=>n!==tagPlan?.name);
    const hasTags=!!tagPlan&&Object.hasOwn(body,tagPlan.name);
    let tags:string[]=[];
    let scalarBody=body;
    if(tagPlan&&Object.hasOwn(body,tagPlan.name)){
      const v=body[tagPlan.name];
      if(!Array.isArray(v)||v.length>tagPlan.maximum||v.some(t=>typeof t!=="string"||!/[^ \t\r\n\f\v]/.test(t)||[...t].length>tagPlan.maxLength||t.includes("\u0000"))||new Set(v).size!==v.length)throw new Problem(400,"Invalid resource tags");
      tags=v;scalarBody={...body};delete scalarBody[tagPlan.name];
    }
    const input=validateInput(e,scalarBody,names,false);
    if(!create&&!Object.keys(input).length&&!hasTags)throw new Problem(400,"At least one editable field is required");
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      let id:string;
      if(create){
        const generatedId=randomUUID();
        const enriched=validateInput(e,{...input,[e.publicIdentity]:generatedId,[a.field]:this.resourceAliasValue(input[a.source],generatedId,a.digestPrefixMax),[owner.name]:subject},e.fields.map(f=>f.name),true);
        const persisted=e.fields.filter(f=>!f.serverTimestamp),cols=persisted.map(f=>f.column);
        const inserted=await client.query("INSERT INTO "+e.table+" ("+cols.join(",")+") VALUES ("+cols.map((_,i)=>"$"+(i+1)).join(",")+") RETURNING "+e.identityColumn+" AS resource_id",persisted.map(f=>enriched[f.name]));
        id=inserted.rows[0].resource_id;
        if(tagPlan){
          const catalog=safeIdentifier(tagPlan.catalog),link=safeIdentifier(tagPlan.link);
          for(const tag of [...tags].sort())await client.query("INSERT INTO "+catalog+" (tag) VALUES ($1) ON CONFLICT (tag) DO NOTHING",[tag]);
          for(const [position,tag] of tags.entries())await client.query("INSERT INTO "+link+" (resource_id,tag,position) VALUES ($1,$2,$3)",[id,tag,position]);
        }
      }else{
        if(typeof key!=="string"||!key)throw new Problem(404,"Not found");
        const disclose=a.ownerDenial==="forbidden";
        const locked=await client.query("SELECT "+e.identityColumn+" AS resource_id,"+owner.column+" AS resource_owner FROM "+e.table+" WHERE "+a.column+"=$1"+(disclose?"":" AND "+owner.column+"=$2")+" FOR UPDATE",disclose?[key]:[key,subject]);
        if(locked.rowCount!==1)throw new Problem(404,"Not found");
        if(locked.rows[0].resource_owner!==subject)throw ownerRefusal(disclose?403:404);
        id=locked.rows[0].resource_id;
        let tagsChanged=false;
        if(hasTags&&tagPlan){
          const catalog=safeIdentifier(tagPlan.catalog),link=safeIdentifier(tagPlan.link);
          const before=await client.query("SELECT tag FROM "+link+" WHERE resource_id=$1 ORDER BY position",[id]);
          tagsChanged=JSON.stringify(before.rows.map(r=>r.tag))!==JSON.stringify(tags);
          if(tagsChanged){
            for(const tag of [...tags].sort())await client.query("INSERT INTO "+catalog+" (tag) VALUES ($1) ON CONFLICT (tag) DO NOTHING",[tag]);
            await client.query("DELETE FROM "+link+" WHERE resource_id=$1",[id]);
            for(const [position,tag] of tags.entries())await client.query("INSERT INTO "+link+" (resource_id,tag,position) VALUES ($1,$2,$3)",[id,tag,position]);
          }
        }
        const fields=names.filter(n=>Object.hasOwn(input,n));
        const columns=fields.map(n=>e.fields.find(f=>f.name===n)!.column);
        const values=fields.map(n=>input[n]);
        if(Object.hasOwn(input,a.source)){columns.push(a.column);values.push(this.resourceAliasValue(input[a.source],id,a.digestPrefixMax));}
        const assignments=columns.map((c,i)=>c+"=$"+(i+1));
        if(tagsChanged)assignments.push("pia_tag_revision=pia_tag_revision+1");
        if(assignments.length){
          const changed=await client.query("UPDATE "+e.table+" SET "+assignments.join(",")+" WHERE "+e.identityColumn+"=$"+(values.length+1)+" AND "+owner.column+"=$"+(values.length+2),[...values,id,subject]);
          if(changed.rowCount!==1)throw new Problem(404,"Not found");
        }
      }
      const projected=await client.query(op.relatedReadSql,[id,subject]);
      if(projected.rowCount!==1)throw new Error("Missing mutation projection");
      const result=JSON.parse(projected.rows[0].result);
      await client.query("COMMIT");
      return result;
    }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
  private async create(e:Entity,op:Operation,body:unknown,actor:string,capabilities:string[],ifMatch?:unknown,tenant?:string,credential?:string):Promise<Record<string,unknown>>{
    if(e.resourceAlias){
      const a=e.resourceAlias;
      if(!isRecord(body)||Object.hasOwn(body,e.publicIdentity)||Object.hasOwn(body,a.field))throw new Problem(400,"Generated identity and alias are server-managed");
      body={...body,[e.publicIdentity]:randomUUID(),[a.field]:this.resourceSlug(body[a.source])};
    }
    // Financial detail rows may only be inserted atomically by their header.
    // A separate child POST would alter the amount after payment initialization.
    if(spec.operations.some(x=>x.createDetails?.childEntity===e.name&&
      x.createDetails.chargeAmountField))
      throw new Problem(409,"Exact charge rows are immutable after order creation");
    if(isRecord(body))for(const b of op.createIntegerBounds??[]){
      if(!Object.hasOwn(body,b.field))continue;
      const value=body[b.field];
      if(typeof value!=="number"||!Number.isInteger(value)||value<b.min||value>b.max)
        throw new Problem(400,"Validation failed",[{field:b.field,code:Number.isInteger(value)?"out_of_range":"invalid_type"}]);
    }
    const plan=op.createDetails;
    let detailRows:Record<string,unknown>[]|undefined;
    let child:Entity|undefined;
    if(plan){
      if(!isRecord(body)||!Array.isArray(body[plan.rowsField])||
        (body[plan.rowsField] as unknown[]).length<1||
        (body[plan.rowsField] as unknown[]).length>plan.maxRows)
        throw new Problem(400,"Expected 1..20 typed detail rows");
      child=spec.entities.find(x=>x.name===plan.childEntity);
      if(!child)throw new Problem(400,"Unresolved child entity");
      detailRows=(body[plan.rowsField] as unknown[]).map(raw=>{
        if(!isRecord(raw)||Object.hasOwn(raw,plan.parentField))
          throw new Problem(400,"Invalid nested detail row");
        const joined={...raw,[plan.parentField]:body[e.publicIdentity]};
        return validateInput(child!,joined,child!.fields.filter(f=>!f.computedSum&&
          !f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal)
          .map(f=>f.name),true);
      });
    }
    const plain=plan?{...(body as Record<string,unknown>)}:body;
    if(plan)delete (plain as Record<string,unknown>)[plan.rowsField];
    if(plan?.chargeAmountField&&plan.chargeTotalField&&detailRows){
      if(!isRecord(plain)||Object.hasOwn(plain,plan.chargeTotalField))
        throw new Problem(400,"Client cannot provide an exact charge total");
      const total=e.fields.find(x=>x.name===plan.chargeTotalField);
      if(!total?.decimal)throw new Error("Missing reviewed exact total field");
      const scale=total.decimal.scale;
      const units=detailRows.reduce((acc,line)=>
        acc+decimalUnits(line[plan.chargeAmountField!] as string,scale),0n);
      plain[plan.chargeTotalField]=exactStringFromUnits(units,scale);
    }
    body=plain;
    const owner=e.fields.find(f=>f.ownerManaged);
    if(owner&&(!isRecord(body)||Object.hasOwn(body,owner.name)))throw new Problem(400,"Server-managed owner must not be supplied");
    if(op.moveUnits&&spec.operations.some(x=>x.entity===e.name&&x.reverseUnits)&&
      (!isRecord(body)||e.fields.some(f=>f.initial!==undefined&&Object.hasOwn(body,f.name))))
      throw new Problem(400,"Initial transfer state is server-managed");
    if(op.moveBatch&&spec.operations.some(x=>x.entity===e.name&&x.reverseBatch)&&
      (!isRecord(body)||e.fields.some(f=>f.initial!==undefined&&Object.hasOwn(body,f.name))))
      throw new Problem(400,"Initial batch state is server-managed");
    const reconciled=spec.operations.find(x=>x.kind==="reconcileExact"&&x.entity===e.name)?.exactReconciliation;
    if(!isRecord(body)||e.fields.some(f=>f.fixedInitial&&Object.hasOwn(body,f.name)))
      throw new Problem(400,"Server-owned fixed field cannot be supplied");
    const assigned=e.fields.find(f=>f.serverIdentity);
    // GEN-2: the database assigns the identity; a client value is never accepted.
    if(assigned&&isRecord(body)&&Object.hasOwn(body,assigned.name))
      throw new Problem(400,"Validation failed",[{field:assigned.name,code:"server_managed"}]);
    const writable=e.fields.filter(f=>!f.serverIdentity&&!f.serverTimestamp&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal).map(f=>f.name);
    if(reconciled?.serverOnly&&
      (!isRecord(body)||[reconciled.openingField,reconciled.availableField]
        .some(name=>Object.hasOwn(body,name))))
      throw new Problem(400,"Server-managed opening balance cannot be supplied");
    // Validate sources with safe zero placeholders first, before converting to
    // BigInt, so invalid JSON wire types and malformed strings get HTTP 400.
    let enriched=body;
    if(e.derivedReference){
      const p=e.derivedReference;
      if(!capabilities.includes(p.readCapability))throw new Problem(403,"Reference read capability required");
      if(!isRecord(body)||p.fields.some(n=>Object.hasOwn(body,n))||!Object.hasOwn(body,p.key))
        throw new Problem(400,"Server-derived reference attributes cannot be supplied");
      const clean=validateInput(e,body,writable.filter(n=>!p.fields.includes(n)),false);
      const result=await this.sqlPool().query("SELECT "+p.columns.map(safeIdentifier).join(",")+
        " FROM "+safeIdentifier(p.table)+" WHERE "+safeIdentifier(p.identity)+"=$1",[clean[p.key]]);
      if(result.rows.length!==1)throw new Problem(400,"Referenced resource unavailable");
      enriched={...clean,...Object.fromEntries(p.fields.map((n,i)=>[n,result.rows[0][p.columns[i]]]))};
    }
    if(reconciled?.serverOnly&&isRecord(body)){
      const zeros={...body,[reconciled.openingField]:"0",[reconciled.availableField]:"0"};
      const initial=owner?{...zeros,[owner.name]:actor}:zeros;
      const checked=validateInput(e,initial,writable,true);
      const scale=e.fields.find(f=>f.name===reconciled.openingField)!.decimal!.scale;
      const sum=reconciled.chargeSources.reduce((units,name)=>
        units+decimalUnits(checked[name] as string,scale),0n);
      const value=exactStringFromUnits(sum,scale);
      enriched={...body,[reconciled.openingField]:value,[reconciled.availableField]:value};
    }
    const ownedBody=owner?{...(enriched as Record<string,unknown>),[owner.name]:actor}:enriched;
    const input={...validateInput(e,ownedBody,writable,true)};
    for(const f of e.fields)if(f.initial!==undefined && !Object.hasOwn(input,f.name))
      input[f.name]=f.initial;
    // GEN-2: absence stores the declared default; an explicit null was already checked.
    for(const f of e.fields)if(f.default!==undefined&&!Object.hasOwn(input,f.name))
      input[f.name]=f.default;
    if(reconciled){
      const open=e.fields.find(f=>f.name===reconciled.openingField)!;
      const opening=decimalUnits(input[reconciled.openingField] as string,open.decimal!.scale);
      const available=decimalUnits(input[reconciled.availableField] as string,open.decimal!.scale);
      if(opening!==available)throw invalidField(e.fields.find(f=>f.name===reconciled.availableField)!,"invalid_comparison");
      // Re-evaluate the immutable declared source vector using exact minor units.
      // Never allow a request value to impersonate derived charge totals.
      if(reconciled.chargeSources.length){
        const sum=reconciled.chargeSources.reduce((units,name)=>
          units+decimalUnits(input[name] as string,open.decimal!.scale),0n);
        if(opening!==sum)
          throw invalidField(open,"invalid_comparison");
        const value=exactStringFromUnits(sum,open.decimal!.scale);
        input[reconciled.openingField]=value;
        input[reconciled.availableField]=value;
      }
    }
    const persisted=e.fields.filter(f=>!f.link&&!f.serverIdentity&&!f.serverTimestamp&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal);
    const links=e.fields.filter(f=>f.link&&Object.hasOwn(input,f.name));
    const cols=persisted.map(f=>f.column);
    const params=persisted.map(f=>f.type==="utcDateTime"&&input[f.name]!=null?
      parseTimestamp(input[f.name]):valueParam(f,input[f.name]??null));
    if(this.tenantEntity(e)){
      tenant=this.trustedTenant(tenant);
      // Hidden server-managed column: neither input validation nor TypeSpec
      // permits a client-supplied tenant identity.
      cols.push("protocolia_tenant_id");
      params.push(tenant);
    }
    const relation=e.ownerRelation;
    if(relation&&!capabilities.includes(relation.parentReadCapability))
      throw new Problem(403,"Parent read capability required for linking");
    // One SQL statement atomically checks that the parent is visible to this actor.
    // The FK separately protects against concurrent parent deletion.
    const insert="INSERT INTO "+e.table+" ("+cols.join(",")+") "+
      (relation?"SELECT ":"VALUES (")+cols.map((_,i)=>"$"+(i+1)).join(",")+
      (relation?" WHERE EXISTS (SELECT 1 FROM "+relation.parentTable+" WHERE "+
        relation.parentKey+"=$"+(cols.length+1)+" AND "+relation.parentOwnerColumn+
        "=$"+(cols.length+2)+") RETURNING "+e.identityColumn:")"+(assigned?" RETURNING "+e.identityColumn:""));
    let assignedId:unknown;
    const insertParams=relation?[...params,input[relation.field],actor]:params;
    // B17: a direct child POST must not bypass @createDetails maxRows.
    // The header row lock serializes competing appends within one document.
    const boundedCreator=spec.operations.find(x=>x.createDetails?.childEntity===e.name);
    if(boundedCreator&&!capabilities.includes(boundedCreator.capability))
      throw new Problem(403,"Parent write permission required to append a detail");
    if(op.reserve||op.moveUnits||op.moveBatch||op.createDetails||op.exactDebit||op.audit?.length||boundedCreator){
      const batch=op.moveBatch;
      const movement=op.moveUnits;
      const reservation=op.reserve;
      const exactDebit=op.exactDebit;
      const balanceId=exactDebit?input[exactDebit.referenceField]:undefined;
      const money=exactDebit?input[exactDebit.amountField]:undefined;
      if(exactDebit&&(typeof balanceId!=="string"||typeof money!=="string"))
        throw new Problem(400,"Invalid exact debit input");
      const stock=reservation?input[reservation.referenceField]:undefined;
      const amount=reservation?input[reservation.quantityField]:undefined;
      if(reservation&&(typeof stock!=="string"||!Number.isInteger(amount)||(amount as number)<1))
        throw new Problem(400,"Invalid reservation input");
      // Audit and domain effects always commit or roll back on the same pinned connection.
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        if(boundedCreator){
          const bound=boundedCreator.createDetails!;
          const parent=spec.entities.find(x=>x.name===boundedCreator.entity);
          if(!parent)throw new Error("Missing bounded detail header");
          const raw=input[bound.parentField];
          if(typeof raw!=="string"||!raw.trim())
            throw new Problem(400,"Invalid detail parent");
          const locked=await client.query("SELECT "+parent.identityColumn+" FROM "+
            parent.table+" WHERE "+parent.identityColumn+"=$1 FOR UPDATE",[raw]);
          if(locked.rowCount!==1)throw new Problem(400,"Detail parent not found");
          if(bound.versioned)await this.assertDocumentVersion(client,parent,raw,ifMatch);
          const fk=e.fields.find(x=>x.name===bound.parentField);
          if(!fk)throw new Error("Missing bounded detail relationship");
          const count=await client.query("SELECT COUNT(*)::int AS used FROM "+e.table+
            " WHERE "+fk.column+"=$1",[raw]);
          if(!count.rows.length||count.rows[0].used>=bound.maxRows)
            throw new Problem(409,"Document detail limit reached");
        }
        if(batch){
          const deltas=new Map<string,number>();
          for(const leg of batch.legs){
            const from=input[leg.sourceField],to=input[leg.targetField];
            const units=input[leg.quantityField];
            if(typeof from!=="string"||typeof to!=="string"||from===to||
              !Number.isInteger(units)||(units as number)<1)
              throw new Problem(400,"Invalid multi-leg movement");
            deltas.set(from,(deltas.get(from)??0)-(units as number));
            deltas.set(to,(deltas.get(to)??0)+(units as number));
          }
          const ids=[...deltas.keys()].sort();
          if(ids.some(id=>!id)||[...deltas.values()].some(x=>!Number.isSafeInteger(x)))
            throw new Problem(400,"Unsafe movement values");
          // Lock the union of participating accounts before any write; no per-leg lock inversion.
          const locked=await client.query("SELECT "+batch.stockKeyColumn+" FROM "+
            batch.stockTable+" WHERE "+batch.stockKeyColumn+"=ANY($1::text[]) ORDER BY "+
            batch.stockKeyColumn+" FOR UPDATE",[ids]);
          if(locked.rowCount!==ids.length)throw new Problem(400,"Movement stock account missing");
          for(const id of ids){
            const delta=deltas.get(id)!;
            if(delta===0)continue;
            const minimum=delta<0?-delta:0;
            const maximum=delta>0?batch.maxBalance-delta:batch.maxBalance;
            if(minimum>batch.maxBalance||maximum<0)
              throw new Problem(409,"Multi-leg capacity exceeded");
            const changed=await client.query("UPDATE "+batch.stockTable+" SET "+
              batch.availableColumn+"="+batch.availableColumn+"+$1 WHERE "+
              batch.stockKeyColumn+"=$2 AND "+batch.availableColumn+">=$3 AND "+
              batch.availableColumn+"<=$4",[delta,id,minimum,maximum]);
            if(changed.rowCount!==1)throw new Problem(409,"Multi-leg balance conflict");
          }
        }
        if(movement){
          const from=input[movement.sourceField],to=input[movement.targetField];
          const units=input[movement.quantityField];
          if(typeof from!=="string"||typeof to!=="string"||
              !Number.isInteger(units)||(units as number)<1||from===to)
            throw new Problem(400,"Invalid stock transfer");
          // Lock both parents in stable key order, even when concurrent moves run in reverse.
          const locked=await client.query("SELECT "+movement.stockKeyColumn+
            " FROM "+movement.stockTable+" WHERE "+movement.stockKeyColumn+
            " IN ($1,$2) ORDER BY "+movement.stockKeyColumn+" FOR UPDATE",[from,to]);
          if(locked.rowCount!==2)throw new Problem(400,"Transfer stock item missing");
          const debited=await client.query("UPDATE "+movement.stockTable+" SET "+
            movement.availableColumn+"="+movement.availableColumn+"-$1 WHERE "+
            movement.stockKeyColumn+"=$2 AND "+movement.availableColumn+">=$1",[units,from]);
          if(debited.rowCount!==1)throw new Problem(409,"Insufficient transferable units");
          const credited=await client.query("UPDATE "+movement.stockTable+" SET "+
            movement.availableColumn+"="+movement.availableColumn+"+$1 WHERE "+
            movement.stockKeyColumn+"=$2 AND "+movement.availableColumn+"<=$3",
            [units,to,movement.maxBalance-(units as number)]);
          if(credited.rowCount!==1)throw new Problem(409,"Destination capacity exceeded");
        }
        if(reservation){
        const debit=await client.query("UPDATE "+reservation.stockTable+" SET "+
          reservation.availableColumn+"="+reservation.availableColumn+"-$1 WHERE "+
          reservation.stockKeyColumn+"=$2 AND "+reservation.availableColumn+">=$1",
          [amount,stock]);
        if(!debit.rowCount){
          const existing=await client.query("SELECT 1 FROM "+reservation.stockTable+
            " WHERE "+reservation.stockKeyColumn+"=$1",[stock]);
          throw new Problem(existing.rowCount?409:400,
            existing.rowCount?"Insufficient stock":"Stock item not found");
        }
        }
        if(exactDebit){
          await this.requireConsistentExactLedger(client,exactDebit.balanceTable,
            exactDebit.balanceKey,balanceId as string);
          const result=await client.query("UPDATE "+exactDebit.balanceTable+" SET "+
            exactDebit.balanceColumn+"="+exactDebit.balanceColumn+"-$1::numeric WHERE "+
            exactDebit.balanceKey+"=$2 AND "+exactDebit.balanceColumn+">=$1::numeric",
            [money,balanceId]);
          if(!result.rowCount){
            const found=await client.query("SELECT 1 FROM "+exactDebit.balanceTable+
              " WHERE "+exactDebit.balanceKey+"=$1",[balanceId]);
            throw new Problem(found.rowCount?409:400,
              found.rowCount?"Insufficient exact balance":"Balance resource not found");
          }
        }
        const created=await client.query(insert,insertParams);
        if(relation&&!created.rowCount)throw new Problem(400,"Referenced resource unavailable");
        if(assigned)assignedId=created.rows[0]?.[e.identityColumn];
        if(detailRows&&child){
          const writable=child.fields.filter(f=>!f.computedSum&&!f.computedProduct&&
            !f.computedRoundedProduct&&!f.computedDiscountedTotal);
          const columnNames=writable.map(f=>f.column).join(",");
          const placeholders=writable.map((_,i)=>"$"+(i+1)).join(",");
          for(const detail of detailRows){
            const params=writable.map(f=>f.type==="utcDateTime"&&detail[f.name]!=null?
              parseTimestamp(detail[f.name]):detail[f.name]??null);
            await client.query("INSERT INTO "+child.table+" ("+columnNames+") VALUES ("+
              placeholders+")",params);
          }
        }
        if(op.audit?.length)await this.recordAudit(client,e,op,String(input[e.publicIdentity]),actor,null,input);
        if(credential)await client.query("INSERT INTO protocolia_account_credential (account_id,password_hash) VALUES ($1,$2)",[String(input[e.publicIdentity]),credential]);
        if(boundedCreator?.createDetails?.versioned){
          const parent=spec.entities.find(x=>x.name===boundedCreator.entity)!;
          await this.bumpDocumentVersion(client,parent,input[boundedCreator.createDetails.parentField] as string);
        }
        await client.query("COMMIT");
      }catch(error){
        await client.query("ROLLBACK");
        throw error;
      }finally{client.release();}
    }else if(credential){
      // The account row and its credential commit together.
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const created=await client.query(insert,insertParams);
        if(relation&&!created.rowCount)throw new Problem(400,"Referenced resource unavailable");
        if(assigned)assignedId=created.rows[0]?.[e.identityColumn];
        await client.query("INSERT INTO protocolia_account_credential (account_id,password_hash) VALUES ($1,$2)",[String(input[e.publicIdentity]),credential]);
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
    }else if(links.length){
      // GEN-6: the row and its reference-list links (and any created targets) commit together.
      this.linkAuthority(links,capabilities);
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const created=await client.query(insert,insertParams);
        if(relation&&!created.rowCount)throw new Problem(400,"Referenced resource unavailable");
        if(assigned)assignedId=created.rows[0]?.[e.identityColumn];
        await this.writeLinks(client,links,assigned?assignedId:input[e.publicIdentity],input,false,capabilities);
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
    }else {
      const created=await this.sqlPool().query(insert,insertParams);
      if(relation&&!created.rowCount)throw new Problem(400,"Referenced resource unavailable");
      if(assigned)assignedId=created.rows[0]?.[e.identityColumn];
    }
    if(assigned&&!Number.isInteger(assignedId))throw new Error("Database did not assign an identity");
    return this.row(e,String(assigned?assignedId:input[e.publicIdentity]),actor,tenant);
  }
  // S28: one processing step of a job queue (claims, runs and settles due jobs).
  async processJobs(functionName:string):Promise<number>{
    const job=spec.deferred?.find(d=>d.functionName===functionName);
    if(!job||!/^pia_jobs_step_[0-9]+$/.test(functionName))throw Error("Unknown job processor");
    const query="SELECT public."+functionName+"() AS handled";
    if(job.isolation!=="serializable"){
      const result=await this.sqlPool().query(query);
      return Number(result.rows[0]?.handled??0);
    }
    const client=await this.sqlPool().connect();
    let begun=false,discard=false,committing=false;
    try{
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");begun=true;
      const result=await client.query(query);
      committing=true;await client.query("COMMIT");begun=false;
      return Number(result.rows[0]?.handled??0);
    }catch(error){
      if(begun)try{await client.query("ROLLBACK");begun=false;}catch{discard=true;}
      else discard=true;
      if(committing)discard=true;
      // Never replay the claim here. The next poll observes durable state.
      throw error;
    }finally{client.release(discard?true:undefined);}
  }
  // S27: delimited text import. Each line becomes an ordinary create with all
  // of its checks; a malformed or refused line is skipped and counted.
  private parseRecord(e:Entity,t:NonNullable<Operation["textRecords"]>,line:string):Record<string,unknown>|null{
    const values=line.split(",");
    let tailStart=t.fields.length;
    while(tailStart>0&&!e.fields.find(f=>f.name===t.fields[tailStart-1].name)?.required)tailStart--;
    const omitted=values.length===tailStart&&tailStart<t.fields.length;
    if(!omitted&&values.length!==t.fields.length)return null;
    const record:Record<string,unknown>={};
    for(let i=0;i<values.length;i++){
      const spec=t.fields[i],field=e.fields.find(f=>f.name===spec.name),raw=values[i];
      if(!field)return null;
      if(spec.codec==="hhmm"||spec.codec==="hhmmInclusiveEnd"){
        // Numeric HHMM source records may omit leading zeroes; output stays four digits.
        if(!/^[0-9]{1,4}$/.test(raw))return null;
        const digits=Number(raw),h=Math.floor(digits/100),m=digits%100;
        if(h>23||m>59)return null;
        record[spec.name]=h*60+m+(spec.codec==="hhmmInclusiveEnd"?1:0);
      }else if(field.type==="int32"){
        if(!/^-?[0-9]{1,10}$/.test(raw))return null;
        record[spec.name]=Number(raw);
      }else record[spec.name]=raw;
    }
    // The optional tail is absent exactly when the declared field has the value.
    if(t.tailWhen&&(record[t.tailWhen.field]===t.tailWhen.equals)!==omitted)return null;
    if(t.identityFrom)record[e.publicIdentity]=t.identityFrom.map(n=>String(record[n])).join("-");
    return record;
  }
  private async importRecords(e:Entity,op:Operation,body:unknown,subject:string,capabilities:string[]):Promise<unknown>{
    const t=op.textRecords,create=spec.operations.find(x=>x.entity===e.name&&x.kind==="create");
    if(!t||!create)throw new Problem(403,"Invalid text import");
    if(!isRecord(body)||Object.keys(body).length!==1||typeof body[t.request]!=="string")throw new Problem(400,"Expected {\""+(t?.request??"text")+"\":string}");
    const text=body[t.request] as string;
    if(text.length>1000000)throw new Problem(400,"Text too large");
    const lines=text.split(/\r?\n/).filter(line=>line.trim()!=="");
    if(lines.length>5000)throw new Problem(400,"Too many lines");
    const created:unknown[]=[];let skipped=0;
    for(const line of lines){
      const record=this.parseRecord(e,t,line);
      if(!record){skipped++;continue;}
      try{created.push(await this.create(e,create,record,subject,capabilities));}
      catch(error){
        // A refused line (validation, or a database constraint such as a
        // duplicate) is skipped; anything else stops the import.
        const code=(error as {code?:string}).code;
        if(error instanceof Problem&&[400,409].includes(error.status)||typeof code==="string"&&/^(23|22)/.test(code)){skipped++;continue;}
        throw error;
      }
    }
    return {[t.list]:created,[t.skipped]:skipped};
  }
  // S27: delimited text export of one row's child sections, in identity order.
  private async exportRecords(e:Entity,op:Operation,key:string,capabilities:string[]):Promise<string>{
    if(!op.textExport)throw new Problem(403,"Invalid text export");
    for(const section of op.textExport)if(section.requiredReads.some(c=>!capabilities.includes(c)))throw new Problem(403,"Insufficient related read capability");
    const found=await this.sqlPool().query("SELECT 1 FROM "+e.table+" WHERE "+e.identityColumn+"=$1",[key]);
    if(found.rowCount!==1)throw new Problem(404,"Not found");
    const lines:string[]=[];
    for(const section of op.textExport){
      const joins=[...new Map(section.columns.filter(c=>c.join).map(c=>[c.join!.alias,c.join!])).values()]
        .map(j=>" JOIN "+j.table+" "+j.alias+" ON "+j.alias+"."+j.key+"=t."+j.on).join("");
      const rows=await this.sqlPool().query("SELECT "+section.columns.map((c,i)=>c.column+" AS c"+i).join(",")+" FROM "+section.table+" t"+joins+
        " WHERE t."+section.referenceColumn+"=$1 ORDER BY t."+section.identityColumn+" COLLATE \"C\"",[key]);
      for(const row of rows.rows){
        const values=section.columns.map((c,i)=>{
          const v=row["c"+i];
          if(v===null||v===undefined)return null;
          if(c.codec==="hhmm"||c.codec==="hhmmInclusiveEnd"){const n=Number(v)-(c.codec==="hhmmInclusiveEnd"?1:0);return String(Math.floor(n/60)).padStart(2,"0")+String(n%60).padStart(2,"0");}
          return String(v);
        });
        // Absent trailing values are left out; an absent value inside the line stays empty.
        while(values.length&&values[values.length-1]===null)values.pop();
        lines.push(values.map(v=>v??"").join(","));
      }
    }
    return lines.length?lines.join("\n")+"\n":"";
  }
  // S25: idempotently relate or unrelate the signed-in subject to the row
  // named by the key, then answer with that row as the declared GET shows it.
  private async relation(e:Entity,op:Operation,key:string,subject:string):Promise<unknown>{
    const owner=e.fields.find(f=>f.ownerManaged),field=e.fields.find(f=>f.name===op.field);
    const respond=spec.operations.find(x=>x.name===op.respondWith&&x.kind==="get");
    const target=respond?this.entities.get(respond.entity):undefined;
    if(!owner||!field||!subject||!respond||!target)throw new Problem(403,"Invalid relation");
    if(typeof key!=="string"||!key||[...key].length>255||key.includes("\u0000"))throw new Problem(404,"Not found");
    if(op.kind==="relate"){
      // One junction row per (subject, row): its identity derives from the pair.
      const id=createHash("sha256").update(subject+"\u0000"+key).digest("hex").slice(0,40);
      try{
        await this.sqlPool().query("INSERT INTO "+e.table+" ("+e.identityColumn+","+owner.column+","+field.column+
          ") VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",[id,subject,key]);
      }catch(error){if((error as {code?:string}).code==="23503")throw new Problem(404,"Not found");throw error;}
    }else await this.sqlPool().query("DELETE FROM "+e.table+" WHERE "+owner.column+"=$1 AND "+field.column+"=$2",[subject,key]);
    const payload=this.readResponse(respond,await this.row(target,key,subject));
    return respond.responseEnvelope?{[respond.responseEnvelope]:payload}:payload;
  }
  private async patchTogether(e:Entity,op:Operation,key:string,body:unknown,
    subject?:string):Promise<Record<string,unknown>>{
    const keys=op.input?.split(",")??[];
    if(keys.length<2||keys.length>4||new Set(keys).size!==keys.length||
       !isRecord(body)||Object.keys(body).length!==keys.length||
       keys.some(name=>!Object.hasOwn(body,name)))
      throw new Problem(400,"Expected all compound business-key fields");
    const input=validateInput(e,body,keys,false);
    const columns=keys.map(name=>e.fields.find(f=>f.name===name)!.column);
    const owner=e.fields.find(f=>f.ownerManaged);
    if(owner&&!subject)throw new Problem(403,"Owner-scoped update denied");
    const values=[...keys.map(name=>input[name]),key];
    if(owner)values.push(subject);
    const assignments=columns.map((column,index)=>column+"=$"+(index+1)).join(",");
    const updated=await this.sqlPool().query("UPDATE "+e.table+" SET "+
      assignments+" WHERE "+e.identityColumn+"=$"+(keys.length+1)+
      (owner?" AND "+owner.column+"=$"+(keys.length+2):"")+
      " RETURNING "+e.identityColumn,values);
    if(updated.rowCount!==1)throw new Problem(404,"Not found");
    return this.row(e,key,subject);
  }

  // GEN-5: lock the row, check owner/override/parent owner, then write; any
  // refusal or failure rolls back the whole operation (no partial effect).
  // GEN-6: naming targets needs their read grant (403 before any write).
  private linkAuthority(links:Field[],capabilities:string[]):void{
    for(const f of links){
      const p=f.link!;
      if(p.readCapability&&!capabilities.includes(p.readCapability))throw new Problem(403,"Missing reference read authority");
    }
  }
  // GEN-6: replace the links of one owner row, in list order, inside the caller's transaction.
  // Creating a missing target needs its create grant: without it, a missing name is a 403 and the transaction rolls back.
  private async writeLinks(client:PoolClient,links:Field[],owner:unknown,input:Record<string,unknown>,replace:boolean,capabilities:string[]):Promise<void>{
    for(const f of links){
      const p=f.link!,keys=(input[f.name]??[]) as Array<string|number>;
      const t=safeIdentifier(p.table),arr=p.keyType==="int32"?"integer[]":"text[]",ids=p.targetType==="int32"?"integer[]":"text[]";
      if(replace)await client.query("DELETE FROM "+t+" WHERE "+safeIdentifier(p.ownerColumn)+"=$1",[owner]);
      if(!keys.length)continue;
      const creates=p.mode==="create"&&(!p.createCapability||capabilities.includes(p.createCapability));
      if(creates)
        await client.query("INSERT INTO "+safeIdentifier(p.targetTable)+" ("+safeIdentifier(p.targetKey)+") SELECT DISTINCT k FROM unnest($1::"+arr+") AS k ON CONFLICT ("+safeIdentifier(p.targetKey)+") DO NOTHING",[keys]);
      const found=await client.query("SELECT "+safeIdentifier(p.targetIdentity)+' AS "id",'+safeIdentifier(p.targetKey)+' AS "k" FROM '+safeIdentifier(p.targetTable)+
        " WHERE "+safeIdentifier(p.targetKey)+"=ANY($1::"+arr+") FOR KEY SHARE",[keys]);
      const byKey=new Map(found.rows.map(r=>[r.k,r.id]));
      const missing=keys.findIndex(k=>!byKey.has(k));
      if(missing>=0&&p.mode==="create"&&!creates)throw new Problem(403,"Missing reference create authority");
      if(missing>=0)throw new Problem(400,"Validation failed",[{field:f.name+"["+missing+"]",code:"reference"}]);
      await client.query("INSERT INTO "+t+" ("+safeIdentifier(p.ownerColumn)+","+safeIdentifier(p.targetColumn)+","+safeIdentifier(p.positionColumn)+
        ") SELECT $1, x.id, (x.n - 1)::integer FROM unnest($2::"+ids+") WITH ORDINALITY AS x(id,n)",[owner,keys.map(k=>byKey.get(k))]);
    }
  }
  // F2: each named row must exist (400) and be one the writer may write (403).
  // The owner of such a row never changes and the restricting reference keeps
  // it from being deleted while named, so the check holds when the write commits.
  private async namedRowAuthority(db:{query:(text:string,values?:unknown[])=>Promise<{rowCount:number|null;rows:Record<string,unknown>[]}>},
    e:Entity,rows:NamedRow[],body:Record<string,unknown>,session:{username:string;capabilities:string[]}):Promise<void>{
    for(const r of rows){
      if(!Object.hasOwn(body,r.field))continue;
      const f=e.fields.find(x=>x.name===r.field);
      if(!f)throw new Error("Named row plan mismatch");
      const value=body[r.field];
      if(value===null&&f.nullable)continue;
      if(f.type==="int32"?!Number.isInteger(value):typeof value!=="string")throw invalidField(f,"invalid_type");
      // F2: under shared access a record the writer cannot read is answered as
      // missing (400), one read below the reference's level as forbidden (403).
      if(r.need!==undefined){
        const found=await db.query(namedSql(r.lock,["subject","bypass","value"]),[session.username,!!r.override&&session.capabilities.includes(r.override),value]);
        const level=found.rowCount===1?Number(found.rows[0].l):0;
        if(level<1)throw new Problem(400,"Validation failed",[{field:r.field,code:"reference"}]);
        if(level<r.need)throw new Problem(403,"Missing access level on the referenced record");
        // F2: nothing is added or moved under a locked record.
        if(found.rows[0].k===true)throw new Problem(403,"The referenced record is locked");
        continue;
      }
      const found=await db.query(namedSql(r.lock,["value"]),[value]);
      if(found.rowCount!==1)throw new Problem(400,"Validation failed",[{field:r.field,code:"reference"}]);
      if(found.rows[0].o!==session.username&&!(r.override&&session.capabilities.includes(r.override)))
        throw new Problem(403,"Missing reference write authority");
    }
  }
  /** F2: a record never moves inside itself or below its own descendants, nor past the depth bound. */
  private async treeMove(db:{query:(text:string,values?:unknown[])=>Promise<{rowCount:number|null;rows:Record<string,unknown>[]}>},
    tree:SharedTree,value:unknown,key:unknown):Promise<void>{
    const found=await db.query(namedSql(tree.move,["value","key"]),[value,key??null]);
    const c=Number(found.rows[0]?.c??1);
    if(c===1)throw new Problem(400,"Validation failed",[{field:tree.field,code:"cycle"}]);
    if(c!==0)throw new Problem(400,"Validation failed",[{field:tree.field,code:"depth"}]);
  }
  private async accessLevel(db:{query:(text:string,values?:unknown[])=>Promise<{rowCount:number|null;rows:Record<string,unknown>[]}>},
    plan:SharedLevel,key:unknown,session:{username:string;capabilities:string[]}):Promise<number>{
    const found=await db.query("SELECT "+safeIdentifier(plan.function)+"($1,$2,$3) AS l",[session.username,!!plan.override&&session.capabilities.includes(plan.override),key]);
    return Number(found.rows[0]?.l??0);
  }
  /** F4: the request of a document: the row and its lines checked as a create checks them,
   * without what the server derives; then the document's function writes everything. */
  private async createDocument(e:Entity,op:Operation,body:unknown,session:{username:string;capabilities:string[]}):Promise<Record<string,unknown>>{
    const d=op.document!;
    if(!isRecord(body))throw new Problem(400,"Expected JSON object");
    const own=d.derived.filter(x=>!x.includes(".")),lineDerived=d.rowsField?d.derived.filter(x=>x.startsWith(d.rowsField+".")).map(x=>x.slice(d.rowsField!.length+1)):[];
    for(const name of own)if(Object.hasOwn(body,name))throw new Problem(400,"Validation failed",[{field:name,code:"server_managed"}]);
    const plain=(f:Field)=>!f.serverIdentity&&!f.serverTimestamp&&!f.ownerManaged&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.link;
    const parent={...body};
    let lines:unknown[]=[];
    if(d.rowsField){
      const raw=body[d.rowsField];
      if(!Array.isArray(raw)||raw.length<1||raw.length>(d.maxRows??1))throw new Problem(400,"Validation failed",[{field:d.rowsField,code:"size"}]);
      delete parent[d.rowsField];
      const child=spec.entities.find(x=>x.name===d.childEntity);
      if(!child)throw new Error("Document plan mismatch");
      const linkField=child.fields.find(f=>f.reference?.target===e.name)!;
      const allowed=child.fields.filter(f=>plain(f)&&f.name!==linkField.name&&!lineDerived.includes(f.name)).map(f=>f.name);
      lines=raw.map(line=>{
        if(!isRecord(line))throw new Problem(400,"Validation failed",[{field:d.rowsField!,code:"invalid_type"}]);
        for(const name of lineDerived)if(Object.hasOwn(line,name))throw new Problem(400,"Validation failed",[{field:d.rowsField+"."+name,code:"server_managed"}]);
        const placeholder=linkField.type==="int32"?1:"x";
        const checked=validateInput(child,{...line,[linkField.name]:placeholder},[...allowed,linkField.name],true);
        delete checked[linkField.name];
        for(const f of child.fields)if(f.default!==undefined&&!Object.hasOwn(checked,f.name)&&allowed.includes(f.name))checked[f.name]=f.default;
        return checked;
      });
    }
    const allowedParent=e.fields.filter(f=>plain(f)&&!own.includes(f.name)).map(f=>f.name);
    // The author (@ownerIdentity) is the caller, written by the function: never sent.
    const authors=e.fields.filter(f=>f.ownerManaged);
    for(const f of authors)if(Object.hasOwn(parent,f.name))throw new Problem(400,"Validation failed",[{field:f.name,code:"server_managed"}]);
    const input={...validateInput(e,{...parent,...Object.fromEntries(authors.map(f=>[f.name,"x"]))},[...allowedParent,...authors.map(f=>f.name)],true)};
    for(const f of authors)delete input[f.name];
    for(const f of e.fields)if(f.default!==undefined&&!Object.hasOwn(input,f.name)&&allowedParent.includes(f.name))input[f.name]=f.default;
    const plan=e.sharedAccess!;
    try{
      const found=await this.sqlPool().query("SELECT "+safeIdentifier(d.function)+"($1,$2,$3::jsonb,$4::jsonb) AS k",
        [session.username,!!plan.override&&session.capabilities.includes(plan.override),JSON.stringify(input),JSON.stringify(lines)]);
      return await this.row(e,String(found.rows[0].k),session.username,undefined,false,session);
    }catch(error){throw this.derivationFailure(error);}
  }
  /** F4: a row recomputed from its declared derivations, under the caller's level. */
  private async recompute(e:Entity,op:Operation,key:string,session:{username:string;capabilities:string[]}):Promise<Record<string,unknown>>{
    const plan=e.sharedAccess!,id=e.fields.find(f=>f.name===e.publicIdentity)!;
    if(id.type==="int32"&&!/^(0|-?[1-9][0-9]{0,9})$/.test(key))throw new Problem(404,"Not found");
    try{
      await this.sqlPool().query("SELECT "+safeIdentifier(op.recompute!.function)+"($1,$2,$3) AS k",
        [session.username,!!plan.override&&session.capabilities.includes(plan.override),id.type==="int32"?Number(key):key]);
    }catch(error){throw this.derivationFailure(error);}
    return await this.row(e,key,session.username,undefined,false,session);
  }
  /** F4: what a document or recomputation refused, as an answer. */
  private derivationFailure(error:unknown):unknown{
    const pg=error as {code?:string;message?:string};
    if(pg?.code==="PZ422")return new Problem(422,String(pg.message??"Unprocessable"));
    if(pg?.code==="PZ404")return new Problem(404,"Not found");
    if(pg?.code==="PZ403")return new Problem(403,String(pg.message??"Forbidden"));
    if(pg?.code==="PZ400"){const m=/^reference:([A-Za-z][A-Za-z0-9_]*)$/.exec(String(pg.message??""));return new Problem(400,"Validation failed",[{field:m?m[1]:"lines",code:m?"reference":"size"}]);}
    if(["23503","23514","23502","22003","22P02"].includes(pg?.code??""))return new Problem(400,"Validation failed");
    if(pg?.code==="23505")return new Problem(409,"Conflict");
    return error;
  }
  /** F2: the caller's effective level on each answered record (@callerLevel), from the level function. */
  private async withCallerLevel(e:Entity,data:unknown,session:{username:string;capabilities:string[]}):Promise<unknown>{
    const plan=e.sharedAccess,name=plan?.callerLevel,hidden=Object.entries(plan?.hidden??{});
    if(!plan||!name&&!hidden.length)return data;
    const rows=(isRecord(data)&&Array.isArray(data.items)?data.items:[data]).filter(isRecord);
    if(!rows.length)return data;
    const id=e.fields.find(f=>f.name===e.publicIdentity)!;
    const found=await this.sqlPool().query("SELECT k::text AS k, "+safeIdentifier(plan.function)+"($1,$2,k) AS l FROM unnest($3::"+(id.type==="int32"?"integer":"text")+"[]) k",
      [session.username,!!plan.override&&session.capabilities.includes(plan.override),rows.map(r=>r[e.publicIdentity])]);
    const levels=new Map(found.rows.map(r=>[String(r.k),Number(r.l)]));
    const named=(l:number)=>l>=3?"admin":l>=2?"write":"read";
    // F4: a property above the caller's level on the row is not answered (@readLevel).
    const mark=(r:Record<string,unknown>)=>{
      const level=levels.get(String(r[e.publicIdentity]))??0,out={...r};
      for(const [field,need] of hidden)if(level<need)delete out[field];
      if(name)out[name]=named(level);
      return out;
    };
    return isRecord(data)&&Array.isArray(data.items)?{...data,items:data.items.map(r=>isRecord(r)?mark(r):r)}:isRecord(data)?mark(data):data;
  }
  /** F2: the SQL predicate that keeps only rows the caller may read. */
  private sharedReadPredicate(e:Entity,args:unknown[],access?:{username:string;capabilities:string[];level?:number}):string{
    const plan=e.sharedAccess!;
    if(!access?.username)throw new Problem(401,"Authentication required");
    args.push(access.username,!!plan.override&&access.capabilities.includes(plan.override));
    // F4: an operation's own level (@accessLevel) raises the level a reader needs.
    const need=access.level===2||access.level===3?access.level:1;
    return safeIdentifier(plan.function)+"($"+(args.length-1)+",$"+args.length+","+safeIdentifier(e.identityColumn)+") >= "+need;
  }
  /** Checks the request of a guarded write once, before any row is touched. */
  private guardedInput(e:Entity,g:GuardedWrite,body:unknown,session:{username:string;capabilities:string[]}):{input:Record<string,unknown>;names:string[]}{
    if(g.entity!==e.name||g.table!==e.table)throw new Error("Guarded write plan mismatch");
    if(!session.username)throw new Problem(401,"Authentication required");
    let input:Record<string,unknown>={},names:string[]=[];
    if(g.mode==="edit"){
      const allowed=(g.fields??[]).map(f=>f.name);
      if(!isRecord(body))throw new Problem(400,"Expected JSON object");
      names=Object.keys(body);
      for(const name of names)if(!allowed.includes(name)){
        const f=e.fields.find(x=>x.name===name);
        const managed=!!f&&(f.ownerManaged||f.serverIdentity||f.name===e.publicIdentity||!!f.serverTimestamp);
        throw new Problem(400,"Validation failed",[{field:name,code:!f?"unknown_field":managed?"server_managed":"not_editable"}]);
      }
      if(!names.length)throw new Problem(400,"Expected at least one field");
      if(g.replace){const missing=allowed.find(n=>!names.includes(n));if(missing)throw invalidField(e.fields.find(f=>f.name===missing)!,"required");}
      input=validateInput(e,body,allowed,false);
      this.linkAuthority(e.fields.filter(f=>f.link&&names.includes(f.name)),session.capabilities);
      for(const r of g.referenceReads??[])
        if(names.includes(r.field)&&!session.capabilities.includes(r.capability))throw new Problem(403,"Missing reference read authority");
    }else if(body!=null&&(!isRecord(body)||Object.keys(body).length!==0))throw new Problem(400,"Unexpected request body");
    return {input,names};
  }
  private async guardedWrite(e:Entity,op:Operation,key:string,parent:unknown,body:unknown,
    session:{username:string;capabilities:string[]}):Promise<Record<string,unknown>|undefined>{
    const g=op.guardedWrite!;
    const {input,names}=this.guardedInput(e,g,body,session);
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      const out=await this.guardedRow(client,e,g,key,parent,input,names,session);
      await client.query("COMMIT");
      return out;
    }catch(error){
      await client.query("ROLLBACK");
      throw this.guardedFailure(g,error);
    }finally{client.release();}
  }
  /** F2: one guarded write over many rows, in one transaction. Each row is
   * locked in identity order and checked as the single write checks it; the
   * first refusal or failure undoes every row already written. */
  private async batchWrite(e:Entity,op:Operation,body:unknown,session:{username:string;capabilities:string[]}):Promise<Record<string,unknown>[]>{
    const b=op.batch!,inner=spec.operations.find(x=>x.name===b.of),g=inner?.guardedWrite;
    if(!inner||!g||inner.entity!==e.name||g.mode!==b.mode||inner.capability!==op.capability)throw new Error("Batch plan mismatch");
    if(!isRecord(body))throw new Problem(400,"Expected JSON object");
    const allowed=b.changes?[b.ids,b.changes]:[b.ids];
    for(const name of Object.keys(body))if(!allowed.includes(name))throw new Problem(400,"Validation failed",[{field:name,code:"unknown_field"}]);
    const ids=body[b.ids];
    if(!Array.isArray(ids)||ids.length<1||ids.length>b.max)throw new Problem(400,"Validation failed",[{field:b.ids,code:"size"}]);
    const keys=ids.map(id=>{
      if(b.identityType==="int32"?!Number.isInteger(id)||(id as number)< -2147483648||(id as number)>2147483647:typeof id!=="string"||!id.length)
        throw new Problem(400,"Validation failed",[{field:b.ids,code:"type"}]);
      return String(id);
    });
    if(new Set(keys).size!==keys.length)throw new Problem(400,"Validation failed",[{field:b.ids,code:"duplicate"}]);
    if(b.changes&&!Object.hasOwn(body,b.changes))throw new Problem(400,"Validation failed",[{field:b.changes,code:"required"}]);
    const {input,names}=this.guardedInput(e,g,b.changes?body[b.changes]:undefined,session);
    const order=[...keys].sort(b.identityType==="int32"?(x,y)=>Number(x)-Number(y):(x,y)=>x<y?-1:x>y?1:0);
    const client=await this.sqlPool().connect(),written=new Map<string,Record<string,unknown>|undefined>();
    try{
      await client.query("BEGIN");
      for(const key of order)written.set(key,await this.guardedRow(client,e,g,key,undefined,input,names,session));
      await client.query("COMMIT");
    }catch(error){
      await client.query("ROLLBACK");
      throw this.guardedFailure(g,error);
    }finally{client.release();}
    return g.mode==="delete"?[]:keys.map(k=>this.readResponse(inner,written.get(k)) as Record<string,unknown>);
  }
  private async guardedRow(client:PoolClient,e:Entity,g:GuardedWrite,key:string,parent:unknown,input:Record<string,unknown>,names:string[],
    session:{username:string;capabilities:string[]}):Promise<Record<string,unknown>|undefined>{
      const tree=e.sharedAccess?.tree,moving=g.mode==="edit"&&!!tree&&names.includes(tree.field);
      if(moving)await client.query(tree!.lock);
      const lockNames=g.lock.includes(":parent")?["id","parent"]:["id"];
      const locked=await client.query(namedSql(g.lock,lockNames),lockNames.length===2?[key,parent]:[key]);
      if(locked.rowCount!==1)throw new Problem(404,"Not found");
      // F2: a row the writer cannot read is missing; below the level it needs, forbidden.
      if(g.access){
        const level=await this.accessLevel(client,g.access,key,session);
        if(level<Math.max(1,g.access.read??1))throw new Problem(404,"Not found");
        // F2: a principal may leave its own grant ("p", plan with "leave").
        const leaving=locked.rows[0].p!=null&&locked.rows[0].p===session.username;
        if(level<g.access.need&&!g.owner&&!leaving)throw new Problem(403,"Missing access level");
        // F2: a row under a locked record is read-only ("k").
        if(locked.rows[0].k===true)throw new Problem(403,"The record is locked");
      }
      if(g.owner){
        const row=locked.rows[0];
        const allowed=row.o===session.username||(!!g.owner.override&&session.capabilities.includes(g.owner.override))||
          (g.mode==="delete"&&!!g.owner.parent&&row.po===session.username);
        if(!allowed)throw ownerRefusal(g.owner.denial===404?404:403);
      }
      if(g.namedRows)await this.namedRowAuthority(client,e,g.namedRows.filter(r=>names.includes(r.field)),input,session);
      if(moving&&input[tree!.field]!=null)await this.treeMove(client,tree!,input[tree!.field],key);
      let out:Record<string,unknown>|undefined;
      if(g.mode==="edit"){
        const declared=e.fields.filter(f=>names.includes(f.name));
        const links=declared.filter(f=>f.link);
        await this.writeLinks(client,links,key,input,true,session.capabilities);
        const fields=(g.fields??[]).filter(f=>names.includes(f.name)&&!declared.find(x=>x.name===f.name)?.link);
        const changed=fields.length?await client.query("UPDATE "+safeIdentifier(g.table)+" SET "+fields.map((f,i)=>safeIdentifier(f.column)+"=$"+(i+1)).join(",")+
          " WHERE "+safeIdentifier(g.identity)+"=$"+(fields.length+1)+" RETURNING "+this.columns(e),[...fields.map(f=>valueParam(e.fields.find(x=>x.name===f.name)!,input[f.name])),key]):
          await client.query(this.select(e)+" WHERE "+safeIdentifier(g.identity)+"=$1",[key]);
        if(changed.rowCount!==1)throw new Problem(404,"Not found");
        out=changed.rows[0];
      }else if(g.mode==="transition"){
        const changed=await client.query(namedSql(g.write!,["to","id","from"])+" RETURNING "+this.columns(e),[g.to,key,g.from]);
        if(changed.rowCount!==1)throw new Problem(409,"State changed");
        out=changed.rows[0];
      }else{
        const deleted=await client.query(namedSql(g.write!,["id"]),[key]);
        if(deleted.rowCount!==1)throw new Problem(404,"Not found");
      }
      return out;
  }
  private guardedFailure(g:GuardedWrite,error:unknown):unknown{
    const failed=error as {code?:string;constraint?:string};
    if(failed?.code==="23503"&&g.mode==="delete")return new Problem(409,"Referenced resource cannot be deleted");
    if(failed?.code==="23503"){
      const f=(g.fields??[]).find(x=>failed.constraint==="fk_"+g.table+"_"+x.column);
      return new Problem(400,"Validation failed",f?[{field:f.name,code:"reference"}]:undefined);
    }
    return error;
  }
  private async patch(e:Entity,op:Operation,key:string,body:unknown,subject?:string,ifMatch?:unknown):Promise<Record<string,unknown>>{
    const audited=Boolean(op.audit?.length);
    if(!isRecord(body)||Object.keys(body).length!==(audited?2:1)||
      !Object.hasOwn(body,op.input!)||(audited&&!Object.hasOwn(body,"expected")))
      throw new Problem(400,"Unexpected patch properties");
    const input=validateInput(e,{[op.input!]:body[op.input!]},[op.input!],false);
    if(audited){
      validateInput(e,{[op.input!]:body.expected},[op.input!],false);
      if(body.expected===input[op.input!])throw new Problem(409,"New value matches previous value");
    }
    const field=e.fields.find(f=>f.name===op.field)!;
    const owner=e.fields.find(f=>f.ownerManaged);
    if(owner&&(!subject||field.ownerManaged))throw new Problem(403,"Owner-scoped patch denied");
    const versionedCreator=spec.operations.find(x=>x.createDetails?.versioned&&
      x.createDetails.childEntity===e.name);
    if(audited){
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        let versionedParent:Entity|undefined;
        let versionedParentId:string|undefined;
        if(versionedCreator){
          const plan=versionedCreator.createDetails!;
          const fk=e.fields.find(x=>x.name===plan.parentField);
          versionedParent=spec.entities.find(x=>x.name===versionedCreator.entity);
          if(!fk||!versionedParent)throw new Error("Missing versioned parent relationship");
          const child=await client.query("SELECT "+fk.column+" FROM "+e.table+
            " WHERE "+e.identityColumn+"=$1",[key]);
          if(child.rowCount!==1)throw new Problem(404,"Detail not found");
          versionedParentId=child.rows[0][fk.column] as string;
          await this.assertDocumentVersion(client,versionedParent,versionedParentId,ifMatch);
        }
        const changed=await client.query("UPDATE "+e.table+" SET "+field.column+
          "=$1 WHERE "+e.identityColumn+"=$2 AND "+field.column+" IS NOT DISTINCT FROM $3 RETURNING "+
          e.identityColumn,[input[op.input!],key,body.expected]);
        if(!changed.rowCount){
          const found=await client.query("SELECT 1 FROM "+e.table+" WHERE "+
            e.identityColumn+"=$1",[key]);
          throw new Problem(found.rowCount?409:404,found.rowCount?
            "Stale expected value":"Not found");
        }
        await this.recordAudit(client,e,op,key,subject??"",
          {[op.input!]:body.expected},input);
        if(versionedParent&&versionedParentId)
          await this.bumpDocumentVersion(client,versionedParent,versionedParentId);
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key,subject);
    }
    if(e.resourceAlias){
      const a=e.resourceAlias;
      if(!owner||!subject||field.name!==a.source)throw new Problem(403,"Invalid alias mutation");
      const slug=this.resourceSlug(input[op.input!]);
      const changed=await this.sqlPool().query("UPDATE "+e.table+" SET "+field.column+"=$1,"+a.column+"=$2 WHERE "+a.column+"=$3 AND "+owner.column+"=$4 RETURNING "+this.columns(e),[input[op.input!],slug,key,subject]);
      if(!changed.rowCount)throw new Problem(404,"Not found");
      return changed.rows[0];
    }
    // Read the trigger-produced clocks from our own write, even under contention.
    const clocked=e.fields.some(f=>f.serverTimestamp==="update");
    const changed=await this.sqlPool().query("UPDATE "+e.table+" SET "+field.column+
      "=$1 WHERE "+e.identityColumn+"=$2"+(owner?" AND "+owner.column+"=$3":"")+
      " RETURNING "+(clocked?this.columns(e):e.identityColumn),owner?[input[op.input!],key,subject]:[input[op.input!],key]);
    if(!changed.rowCount)throw new Problem(404,"Not found");
    return clocked?changed.rows[0]:this.row(e,key,subject);
  }
  private async ownedCollection(op:Operation,key:string|undefined,body:unknown,capabilities:string[]):Promise<unknown>{
    const p=op.ownedCollection;
    if(!p||!/^pia_owned_(delete|replace)_[0-9]+$/.test(p.functionName))throw new Error("Unbound collection lifecycle");
    if(p.authorities.some(c=>!capabilities.includes(c)))throw new Problem(403,"Insufficient collection authority");
    if(!isRecord(body)||p.input&&(Object.keys(body).length!==1||!Array.isArray(body[p.input])))throw new Problem(400,"Invalid collection input");
    try{
      const result=await this.sqlPool().query("SELECT public."+safeIdentifier(p.functionName)+(p.input?"($1::jsonb)":"($1::text,$2::jsonb)")+" AS value",
        p.input?[JSON.stringify(body[p.input])]:[key,JSON.stringify(body)]);
      return result.rows[0].value;
    }catch(error){const code=(error as {code?:string})?.code;if(code==="PZ404")throw new Problem(404,"Collection parent missing");if(["PZ400","23503","23514","23502","22003"].includes(code??""))throw new Problem(400,"Invalid collection input");if(["PZ409","23505"].includes(code??""))throw new Problem(409,"Collection lifecycle conflict");throw error;}
  }
  private async relatedDecrement(op:Operation,body:unknown,capabilities:string[]):Promise<Record<string,unknown>>{
    const p=op.relatedDecrement;if(!p)throw new Error("Unbound related decrement");
    if(p.requiredRead.some(c=>!capabilities.includes(c)))throw new Problem(403,"Insufficient related read authority");
    const diff=p.difference;
    if(!diff){
      if(!isRecord(body)||Object.keys(body).length!==1||typeof body[p.input]!=="string")throw new Problem(400,"Invalid parent identity");
      try{const r=await this.sqlPool().query("SELECT public."+safeIdentifier(p.functionName)+"($1::text) AS updated",[body[p.input]]);return {updated:r.rows[0].updated};}
      catch(error){const code=(error as {code?:string})?.code;if(code==="PZ400")throw new Problem(400,"Invalid parent identity");if(code==="PZ409")throw new Problem(409,"Related decrement conflict");throw error;}
    }
    const supplied=diff&&isRecord(body)?body[diff.suppliedField]:undefined;
    const refund=typeof supplied==="number"&&Number.isFinite(supplied)?supplied:undefined;
    if(!isRecord(body)||Object.keys(body).length!==(diff?2:1)||typeof body[p.input]!=="string"||
      (diff&&(refund===undefined||!Number.isInteger(refund)||refund<0||refund>2147483647)))
      throw new Problem(400,"Invalid related input",undefined,refund);
    try{
      const r=await this.sqlPool().query("SELECT public."+safeIdentifier(p.functionName)+(diff?"($1::text,$2::integer)":"($1::text)")+" AS value",diff?[body[p.input],refund]:[body[p.input]]);
      return {[diff?diff.resultField:"updated"]:r.rows[0].value};
    }
    catch(error){const code=(error as {code?:string})?.code;if(code==="PZ400")throw new Problem(400,"Invalid related input",undefined,refund);if(code==="PZ409")throw new Problem(409,"Related decrement conflict",undefined,refund);throw error;}
  }
  private async batchIncrement(op:Operation,body:unknown):Promise<Record<string,unknown>>{
    if(!op.batchIncrement||!isRecord(body))throw new Problem(400,"Invalid batch input");
    try{const result=await this.sqlPool().query("SELECT public."+safeIdentifier(op.batchIncrement.functionName)+"($1::jsonb) AS updated",[JSON.stringify(body)]);return {updated:result.rows[0].updated};}
    catch(error){const code=(error as {code?:string})?.code;if(code==="PZ400")throw new Problem(400,"Invalid batch input");if(code==="PZ409")throw new Problem(409,"Batch conflicts with current state");throw error;}
  }
  private async increment(e:Entity,op:Operation,key:string,body:unknown):Promise<Record<string,unknown>>{
    if(!isRecord(body)||Object.keys(body).length!==1||
      !Object.hasOwn(body,op.input!))throw new Problem(400,"Invalid increment");
    const amount=body[op.input!];
    if(!Number.isInteger(amount)||(amount as number)<(op.inputMin??1)||
      (amount as number)>(op.inputMax??1000))throw new Problem(400,"Invalid increment");
    const col=e.fields.find(f=>f.name===op.field)!.column;
    const changed=await this.sqlPool().query("UPDATE "+e.table+" SET "+col+"="+col+"+$1 WHERE "+
      e.identityColumn+"=$2 AND "+col+"<=2147483647-$1 RETURNING "+e.identityColumn,[amount,key]);
    if(!changed.rowCount){await this.row(e,key);throw new Problem(409,"Integer overflow");}
    return this.row(e,key);
  }
  private async transition(e:Entity,op:Operation,key:string,body:unknown,actor:string,
    ifMatch?:unknown,tenant?:string):Promise<Record<string,unknown>>{
    if(body!==undefined&&body!==null&&(!isRecord(body)||Object.keys(body).length!==0))
      throw new Problem(400,"Transition does not accept input");
    const field=e.fields.find(f=>f.name===op.field)!;
    const prefix=e.name.toLowerCase();
    if(e.review){
      const owner=e.fields.find(f=>f.ownerManaged)!;
      const where=e.identityColumn+"=$1 AND "+e.review.column+"=$2 AND "+owner.column+"<>$2";
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const changed=await client.query("UPDATE "+e.table+" SET "+field.column+
          "=$3 WHERE "+where+" AND "+field.column+"=$4 RETURNING "+this.columns(e),
          [key,actor,op.to,op.from]);
        if(!changed.rowCount){
          const visible=await client.query("SELECT 1 FROM "+e.table+" WHERE "+where,[key,actor]);
          throw new Problem(visible.rowCount?409:404,"Decision unavailable");
        }
        await this.recordAudit(client,e,op,key,actor,{[field.name]:op.from},changed.rows[0]);
        await client.query("COMMIT");
        return changed.rows[0];
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
    }
    const hasCheckedDecision=spec.operations.some(x=>x.entity===e.name&&
      x.kind==="transition"&&x.capability===prefix+".decide.checked");
    if(this.tenantEntity(e)&&!hasCheckedDecision){
      tenant=this.trustedTenant(tenant);
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const changed=await client.query("UPDATE "+e.table+" SET "+field.column+
          "=$1 WHERE "+e.identityColumn+"=$2 AND "+field.column+
          "=$3 AND protocolia_tenant_id=$4 RETURNING "+e.identityColumn,
          [op.to,key,op.from,tenant]);
        if(changed.rowCount!==1){
          const seen=await client.query("SELECT 1 FROM "+e.table+
            " WHERE "+e.identityColumn+"=$1 AND protocolia_tenant_id=$2",[key,tenant]);
          throw new Problem(seen.rowCount?409:404,"Tenant-scoped transition unavailable");
        }
        await this.recordAudit(client,e,op,key,actor,
          {[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key,actor,tenant);
    }
    // Opt-in maker-checker profile, gated by a checked decision capability.
    // Persist the authenticated submitter in the SAME guarded state update.
    // The checker predicate is a single atomic SQL CAS, not a UI-only check.
    // Old .decide and entity .write transitions never enter this branch.
    const isMaker=hasCheckedDecision&&op.capability===prefix+".submit";
    const isChecker=hasCheckedDecision&&op.capability===prefix+".decide.checked";
    if(isMaker||isChecker){
      if(typeof actor!=="string"||!actor.trim()||actor.length>128)
        throw new Problem(401,"Missing verified transition subject");
      const scopedTenant=this.tenantEntity(e)?this.trustedTenant(tenant):null;
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        // Set a transaction-scoped authenticated subject for the DB trigger;
        // never a client-provided header. SET LOCAL expires on commit/rollback.
        await client.query("SELECT set_config('protocolia.subject',$1,true)",[actor]);
        // Verified tenant and maker separation are enforced in one atomic
        // CAS write, not in a preceding mutable read.
        const changed=isMaker?
          await client.query("UPDATE "+e.table+" SET "+field.column+
            "=$1, protocolia_submitted_by=$2 WHERE "+e.identityColumn+
            "=$3 AND "+field.column+"=$4 AND protocolia_submitted_by IS NULL"+
            (scopedTenant?" AND protocolia_tenant_id=$5":"")+" RETURNING "+
            e.identityColumn,scopedTenant?[op.to,actor,key,op.from,scopedTenant]:[op.to,actor,key,op.from]):
          await client.query("UPDATE "+e.table+" SET "+field.column+
            "=$1 WHERE "+e.identityColumn+"=$2 AND "+field.column+
            "=$3 AND protocolia_submitted_by IS NOT NULL AND "+
            "protocolia_submitted_by<>$4"+
            (scopedTenant?" AND protocolia_tenant_id=$5":"")+" RETURNING "+e.identityColumn,
            scopedTenant?[op.to,key,op.from,actor,scopedTenant]:[op.to,key,op.from,actor]);
        if(changed.rowCount!==1){
          const existing=await client.query("SELECT "+field.column+
            " AS state, protocolia_submitted_by AS maker FROM "+e.table+
            " WHERE "+e.identityColumn+"=$1"+
            (scopedTenant?" AND protocolia_tenant_id=$2":""),
            scopedTenant?[key,scopedTenant]:[key]);
          if(!existing.rowCount)throw new Problem(404,"Not found");
          if(isChecker&&existing.rows[0].state===op.from&&
             existing.rows[0].maker===actor)
            throw new Problem(403,"Submitter cannot decide own case");
          throw new Problem(409,"Maker-checker transition precondition failed");
        }
        await this.recordAudit(client,e,op,key,actor,
          {[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key,actor,tenant);
    }
    const creator=spec.operations.find(x=>x.entity===e.name&&x.createDetails?.versioned&&
      x.createDetails.closeField===op.field&&x.createDetails.closeState===op.to);
    if(creator){
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        await this.assertDocumentVersion(client,e,key,ifMatch);
        const changed=await client.query("UPDATE "+e.table+" SET "+field.column+
          "=$1 WHERE "+e.identityColumn+"=$2 AND "+field.column+"=$3",
          [op.to,key,op.from]);
        if(changed.rowCount!==1)throw new Problem(409,"Document closing precondition failed");
        await this.recordAudit(client,e,op,key,actor,
          {[op.field!]:op.from},{[op.field!]:op.to});
        await this.bumpDocumentVersion(client,e,key);
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key);
    }
    if(op.reverseBatch){
      const plan=op.reverseBatch;
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const columns=plan.legs.flatMap(leg=>[
          leg.sourceField,leg.targetField,leg.quantityField]);
        const saved=await client.query("SELECT "+columns.join(",")+" FROM "+e.table+
          " WHERE "+e.identityColumn+"=$1",[key]);
        if(saved.rowCount!==1)throw new Problem(404,"Batch not found");
        const values=saved.rows[0] as Record<string,unknown>;
        const deltas=new Map<string,number>();
        for(const leg of plan.legs){
          const source=values[leg.sourceField],target=values[leg.targetField],
            units=values[leg.quantityField];
          if(typeof source!=="string"||typeof target!=="string"||
            !Number.isInteger(units)||(units as number)<1||source===target)
            throw new Problem(409,"Invalid persisted batch");
          deltas.set(source,(deltas.get(source)??0)+(units as number));
          deltas.set(target,(deltas.get(target)??0)-(units as number));
        }
        const ids=[...deltas.keys()].sort();
        if(ids.some(id=>!id)||[...deltas.values()].some(x=>!Number.isSafeInteger(x)))
          throw new Problem(409,"Invalid batch delta");
        // Match CREATE lock order; no child row lock may precede parent row locks.
        const locked=await client.query("SELECT "+plan.stockKeyColumn+" FROM "+
          plan.stockTable+" WHERE "+plan.stockKeyColumn+"=ANY($1::text[]) ORDER BY "+
          plan.stockKeyColumn+" FOR UPDATE",[ids]);
        if(locked.rowCount!==ids.length)throw new Problem(409,"Missing batch stock account");
        const state=await client.query("UPDATE "+e.table+" SET "+field.column+
          "=$1 WHERE "+e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+
          e.identityColumn,[op.to,key,op.from]);
        if(state.rowCount!==1)throw new Problem(409,"Batch already reversed");
        for(const id of ids){
          const delta=deltas.get(id)!;
          if(delta===0)continue;
          const minimum=delta<0?-delta:0;
          const maximum=delta>0?plan.maxBalance-delta:plan.maxBalance;
          if(minimum>plan.maxBalance||maximum<0)
            throw new Problem(409,"Batch reversal exceeds stock limits");
          const changed=await client.query("UPDATE "+plan.stockTable+" SET "+
            plan.availableColumn+"="+plan.availableColumn+"+$1 WHERE "+
            plan.stockKeyColumn+"=$2 AND "+plan.availableColumn+">=$3 AND "+
            plan.availableColumn+"<=$4",[delta,id,minimum,maximum]);
          if(changed.rowCount!==1)throw new Problem(409,"Cannot restore entire batch");
        }
        await this.recordAudit(client,e,op,key,actor,{[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key);
    }
    if(op.reverseUnits){
      const plan=op.reverseUnits;
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const existing=await client.query("SELECT "+plan.sourceColumn+" AS source,"+
          plan.targetColumn+" AS target,"+plan.amountColumn+" AS units FROM "+
          e.table+" WHERE "+e.identityColumn+"=$1",[key]);
        if(!existing.rowCount)throw new Problem(404,"Not found");
        const {source,target,units}=existing.rows[0];
        if(typeof source!=="string"||typeof target!=="string"||
          source===target||!Number.isInteger(units)||units<1)
          throw new Problem(409,"Invalid stored movement");
        // Lock parent rows first, in the same order as transfers and competing reversals.
        const locked=await client.query("SELECT "+plan.stockKeyColumn+" FROM "+
          plan.stockTable+" WHERE "+plan.stockKeyColumn+" IN ($1,$2) ORDER BY "+
          plan.stockKeyColumn+" FOR UPDATE",[source,target]);
        if(locked.rowCount!==2)throw new Problem(409,"Transfer endpoint missing");
        const moved=await client.query("UPDATE "+e.table+" SET "+field.column+"=$1 WHERE "+
          e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+e.identityColumn,
          [op.to,key,op.from]);
        if(moved.rowCount!==1)throw new Problem(409,"Already reversed");
        const debited=await client.query("UPDATE "+plan.stockTable+" SET "+
          plan.availableColumn+"="+plan.availableColumn+"-$1 WHERE "+
          plan.stockKeyColumn+"=$2 AND "+plan.availableColumn+">=$1",[units,target]);
        if(debited.rowCount!==1)throw new Problem(409,"Destination stock no longer available");
        const credited=await client.query("UPDATE "+plan.stockTable+" SET "+
          plan.availableColumn+"="+plan.availableColumn+"+$1 WHERE "+
          plan.stockKeyColumn+"=$2 AND "+plan.availableColumn+"<=$3",
          [units,source,plan.maxBalance-units]);
        if(credited.rowCount!==1)throw new Problem(409,"Source capacity exceeded");
        await this.recordAudit(client,e,op,key,actor,{[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key);
    }
    if(op.exactReverse){
      const plan=op.exactReverse;
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        // Lock the parent and check its current journal *before* the payment
        // status flip; afterwards the parent balance intentionally lags until
        // the matching credit, both in this same transaction.
        const before=await client.query("SELECT "+plan.referenceColumn+
          " AS reference FROM "+e.table+" WHERE "+e.identityColumn+"=$1",[key]);
        if(!before.rowCount)throw new Problem(404,"Not found");
        await this.requireConsistentExactLedger(client,plan.balanceTable,
          plan.balanceKey,before.rows[0].reference as string);
        const moved=await client.query("UPDATE "+e.table+" SET "+field.column+"=$1 WHERE "+
          e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+
          plan.referenceColumn+" AS reference, "+plan.amountColumn+"::text AS amount",
          [op.to,key,op.from]);
        if(!moved.rowCount){
          const exists=await client.query("SELECT 1 FROM "+e.table+" WHERE "+e.identityColumn+"=$1",[key]);
          throw new Problem(exists.rowCount?409:404,exists.rowCount?"Already reversed":"Not found");
        }
        const {reference,amount}=moved.rows[0];
        const credited=await client.query("UPDATE "+plan.balanceTable+" SET "+
          plan.balanceColumn+"="+plan.balanceColumn+"+$1::numeric WHERE "+
          plan.balanceKey+"=$2 AND "+plan.balanceColumn+"<=($3::numeric-$1::numeric)",
          [amount,reference,plan.maxBalance]);
        if(credited.rowCount!==1)throw new Problem(409,"Cannot restore exact balance");
        await this.recordAudit(client,e,op,key,actor,{[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key);
    }
    if(op.release){
      const release=op.release;
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const result=await client.query("UPDATE "+e.table+" SET "+field.column+"=$1 WHERE "+
          e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+
          release.referenceColumn+" AS reference, "+release.amountColumn+" AS amount",
          [op.to,key,op.from]);
        if(!result.rowCount){
          const old=await client.query("SELECT 1 FROM "+e.table+" WHERE "+e.identityColumn+"=$1",[key]);
          throw new Problem(old.rowCount?409:404,old.rowCount?"Already processed":"Not found");
        }
        const stock=result.rows[0].reference, amount=result.rows[0].amount;
        const credited=await client.query("UPDATE "+release.stockTable+" SET "+
          release.availableColumn+"="+release.availableColumn+"+$1 WHERE "+
          release.stockKeyColumn+"=$2 AND "+release.availableColumn+"<=2147483647-$1",
          [amount,stock]);
        if(credited.rowCount!==1)throw new Problem(409,"Cannot restore stock");
        if(op.audit?.length)await this.recordAudit(client,e,op,key,actor,
          {[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){
        await client.query("ROLLBACK");
        throw error;
      }finally{client.release();}
      return this.row(e,key);
    }
    if(op.audit?.length){
      const client=await this.sqlPool().connect();
      try{
        await client.query("BEGIN");
        const changed=await client.query("UPDATE "+e.table+" SET "+field.column+"=$1 WHERE "+
          e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+e.identityColumn,
          [op.to,key,op.from]);
        if(!changed.rowCount){
          const exists=await client.query("SELECT 1 FROM "+e.table+" WHERE "+
            e.identityColumn+"=$1",[key]);
          throw new Problem(exists.rowCount?409:404,"Transition precondition failed");
        }
        await this.recordAudit(client,e,op,key,actor,{[op.field!]:op.from},{[op.field!]:op.to});
        await client.query("COMMIT");
      }catch(error){await client.query("ROLLBACK");throw error;}
      finally{client.release();}
      return this.row(e,key);
    }
    const changed=await this.sqlPool().query("UPDATE "+e.table+" SET "+field.column+"=$1 WHERE "+
      e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+e.identityColumn,
      [op.to,key,op.from]);
    if(!changed.rowCount){await this.row(e,key);throw new Problem(409,"Transition precondition failed");}
    return this.row(e,key);
  }
  private async reassignReference(e:Entity,op:Operation,key:string,body:unknown,actor:string):Promise<Record<string,unknown>>{
    if(!isRecord(body)||Object.keys(body).length!==2||
       !Object.hasOwn(body,"expected")||!Object.hasOwn(body,op.input!))
      throw new Problem(400,"Expected previous and new reference");
    const field=e.fields.find(f=>f.name===op.field)!;
    const previous=body.expected,next=body[op.input!];
    validateInput(e,{[field.name]:previous},[field.name],false);
    validateInput(e,{[field.name]:next},[field.name],false);
    if(previous===next)throw new Problem(409,"Relation is unchanged");
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      const changed=await client.query("UPDATE "+e.table+" SET "+field.column+"=$1 WHERE "+
        e.identityColumn+"=$2 AND "+field.column+"=$3 RETURNING "+e.identityColumn,
        [next,key,previous]);
      if(!changed.rowCount){
        const exists=await client.query("SELECT 1 FROM "+e.table+" WHERE "+
          e.identityColumn+"=$1",[key]);
        throw new Problem(exists.rowCount?409:404,"Reference changed or resource not found");
      }
      await this.recordAudit(client,e,op,key,actor,{[field.name]:previous},{[field.name]:next});
      await client.query("COMMIT");
    }catch(error){await client.query("ROLLBACK");throw error;}
    finally{client.release();}
    return this.row(e,key);
  }
  private async replaceDetails(parent:Entity,key:string,body:unknown,actor:string,
      capabilities:string[],ifMatch:unknown):Promise<Record<string,unknown>>{
    const creator=spec.operations.find(x=>x.entity===parent.name&&x.createDetails?.versioned);
    const plan=creator?.createDetails;
    if(!plan)throw new Error("Unresolved versioned parent");
    const child=spec.entities.find(x=>x.name===plan.childEntity);
    const create=spec.operations.find(x=>x.entity===child?.name&&x.kind==="create");
    const remove=spec.operations.find(x=>x.entity===child?.name&&x.kind==="delete");
    if(!child||!create||!remove)throw new Error("Missing child audit operations");
    if(!capabilities.includes(creator!.capability)||!capabilities.includes(create.capability)||
       !capabilities.includes(remove.capability))
      throw new Problem(403,"Parent, child create and child delete permissions required");
    if(typeof key!=="string"||!isRecord(body)||Object.keys(body).length!==1||
       !Array.isArray(body[plan.rowsField])||
       (body[plan.rowsField] as unknown[]).length<1||
       (body[plan.rowsField] as unknown[]).length>plan.maxRows)
      throw new Problem(400,"Expected 1..20 typed replacement rows");
    const writable=child.fields.filter(f=>!f.computedSum&&!f.computedProduct&&
      !f.computedRoundedProduct&&!f.computedDiscountedTotal);
    const incoming:Record<string,unknown>[]=[];
    const identities=new Set<string>();
    for(const raw of body[plan.rowsField] as unknown[]){
      if(!isRecord(raw)||Object.hasOwn(raw,plan.parentField))
        throw new Problem(400,"The parent FK is server managed");
      const values=validateInput(child,{...raw,[plan.parentField]:key},writable.map(f=>f.name),true);
      const identity=values[child.publicIdentity];
      if(typeof identity!=="string"||identities.has(identity))
        throw new Problem(409,"Duplicate replacement identity");
      identities.add(identity);
      incoming.push(values);
    }
    const fk=child.fields.find(f=>f.name===plan.parentField);
    if(!fk)throw new Error("Unknown bounded parent FK");
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      await this.assertDocumentVersion(client,parent,key,ifMatch);
      const old=await client.query(this.select(child)+" WHERE "+fk.column+
        "=$1 ORDER BY "+child.identityColumn,[key]);
      await client.query("DELETE FROM "+child.table+" WHERE "+fk.column+"=$1",[key]);
      for(const before of old.rows)
        await this.recordAudit(client,child,remove,String(before[child.publicIdentity]),
          actor,before,{});
      const columns=writable.map(f=>f.column).join(",");
      const placeholders=writable.map((_,i)=>"$"+(i+1)).join(",");
      for(const data of incoming){
        const args=writable.map(f=>f.type==="utcDateTime"&&data[f.name]!=null?
          parseTimestamp(data[f.name]):data[f.name]??null);
        await client.query("INSERT INTO "+child.table+" ("+columns+") VALUES ("+
          placeholders+")",args);
        await this.recordAudit(client,child,create,String(data[child.publicIdentity]),
          actor,null,data);
      }
      await this.bumpDocumentVersion(client,parent,key);
      await client.query("COMMIT");
    }catch(error){
      await client.query("ROLLBACK");
      const code=(error as {code?:string}).code;
      if(code==="23503"||code==="23505")
        throw new Problem(409,"Replacement conflicts with unique or referenced resource");
      if(code==="23502"||code==="23514")
        throw new Problem(400,"Invalid replacement data");
      throw error;
    }finally{client.release();}
    return this.row(parent,key);
  }
  private async remove(e:Entity,op:Operation,key:string,actor:string,
    capabilities:string[],ifMatch:unknown,body:unknown):Promise<void>{
    if(!key||(body!=null&&(!isRecord(body)||Object.keys(body).length!==0)))
      throw new Problem(400,"DELETE must have no request body");
    const creator=spec.operations.find(x=>x.createDetails?.childEntity===e.name);
    if(!creator){
      if(op.audit?.length)throw new Error("Nonversioned audited delete is unsupported");
      try{
        // An owned row is deleted only by its owner (S26); others see 404.
        const owner=e.fields.find(f=>f.ownerManaged);
        if(owner&&!actor)throw new Problem(403,"Owner identity is required");
        if(owner&&e.resourceAlias?.ownerDenial==="forbidden"){
          const client=await this.sqlPool().connect();
          try{
            await client.query("BEGIN");
            const row=await client.query("SELECT "+e.identityColumn+" AS resource_id,"+owner.column+" AS resource_owner FROM "+e.table+" WHERE "+e.resourceAlias.column+"=$1 FOR UPDATE",[key]);
            if(row.rowCount!==1)throw new Problem(404,"Not found");
            if(row.rows[0].resource_owner!==actor)throw ownerRefusal();
            const deleted=await client.query("DELETE FROM "+e.table+" WHERE "+e.identityColumn+"=$1 AND "+owner.column+"=$2",[row.rows[0].resource_id,actor]);
            if(deleted.rowCount!==1)throw new Problem(404,"Not found");
            await client.query("COMMIT");return;
          }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
        }
        const deleted=await this.sqlPool().query("DELETE FROM "+e.table+
          " WHERE "+(e.resourceAlias?.column??e.identityColumn)+"=$1"+(owner?" AND "+owner.column+"=$2":"")+" RETURNING "+e.identityColumn,owner?[key,actor]:[key]);
        if(!deleted.rowCount)throw new Problem(404,"Not found");
      }catch(error){
        if((error as {code?:string}).code==="23503")
          throw new Problem(409,"Referenced resource cannot be deleted");
        throw error;
      }
      return;
    }
    const plan=creator.createDetails!;
    if(!plan.versioned||!op.audit?.length||!op.audit.includes(plan.parentField))
      throw new Error("Unsafe bounded detail DELETE contract");
    if(!capabilities.includes(creator.capability))
      throw new Problem(403,"Parent write permission required");
    this.parseDocumentVersion(ifMatch);
    const parent=spec.entities.find(x=>x.name===creator.entity);
    const fk=e.fields.find(x=>x.name===plan.parentField);
    if(!parent||!fk)throw new Error("Unresolved versioned detail FK");
    const client=await this.sqlPool().connect();
    try{
      await client.query("BEGIN");
      const childFk=await client.query("SELECT "+fk.column+" FROM "+e.table+
        " WHERE "+e.identityColumn+"=$1",[key]);
      if(childFk.rowCount!==1)throw new Problem(404,"Detail not found");
      const parentId=childFk.rows[0][fk.column] as string;
      // Same header lock as versioned append/patch. Re-check row after lock.
      await this.assertDocumentVersion(client,parent,parentId,ifMatch);
      const before=await client.query(this.select(e)+" WHERE "+e.identityColumn+
        "=$1 AND "+fk.column+"=$2",[key,parentId]);
      if(before.rowCount!==1)throw new Problem(404,"Detail changed");
      const count=await client.query("SELECT COUNT(*)::int AS total FROM "+e.table+
        " WHERE "+fk.column+"=$1",[parentId]);
      if(count.rows[0].total<=1)
        throw new Problem(409,"A bounded document requires at least one detail");
      const deleted=await client.query("DELETE FROM "+e.table+
        " WHERE "+e.identityColumn+"=$1 AND "+fk.column+"=$2",[key,parentId]);
      if(deleted.rowCount!==1)throw new Problem(409,"Detail changed concurrently");
      await this.recordAudit(client,e,op,key,actor,before.rows[0],{});
      await this.bumpDocumentVersion(client,parent,parentId);
      await client.query("COMMIT");
    }catch(error){
      await client.query("ROLLBACK");
      if((error as {code?:string}).code==="23503")
        throw new Problem(409,"Referenced resource cannot be deleted");
      throw error;
    }finally{client.release();}
  }
  // Test-only sandbox ingress: authenticates ORIGINAL HTTP bytes, never a settlement.
  async receiveSandboxProvider(req:any,res:any,mode:"inbox"|"candidate"|"lifecycle"="inbox"):Promise<void>{
    try{
      if(!spec.providerInboxEnabled||process.env.PROTOCOLIA_PROVIDER_SANDBOX_ENABLED!=="true")
        throw new Problem(404,"Sandbox provider ingress disabled");
      if(process.env.PROTOCOLIA_AUTH_MODE!=="demo")
        throw new Problem(503,"Sandbox ingress forbidden outside demo mode");
      const keys=parseSandboxProviderKeys(
        process.env.PROTOCOLIA_PROVIDER_SANDBOX_KEY_HEX,
        process.env.PROTOCOLIA_PROVIDER_SANDBOX_KEYS);
      if(!keys)throw new Problem(503,"Sandbox signing keys not configured");
      const header=(name:string):string=>{
        const matches=(req.rawHeaders as string[]).filter((x,i)=>i%2===0&&x.toLowerCase()===name);
        if(matches.length!==1)throw new Problem(400,"Missing or duplicate provider header");
        const value=req.headers[name];
        if(typeof value!=="string")throw new Problem(400,"Invalid provider header");
        return value;
      };
      if(req.headers["content-type"]!=="application/json"||
        !Buffer.isBuffer(req.rawBody)||req.rawBody.length<1||req.rawBody.length>65536)
        throw new Problem(400,"Invalid raw provider body");
      const verified=verifyProviderEnvelope({
        purpose:mode==="candidate"?"receipt-candidate":mode==="lifecycle"?"lifecycle-observation":"inbox",
        keyId:header("x-protocolia-key-id"),
        timestamp:header("x-protocolia-timestamp"),
        eventId:header("x-protocolia-event-id"),
        signature:header("x-protocolia-signature"),
        rawBody:req.rawBody,
        keys,
        nowSeconds:Math.floor(Date.now()/1000)
      });
      if(!verified)throw new Problem(401,"Invalid provider signature");
      // A sandbox candidate is a signed, canonical claim; never an external settlement.
      // Exact bytes and key order rule out duplicate JSON keys and parser ambiguity.
      let statement="SELECT protocolia_record_provider_envelope_digest($1,$2,$3) AS outcome";
      let params:unknown[]=["sandbox_provider",verified.eventId,verified.payloadSha256];
      if(mode==="candidate"){
        const raw=req.rawBody.toString("utf8");
        const match=/^\{"version":"receipt-candidate\.v1","receiptId":"([A-Za-z0-9_-]{1,128})","orderId":"([A-Za-z0-9_-]{1,128})","amount":"((?:0|[1-9][0-9]{0,11})\.[0-9]{2})"\}(?![\s\S])/.exec(raw);
        if(!match||match[3]==="0.00")throw new Problem(400,"Invalid canonical receipt candidate");
        statement="SELECT protocolia_record_provider_receipt_candidate($1,$2,$3,$4,$5,$6::numeric) AS outcome";
        params=[...params,match[1],match[2],match[3]];
      }
      if(mode==="lifecycle"){
        // The HMAC covers these exact canonical bytes. A lifecycle observation
        // is an untrusted report, never settlement authority.
        const raw=req.rawBody.toString("utf8");
        const match=/^\{"version":"lifecycle-observation\.v1","candidateEventId":"([A-Za-z0-9_-]{8,128})","receiptId":"([A-Za-z0-9_-]{1,128})","orderId":"([A-Za-z0-9_-]{1,128})","amount":"((?:0|[1-9][0-9]{0,11})\.[0-9]{2})","sequence":"([1-9][0-9]{0,9})","phase":"(reported_pending|reported_success|reported_failure|reported_reversal)"\}(?![\s\S])/.exec(raw);
        if(!match||match[4]==="0.00")
          throw new Problem(400,"Invalid canonical lifecycle observation");
        statement="SELECT protocolia_record_provider_lifecycle_observation($1,$2,$3,$4,$5,$6,$7::numeric,$8::numeric,$9) AS outcome";
        params=[...params,match[1],match[2],match[3],match[4],match[5],match[6]];
      }
      const result=await (this.providerIngressPool??this.pool).query(statement,params);
      const outcome=result.rows[0]?.outcome;
      if(!["stored","duplicate","conflict","missing","mismatch"].includes(outcome))
        throw new Error("Unexpected provider inbox outcome");
      res.setHeader("Cache-Control","no-store");
      res.status(outcome==="stored"?202:outcome==="duplicate"?200:
        outcome==="missing"?404:409)
        .json({outcome});
    }catch(error){
      if((error as {code?:string})?.code==="40001")
        sendProblem(res,new Problem(503,"Provider inbox retry required"));
      else if((error as {code?:string})?.code==="23514"||
        (error as {code?:string})?.code==="22003")
        sendProblem(res,new Problem(400,"Invalid provider receipt candidate"));
      else sendProblem(res,error);
    }
  }
  private async commitPricedDocument(e:Entity,op:Operation,body:unknown,capabilities:string[]):Promise<unknown>{
    const p=op.pricedDocument;
    if(!p||!/^public\."protocolia_commit_[a-z0-9_]+"$/.test(p.functionName))throw Error("Unbound priced document");
    if(!capabilities.includes(p.catalogWrite)||!p.requiredRead.every(cap=>capabilities.includes(cap)))throw new Problem(403,"Insufficient catalog or scope authority");
    const keys=[e.publicIdentity,p.scope,p.tender,p.rows];
    if(!isRecord(body)||Object.keys(body).length!==4||!keys.every(k=>Object.hasOwn(body,k)))
      throw new Problem(400,"Invalid priced document fields");
    const id=body[e.publicIdentity],scope=body[p.scope],tender=body[p.tender],rows=body[p.rows];
    const text=(v:unknown)=>typeof v==="string"&&v.length>=1&&v.length<=40&&v.trim().length>0;
    if(!text(id)||!text(scope)||typeof tender!=="number"||!Number.isInteger(tender)||tender<0||tender>2000000000||
      !Array.isArray(rows)||rows.length<1||rows.length>20||rows.some(r=>!isRecord(r)||Object.keys(r).length!==(p.expectedPrice?3:2)||!text(r[p.catalogRef])||typeof r[p.units]!=="number"||!Number.isInteger(Number(r[p.units]))||Number(r[p.units])<1||Number(r[p.units])>1000||(p.expectedPrice&&(typeof r[p.expectedPrice]!=="number"||!Number.isInteger(Number(r[p.expectedPrice]))||Number(r[p.expectedPrice])<1||Number(r[p.expectedPrice])>100000))))
      throw new Problem(400,"Invalid priced document input");
    try{
      const result=await this.sqlPool().query("SELECT "+p.functionName+"($1,$2,$3,$4::jsonb) AS document",[id,scope,tender,JSON.stringify(rows)]);
      return result.rows[0].document;
    }catch(error){
      const code=(error as {code?:string})?.code;
      if(code==="23505"||code==="23514")throw new Problem(409,"Priced document conflict");
      if(code==="22023")throw new Problem(400,"Invalid priced document");
      if(code==="42501")throw new Problem(403,"Priced document database authority required");
      throw error;
    }
  }
  private async placeGroupedDocument(op:Operation,body:unknown,capabilities:string[],actor:string):Promise<unknown>{
    const p=op.groupedPlacement;
    if(!p||!/^public\."protocolia_place_[a-z0-9_]+"$/.test(p.functionName))throw Error("Unbound grouped placement");
    if(!p.required.every(cap=>capabilities.includes(cap)))throw new Problem(403,"Insufficient placement authority");
    if(!isRecord(body)||Object.keys(body).length!==3||![p.batch,p.store,"lines"].every(k=>Object.hasOwn(body,k)))throw new Problem(400,"Invalid placement fields");
    const batch=body[p.batch],store=body[p.store],rows=body.lines;
    const text=(v:unknown)=>typeof v==="string"&&v.length>=1&&v.length<=40&&v.trim().length>0;
    if(!text(batch)||!text(store)||!Array.isArray(rows)||rows.length<1||rows.length>20||rows.some(r=>!isRecord(r)||Object.keys(r).length!==2||!text(r.product)||typeof r.units!=="number"||!Number.isInteger(r.units)||Number(r.units)<1||Number(r.units)>100))throw new Problem(400,"Invalid placement lines");
    try{const r=await this.sqlPool().query("SELECT "+p.functionName+"($1,$2,$3::jsonb,$4) AS result",[batch,store,JSON.stringify(rows),actor]);return r.rows[0].result;}
    catch(error){const code=(error as {code?:string})?.code;if(code==="23505"||code==="23514")throw new Problem(409,"Placement conflict");if(code==="22023")throw new Problem(400,"Invalid placement");if(code==="42501")throw new Problem(403,"Placement database authority required");throw error;}
  }
  private async receiveFrozenOrder(e:Entity,op:Operation,body:unknown,capabilities:string[],actor:string):Promise<unknown>{
    const p=op.frozenReceipt;
    if(!p||!/^public\."protocolia_receive_[a-z0-9_]+"$/.test(p.functionName))throw Error("Unbound frozen receipt");
    if(!p.required.every(cap=>capabilities.includes(cap)))throw new Problem(403,"Insufficient receipt authority");
    const keys=[e.publicIdentity,p.order,...(p.version?[p.version]:[]),p.confirmation];
    if(!isRecord(body)||Object.keys(body).length!==keys.length||!keys.every(k=>Object.hasOwn(body,k)))throw new Problem(400,"Invalid receipt fields");
    const id=body[e.publicIdentity],order=body[p.order],version=p.version?body[p.version]:null,confirmation=body[p.confirmation];
    const text=(v:unknown)=>typeof v==="string"&&v.length>=1&&v.length<=40&&v.trim().length>0;
    if(!text(id)||!text(order)||(p.version&&(typeof version!=="number"||!Number.isInteger(version)||version<1||version>2147483647))||confirmation!=="complete")
      throw new Problem(400,"Invalid receipt confirmation");
    try{
      const r=await this.sqlPool().query("SELECT "+p.functionName+"($1,$2,$3,$4,$5) AS receipt",[id,order,version,confirmation,actor]);return r.rows[0].receipt;
    }catch(error){
      const code=(error as {code?:string})?.code;
      if(code==="23505"||code==="23514")throw new Problem(409,"Receipt conflict");
      if(code==="22023")throw new Problem(400,"Invalid receipt");
      if(code==="42501")throw new Problem(403,"Receipt database authority required");
      throw error;
    }
  }
  private readResponse(op:Operation,data:unknown):unknown{
    const m=op.responseMapping;
    if(!m)return data;
    const project=(value:unknown)=>{
      if(!isRecord(value)||m.fields.some(k=>!Object.hasOwn(value,k)))throw Error("Missing projected read field");
      return Object.fromEntries(m.fields.map(k=>[k,value[k]]));
    };
    // GEN-3: a create, edit or transition may project the written row too.
    if(["get","create","patchFields","patchTogether","transition"].includes(op.kind))return {[m.envelope]:project(data)};
    if(op.kind!=="listPage"||!m.count||!isRecord(data)||!Array.isArray(data.items)||!Number.isInteger(data.total))throw Error("Invalid projected page");
    return {[m.envelope]:data.items.map(project),[m.count]:data.total};
  }
  async dispatch(op:Operation,req:any,res:any):Promise<void>{
    if(op.precondition!=="ifMatch")return this.dispatchOperation(op,req,res);
    // Strong If-Match only; an absent header reaches PostgreSQL as '' (428).
    const header=req.headers?.["if-match"];
    const expected=header===undefined?"":typeof header==="string"&&/^"[1-9][0-9]{0,9}"$/.test(header)&&Number(header.slice(1,-1))<=2147483647?header.slice(1,-1):null;
    if(expected===null){sendProblem(res,new Problem(400,"Expected a strong If-Match document revision"),op.errorBodies);return;}
    const context:{expected:string;revision?:string}={expected};
    // The document revision reached by this write, once it is known.
    const send=res.writeHead.bind(res);
    res.writeHead=(...args:any[])=>{
      if(context.revision&&/^[1-9][0-9]{0,9}$/.test(context.revision)&&!res.headersSent)res.setHeader("X-ProtocolIA-Document-Version",context.revision);
      return send(...args);
    };
    return this.revisionContext.run(context,()=>this.dispatchOperation(op,req,res));
  }
  private async dispatchOperation(op:Operation,req:any,res:any):Promise<void>{
    try{
      // GEN-2: an int32 identity in the path is parsed before any lookup or SQL.
      for(const name of op.integerPath??[]){
        const raw=req.params?.[name];
        if(typeof raw!=="string"||!/^(0|-?[1-9][0-9]{0,9})$/.test(raw)||Number(raw)<-2147483648||Number(raw)>2147483647)
          throw new Problem(400,"Validation failed",[{field:name,code:"invalid_type"}]);
      }
      // GEN-3: the declared path parameter addresses the row by its public identity.
      if(op.pathIdentity&&req.params)req.params[op.pathIdentity.key]=req.params[op.pathIdentity.parameter];
      // One-property request envelope ({"user":{...}}): the operation sees its content.
      if(op.requestEnvelope){
        const b=req.body;
        if(!isRecord(b)||Object.keys(b).length!==1||!isRecord(b[op.requestEnvelope]))
          throw new Problem(400,"Expected a JSON object {\""+op.requestEnvelope+"\":{...}}");
        req.body=b[op.requestEnvelope];
      }
      const respond=(status:number,data:unknown)=>{
        res.setHeader("Cache-Control","no-store");
        res.status(status).json(op.responseEnvelope?{[op.responseEnvelope]:data}:data);
      };
      const a=spec.account,accountEntity=a?this.entities.get(a.entity):undefined;
      // S26: sign in with the login field and the password.
      if(op.kind==="login"){
        if(!a||!accountEntity||op.entity!==a.entity||op.capability!=="public"||!op.password)throw new Problem(403,"Invalid account operation");
        const body=req.body,loginInput=op.accountLoginWire?.loginInput??a.login;
        if(Object.keys(req.query??{}).length||!isRecord(body)||Object.keys(body).sort().join(",")!==[loginInput,op.password].sort().join(","))
          throw new Problem(400,"Expected "+loginInput+" and "+op.password);
        const login=body[loginInput],password=body[op.password];
        const loginField=accountEntity.fields.find(f=>f.name===a.login)!;
        const typed=op.errorBodies?.some(b=>b.status===422&&b.messages?.length);
        if(typed){
          if(op.accountLoginWire?.loginInput){
            if(typeof login!=="string"||!login.trim()||[...login].length>255)throw new Problem(400,"Invalid credentials format",[{field:loginInput,code:"invalid_format",wireCode:login==null||typeof login==="string"&&!login.trim()?"blank":"invalid_format"}]);
          }else if(!checkString(login,loginField))throw invalidField(loginField,"invalid_format",login==null||typeof login==="string"&&!login.trim()?"blank":"invalid_format");
          if(typeof password!=="string"||password.length===0||[...password].length>256)throw new Problem(400,"Invalid credentials format",[{field:op.password,code:"invalid_format",wireCode:password==null||password===""?"blank":"invalid_format"}]);
        }
        if(typeof login!=="string"||typeof password!=="string"||!login||[...login].length>255||[...password].length>256)throw new Problem(400,"Invalid credentials format");
        if(spec.managedIdentity){
          const policy=spec.managedIdentity;
          if(!checkString(login,loginField)||[...password].length<policy.passwordMin||[...password].length>policy.passwordMax||password.includes("\u0000"))throw new Problem(400,"Invalid credentials format");
          // Use the transport peer only, not X-Forwarded-For or Express req.ip.
          const peer=req.socket?.remoteAddress;
          if(typeof peer!=="string"||peer.length>80)throw new Problem(401,"Invalid credentials");
          const origin=await this.sqlPool().query("SELECT host(CASE WHEN ip <<= '::ffff:0:0/96'::inet THEN '0.0.0.0'::inet + (ip - '::ffff:0:0'::inet) ELSE ip END) AS peer FROM (SELECT $1::inet AS ip) p",[peer]);
          const originDigest=createHmac("sha256",accountSecret()).update("protocolia-origin-v1:"+origin.rows[0].peer,"ascii").digest("hex");
          const found=await this.sqlPool().query("SELECT a."+a.identityColumn+"::text AS id,c.password_hash AS hash,c.auth_epoch::text AS epoch FROM "+a.table+" a JOIN protocolia_account_credential c ON c.account_id=a."+a.identityColumn+" WHERE a."+a.loginColumn+"=$1",[login]);
          const row=found.rows[0],matches=await verifyPassword(password,row?.hash);
          const token=matches?b64url(randomBytes(32)):null;
          const digest=token?createHash("sha256").update(token,"ascii").digest("hex"):null;
          // Single autocommit statement; deny only after counters and audit commit.
          const result=await this.sqlPool().query("SELECT public.pia_managed_login($1,$2,$3,$4::bigint,$5) AS decision",[row?.id??null,originDigest,matches,row?.epoch??null,digest]).catch(error=>{if(error?.code==="P0409")throw new Problem(401,"Invalid credentials");throw error;});
          if(!result.rows[0]?.decision?.admitted||!token)throw new Problem(401,"Invalid credentials");
          respond(200,{[op.issueToken!]:token});return;
        }
        const columns=op.accountLoginWire?.loginColumns;
        const predicate=columns?.length?"("+columns.map(c=>'a."'+c+'"=$1').join(" OR ")+")":"a."+a.loginColumn+"=$1";
        const found=await this.sqlPool().query("SELECT a."+a.identityColumn+"::text AS id,c.password_hash AS hash FROM "+a.table+
          " a LEFT JOIN protocolia_account_credential c ON c.account_id=a."+a.identityColumn+" WHERE "+predicate+(columns?.length?" LIMIT 2":""),[login]);
        const row=found.rows.length===1?found.rows[0]:undefined;
        if(!(await verifyPassword(password,row?.hash))||!row)throw new Problem(401,"Invalid credentials");
        if(op.accountLoginWire?.tokenOnly){const payload:Record<string,unknown>={[op.issueToken!]:signAccountToken(row.id)};
          if(op.accountLoginWire.schemeField)payload[op.accountLoginWire.schemeField]=a.scheme;
          respond(200,payload);return;}
        const record=await this.row(accountEntity,row.id);
        if(a.identityMode==="generated")delete record[accountEntity.publicIdentity];
        respond(200,{...record,...(op.issueToken?{[op.issueToken]:signAccountToken(row.id)}:{})});return;
      }
      // Body commands of the contextual surface share one closed dispatch: the SQL function owns authority, validation and audit.
      const bodyCommand=({managedContextCreate:{functions:spec.managedContextCreates,pattern:/^pia_context_create_[a-z][a-z0-9_]*$/,success:201,denied:[400,401,403,409]},
        managedContextList:{functions:spec.managedContextLists,pattern:/^pia_context_list_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403]},
        managedTransactionLog:{functions:spec.managedTransactionLogs,pattern:/^pia_transaction_log_view$/,success:200,denied:[400,401,403]},
        managedContextEdit:{functions:spec.managedContextEdits,pattern:/^pia_context_edit_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404,409]},
        managedContextReassign:{functions:spec.managedContextReassigns,pattern:/^pia_context_reassign_[a-z][a-z0-9_]*$/,success:204,denied:[400,401,403,404,409]},
        managedContextProfile:{functions:spec.managedContextProfiles,pattern:/^pia_context_profile_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404]},
        managedContextUpsert:{functions:spec.managedContextUpserts,pattern:/^pia_context_upsert_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404,409]},
        managedCatalogCreate:{functions:spec.managedCatalogs,pattern:/^pia_catalog_create_[a-z][a-z0-9_]*$/,success:201,denied:[400,401,403,409]},
        managedCatalogView:{functions:spec.managedCatalogs,pattern:/^pia_catalog_view_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404]},
        managedCatalogList:{functions:spec.managedCatalogs,pattern:/^pia_catalog_list_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403]},
        managedCatalogEdit:{functions:spec.managedCatalogs,pattern:/^pia_catalog_edit_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404,409]},
        managedCatalogDelete:{functions:spec.managedCatalogs,pattern:/^pia_catalog_delete_[a-z][a-z0-9_]*$/,success:204,denied:[400,401,403,404,409]},
        managedRecordCreate:{functions:spec.managedRecords,pattern:/^pia_record_create_[a-z][a-z0-9_]*$/,success:201,denied:[400,401,403,409]},
        managedRecordView:{functions:spec.managedRecords,pattern:/^pia_record_view_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404]},
        managedRecordList:{functions:spec.managedRecords,pattern:/^pia_record_list_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403]},
        managedRecordEdit:{functions:spec.managedRecords,pattern:/^pia_record_edit_[a-z][a-z0-9_]*$/,success:200,denied:[400,401,403,404,409]},
        managedRecordDelete:{functions:spec.managedRecords,pattern:/^pia_record_delete_[a-z][a-z0-9_]*$/,success:204,denied:[400,401,403,404,409]}} as Record<string,{functions?:Record<string,string>;pattern:RegExp;success:number;denied:number[]}>)[op.kind];
      if(bodyCommand){
        const fn=Object.hasOwn(bodyCommand.functions??{},op.name)?bodyCommand.functions![op.name]:undefined,header=req.headers.authorization;
        if(!spec.managedIdentity||!fn||!bodyCommand.pattern.test(fn))throw new Problem(403,"Invalid contextual operation");
        if(typeof header!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))throw new Problem(401,"Authentication required");
        if(Object.keys(req.query??{}).length||!isRecord(req.body))throw new Problem(400,"Invalid contextual input");
        const digest=createHash("sha256").update(header.slice(7),"ascii").digest("hex");
        const d=(await this.sqlPool().query("SELECT public."+fn+"($1,$2::jsonb) AS decision",[digest,JSON.stringify(req.body)])).rows[0]?.decision;
        res.setHeader("Cache-Control","no-store");
        if(d?.status===bodyCommand.success){respond(d.status,d.status===204?null:d.record);return;}
        if(bodyCommand.denied.includes(d?.status))throw new Problem(d.status,"Contextual operation denied");
        throw new Error("Invalid contextual command decision");
      }
      if(op.kind==="managedContextRead"||op.kind==="managedContextTransition"){
        const transition=op.kind==="managedContextTransition";
        const fn=(transition?spec.managedContextTransitions:spec.managedContextReads)?.[op.name],header=req.headers.authorization;
        const pattern=transition?/^pia_context_transition_[a-z][a-z0-9_]*$/:/^pia_context_read_[a-z][a-z0-9_]*$/;
        if(!spec.managedIdentity||!fn||!pattern.test(fn))throw new Problem(403,"Invalid contextual operation");
        if(typeof header!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))throw new Problem(401,"Authentication required");
        if(Object.keys(req.query??{}).length||!isRecord(req.body)||Object.keys(req.body).join(",")!=="target"||typeof req.body.target!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(req.body.target))throw new Problem(400,"Invalid contextual selector");
        const digest=createHash("sha256").update(header.slice(7),"ascii").digest("hex");
        const d=(await this.sqlPool().query("SELECT public."+fn+"($1,$2) AS decision",[digest,req.body.target])).rows[0]?.decision;
        res.setHeader("Cache-Control","no-store");
        if(!transition&&d?.status===200){respond(200,d.record);return;}
        if(transition&&d?.status===204){respond(204,null);return;}
        if((transition?[400,401,403,404,409]:[400,401,403,404]).includes(d?.status))throw new Problem(d.status,"Contextual operation denied");
        throw new Error("Invalid contextual decision");
      }
      if(["managedAdminView","managedAdminList","managedAdminUpdate","managedAdminDelete"].includes(op.kind)){
        if(!spec.managedIdentity||!a||!accountEntity||op.entity!==a.entity||op.capability!==spec.managedIdentity.administration)throw new Problem(403,"Invalid managed administration");
        const header=req.headers.authorization;
        if(typeof header!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))throw new Problem(401,"Authentication required");
        const session=await this.login(req);
        if(!session.capabilities.includes(op.capability))throw new Problem(403,"Insufficient account authority");
        if(Object.keys(req.query??{}).length||!isRecord(req.body))throw new Problem(400,"Invalid administration input");
        const body=req.body,policy=spec.managedIdentity,digest=createHash("sha256").update(header.slice(7),"ascii").digest("hex");
        const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
        const list=op.kind==="managedAdminList",update=op.kind==="managedAdminUpdate",view=op.kind==="managedAdminView";
        const keys=list?(Object.hasOwn(body,"after")?["after","limit"]:["limit"]):update?["target",policy.roleField,policy.enabledField]:["target"];
        if(Object.keys(body).sort().join(",")!==keys.sort().join(","))throw new Problem(400,"Invalid administration fields");
        let sql:string,args:unknown[];
        if(list){
          if(typeof body.limit!=="number"||!Number.isInteger(body.limit)||body.limit<1||body.limit>100||(Object.hasOwn(body,"after")&&!uuid(body.after)))throw new Problem(400,"Invalid directory window");
          sql="SELECT public.pia_managed_admin_list($1,$2,$3) AS decision";args=[digest,body.after??null,body.limit];
        }else{
          if(!uuid(body.target))throw new Problem(400,"Invalid identity selector");
          if(update){
            const role=body[policy.roleField],enabled=body[policy.enabledField],field=accountEntity.fields.find(f=>f.name===policy.roleField);
            if(typeof role!=="string"||!field?.choices?.some(c=>c.value===role)||(enabled!==0&&enabled!==1))throw new Problem(400,"Invalid identity state");
            sql="SELECT public.pia_managed_admin_update($1,$2,$3,$4) AS decision";args=[digest,body.target,role,enabled];
          }else{
            sql=view?"SELECT public.pia_managed_admin_view($1,$2) AS decision":"SELECT public.pia_managed_admin_delete($1,$2) AS decision";args=[digest,body.target];
          }
        }
        let decision:any;
        try{decision=(await this.sqlPool().query(sql,args)).rows[0]?.decision;}
        catch(error){
          const code=(error as {code?:string})?.code;
          if(code==="P0400")throw new Problem(400,"Invalid administration input");
          if(!list&&!view&&["P0409","23503","23505"].includes(code??""))throw new Problem(409,"Identity conflict");
          throw error;
        }
        if(!decision?.admitted)throw new Problem(403,"Insufficient account authority");
        if(!list&&!decision.found)throw new Problem(404,"Identity not found");
        res.setHeader("Cache-Control","no-store");
        if(list){respond(200,{records:decision.records,...(decision.next===null?{}:{next:decision.next})});return;}
        if(view){respond(200,decision.record);return;}
        res.status(204).end();return;
      }
      // UC11-style password reset without a session. The request stores a fresh
      // temporary password (hashed, and in clear only for the outbox transport);
      // the completion takes it in place of the current password. The SQL
      // functions re-check everything under lock and record the outcome.
      if(op.kind==="managedPasswordResetRequest"||op.kind==="managedPasswordResetComplete"){
        const reset=spec.managedIdentity?.reset;
        if(!spec.managedIdentity||!reset||!a||!accountEntity||op.entity!==a.entity||op.capability!=="public")throw new Problem(403,"Invalid managed operation");
        const policy=spec.managedIdentity,raw=req.body,request=op.kind==="managedPasswordResetRequest",login=reset.login;
        const keys=request?[login.field]:[login.field,"confirmPassword","currentPassword","newPassword"].sort();
        const validLogin=(v:unknown)=>typeof v==="string"&&[...v].length>=login.min&&[...v].length<=login.max&&!v.includes("\u0000")&&(!login.pattern||new RegExp(login.pattern,"u").test(v));
        const validPassword=(v:unknown)=>typeof v==="string"&&[...v].length>=policy.passwordMin&&[...v].length<=policy.passwordMax&&!v.includes("\u0000");
        if(Object.keys(req.query??{}).length||!isRecord(raw)||Object.keys(raw).sort().join(",")!==keys.join(",")||!validLogin(raw[login.field])||
           (!request&&["confirmPassword","currentPassword","newPassword"].some(k=>!validPassword(raw[k]))))throw new Problem(400,"Invalid password reset");
        res.setHeader("Cache-Control","no-store");
        const sqlState=(error:unknown)=>{const code=(error as {code?:string})?.code;if(code==="P0400")throw new Problem(400,"Invalid password reset");throw error;};
        if(request){
          const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";let secret="";
          while(secret.length<reset.secretLength){for(const b of randomBytes(32)){if(b<248&&secret.length<reset.secretLength)secret+=alphabet[b%62];}}
          let decision:any;
          try{decision=(await this.sqlPool().query("SELECT public.pia_managed_password_reset_request($1,$2,$3) AS decision",[raw[login.field],secret,await hashPassword(secret)])).rows[0]?.decision;}catch(error){sqlState(error);}
          if(decision?.status===404)throw new Problem(404,"No user found with provided username.");
          if(decision?.status===409)throw new Problem(409,"Unable to reset this account. Please contact an administrator");
          if(decision?.status!==204)throw new Problem(500,"Password reset failed");
          res.status(204).end();return;
        }
        const body=raw as Record<string,string>;
        if(body.newPassword!==body.confirmPassword)throw new Problem(400,"Confirm new password by repeating it in the input field");
        if(body.newPassword===body.currentPassword)throw new Problem(400,"New password must be different");
        const row=(await this.sqlPool().query("SELECT r.secret_hash AS hash FROM protocolia_password_reset r JOIN "+a.table+" a ON a."+a.identityColumn+"::text=r.account_id WHERE a."+a.loginColumn+"=$1",[body[login.field]])).rows[0];
        if(!row)throw new Problem(401,"Temporary password is not valid");
        const matches=await verifyPassword(body.currentPassword,row.hash);
        let decision:any;
        try{decision=(await this.sqlPool().query("SELECT public.pia_managed_password_reset_complete($1,$2,$3,$4) AS decision",[body[login.field],row.hash,matches,matches?await hashPassword(body.newPassword):null])).rows[0]?.decision;}catch(error){sqlState(error);}
        if(decision?.status===410)throw new Problem(410,"Your temporary password has expired. Please request another one");
        if(decision?.status===401)throw new Problem(401,"Temporary password is not valid");
        if(decision?.status!==204)throw new Problem(500,"Password reset failed");
        res.status(204).end();return;
      }
      // UC11-style own password change: verify the current password against the
      // credential epoch read here; the SQL function re-checks it under lock.
      if(op.kind==="managedPasswordChange"){
        if(!spec.managedIdentity||!a||!accountEntity||op.entity!==a.entity||op.capability==="public"||op.capability===spec.managedIdentity.administration)throw new Problem(403,"Invalid managed operation");
        const header=req.headers.authorization;
        if(typeof header!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))throw new Problem(401,"Authentication required");
        const session=await this.login(req);
        if(!session.capabilities.includes(op.capability))throw new Problem(403,"Insufficient account authority");
        const policy=spec.managedIdentity,raw=req.body,keys=["confirmPassword","currentPassword","newPassword"];
        if(Object.keys(req.query??{}).length||!isRecord(raw)||Object.keys(raw).sort().join(",")!==keys.join(",")||
           keys.some(k=>{const v=raw[k];return typeof v!=="string"||[...v].length<policy.passwordMin||[...v].length>policy.passwordMax||v.includes("\u0000");}))throw new Problem(400,"Invalid password change");
        const body=raw as Record<"confirmPassword"|"currentPassword"|"newPassword",string>;
        if(body.newPassword!==body.confirmPassword)throw new Problem(400,"Confirm new password by repeating it in the input field");
        const digest=createHash("sha256").update(header.slice(7),"ascii").digest("hex");
        const row=(await this.sqlPool().query("SELECT c.password_hash AS hash,c.auth_epoch::text AS epoch FROM protocolia_auth_session s JOIN protocolia_account_credential c ON c.account_id=s.account_id WHERE s.token_digest=$1",[digest])).rows[0];
        if(!row)throw new Problem(401,"Invalid account token");
        const matches=await verifyPassword(body.currentPassword,row.hash),same=body.newPassword===body.currentPassword,accepted=matches&&!same;
        let decision:any;
        try{decision=(await this.sqlPool().query("SELECT public.pia_managed_password_change($1,$2::bigint,$3,$4) AS decision",[digest,row.epoch,accepted,accepted?await hashPassword(body.newPassword):null])).rows[0]?.decision;}
        catch(error){
          const code=(error as {code?:string})?.code;
          if(code==="P0409")throw new Problem(401,"Credential changed");
          if(code==="P0400")throw new Problem(400,"Invalid password change");
          throw error;
        }
        res.setHeader("Cache-Control","no-store");
        if(!decision?.admitted)throw new Problem(401,"Invalid account token");
        if(!decision.changed)throw new Problem(400,matches?"New password must be different":"Current password is not valid");
        res.status(204).end();return;
      }
      if(op.kind==="managedProvision"||op.kind==="managedLogout"){
        if(!spec.managedIdentity||!a||!accountEntity||op.entity!==a.entity)throw new Problem(403,"Invalid managed operation");
        const header=req.headers.authorization;
        if(typeof header!=="string"||!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))throw new Problem(401,"Authentication required");
        const policy=spec.managedIdentity,digest=createHash("sha256").update(header.slice(7),"ascii").digest("hex");
        const session=await this.login(req);
        if(!session.capabilities.includes(op.capability))throw new Problem(403,"Insufficient account authority");
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        if(op.kind==="managedLogout"){
          if(req.body!==undefined&&req.body!==null&&(!isRecord(req.body)||Object.keys(req.body).length))throw new Problem(400,"Unexpected body");
          const result=await this.sqlPool().query("SELECT public.pia_managed_access($1,true) AS decision",[digest]);
          if(!result.rows[0]?.decision?.loggedOut)throw new Problem(401,"Invalid account token");
        }else{
          if(op.capability!==policy.administration||!isRecord(req.body)||Object.keys(req.body).sort().join(",")!==[a.login,policy.roleField,policy.enabledField,"password","confirmPassword"].sort().join(","))throw new Problem(400,"Invalid identity input");
          const body=req.body,mid=body[a.login],role=body[policy.roleField],enabled=body[policy.enabledField],password=body.password;
          const loginField=accountEntity.fields.find(f=>f.name===a.login)!,roleField=accountEntity.fields.find(f=>f.name===policy.roleField)!;
          if(!checkString(mid,loginField)||typeof role!=="string"||!roleField.choices?.some(c=>c.value===role)||
             !Number.isInteger(enabled)||![0,1].includes(enabled)||typeof password!=="string"||[...password].length<policy.passwordMin||[...password].length>policy.passwordMax||password.includes("\u0000")||password!==body.confirmPassword)throw new Problem(400,"Invalid identity input");
          const hash=await hashPassword(password);
          try{
            const result=await this.sqlPool().query("SELECT public.pia_managed_provision($1,$2,$3,$4,$5) AS decision",[digest,mid,role,enabled,hash]);
            if(!result.rows[0]?.decision?.admitted)throw new Problem(403,"Insufficient account authority");
          }catch(error){
            const code=(error as {code?:string})?.code;
            if(code==="23505"||code==="P0409")throw new Problem(409,"Identity conflict");
            if(code==="P0400")throw new Problem(400,"Invalid identity input");
            throw error;
          }
        }
        res.setHeader("Cache-Control","no-store");res.status(204).end();return;
      }
      // S26: public sign-up creates the account and its credential together.
      if(op.kind==="create"&&op.password){
        if(!a||!accountEntity||op.entity!==a.entity||op.capability!=="public")throw new Problem(403,"Invalid sign-up");
        if(Object.keys(req.query??{}).length||!isRecord(req.body))throw new Problem(400,"Expected a JSON object");
        if(!op.signUpShape||Object.keys(req.body).some(k=>!op.signUpShape!.fields.includes(k))||op.signUpShape.required.some(k=>!Object.hasOwn(req.body,k)))throw new Problem(400,"Invalid registration fields");
        const password=accountPassword(req.body[op.password],op.errorBodies?.some(b=>b.status===422&&b.messages?.length)?op.password:undefined,op.passwordBounds);
        const fields={...req.body};delete fields[op.password];
        if(a.identityMode==="generated")fields[accountEntity.publicIdentity]=randomUUID();
        // GEN-1: a new account always starts with the declared initial role.
        if(a.roles)fields[a.roles.field]=a.roles.initial;
        const record=await this.create(accountEntity,op,fields,"",[...a.capabilities],undefined,undefined,await hashPassword(password));
        const id=String(record[accountEntity.publicIdentity]);
        if(a.identityMode==="generated")delete record[accountEntity.publicIdentity];
        if(op.accountReply?.acknowledgment){respond(op.createdStatus??201,{...op.accountReply.acknowledgment});return;}
        const published=op.accountReply?.fields?Object.fromEntries(op.accountReply.fields.map(k=>[k,record[k]??null])):record;
        respond(op.createdStatus??201,{...published,...(op.issueToken?{[op.issueToken]:signAccountToken(id)}:{})});return;
      }
      if(op.resourceChildren){
        const listing=op.kind==="resourceChildList",auth=req.headers.authorization;
        const session=auth!==undefined?await this.login(req):null;
        if(auth!==undefined&&!session?.localAccount||!listing&&!session?.localAccount)throw new Problem(401,"Account token required");
        if(!listing&&!session!.capabilities.includes(op.capability))throw new Problem(403,"Insufficient capability");
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        const e=this.entities.get(op.entity),alias=e?.resourceAlias?.field;
        if(!alias)throw new Error("Missing child parent alias");
        const payload=await this.resourceChildrenOperation(op,req.params?.[alias],req.params?.[op.resourceChildren.identity],req.body,session?.username??null);
        res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Authorization");
        if(op.kind==="resourceChildDelete")res.status(204).end();else res.status(listing?200:op.resourceChildren.createStatus).json(payload);return;
      }
      if(op.accountProjection){
        const p=op.accountProjection,read=op.kind==="accountProfile";
        const auth=req.headers.authorization;
        const session=auth!==undefined?await this.login(req):null;
        if((auth!==undefined&&!session?.localAccount)||(!read&&!session?.localAccount))throw new Problem(401,"Account token required");
        if(!read&&!session!.capabilities.includes(op.capability))throw new Problem(403,"Insufficient capability");
        if(Object.keys(req.query??{}).length||isRecord(req.body)&&Object.keys(req.body).length)throw new Problem(400,"Unexpected input");
        const key=req.params?.[p.lookup],subject=session?.username??null;
        if(typeof key!=="string"||!key||[...key].length>255||key.includes("\u0000"))throw new Problem(404,"Not found");
        const sql="SELECT "+p.select+",EXISTS(SELECT 1 FROM "+p.table+" r WHERE r.source_id=$2 AND r.target_id=a."+p.keyColumn+") AS \""+p.membership+"\" FROM "+p.accountTable+" a WHERE a.";
        let record;
        if(read){
          const found=await this.sqlPool().query(sql+p.lookupColumn+"=$1",[key,subject]);
          record=found.rows[0];
        }else{
          const client=await this.sqlPool().connect();
          try{
            await client.query("BEGIN");
            const found=await client.query("SELECT "+p.keyColumn+" AS id FROM "+p.accountTable+" WHERE "+p.lookupColumn+"=$1 FOR KEY SHARE",[key]);
            if(found.rowCount!==1)throw new Problem(404,"Not found");
            const id=found.rows[0].id;
            if(op.kind==="accountRelate")await client.query("INSERT INTO "+p.table+"(source_id,target_id) VALUES ($1,$2) ON CONFLICT(source_id,target_id) DO NOTHING",[subject,id]);
            else if(op.kind==="accountUnrelate")await client.query("DELETE FROM "+p.table+" WHERE source_id=$1 AND target_id=$2",[subject,id]);
            else throw new Problem(403,"Invalid relation operation");
            record=(await client.query(sql+p.keyColumn+"=$1",[id,subject])).rows[0];
            await client.query("COMMIT");
          }catch(error){await client.query("ROLLBACK");if((error as {code?:string})?.code==="23503")throw new Problem(401,"Account unavailable");throw error;}finally{client.release();}
        }
        if(!record)throw new Problem(404,"Not found");
        res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Authorization");res.status(200).json({[p.envelope]:record});return;
      }
      if(op.accountAdmin){
        const p=op.accountAdmin,session=await this.login(req);
        if(!session?.localAccount)throw new Problem(401,"Account token required");
        if(!session.capabilities.includes(op.capability))throw new Problem(403,"Insufficient capability");
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        const key=req.params?.[p.keyParameter];
        if(typeof key!=="string"||!key||[...key].length>255||key.includes("\u0000"))throw new Problem(404,"Not found");
        let value=p.value;
        if(p.kind==="accountRole"&&value===undefined){
          const body=req.body;
          if(!isRecord(body)||Object.keys(body).length!==1||typeof body[p.input!]!=="string"||!p.roles!.includes(body[p.input!] as string))throw new Problem(400,"Invalid "+p.input,[{field:p.input!,code:"invalid_value"}]);
          value=body[p.input!] as string;
        }else if(isRecord(req.body)&&Object.keys(req.body).length)throw new Problem(400,"Unexpected input");
        const values:Record<string,string>={actor:session.username,key};
        const run=(client:PoolClient,name:string)=>{const q=p.sql[name];return client.query(q.text,q.params.map(n=>values[n]));};
        const client=await this.sqlPool().connect();
        try{
          await client.query("BEGIN");
          const locked=await run(client,"lock");
          // The actor's grant is re-read under lock; a concurrent change wins once.
          const actor=locked.rows.find(r=>r.id===session.username);
          const grants=actor?(spec.account!.roles?spec.account!.roles.grants[actor.role]:spec.account!.capabilities):undefined;
          if(!actor||!grants?.includes(op.capability)){await client.query("ROLLBACK");throw new Problem(403,"Insufficient capability");}
          const target=(await run(client,"target")).rows[0];
          if(!target){await client.query("ROLLBACK");throw new Problem(404,"Not found");}
          if(target.id===session.username){await client.query("ROLLBACK");throw new Problem(403,"An account cannot administer itself");}
          values.target=target.id;
          if(p.kind==="accountRole"){values.value=value!;await run(client,"change");}
          else{
            await run(client,"guard");
            if((await run(client,"owned")).rows[0].owned===true){await client.query("ROLLBACK");throw new Problem(409,"Account still owns records");}
            await run(client,"tombstone");await run(client,"remove");
          }
          await client.query("COMMIT");
        }catch(error){
          await client.query("ROLLBACK").catch(()=>undefined);
          if(error instanceof Problem)throw error;
          if((error as {code?:string})?.code==="23503")throw new Problem(409,"Account still owns records");
          throw error;
        }finally{client.release();}
        res.setHeader("Cache-Control","no-store");
        if(p.status===204)res.status(204).end();else res.status(200).json({...p.acknowledgment});
        return;
      }
      if(op.kind==="compute"){
        const x=op.compute,impl=x?this.extensions.get(x.name):undefined;
        if(!x||!impl)throw new Problem(403,"Invalid computation");
        const session=await this.login(req);
        if(!session?.capabilities.includes(op.capability))throw new Problem(403,"Insufficient capability");
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        const input=computeValues(x.input,req.body);
        if(!input.values)throw new Problem(400,"Invalid "+input.issue,[{field:input.issue!,code:"invalid_value"}]);
        let answer:unknown;
        try{answer=await impl.compute(Object.freeze({...input.values}));}
        catch(error){
          const message=(error as {message?:unknown})?.message;
          if((error as {refusal?:unknown})?.refusal===true)
            throw new Problem(422,typeof message==="string"&&message.length>0&&message.length<=200&&!message.includes("\u0000")?message:"Refused by "+x.name);
          console.error("PROTOCOLIA_EXTENSION_FAILED "+x.name+" "+x.version);
          throw new Problem(500,"Extension failed");
        }
        const output=computeValues(x.output,answer);
        if(!output.values){console.error("PROTOCOLIA_EXTENSION_OUTPUT_REFUSED "+x.name+" "+x.version+" "+output.issue);throw new Problem(500,"Extension failed");}
        res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Authorization");
        res.status(200).json(output.values);return;
      }
      if(op.kind==="keyAvailable"){
        const k=op.keyAvailability;
        if(!k)throw new Problem(403,"Invalid key availability");
        if(op.capability!=="public"){
          const session=await this.login(req);
          if(!session?.capabilities.includes(op.capability))throw new Problem(403,"Insufficient capability");
        }
        const query=req.query??{},value=query[k.parameter];
        if(Object.keys(query).length!==1||typeof value!=="string"||isRecord(req.body)&&Object.keys(req.body).length)throw new Problem(400,"Unexpected input");
        const length=[...value].length;
        if(length<k.minLength||length>k.maxLength||value.includes("\u0000"))throw new Problem(400,"Invalid "+k.parameter);
        const result=await this.sqlPool().query(k.sql,[value]);
        res.setHeader("Cache-Control","no-store");if(op.capability!=="public")res.setHeader("Vary","Authorization");
        res.status(200).json({[k.response]:result.rows[0].available===true});return;
      }
      if(op.kind==="resourceTagList"){
        if(op.capability!=="public"||!op.relatedReadSql)throw new Problem(403,"Invalid active tag catalog");
        if(Object.keys(req.query??{}).length||isRecord(req.body)&&Object.keys(req.body).length)throw new Problem(400,"Unexpected input");
        const result=await this.sqlPool().query(op.relatedReadSql,[]);
        res.setHeader("Cache-Control","no-store");res.status(200).json(JSON.parse(result.rows[0].result));return;
      }
      if(op.capability==="public"||op.kind==="resourceFeed"){
        if(!["get","listPage","resourceFeed"].includes(op.kind))throw new Problem(403,"Invalid public operation");
        const publicSession=req.headers.authorization!==undefined?await this.login(req):null;
        if(op.kind==="resourceFeed"){
          if(!publicSession?.localAccount)throw new Problem(401,"Account token required");
          if(!publicSession.capabilities.includes(op.capability)||op.capability==="public"||op.principalIssuer!=="local-account"||!op.relatedReadSql)throw new Problem(403,"Invalid contextual feed");
        }
        const e=this.entities.get(op.entity);
        // GEN-7: a public row may carry the integer key of another publicly read row under a restricting reference.
        // F4.C (S061): or under authority "write", which may also go with its target.
        const publicReference=(f:Field)=>f.type==="int32"&&(f.reference?.onDelete==="restrict"||(f.reference?.onDelete==="cascade"&&(f.reference as {authority?:string}).authority==="write"))&&
          spec.operations.some(o=>o.entity===f.reference!.target&&o.kind==="get"&&o.capability==="public");
        if(!e||e.fields.some(f=>(f.ownerManaged&&f.ownerScope!=="writes")||f.readCapability||(f.reference&&!op.relatedReadSql&&!publicReference(f)))||e.ownerRelation||spec.atomicCommand||this.tenantEntity(e))
          throw new Problem(403,"Invalid public entity");
        if(op.kind==="get"&&Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        if(op.relatedReadSql){
          const query=req.query??{};
          let args:unknown[];
          if(op.kind==="get")args=[req.params?.[e.resourceAlias?.field??e.publicIdentity]];
          else{
            const filters=op.relatedReadFilters??[],allowed=["limit","offset",...filters.map(f=>f.parameter)];
            if(Object.keys(query).some(k=>!allowed.includes(k)))throw new Problem(400,"Unknown query");
            const integer=(v:unknown,def:number)=>{if(v===undefined)return def;if(typeof v!=="string"||!/^[-]?[0-9]+$/.test(v)||!Number.isSafeInteger(Number(v)))throw new Problem(400,"Invalid page bounds");return Number(v);};
            const limit=integer(query.limit,op.limitDefault??25),offset=integer(query.offset,op.offsetDefault??0);
            if(limit<(op.limitMin??1)||limit>(op.limitMax??50)||offset<0||offset>(op.offsetMax??1000000))throw new Problem(400,"Invalid page bounds");
            args=[limit,offset,...filters.map(f=>{const value=Object.hasOwn(query,f.parameter)?query[f.parameter]:undefined;if(value===undefined)return null;if(typeof value!=="string"||[...value].length<f.minLength||[...value].length>f.maxLength||value.includes("\u0000"))throw new Problem(400,"Invalid filter");return value;})];
          }
          if(op.principalIssuer){
            if(op.principalIssuer==="local-account"?(req.headers.authorization!==undefined&&!publicSession?.localAccount):publicSession?.localAccount)throw new Problem(401,"Wrong principal namespace");
            if(publicSession?.username.includes("\u0000"))throw new Problem(401,"Invalid principal identity");
            args.push(publicSession?.username??null);
            res.setHeader("Vary","Authorization");
          }
          const result=await this.sqlPool().query(op.relatedReadSql,args);
          if(!result.rows.length)throw new Problem(404,"Not found");
          res.setHeader("Cache-Control","no-store");
          res.status(200).json(JSON.parse(result.rows[0].result));return;
        }
        const data=op.kind==="get"?await this.row(e,req.params?.[e.publicIdentity]):await this.page(e,op,op.wirePage?wirePageQuery(op.wirePage,req.query??{}):req.query??{});
        res.setHeader("Cache-Control","no-store");
        // GEN-7: a declared page wire applies to an anonymous page as to any other.
        let payload:unknown=this.readResponse(op,data);
        if(op.wirePage)payload=wirePageBody(op.wirePage,payload);
        res.status(200).json(payload);return;
      }
      const session=await this.login(req);
      if(this.entities.get(op.entity)?.localAccountOwner&&!session.localAccount)throw new Problem(401,"Account token required for resource ownership");
      if(['currentAccount','updateAccount'].includes(op.kind)){
        if(!session.localAccount)throw new Problem(401,'Account token required');
        if(Object.keys(req.query??{}).length)throw new Problem(400,'Unexpected query');
      }
      if(!session.capabilities.includes(op.capability))throw new Problem(403,"Insufficient capability");
      if(op.kind==="updateAccount"){
        if(!a||a.identityMode!=="generated"||!accountEntity||op.entity!==a.entity||!op.signUpShape||!isRecord(req.body)||
           Object.keys(req.body).some(k=>!op.signUpShape!.fields.includes(k)))throw new Problem(400,"Invalid account update fields");
        const input={...req.body};
        for(const name of op.signUpShape.emptyToNull??[])if(input[name]==="")input[name]=null;
        const hash=op.password&&Object.hasOwn(input,op.password)?await hashPassword(accountPassword(input[op.password],op.errorBodies?.some(b=>b.status===422&&b.messages?.length)?op.password:undefined,op.passwordBounds)):undefined;
        if(op.password)delete input[op.password];
        const validated=validateInput(accountEntity,input,op.signUpShape.fields.filter(k=>k!==op.password),false);
        const cols=Object.keys(validated).map(k=>accountEntity.fields.find(f=>f.name===k)!);
        const client=await this.sqlPool().connect();
        try{
          await client.query("BEGIN");
          const locked=await client.query("SELECT 1 FROM "+a.table+" WHERE "+a.identityColumn+"=$1 FOR UPDATE",[session.username]);
          if(locked.rowCount!==1)throw new Problem(401,"Invalid account token");
          if(cols.length)await client.query("UPDATE "+a.table+" SET "+cols.map((f,i)=>f.column+"=$"+(i+2)).join(",")+" WHERE "+a.identityColumn+"=$1",[session.username,...cols.map(f=>validated[f.name])]);
          if(hash){
            const changed=await client.query("UPDATE protocolia_account_credential SET password_hash=$2 WHERE account_id=$1",[session.username,hash]);
            if(changed.rowCount!==1)throw new Problem(401,"Invalid account token");
          }
          const found=await client.query(this.select(accountEntity)+" WHERE "+a.identityColumn+"=$1",[session.username]);
          await client.query("COMMIT");
          const record=found.rows[0];delete record[accountEntity.publicIdentity];
          respond(200,{...record,[op.issueToken!]:signAccountToken(session.username)});return;
        }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
      }
      if(op.reset){
        if(op.reset.requiredWrites.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient reset authority");
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        const e=this.entities.get(op.entity);
        if(!e)throw new Problem(403,"Invalid reset");
        try{
          const result=await this.sqlPool().query("SELECT public."+safeIdentifier(op.reset.functionName)+"($1) AS result",[req.params?.[e.publicIdentity]]);
          const data=result.rows[0].result;
          if(Number.isInteger(data?.documentVersion))res.setHeader("ETag",'"'+String(data.documentVersion)+'"');
          res.setHeader("Cache-Control","no-store");
          res.status(200).json(data);return;
        }catch(error){if((error as {code?:string})?.code==="PZ404")throw new Problem(404,"Not found");throw error;}
      }
      if(op.rankedTransaction){
        const p=op.rankedTransaction;
        if(!["rankedTransaction","rankedCollectionTransaction","partitionedPendingJob"].includes(op.kind)||this.tenantSqlEnabled||this.humanSqlEnabled||spec.atomicCommand||p.requiredCapabilities.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient ranked command authority");
        if(Object.keys(req.query??{}).length||!isRecord(req.body))throw new Problem(400,"Expected command JSON body");
        const payload=JSON.stringify(req.body);
        const fn=safeIdentifier(p.functionName);
        if(!/^pia_ranked_[a-z0-9_]+$/.test(fn))throw Error("Invalid ranked command function");
        for(let attempt=1;attempt<=3;attempt++){
          const client=await this.sqlPool().connect();
          let begun=false,committing=false,discard=false;
          try{
            await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");begun=true;
            const r=await client.query("SELECT public."+fn+"($1::jsonb) AS result",[payload]);
            if(r.rows.length!==1||!isRecord(r.rows[0].result))throw new Problem(409,"Invalid command result");
            committing=true;await client.query("COMMIT");begun=false;
            res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Authorization");res.status(op.kind==="partitionedPendingJob"?202:200).json(r.rows[0].result);return;
          }catch(error){
            const code=(error as {code?:string})?.code;
            if(begun)try{await client.query("ROLLBACK");begun=false;}catch{discard=true;throw error;}
            else discard=true;
            if(committing&&code!=="40001"&&code!=="40P01")discard=true;
            if(!discard&&(code==="40001"||code==="40P01")){
              if(attempt===3)throw new Problem(409,"Transaction contention");
              continue;
            }
            if(!committing){
              if(code==="P0400"||code==="22P02"||code==="22P05")throw new Problem(400,"Invalid command input");
              if(code==="P0404")throw new Problem(404,"Selection missing");
              if(code==="P0409"||code==="23505"||code==="23503"||code==="23514"||code==="22003")throw new Problem(409,"Command conflict");
              if(code==="42501")throw new Problem(403,"Database authority required");
            }
            throw error;
          }finally{client.release(discard?true:undefined);}
        }
        throw new Problem(409,"Transaction contention");
      }
      if(op.selectedRead){
        const selection=op.selectedRead;
        if(selection.requiredReads.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient related read capability");
        const e=this.entities.get(op.entity);
        if(!e||!["selectOne","windowedDistinctAggregate"].includes(op.kind)||e.ownerRelation||this.tenantEntity(e)||spec.atomicCommand||e.fields.some(f=>f.ownerManaged||f.readCapability))throw new Problem(403,"Invalid selected read");
        // Criteria: query parameters (GET) or the JSON body of a read-only POST.
        const fromBody=selection.source==="body";
        if(fromBody&&(Object.keys(req.query??{}).length||!isRecord(req.body)))throw new Problem(400,"Expected a JSON body of criteria");
        const query=fromBody?req.body:req.query??{};
        // The alternative whose parameters are exactly the ones present (S27).
        const present=Object.keys(query).sort().join(",");
        const chosen=selection.alternatives.find(a=>a.parameters.map(p=>p.name).sort().join(",")===present);
        if(!chosen){
          const known=new Set(selection.alternatives.flatMap(a=>a.parameters.map(p=>p.name)));
          throw new Problem(400,Object.keys(query).some(k=>!known.has(k))?"Unknown criterion":"Missing criterion");
        }
        const args=chosen.parameters.map(p=>{
          const value=Object.hasOwn(query,p.name)?query[p.name]:undefined;
          // A JSON body carries typed values; a query string carries text.
          if(fromBody&&p.type==="int32"&&Number.isInteger(value)){
            if(value<(p.min??-2147483648)||value>(p.max??2147483647))throw new Problem(400,"Invalid criterion "+p.name);
            return value;
          }
          if(typeof value!=="string"||(fromBody&&p.type==="int32"))throw new Problem(400,"Missing criterion "+p.name);
          if(p.type==="int32"){
            const n=/^-?[0-9]{1,10}$/.test(value)?Number(value):NaN;
            if(!Number.isSafeInteger(n)||n<(p.min??-2147483648)||n>(p.max??2147483647))throw new Problem(400,"Invalid criterion "+p.name);
            return n;
          }
          const length=[...value].length;
          if(length<(p.minLength??0)||length>(p.maxLength??255)||value.includes("\u0000"))throw new Problem(400,"Invalid criterion "+p.name);
          return value;
        });
        const result=await this.sqlPool().query(chosen.sql,args);
        if(!result.rows.length)throw new Problem(404,"Not found");
        if((op.kind==="windowedDistinctAggregate")!==(chosen.position==="windowed"))throw new Problem(403,"Invalid read profile");
        if(chosen.position==="windowed"&&(result.rows.length!==1||Number(result.rows[0].missing_count)!==0||typeof result.rows[0].result!=="string"))throw new Problem(409,"Inconsistent lookup");
        // "only" never discloses one of several matches.
        if(chosen.position==="only"&&Number(result.rows[0].matched)!==1)throw new Problem(409,"Ambiguous selection");
        res.setHeader("Cache-Control","no-store");
        res.status(200).json(JSON.parse(result.rows[0].result));return;
      }
      if(op.relatedReadCapabilities){
        if(op.relatedReadCapabilities.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient related read capability");
        const e=this.entities.get(op.entity);
        if(!e||!op.relatedReadSql||!["get","view"].includes(op.kind)||e.ownerRelation||this.tenantEntity(e)||spec.atomicCommand||e.fields.some(f=>f.ownerManaged||f.readCapability))throw new Problem(403,"Invalid protected collection");
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        const result=await this.sqlPool().query(op.relatedReadSql,[req.params?.[e.publicIdentity]]);
        if(!result.rows.length)throw new Problem(404,"Not found");
        res.setHeader("Cache-Control","no-store");
        res.status(200).json(JSON.parse(result.rows[0].result));return;
      }
      if(op.exactReverse&&!session.capabilities.includes(op.exactReverse.parentWriteCapability))
        throw new Problem(403,"Insufficient balance write capability");
      if(op.exactDebit&&!session.capabilities.includes(op.exactDebit.parentWriteCapability))
        throw new Problem(403,"Insufficient balance write capability");
      if(op.reserve&&!session.capabilities.includes(op.reserve.stockWriteCapability))
        throw new Problem(403,"Insufficient stock write capability");
      if(op.moveUnits&&!session.capabilities.includes(op.moveUnits.parentWriteCapability))
        throw new Problem(403,"Insufficient stock transfer authority");
      if(op.moveBatch&&!session.capabilities.includes(op.moveBatch.parentWriteCapability))
        throw new Problem(403,"Insufficient batch settlement authority");
      if(op.createDetails&&!session.capabilities.includes(op.createDetails.childWriteCapability))
        throw new Problem(403,"Insufficient detail-write authority");
      if(op.reverseBatch&&!session.capabilities.includes(op.reverseBatch.parentWriteCapability))
        throw new Problem(403,"Insufficient batch reversal authority");
      if(op.reverseUnits&&!session.capabilities.includes(op.reverseUnits.parentWriteCapability))
        throw new Problem(403,"Insufficient stock reversal authority");
      if(op.exactReconciliation&&!session.capabilities.includes(op.exactReconciliation.childReadCapability))
        throw new Problem(403,"Insufficient ledger read capability");
      if(op.detailSum&&!session.capabilities.includes(op.detailSum.childReadCapability))
        throw new Problem(403,"Insufficient child read authority");
      if(op.relatedSum&&!session.capabilities.includes(op.relatedSum.childReadCapability))
        throw new Problem(403,"Insufficient related entity read capability");
      if(op.release&&!session.capabilities.includes(op.release.stockWriteCapability))
        throw new Problem(403,"Insufficient stock write capability");
      const entity=this.entities.get(op.entity);
      if(!entity)throw new Error("Unknown generated entity");
      const reviewer=!!entity.review&&session.capabilities.includes(entity.review.decide);
      if(entity.review&&op.kind==="transition"&&(!reviewer||!session.capabilities.includes(entity.review.read)))
        throw new Problem(403,"Decision requires read and review authority");
      const identity=req.params?.[entity.resourceAlias?.field??entity.publicIdentity];
      await this.withTenantSql(session.tenant,async()=>{
      if(op.resourceMembership){
        if(Object.keys(req.query??{}).length||req.body!==undefined&&req.body!==null&&(!isRecord(req.body)||Object.keys(req.body).length))throw new Problem(400,"Unexpected membership input");
        const payload=await this.resourceMembershipMutation(op,identity,session.username);
        res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Authorization");res.status(200).json(payload);return;
      }
      if(op.projectedMutation){
        if(Object.keys(req.query??{}).length)throw new Problem(400,"Unexpected query");
        const payload=await this.projectedResourceMutation(entity,op,identity,req.body,session.username);
        res.setHeader("Cache-Control","no-store");res.setHeader("Vary","Authorization");
        res.status(op.kind==="create"?op.createdStatus??201:200).json(payload);return;
      }
      // GEN-4: a parent named on the path needs its read grant and must exist; a
      // keyed row must belong to it (404 otherwise); a create takes the reference
      // from the path, never from the body. The reference is immutable and row
      // identities are never reused, so this check cannot race with the write.
      if(op.parentScope){
        const scope=op.parentScope;
        if(scope.requiredRead.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Missing parent read authority");
        const parent=pathKey(req.params?.[scope.parameter],scope,scope.parameter);
        if(scope.member){
          const member=await this.sqlPool().query(namedSql(scope.member,["id","parent"]),[identity,parent]);
          if(member.rowCount!==1)throw new Problem(404,"Not found");
        }else{
          if(isRecord(req.body)&&Object.hasOwn(req.body,scope.field))throw new Problem(400,"Validation failed",[{field:scope.field,code:"server_managed"}]);
          const found=await this.sqlPool().query(namedSql(scope.resolve,["parent"]),[parent]);
          if(found.rowCount!==1)throw new Problem(404,"Not found");
          if(isRecord(req.body))req.body={...req.body,[scope.field]:found.rows[0].k};
        }
      }
      // GEN-5: a state flipped by a transition starts at its default. GEN-7: a
      // client that states that very default is not choosing another state.
      if(op.kind==="create"&&isRecord(req.body))for(const name of entity.transitionStates??[]){
        const state=entity.fields.find(f=>f.name===name);
        if(Object.hasOwn(req.body,name)&&(state?.default===undefined||req.body[name]!==state.default))throw new Problem(400,"Validation failed",[{field:name,code:"server_managed"}]);
      }
      // GEN-5: naming a row through a reference needs that row's read grant.
      if(op.kind==="create"&&entity.ownerComposition&&isRecord(req.body))
        for(const r of entity.ownerComposition.createReads)
          if(Object.hasOwn(req.body,r.field)&&!session.capabilities.includes(r.capability))throw new Problem(403,"Missing reference read authority");
      // F2: and, when the reference says so, the authority to write that row.
      if(op.kind==="create"&&entity.ownerComposition?.namedRows&&isRecord(req.body))
        await this.namedRowAuthority(this.sqlPool(),entity,entity.ownerComposition.namedRows,req.body,session);
      // F2: and, under shared access, the level the reference states on the named record.
      if(op.kind==="create"&&entity.sharedAccess&&isRecord(req.body)){
        // F4: an operation's own level (@accessLevel) raises what the reached record needs.
        const own=op.accessLevel;
        await this.namedRowAuthority(this.sqlPool(),entity,entity.sharedAccess.named.map(n=>own?.field===n.field?{...n,need:Math.max(n.need??0,own.level)}:n),req.body,session);
        const tree=entity.sharedAccess.tree;
        if(tree&&req.body[tree.field]!=null)await this.treeMove(this.sqlPool(),tree,req.body[tree.field],null);
      }
      if(op.batch){
        const items=await this.batchWrite(entity,op,req.body,session);
        if(op.batch.mode==="delete"){res.status(204).send();return;}
        respond(200,await this.withCallerLevel(entity,{items},session));return;
      }
      // F4: a document (a row and its lines) with its derivations, or a
      // recomputation, run by its PostgreSQL function in one transaction.
      if(op.document||op.recompute){
        const out=op.document?await this.createDocument(entity,op,req.body,session):await this.recompute(entity,op,identity,session);
        respond(op.document?op.createdStatus??201:200,await this.withCallerLevel(entity,out,session));return;
      }
      if(op.guardedWrite){
        const parent=op.parentScope?pathKey(req.params?.[op.parentScope.parameter],op.parentScope,op.parentScope.parameter):undefined;
        const out=await this.guardedWrite(entity,op,identity,parent,req.body,session);
        if(op.kind==="delete"){if(op.wireAcknowledgment)res.status(200).json({...op.wireAcknowledgment});else res.status(204).send();return;}
        respond(200,this.readResponse(op,await this.withCallerLevel(entity,out,session)));return;
      }
      let data:unknown;
      switch(op.kind){
        case "placeGroupedDocument":data=await this.placeGroupedDocument(op,req.body,session.capabilities,session.username);break;
        case "receiveFrozenOrder":data=await this.receiveFrozenOrder(entity,op,req.body,session.capabilities,session.username);break;
        case "commitPricedDocument":data=await this.commitPricedDocument(entity,op,req.body,session.capabilities);break;
        case "create":{
          // S28: enqueueing a job needs the grants of its effect; the processor
          // alone writes the job's attempts and outcome.
          const job=spec.deferred?.find(d=>d.entity===entity.name);
          if(job){
            if(job.requiredWrites.some(c=>!session.capabilities.includes(c)))throw new Problem(403,"Insufficient job authority");
            if(isRecord(req.body)&&job.clientDenied.some(k=>Object.hasOwn(req.body,k)))throw new Problem(400,"Job progress is written by the processor");
          }
          data=await this.create(entity,op,req.body,session.username,session.capabilities,req.headers["if-match"],session.tenant);break;
        }
        case "get":data=await this.row(entity,identity,session.username,session.tenant,reviewer,{...session,level:op.accessLevel?.level});break;
        case "importRecords":data=await this.importRecords(entity,op,req.body,session.username,session.capabilities);break;
        case "exportRecords":{
          const text=await this.exportRecords(entity,op,identity,session.capabilities);
          res.setHeader("Cache-Control","no-store");res.setHeader("Content-Type","text/plain; charset=utf-8");res.status(200).send(text);return;
        }
        case "relate":case "unrelate":{
          // The path's only key names the related row, not the junction.
          const out=await this.relation(entity,op,String(Object.values(req.params??{})[0]??""),session.username);
          res.setHeader("Cache-Control","no-store");res.status(200).json(out);return;
        }
        case "currentAccount":
          if(!spec.account||entity.name!==spec.account.entity)throw new Problem(403,"Invalid account operation");
          data=await this.row(entity,session.username);break;
        case "atomicHistory":data=await this.atomicHistory(op,identity,req.query??{},session);break;
        case "atomicCommand":data=await this.atomicCommand(op,req.body,req.query??{},session);break;
        case "exactTablePreview":data=await this.exactTablePreview(op,req.body,req.query??{});break;
        case "completedOrderDurationPage":data=await this.completedOrderDurationPage(op,identity,req.query??{},session.capabilities);break;
        case "groupedStockPage":data=await this.groupedStockPage(op,identity,req.query??{},session.capabilities);break;
        case "sumRelated":data=await this.sumRelated(op,identity);break;
        case "sumDetails":data=await this.sumDetails(op,identity);break;
        case "reconcileExact":data=await this.reconcileExact(op,identity);break;
        case "adjustExact":data=await this.adjustExact(entity,identity,req.body,session.username);break;
        case "lookupExactAdjustment":data=await this.lookupExactAdjustment(
          entity,identity,req.params?.adjustmentId,session.username);break;
        case "listPage":data=await this.page(entity,op,op.wirePage?wirePageQuery(op.wirePage,req.query??{}):req.query??{},session.username,session.tenant,reviewer,{...session,level:op.accessLevel?.level});break;
        case "queryPage":
          if(!op.query?.requiredRead.every(c=>session.capabilities.includes(c)))
            throw new Problem(403,"Missing related read authority");
          data=await this.queryPage(entity,op,op.wirePage?wirePageQuery(op.wirePage,req.query??{}):req.query??{},req.params??{},session);break;
        case "inboxPage":case "ackNotification":data=await this.inbox(entity,op,req,session.username);break;
        case "auditPage":data=await this.auditPage(entity,identity,op,req.query??{});break;
        case "patchFields":data=await this.patch(entity,op,identity,req.body,session.username,req.headers["if-match"]);break;
        case "replaceDetails":data=await this.replaceDetails(entity,identity,req.body,
          session.username,session.capabilities,req.headers["if-match"]);break;
        case "patchTogether":data=await this.patchTogether(entity,op,identity,req.body,session.username);break;
        case "ownedCollectionDelete":await this.ownedCollection(op,undefined,req.body,session.capabilities);res.status(204).send();return;
        case "ownedCollectionReplace":data=await this.ownedCollection(op,identity,req.body,session.capabilities);break;
        case "atomicRelatedDecrement":data=await this.relatedDecrement(op,req.body,session.capabilities);break;
        case "atomicBatchIncrement":data=await this.batchIncrement(op,req.body);break;
        case "atomicIncrement":data=await this.increment(entity,op,identity,req.body);break;
        case "transition":data=await this.transition(entity,op,identity,req.body,session.username,
          req.headers["if-match"],session.tenant);break;
        case "reassignReference":data=await this.reassignReference(entity,op,identity,req.body,session.username);break;
        case "delete":await this.remove(entity,op,identity,session.username,session.capabilities,
          req.headers["if-match"],req.body);
          if(op.wireAcknowledgment)res.status(200).json({...op.wireAcknowledgment});else res.status(204).send();return;
        default:throw new Error("Unsupported generated operation");
      }
      const redacted=(record:unknown):unknown=>{
        if(!isRecord(record))return record;
        const copy={...record};
        for(const f of entity.fields)if(f.readCapability&&!session.capabilities.includes(f.readCapability))
          delete copy[f.name];
        return copy;
      };
      if(["create","adjustExact","get","patchFields","patchTogether"].includes(op.kind))data=redacted(data);
      else if(op.kind==="listPage"&&isRecord(data)&&Array.isArray(data.items))
        data={...data,items:data.items.map(redacted)};
      if(["get","create",...(op.precondition?["patchFields","patchTogether","transition"]:[])].includes(op.kind)&&isRecord(data)&&
        Number.isInteger(data.documentVersion))
        res.setHeader("ETag",'"'+String(data.documentVersion)+'"');
      if(spec.atomicCommand||["lookupExactAdjustment","exactTablePreview"].includes(op.kind))res.setHeader("Cache-Control","no-store");
      if((entity.sharedAccess?.callerLevel||entity.sharedAccess?.hidden)&&["create","get","listPage","queryPage"].includes(op.kind))data=await this.withCallerLevel(entity,data,session);
      let payload=this.readResponse(op,data);
      if(op.wirePage)payload=wirePageBody(op.wirePage,payload);
      if(op.kind==="currentAccount"&&(op.issueToken||op.accountReply?.fields)&&isRecord(payload)){
        const row=payload as Record<string,unknown>;
        payload={...(op.accountReply?.fields?Object.fromEntries(op.accountReply.fields.map(k=>[k,row[k]??null])):row),
          ...(op.issueToken?{[op.issueToken]:signAccountToken(session.username)}:{})};
        if(spec.account?.identityMode==="generated")delete (payload as Record<string,unknown>)[entity.publicIdentity];
        res.setHeader("Cache-Control","no-store");
      }
      res.status(["create","adjustExact","commitPricedDocument","receiveFrozenOrder","placeGroupedDocument"].includes(op.kind)?(op.kind==="create"?op.createdStatus??201:201):200).json(op.responseEnvelope?{[op.responseEnvelope]:payload}:payload);
      },session.username);
    }catch(error){
      const failed=error as {code?:string;constraint?:string},target=this.entities.get(op.entity);
      if(op.kind==="delete"&&failed?.code==="23503"){
        sendProblem(res,new Problem(409,"Referenced resource cannot be deleted"),op.errorBodies?.filter(b=>b.fields));
      }else if(op.kind==="create"&&op.parentScope&&failed?.code==="23503"&&target&&failed.constraint==="fk_"+target.table+"_"+op.parentScope.column){
        // GEN-4: the parent named on the path was removed before the insert.
        sendProblem(res,new Problem(404,"Not found"),op.errorBodies);
      }else{
        const e=this.entities.get(op.entity),pg=error as {code?:string;constraint?:string};
        const match=spec.account?.entity===op.entity&&pg?.code==="23505"&&e?.fields.find(f=>f.unique&&f.name!==e.publicIdentity&&e.table.length+f.column.length+5<=63&&pg.constraint===e.table+"_"+f.column+"_key"&&op.errorBodies?.some(b=>b.status===409&&b.messages?.some(m=>m.key===f.name&&m.code==="duplicate")));
        const refusal=match?new Problem(409,"Duplicate unique value",[{field:match.name,code:"duplicate"}]):error;
        sendProblem(res,refusal,op.errorBodies,req.headers.authorization===undefined?"missing_token":"invalid_token");
      }
    }
  }
}
@Controller("api/_protocolia/provider/sandbox")
class SandboxProviderController{
  constructor(@Inject(RuntimeService)private readonly service:RuntimeService){}
  @Post("inbox")
  async receive(@Req() req:any,@Res() res:any):Promise<void>{
    await this.service.receiveSandboxProvider(req,res);
  }
  @Post("receipt-candidate")
  async candidate(@Req() req:any,@Res() res:any):Promise<void>{
    await this.service.receiveSandboxProvider(req,res,"candidate");
  }
  @Post("lifecycle-observation")
  async lifecycle(@Req() req:any,@Res() res:any):Promise<void>{
    await this.service.receiveSandboxProvider(req,res,"lifecycle");
  }
}
@Controller()
class MetadataController{
  constructor(@Inject(RuntimeService)private readonly service:RuntimeService){}
  @Get("health")health(){return {status:"UP"};}
  @Get("api/_protocolia/auth/config")authConfig(){return this.service.authConfig();}
  @Get("api/_protocolia/me")async me(@Req() req:any,@Res() res:any):Promise<void>{await this.service.me(req,res);}
}
function operationController(op:Operation):any{
  @Controller()
  class GeneratedOperationController{
    constructor(@Inject(RuntimeService)private readonly service:RuntimeService){}
    @RequestMapping({path:op.path.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,":$1"),
      method:(RequestMethod as any)[op.wireMethod??op.method]})
    async execute(@Req() req:any,@Res() res:any):Promise<void>{
      await this.service.dispatch(op,req,res);
    }
  }
  return GeneratedOperationController;
}
@Module({
  controllers:[MetadataController,SandboxProviderController,...spec.operations.filter(o=>o.kind!=="health").map(operationController)],
  providers:[RuntimeService]
})
class ContractModule{}
async function bootstrap(){
  const execution=process.env.PROTOCOLIA_EXECUTION_MODE??"legacy";
  if(!["legacy","migrate","runtime"].includes(execution))
    throw Error("Unsupported ProtocolIA execution mode");
  if(execution==="migrate"){
    if(!["","before-commit","after-commit","pause-after-commit"].includes(process.env.PROTOCOLIA_MIGRATION_FAILPOINT??""))
      throw Error("Invalid migration failpoint");
    const runner=new RuntimeService();
    try{
      await runner.init();
      console.log("PROTOCOLIA_NEST_ONE_SHOT_MIGRATION_PASS");
    }finally{await runner.closePools();}
    return;
  }
  const app=await NestFactory.create<NestExpressApplication>(ContractModule,{logger:["error","warn"],rawBody:true});
  installBffSecurityHeaders(app);
  app.useStaticAssets(join(process.cwd(),"dist/static"));
  for(const path of spec.uiPagePaths??[]){
    app.getHttpAdapter().getInstance().get(path.replace("{key}",":key"),(_req:any,res:any)=>res.sendFile(join(process.cwd(),"dist/static/index.html")));
  }
  const engine=app.get(RuntimeService);
  engine.loadExtensions();
  if(execution==="runtime")await engine.verifyRuntimeReady();
  else await engine.init();
  if(execution==="runtime")await engine.verifyTenantSqlReady();
  await engine.verifyProviderIngress();
  await installBff(app,engine.bffPool(),engine);
  await engine.bootstrapAccountRoles();
  await app.listen(Number(process.env.PORT??8080),"0.0.0.0");
  // S28: process queued jobs. Each step is one transaction in PostgreSQL;
  // several app instances share the queue through SKIP LOCKED.
  if(spec.deferred?.length&&process.env.PROTOCOLIA_JOB_WORKER!=="off"){
    const delay=Number(process.env.PROTOCOLIA_JOB_INTERVAL_MS??"1000");
    if(!Number.isSafeInteger(delay)||delay<100||delay>3600000)throw Error("Invalid PROTOCOLIA_JOB_INTERVAL_MS (100..3600000)");
    let busy=false;
    setInterval(async()=>{
      if(busy)return;busy=true;
      try{for(const job of spec.deferred!)await engine.processJobs(job.functionName);}
      catch(error){console.error("PROTOCOLIA_JOB_STEP_FAILED "+String((error as {code?:string}).code??"error"));}
      finally{busy=false;}
    },delay).unref();
  }
  if(spec.hasOverdueRules && process.env.PROTOCOLIA_ALERT_WORKER_ENABLED==="true"){
    const delay=Number(process.env.PROTOCOLIA_ALERT_INTERVAL_MS??"60000");
    if(!Number.isSafeInteger(delay)||delay<1000||delay>3600000)
      throw Error("Invalid PROTOCOLIA_ALERT_INTERVAL_MS (1000..3600000)");
    // Every application replica may attempt a scan, but PostgreSQL unique
    // keys and SKIP LOCKED keep internal delivery idempotent.
    const tick=()=>{void engine.tickOverdueInbox().catch(error=>
      console.error("PROTOCOLIA_ALERT_TICK_FAILED",error));};
    tick();
    setInterval(tick,delay).unref();
  }
  console.log("PROTOCOLIA_NEST_STARTED "+JSON.stringify({
    operations:spec.operations.length,entities:spec.entities.map(e=>e.name)
  }));
}
bootstrap().catch(error=>{console.error("PROTOCOLIA_NEST_BOOT_FAILED",error);process.exitCode=1;});

import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S24 synthetic control: a purchase draft and its lines form one versioned
// document. Every change requires the revision the editor last read.
@service(#{title:"S24 versioned purchase draft"})
namespace VersionedPurchaseDraft {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Stale {@statusCode _:412;message:string;}
 @error model RevisionRequired {@statusCode _:428;message:string;}

 @versioned @entity model Draft { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; @initial("open") @minLength(1) @maxLength(20) status:string; }
 model DraftInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(80) title:string; }
 model DraftView { code:string; title:string; status:string; documentVersion:int32; }
 model DraftPage {items:DraftView[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 model TitleChange { @minLength(1) @maxLength(80) title:string; }
 @route("/api/drafts") @post @behavior("create","Draft") @capability("drafts.write")
 op createDraft(@body input:DraftInput):{@statusCode _:201;@body result:DraftView;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/drafts/{code}") @get @behavior("get","Draft") @capability("drafts.read")
 op getDraft(@path code:string):DraftView|Missing|Unauthorized|Forbidden;
 @route("/api/drafts") @get @behavior("listPage","Draft") @capability("drafts.read")
 op listDraft(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DraftPage|Invalid|Unauthorized|Forbidden;
 @route("/api/drafts/{code}/title") @patch @behavior("patchFields","Draft","title","title") @capability("drafts.write")
 op renameDraft(@path code:string,@header("If-Match") ifMatch:string,@body input:TitleChange):DraftView|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/drafts/{code}/submit") @post @behavior("transition","Draft","status") @transition("open","submitted") @audit("status") @capability("drafts.write")
 op submitDraft(@path code:string,@header("If-Match") ifMatch:string):DraftView|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/drafts/{code}") @delete @behavior("delete","Draft") @capability("drafts.write")
 op deleteDraft(@path code:string,@header("If-Match") ifMatch:string):{@statusCode _:204;}|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;

 // S25 composed with S24: one transaction removes every line and renames the
 // draft, under the revision the editor last read.
 @route("/api/drafts/{code}/clear") @post @behavior("reset","Draft") @resetScope("DraftLine","draftCode") @resetField("title","Untitled draft") @capability("drafts.write")
 op clearDraft(@path code:string,@header("If-Match") ifMatch:string):DraftView|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;

 @versionedBy("draftCode") @entity model DraftLine { @publicIdentity @unique @minLength(1) @maxLength(30) code:string; @reference("Draft","restrict") @minLength(1) @maxLength(30) draftCode:string; @minLength(1) @maxLength(30) item:string; @minValue(1) @maxValue(1000) units:int32; }
 model DraftLineInput { @minLength(1) @maxLength(30) code:string; @minLength(1) @maxLength(30) draftCode:string; @minLength(1) @maxLength(30) item:string; @minValue(1) @maxValue(1000) units:int32; }
 model DraftLinePage {items:DraftLine[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 model ItemChange { @minLength(1) @maxLength(30) item:string; }
 @route("/api/draft-lines") @post @behavior("create","DraftLine") @capability("drafts.write")
 op createDraftLine(@header("If-Match") ifMatch:string,@body input:DraftLineInput):{@statusCode _:201;@body result:DraftLine;}|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/draft-lines/{code}") @get @behavior("get","DraftLine") @capability("drafts.read")
 op getDraftLine(@path code:string):DraftLine|Missing|Unauthorized|Forbidden;
 @route("/api/draft-lines") @get @behavior("listPage","DraftLine") @capability("drafts.read")
 op listDraftLine(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DraftLinePage|Invalid|Unauthorized|Forbidden;
 @route("/api/draft-lines/{code}/item") @patch @behavior("patchFields","DraftLine","item","item") @capability("drafts.write")
 op changeItem(@path code:string,@header("If-Match") ifMatch:string,@body input:ItemChange):DraftLine|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;
 @route("/api/draft-lines/{code}") @delete @behavior("delete","DraftLine") @capability("drafts.write")
 op deleteDraftLine(@path code:string,@header("If-Match") ifMatch:string):{@statusCode _:204;}|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;

 @route("/health") @get @behavior("health","Draft") @capability("public") op health():Health;
}

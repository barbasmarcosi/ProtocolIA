import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S27 control from another domain: a help desk looks up an account by number,
// by e-mail or by surname (three alternative query sets) and gets the most
// recent ticket of that account with its notes; the response is rooted at the
// ticket and its optional values are omitted when absent.
@service(#{title:"S27 ticket status"})
namespace SelectedTicketStatus {
 model Health {status:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}

 @entity model Region { @publicIdentity @unique @minLength(1) @maxLength(12) code:string; @minLength(1) @maxLength(40) name:string; }
 model RegionInput { @minLength(1) @maxLength(12) code:string; @minLength(1) @maxLength(40) name:string; }
 model RegionPage {items:Region[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/regions") @post @behavior("create","Region") @capability("regions.write")
 op createRegion(@body input:RegionInput):{@statusCode _:201;@body result:Region;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/regions/{code}") @get @behavior("get","Region") @capability("regions.read")
 op getRegion(@path code:string):Region|Missing|Unauthorized|Forbidden;
 @route("/api/regions") @get @behavior("listPage","Region") @capability("regions.read")
 op listRegion(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):RegionPage|Invalid|Unauthorized|Forbidden;

 @entity @uniqueTogether("region,accountNumber") model Account { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @reference("Region","restrict") @minLength(1) @maxLength(12) region:string;
  @minValue(1) @maxValue(999999) accountNumber:int32; @minLength(3) @maxLength(80) email:string; @minLength(1) @maxLength(30) surname:string; @minLength(1) @maxLength(30) givenName:string; }
 model AccountInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(12) region:string; @minValue(1) @maxValue(999999) accountNumber:int32;
  @minLength(3) @maxLength(80) email:string; @minLength(1) @maxLength(30) surname:string; @minLength(1) @maxLength(30) givenName:string; }
 model AccountPage {items:Account[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/accounts") @post @behavior("create","Account") @capability("accounts.write")
 op createAccount(@body input:AccountInput):{@statusCode _:201;@body result:Account;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/accounts/{code}") @get @behavior("get","Account") @capability("accounts.read")
 op getAccount(@path code:string):Account|Missing|Unauthorized|Forbidden;
 @route("/api/accounts") @get @behavior("listPage","Account") @capability("accounts.read")
 op listAccount(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):AccountPage|Invalid|Unauthorized|Forbidden;

 @entity model Ticket { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @reference("Account","restrict") @minLength(1) @maxLength(20) account:string;
  @minValue(1) @maxValue(1000000) number:int32; openedAt:utcDateTime; closedAt?:utcDateTime; @minLength(1) @maxLength(120) subject:string; }
 model TicketInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(20) account:string; @minValue(1) @maxValue(1000000) number:int32;
  openedAt:utcDateTime; closedAt?:utcDateTime; @minLength(1) @maxLength(120) subject:string; }
 model TicketPage {items:Ticket[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/tickets") @post @behavior("create","Ticket") @capability("tickets.write")
 op createTicket(@body input:TicketInput):{@statusCode _:201;@body result:Ticket;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/tickets/{code}") @get @behavior("get","Ticket") @capability("tickets.read")
 op getTicket(@path code:string):Ticket|Missing|Unauthorized|Forbidden;
 @route("/api/tickets") @get @behavior("listPage","Ticket") @capability("tickets.read")
 op listTicket(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):TicketPage|Invalid|Unauthorized|Forbidden;

 @entity @maxCardinality(20,"ticket") model TicketNote { @publicIdentity @unique @minLength(1) @maxLength(20) code:string; @reference("Ticket","restrict") @minLength(1) @maxLength(20) ticket:string;
  @minValue(1) @maxValue(20) position:int32; @minLength(1) @maxLength(400) body:string; @maxLength(40) author?:string; }
 model TicketNoteInput { @minLength(1) @maxLength(20) code:string; @minLength(1) @maxLength(20) ticket:string; @minValue(1) @maxValue(20) position:int32;
  @minLength(1) @maxLength(400) body:string; @maxLength(40) author?:string; }
 model TicketNotePage {items:TicketNote[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/ticket-notes") @post @behavior("create","TicketNote") @capability("notes.write")
 op createTicketNote(@body input:TicketNoteInput):{@statusCode _:201;@body result:TicketNote;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/ticket-notes/{code}") @get @behavior("get","TicketNote") @capability("notes.read")
 op getTicketNote(@path code:string):TicketNote|Missing|Unauthorized|Forbidden;
 @route("/api/ticket-notes") @get @behavior("listPage","TicketNote") @capability("notes.read")
 op listTicketNote(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):TicketNotePage|Invalid|Unauthorized|Forbidden;

 model NoteView { position:int32; body:string; author?:string; }
 model TicketStatus { ticket:Ticket; @maxItems(20) notes:NoteView[]; noteCount:int32; }
 // By account number (exactly one), by e-mail (exactly one) or by surname
 // (ascending given name, first); always within a region.
 @route("/api/ticket-status") @get @behavior("selectOne","Account")
 @selectOne("region,accountNumber","accountNumber","asc","only")
 @selectOne("region,email","email","asc","only")
 @selectOne("region,surname","givenName","asc","first")
 @readResponse("account","code")
 @readNested("ticket","Ticket","account","code,account,number,openedAt,closedAt,subject","openedAt","desc","first")
 @readCollection("ticket.notes","TicketNote","ticket","position,body,author","position","asc")
 @readAggregate("ticket.noteCount","count","TicketNote","ticket")
 @readRoot("ticket")
 @capability("accounts.read")
 @uiTask("Estado de un ticket", 10) op ticketStatus(@query @minLength(1) @maxLength(12) region:string,@query @minValue(1) @maxValue(999999) accountNumber?:int32,
  @query @minLength(3) @maxLength(80) email?:string,@query @minLength(1) @maxLength(30) surname?:string):TicketStatus|Missing|Invalid|Conflict|Unauthorized|Forbidden;

 @route("/health") @get @behavior("health","Region") @capability("public") op health():Health;
}

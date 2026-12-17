import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// GEN-1: a public library. Sign-up only acknowledges (no token, no account
// data); sign-in is by card number or e-mail; the current-patron read shows a
// chosen part of the profile without reissuing a token. Key availability is
// declared, never assumed. Roles are declared too: a new patron gets the
// initial role, the operator names the first librarian at startup, and only a
// librarian changes another patron's role or removes a patron.
@service(#{title:"Library patrons — account lifecycle"})
namespace LibraryAccounts {
 enum PatronRole {patron:"patron", librarian:"librarian"}
 @entity @account("email","patrons.self,loans.read,loans.write,patrons.admin","Bearer","generated")
 @accountRoles("role","patron","patron=patrons.self,loans.read,loans.write;librarian=patrons.self,loans.read,loans.write,patrons.admin","librarian")
 model Patron {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(6) @maxLength(12) @pattern("^[0-9]+$") cardNumber:string;
  @unique @minLength(5) @maxLength(120) email:string;
  @minLength(1) @maxLength(80) fullName:string;
  @maxLength(30) phone?:string|null;
  role:PatronRole;
 }
 model Application {@minLength(6) @maxLength(12) @pattern("^[0-9]+$") cardNumber:string; @minLength(5) @maxLength(120) email:string; @minLength(1) @maxLength(80) fullName:string; @maxLength(30) phone?:string|null; @password @minLength(10) @maxLength(40) password:string;}
 model Registered {registered:true; message:"Patron registered";}
 model SignIn {usernameOrCard:string; @password password:string;}
 model Token {token:string;}
 model PatronSummary {cardNumber:string; fullName:string; role:PatronRole;}
 @error model Invalid {@statusCode _:400; message:string;}
 @error model Conflict {@statusCode _:409; message:string;}
 @error model Unauthorized {@statusCode _:401; message:string;}
 @error model Missing {@statusCode _:404; message:string;}
 @error model Forbidden {@statusCode _:403; message:string;}
 @route("/api/patrons") @post @behavior("create","Patron") @capability("public")
 op apply(@body input:Application):{@statusCode _:201;@body result:Registered;}|Conflict|Invalid;
 @route("/api/patrons/session") @post @behavior("login","Patron") @loginBy("usernameOrCard","cardNumber,email") @issueToken("token") @capability("public")
 op signIn(@body input:SignIn):Token|Unauthorized|Invalid;
 @route("/api/patrons/me") @get @behavior("currentAccount","Patron") @capability("patrons.self")
 op me():PatronSummary|Unauthorized;
 // Availability is an explicit, granted answer about one unique key; the card
 // check also counts e-mail values because both sign a patron in.
 model CardAvailability {available:boolean;}
 model AddressAvailability {free:boolean;}
 @route("/api/patrons/card-available") @get @behavior("keyAvailable","Patron","cardNumber") @capability("public")
 op cardAvailable(@query cardNumber:string):CardAvailability|Invalid;
 @route("/api/patrons/address-available") @get @behavior("keyAvailable","Patron","email","address") @capability("patrons.self")
 op addressAvailable(@query address:string):AddressAvailability|Invalid|Unauthorized|Forbidden;
 model RoleChange {role:PatronRole;}
 model Promoted {promoted:true;}
 @route("/api/patrons/{cardNumber}/role") @put @behavior("accountRole","Patron","cardNumber","role") @capability("patrons.admin")
 op setRole(@path cardNumber:string,@body input:RoleChange):{@statusCode _:204;}|Invalid|Unauthorized|Forbidden|Missing;
 @route("/api/patrons/{cardNumber}/librarian") @put @behavior("accountRole","Patron","cardNumber") @assignRole("librarian") @capability("patrons.admin")
 op makeLibrarian(@path cardNumber:string):Promoted|Unauthorized|Forbidden|Missing;
 @route("/api/patrons/{cardNumber}") @delete @behavior("accountDelete","Patron","cardNumber") @capability("patrons.admin")
 op removePatron(@path cardNumber:string):{@statusCode _:204;}|Unauthorized|Forbidden|Missing|Conflict;
 @entity model Loan {
  @publicIdentity @unique @minLength(3) @maxLength(40) @pattern("^[a-z0-9-]+$") code:string;
  @ownerIdentity @minLength(1) @maxLength(128) patron:string;
  @minLength(1) @maxLength(120) title:string;
 }
 model LoanInput {@minLength(3) @maxLength(40) @pattern("^[a-z0-9-]+$") code:string; @minLength(1) @maxLength(120) title:string;}
 model LoanPage {items:Loan[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/loans") @post @behavior("create","Loan") @capability("loans.write")
 op borrow(@body input:LoanInput):{@statusCode _:201;@body result:Loan;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/loans/{code}") @get @behavior("get","Loan") @capability("loans.read")
 op getLoan(@path code:string):Loan|Missing|Unauthorized|Forbidden;
 @route("/api/loans") @get @behavior("listPage","Loan") @capability("loans.read")
 op listLoans(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):LoanPage|Invalid|Unauthorized|Forbidden;
 model Health {status:string;}
 @route("/health") @get @behavior("health","Patron") @capability("public") op health():Health;
}

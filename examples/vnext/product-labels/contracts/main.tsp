import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F3 witness (a domain outside the known evaluation systems): controlled
// extensibility. Clerks keep product labels with an EAN-13 code. The check
// digit of a code is a calculation the contract language does not offer, so
// the contract declares it as an extension (ean13-check 1.0) and the owner
// provides one trusted implementation per target in extensions/. The
// generated layer checks the declared input before the call and the declared
// answer after it; the implementation sees only the twelve digits and never
// the database. The implementation refuses the reserved all-zero prefix
// (422). Viewers may read labels but not compute. Everything else is native.
@service(#{ title: "Product Labels" })
namespace ProductLabels {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }
  @error model Refused { @statusCode _: 422; message: string; }

  enum ClerkRole { clerk: "clerk", viewer: "viewer" }
  @entity @account("email", "clerks.self,labels.read,labels.write", "Bearer", "generated")
  @accountRoles("role", "viewer", "clerk=clerks.self,labels.read,labels.write;viewer=clerks.self,labels.read", "clerk")
  model Clerk {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: ClerkRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: ClerkRole; }
  @route("/api/clerks") @post @behavior("create", "Clerk") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/clerks/session") @post @behavior("login", "Clerk") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/clerks/me") @get @behavior("currentAccount", "Clerk") @capability("clerks.self")
  op me(): Me | Unauthorized;

  @entity @view("Etiquetas")
  model Label {
    @publicIdentity @unique @serverIdentity id: int32;
    @minLength(1) @maxLength(80) name: string;
    @unique @minLength(13) @maxLength(13) @pattern("^[0-9]{13}$") code: string;
  }
  model LabelInput { @minLength(1) @maxLength(80) name: string; @minLength(13) @maxLength(13) @pattern("^[0-9]{13}$") code: string; }
  model LabelPage { items: Label[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/labels") @post @behavior("create", "Label") @capability("labels.write")
  op addLabel(@body input: LabelInput): { @statusCode _: 201; @body label: Label; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/labels/{id}") @get @behavior("get", "Label") @capability("labels.read")
  op getLabel(@path id: int32): Label | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/labels") @get @behavior("listPage", "Label") @capability("labels.read")
  op listLabels(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): LabelPage | Invalid | Unauthorized | Forbidden;

  // F3: the check digit, by the owner's implementation (extensions/).
  model Digits { @minLength(12) @maxLength(12) @pattern("^[0-9]{12}$") digits: string; }
  model CheckedCode { @minLength(13) @maxLength(13) @pattern("^[0-9]{13}$") code: string; @minValue(0) @maxValue(9) checkDigit: int32; }
  @route("/api/labels/check-digit") @post @behavior("compute", "Label") @extension("ean13-check", "1.0") @capability("labels.write")
  op checkDigit(@body input: Digits): CheckedCode | Invalid | Unauthorized | Forbidden | Refused;

  @route("/health") @get @behavior("health", "Label") @capability("public")
  op health(): Health;
}

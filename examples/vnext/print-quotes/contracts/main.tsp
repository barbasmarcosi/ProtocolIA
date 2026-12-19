import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F4 witness of derivations on shared records, in a domain of its own. A print
// shop's clerks write quotes: a quote and its lines are one document, written
// in one transaction. Each line's amount is derived from its material's price,
// converted between units of one family; a line in a unit that does not
// convert is refused with the reason, and nothing is written. The quote's
// number follows the shop's counter, its total adds its lines, and a later
// recomputation values the same lines at today's prices without touching what
// was quoted.
@service(#{ title: "Print Quotes" })
namespace PrintQuotes {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }
  @error model Unprocessable { @statusCode _: 422; message: string; }

  @entity @account("username", "print.read,print.write", "Bearer")
  model Clerk {
    @publicIdentity @unique @minLength(3) @maxLength(30) @pattern("^[a-z0-9_.-]+$") username: string;
    @unique @minLength(5) @maxLength(120) email: string;
  }
  model SignUp {
    @minLength(3) @maxLength(30) @pattern("^[a-z0-9_.-]+$") username: string;
    @minLength(5) @maxLength(120) email: string;
    @password @minLength(8) @maxLength(64) password: string;
  }
  model SignedUp { username: string; email: string; token: string; }
  model SignIn { @minLength(3) @maxLength(30) username: string; @password password: string; }
  model Me { username: string; email: string; token: string; }
  @route("/api/clerks") @post @behavior("create", "Clerk") @issueToken("token") @capability("public")
  op signUp(@body input: SignUp): { @statusCode _: 201; @body clerk: SignedUp; } | Invalid | Conflict;
  @route("/api/session") @post @behavior("login", "Clerk") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Me | Invalid | Unauthorized;

  enum Level { read: "read", write: "write", admin: "admin" }
  @entity @view("Imprentas")
  model Shop {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) owner: string;
    @minLength(1) @maxLength(80) name: string;
    @minValue(0) @maxValue(1000000) quotes?: int32 = 0;
    // The calendar its quotes are dated in.
    @minLength(3) @maxLength(16) @pattern("^(America/Santiago|Europe/Madrid|UTC)$") timeZone?: string = "UTC";
    // Printed at the foot of its quotes, as it read when each was written.
    @maxLength(80) footer?: string | null;
    @callerLevel level: Level;
  }
  model ShopInput { @minLength(1) @maxLength(80) name: string; @maxLength(80) footer?: string | null; @minLength(3) @maxLength(16) @pattern("^(America/Santiago|Europe/Madrid|UTC)$") timeZone?: string = "UTC"; }
  model ShopPage { items: Shop[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/shops") @post @behavior("create", "Shop") @capability("print.write")
  op createShop(@body input: ShopInput): { @statusCode _: 201; @body shop: Shop; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/shops/{id}") @get @behavior("get", "Shop") @capability("print.read")
  op getShop(@path id: int32): Shop | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/shops") @get @behavior("listPage", "Shop") @capability("print.read")
  op listShops(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ShopPage | Invalid | Unauthorized | Forbidden;

  // A clerk who leaves keeps the role "former", with no access at all.
  enum Role { viewer: "viewer", clerk: "clerk", manager: "manager", former: "former" }
  @entity @accessGrant("shop", "clerk", "role", "viewer=read,clerk=write,manager=admin,former=none") @uniqueTogether("shop,clerk") @view("Equipo")
  model Desk {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Shop", "cascade") shop: int32;
    @reference("Clerk", "cascade") @minLength(3) @maxLength(30) clerk: string;
    role: Role;
  }
  model DeskInput { shop: int32; @minLength(3) @maxLength(30) clerk: string; role: Role; }
  model DeskPage { items: Desk[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/desks") @post @behavior("create", "Desk") @capability("print.write")
  op addDesk(@body input: DeskInput): { @statusCode _: 201; @body desk: Desk; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/desks/{id}") @get @behavior("get", "Desk") @capability("print.read")
  op getDesk(@path id: int32): Desk | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/desks") @get @behavior("listPage", "Desk") @capability("print.read")
  op listDesks(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): DeskPage | Invalid | Unauthorized | Forbidden;

  // Units of one family convert by their factors; other pairs do not.
  @unitScale("g=1,kg=1000|cm=1,m=100|sheet=1")
  enum Unit { g: "g", kg: "kg", cm: "cm", m: "m", sheet: "sheet" }

  // Materials: priced per their own unit, set by managers.
  @entity @accessVia("shop") @view("Materiales")
  model Material {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Shop", "cascade", "admin") shop: int32;
    @minLength(1) @maxLength(80) name: string;
    unit: Unit;
    @encode(string) @exactDecimal(12, 4, "0", "99999999.9999") price: decimal;
    active: boolean;
    // How much was quoted in the material's own unit, as last counted.
    @encode(string) @exactDecimal(14, 3, "0", "99999999999.999") quotedInOwnUnit?: decimal | null;
  }
  model MaterialInput { shop: int32; @minLength(1) @maxLength(80) name: string; unit: Unit; @encode(string) @exactDecimal(12, 4, "0", "99999999.9999") price: decimal; active: boolean; }
  model PriceChange { @encode(string) @exactDecimal(12, 4, "0", "99999999.9999") price: decimal; }
  model ActiveChange { active: boolean; }
  model MaterialPage { items: Material[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/materials") @post @behavior("create", "Material") @capability("print.write")
  op createMaterial(@body input: MaterialInput): { @statusCode _: 201; @body material: Material; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/materials/{id}") @get @behavior("get", "Material") @capability("print.read")
  op getMaterial(@path id: int32): Material | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/materials") @get @behavior("listPage", "Material") @capability("print.read")
  op listMaterials(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): MaterialPage | Invalid | Unauthorized | Forbidden;
  // Active materials unless asked otherwise: a filter with a default.
  @route("/api/materials/search") @get @behavior("queryPage", "Material") @queryOrder("name", "asc") @capability("print.read")
  op searchMaterials(
    @query @queryFilter("shop", "eq") shop?: int32,
    @query @queryFilter("active", "eq") active?: boolean = true,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): MaterialPage | Invalid | Unauthorized | Forbidden;
  @route("/api/materials/{id}/price") @put @behavior("patchFields", "Material") @editFields("price") @capability("print.write")
  op changePrice(@path id: int32, @body input: PriceChange): Material | Missing | Invalid | Unauthorized | Forbidden;
  // Lines written in the material's own unit only: a sum with a further condition.
  @route("/api/materials/{id}/usage") @post @behavior("recompute", "Material")
  @derive("quotedInOwnUnit", "sum(QuoteLine.material = id, QuoteLine.unit = unit : quantity)")
  @capability("print.write")
  op countUsage(@path id: int32): Material | Missing | Unauthorized | Forbidden | Unprocessable;
  @route("/api/materials/{id}/active") @put @behavior("patchFields", "Material") @editFields("active") @capability("print.write")
  op changeActive(@path id: int32, @body input: ActiveChange): Material | Missing | Invalid | Unauthorized | Forbidden;

  // Quotes: a document of lines, written by clerks.
  @entity @accessVia("shop") @view("Presupuestos")
  model Quote {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Shop", "cascade", "write") shop: int32;
    @minLength(1) @maxLength(120) customer: string;
    @minValue(1) @maxValue(1000000) number?: int32 | null;
    // A deposit of 30% from 1000 up, none below; the shop's footer as it read.
    @encode(string) @exactDecimal(14, 2, "0", "999999999999.99") deposit?: decimal | null;
    @maxLength(80) footer?: string | null;
    @minValue(0) @maxValue(100000) reprints?: int32 | null;
    @encode(string) @exactDecimal(14, 2, "0", "999999999999.99") total?: decimal | null;
    @encode(string) @exactDecimal(14, 2, "0", "999999999999.99") currentValue?: decimal | null;
    quotedAt?: utcDateTime | null;
    @minValue(1) @maxValue(12) quotedMonth?: int32 | null;
    // How many lines it has: the managers' figure, derived as the clerk writes.
    @readLevel("admin") @minValue(0) @maxValue(100) lineCount?: int32 | null;
  }
  model QuoteItem {
    material: int32;
    @encode(string) @exactDecimal(12, 3, "0.001", "999999999.999") quantity: decimal;
    unit: Unit;
  }
  model QuoteInput {
    shop: int32;
    @minLength(1) @maxLength(120) customer: string;
    @minItems(1) @maxItems(20) lines: QuoteItem[];
  }
  model QuotePage { items: Quote[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/quotes") @post @behavior("create", "Quote") @createDetails("QuoteLine", "quote", "lines")
  @derive("quotedAt", "now()")
  @derive("quotedMonth", "month(quotedAt, shop.timeZone)")
  @derive("number", "shop.quotes + 1")
  @derive("shop.quotes", "number")
  @derive("lines.amount", "convert(quantity, unit, material.unit) * material.price")
  @derive("total", "sum(QuoteLine.quote = id : amount)")
  @derive("lineCount", "sum(QuoteLine.quote = id : 1)")
  @derive("deposit", "if(total >= 1000, total * 30 / 100, 0)")
  @derive("footer", "optional(shop.footer)")
  @require("convertible(unit, material.unit)", "A line unit must convert to the unit of its material", "lines")
  @require("material.active", "A line names an active material", "lines")
  @capability("print.write")
  op createQuote(@body input: QuoteInput): { @statusCode _: 201; @body quote: Quote; } | Invalid | Unauthorized | Forbidden | Conflict | Unprocessable;
  @route("/api/quotes/{id}") @get @behavior("get", "Quote") @capability("print.read")
  op getQuote(@path id: int32): Quote | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/quotes/all") @get @behavior("listPage", "Quote") @capability("print.read")
  op listAllQuotes(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): QuotePage | Invalid | Unauthorized | Forbidden;
  @route("/api/quotes") @get @behavior("queryPage", "Quote") @queryOrder("number", "desc") @capability("print.read")
  op listQuotes(
    @query @queryFilter("shop", "eq") shop?: int32,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): QuotePage | Invalid | Unauthorized | Forbidden;
  // Today's value of the same lines, at the materials' current prices.
  @route("/api/quotes/{id}/revalue") @post @behavior("recompute", "Quote")
  @derive("currentValue", "coalesce(sum(QuoteLine.quote = id : convert(quantity, unit, material.unit) * material.price), total)")
  @capability("print.write")
  op revalueQuote(@path id: int32): Quote | Missing | Unauthorized | Forbidden | Unprocessable;

  @entity @accessVia("quote") @view("Líneas")
  model QuoteLine {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Quote", "cascade", "write") quote: int32;
    @reference("Material", "restrict", "write") material: int32;
    @encode(string) @exactDecimal(12, 3, "0.001", "999999999.999") quantity: decimal;
    unit: Unit;
    @encode(string) @exactDecimal(14, 2, "0", "999999999999.99") amount?: decimal | null;
  }
  model QuoteLinePage { items: QuoteLine[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/quote-lines/{id}") @get @behavior("get", "QuoteLine") @capability("print.read")
  op getQuoteLine(@path id: int32): QuoteLine | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/quote-lines/all") @get @behavior("listPage", "QuoteLine") @capability("print.read")
  op listAllQuoteLines(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): QuoteLinePage | Invalid | Unauthorized | Forbidden;
  @route("/api/quote-lines") @get @behavior("queryPage", "QuoteLine") @queryOrder("id", "asc") @capability("print.read")
  op listQuoteLines(
    @query @queryFilter("quote", "eq") quote?: int32,
    @query @minValue(1) @maxValue(50) limit?: int32 = 50,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): QuoteLinePage | Invalid | Unauthorized | Forbidden;

  // Reprints: who asked for copies of a quote (the caller, never the
  // request), and the quote's running count of copies.
  @entity @accessVia("quote") @view("Reimpresiones")
  model Reprint {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Quote", "cascade", "write") quote: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) author: string;
    @minValue(1) @maxValue(50) copies: int32;
    reprintedAt?: utcDateTime | null;
  }
  model ReprintInput { quote: int32; @minValue(1) @maxValue(50) copies: int32; }
  model ReprintPage { items: Reprint[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/reprints") @post @behavior("create", "Reprint")
  @derive("reprintedAt", "now()")
  @derive("quote.reprints", "coalesce(quote.reprints, 0) + copies")
  @capability("print.write")
  op reprint(@body input: ReprintInput): { @statusCode _: 201; @body reprint: Reprint; } | Invalid | Unauthorized | Forbidden | Conflict | Unprocessable;
  @route("/api/reprints/{id}") @get @behavior("get", "Reprint") @capability("print.read")
  op getReprint(@path id: int32): Reprint | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/reprints") @get @behavior("listPage", "Reprint") @capability("print.read")
  op listReprints(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ReprintPage | Invalid | Unauthorized | Forbidden;

  // A desk's role changes as a record of its own that names the grant row:
  // who changed it, from what to what.
  @entity @accessVia("shop") @view("Cambios de puesto")
  model DeskChange {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Shop", "cascade", "admin") shop: int32;
    @reference("Desk", "cascade", "admin") desk: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) changedBy: string;
    previousRole?: Role | null;
    newRole: Role;
  }
  model DeskChangeInput { shop: int32; desk: int32; newRole: Role; }
  model DeskChangePage { items: DeskChange[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/desk-changes") @post @behavior("create", "DeskChange")
  @derive("previousRole", "desk.role")
  @derive("desk.role", "newRole")
  @require("desk.shop = shop", "The desk belongs to another shop")
  @capability("print.write")
  op changeDesk(@body input: DeskChangeInput): { @statusCode _: 201; @body change: DeskChange; } | Invalid | Unauthorized | Forbidden | Conflict | Unprocessable;
  @route("/api/desk-changes/{id}") @get @behavior("get", "DeskChange") @capability("print.read")
  op getDeskChange(@path id: int32): DeskChange | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/desk-changes") @get @behavior("listPage", "DeskChange") @capability("print.read")
  op listDeskChanges(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): DeskChangePage | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Shop") @capability("public") op health(): Health;
}

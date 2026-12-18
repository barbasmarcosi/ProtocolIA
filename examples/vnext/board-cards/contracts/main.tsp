import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F2 witness (a domain outside the known evaluation systems): naming a row
// needs the authority to write it. Members keep boards and post cards on
// them. Every member reads every board and card, but a card may be posted on,
// or moved to, only a board its writer may write: the board's keeper, or a
// moderator, who may write any board. Naming another member's board answers
// 403, a board that does not exist 400, and neither leaves any change; a board
// that holds cards cannot be removed.
@service(#{ title: "Board Cards" })
namespace BoardCards {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum MemberRole { member: "member", moderator: "moderator" }
  @entity @account("email", "members.self,boards.read,boards.write,cards.write,boards.moderate", "Bearer", "generated")
  @accountRoles("role", "member", "member=members.self,boards.read,boards.write,cards.write;moderator=members.self,boards.read,boards.write,cards.write,boards.moderate", "moderator")
  model Member {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: MemberRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: MemberRole; }
  @route("/api/members") @post @behavior("create", "Member") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/members/session") @post @behavior("login", "Member") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/members/me") @get @behavior("currentAccount", "Member") @capability("members.self")
  op me(): Me | Unauthorized;

  @entity
  @view("Tableros")
  model Board {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("boards.moderate") @minLength(1) @maxLength(128) keeper: string;
    @minLength(1) @maxLength(80) title: string;
  }
  model BoardInput { @minLength(1) @maxLength(80) title: string; }
  model BoardPage { items: Board[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/boards") @post @behavior("create", "Board") @capability("boards.write")
  op createBoard(@body input: BoardInput): { @statusCode _: 201; @body board: Board; } | Invalid | Unauthorized | Forbidden;
  @route("/api/boards/{id}") @get @behavior("get", "Board") @capability("boards.read")
  op getBoard(@path id: int32): Board | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/boards") @get @behavior("listPage", "Board") @capability("boards.read")
  op listBoards(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): BoardPage | Invalid | Unauthorized | Forbidden;
  @route("/api/boards/{id}") @put @behavior("patchFields", "Board") @editFields("title") @capability("boards.write")
  op renameBoard(@path id: int32, @body input: BoardInput): Board | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/boards/{id}") @delete @behavior("delete", "Board") @capability("boards.write")
  op removeBoard(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Conflict | Unauthorized | Forbidden;

  @entity
  @view("Tarjetas")
  model Card {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("boards.moderate") @minLength(1) @maxLength(128) author: string;
    @reference("Board", "restrict", "write") board: int32;
    @minLength(1) @maxLength(120) title: string;
  }
  model CardInput { board: int32; @minLength(1) @maxLength(120) title: string; }
  model CardChange { board?: int32; @minLength(1) @maxLength(120) title?: string; }
  model CardPage { items: Card[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/cards") @post @behavior("create", "Card") @capability("cards.write")
  op postCard(@body input: CardInput): { @statusCode _: 201; @body card: Card; } | Invalid | Unauthorized | Forbidden;
  @route("/api/cards/{id}") @get @behavior("get", "Card") @capability("boards.read")
  op getCard(@path id: int32): Card | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/cards") @get @behavior("listPage", "Card") @capability("boards.read")
  op listCards(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CardPage | Invalid | Unauthorized | Forbidden;
  @route("/api/cards/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Card") @editFields("board,title") @capability("cards.write")
  op changeCard(@path id: int32, @body input: CardChange): Card | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/cards/{id}") @delete @behavior("delete", "Card") @capability("cards.write")
  op removeCard(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Board") @capability("public") op health(): Health;
}

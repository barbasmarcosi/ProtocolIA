import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F4.C witness for S061 (a domain outside the known evaluation systems):
// anyone, signed in or not, reads every wall and every pin; a pin may be put
// up on, or moved to, only a wall its writer may write (the wall's keeper or
// a moderator). Naming another member's wall answers 403, a wall that does not
// exist 400, and neither leaves any change. Removing a wall takes its pins with
// it: only someone allowed to write the wall could have named it.
@service(#{ title: "Pin Wall" })
namespace PinWall {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum MemberRole { member: "member", moderator: "moderator" }
  @entity @account("email", "members.self,walls.write,pins.write,walls.moderate", "Bearer", "generated")
  @accountRoles("role", "member", "member=members.self,walls.write,pins.write;moderator=members.self,walls.write,pins.write,walls.moderate", "moderator")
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
  @view("Muros")
  model Wall {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("walls.moderate") @minLength(1) @maxLength(128) keeper: string;
    @minLength(1) @maxLength(80) title: string;
  }
  model WallInput { @minLength(1) @maxLength(80) title: string; }
  model WallPage { items: Wall[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/walls") @post @behavior("create", "Wall") @capability("walls.write")
  op createWall(@body input: WallInput): { @statusCode _: 201; @body wall: Wall; } | Invalid | Unauthorized | Forbidden;
  @route("/api/walls/{id}") @get @behavior("get", "Wall") @capability("public")
  op getWall(@path id: int32): Wall | Missing | Invalid;
  @route("/api/walls") @get @behavior("listPage", "Wall") @capability("public")
  op listWalls(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): WallPage | Invalid;
  @route("/api/walls/{id}") @put @behavior("patchFields", "Wall") @editFields("title") @capability("walls.write")
  op renameWall(@path id: int32, @body input: WallInput): Wall | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/walls/{id}") @delete @behavior("delete", "Wall") @capability("walls.write")
  op removeWall(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity
  @view("Pines")
  model Pin {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("walls.moderate") @minLength(1) @maxLength(128) author: string;
    @reference("Wall", "cascade", "write") wall: int32;
    @minLength(1) @maxLength(120) title: string;
  }
  model PinInput { wall: int32; @minLength(1) @maxLength(120) title: string; }
  model PinChange { wall?: int32; @minLength(1) @maxLength(120) title?: string; }
  model PinPage { items: Pin[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/pins") @post @behavior("create", "Pin") @capability("pins.write")
  op pinUp(@body input: PinInput): { @statusCode _: 201; @body pin: Pin; } | Invalid | Unauthorized | Forbidden;
  @route("/api/pins/{id}") @get @behavior("get", "Pin") @capability("public")
  op getPin(@path id: int32): Pin | Missing | Invalid;
  @route("/api/pins") @get @behavior("listPage", "Pin") @capability("public")
  op listPins(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): PinPage | Invalid;
  @route("/api/pins/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Pin") @editFields("wall,title") @capability("pins.write")
  op changePin(@path id: int32, @body input: PinChange): Pin | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/pins/{id}") @delete @behavior("delete", "Pin") @capability("pins.write")
  op removePin(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Wall") @capability("public") op health(): Health;
}

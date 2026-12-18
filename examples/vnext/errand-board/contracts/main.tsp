import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F2 witness of atomic batches (a neighborhood errand board, a domain outside
// the known evaluation systems). Every signed-in runner reads the board; an
// errand is changed, finished or removed by the runner who posted it, or by a
// coordinator. Titles are unique on the board. A runner may finish, change or
// remove several errands in one request: each errand is checked as the single
// request checks it, and the first errand that is refused or fails leaves
// every errand of the request as it was.
@service(#{ title: "Errand Board" })
namespace ErrandBoard {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum RunnerRole { runner: "runner", coordinator: "coordinator" }
  @entity @account("email", "runners.self,errands.read,errands.write,errands.coordinate", "Bearer", "generated")
  @accountRoles("role", "runner", "runner=runners.self,errands.read,errands.write;coordinator=runners.self,errands.read,errands.write,errands.coordinate", "coordinator")
  model Runner {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: RunnerRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: RunnerRole; }
  @route("/api/runners") @post @behavior("create", "Runner") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/runners/session") @post @behavior("login", "Runner") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/runners/me") @get @behavior("currentAccount", "Runner") @capability("runners.self")
  op me(): Me | Unauthorized;

  @entity @view("Mandados")
  model Errand {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("errands.coordinate") @minLength(1) @maxLength(128) poster: string;
    @unique @minLength(1) @maxLength(80) title: string;
    @minValue(1) @maxValue(3) priority: int32;
    done?: boolean = false;
    @stampedWhen("done") finishedAt?: utcDateTime | null;
  }
  model ErrandInput { @minLength(1) @maxLength(80) title: string; @minValue(1) @maxValue(3) priority: int32; }
  model ErrandChange { @minLength(1) @maxLength(80) title?: string; @minValue(1) @maxValue(3) priority?: int32; }
  model ErrandPage { items: Errand[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model ErrandIds { @minItems(1) @maxItems(20) ids: int32[]; }
  model ErrandBatchChange { @minItems(1) @maxItems(20) ids: int32[]; changes: ErrandChange; }
  model Errands { items: Errand[]; }
  @route("/api/errands") @post @behavior("create", "Errand") @capability("errands.write")
  op postErrand(@body input: ErrandInput): { @statusCode _: 201; @body errand: Errand; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/errands/{id}") @get @behavior("get", "Errand") @capability("errands.read")
  op getErrand(@path id: int32): Errand | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/errands") @get @behavior("listPage", "Errand") @capability("errands.read")
  op listErrands(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ErrandPage | Invalid | Unauthorized | Forbidden;
  @route("/api/errands/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Errand") @editFields("title,priority") @capability("errands.write")
  op changeErrand(@path id: int32, @body input: ErrandChange): Errand | Missing | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/errands/{id}/done") @put @behavior("transition", "Errand", "done") @transition("false", "true") @capability("errands.write")
  op finishErrand(@path id: int32): Errand | Missing | Conflict | Invalid | Unauthorized | Forbidden;
  @route("/api/errands/{id}") @delete @behavior("delete", "Errand") @capability("errands.write")
  op dropErrand(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/errands/batch/change") @post @behavior("batch", "Errand") @batchOf("changeErrand") @capability("errands.write")
  op changeErrands(@body input: ErrandBatchChange): Errands | Missing | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/errands/batch/done") @post @behavior("batch", "Errand") @batchOf("finishErrand") @capability("errands.write")
  op finishErrands(@body input: ErrandIds): Errands | Missing | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/errands/batch/drop") @post @behavior("batch", "Errand") @batchOf("dropErrand") @capability("errands.write")
  op dropErrands(@body input: ErrandIds): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden | Conflict;

  @route("/health") @get @behavior("health", "Errand") @capability("public")
  op health(): Health;
}

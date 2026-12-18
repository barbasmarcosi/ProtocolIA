import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F2 witness of composable queries (a help desk, a domain outside the known
// evaluation systems). Agents keep desks and share them with other agents at
// read, write or admin level; tickets belong to a desk and are reached
// through it. The ticket search pages only tickets of desks the caller may
// read, and its total counts only those. It combines a text search over the
// title or the notes (either may match), one or more statuses, urgency, a
// lowest priority, and a due date that is either before a moment or unset;
// all other criteria must hold together. The caller may choose the order
// among title, priority, due date and status; ties fall back to the ticket
// number. A supervisor holds admin on every desk. Several tickets may be
// changed or removed in one request, all or none. A desk may be paused: its
// tickets then stay as they are and it takes no new share until a writer
// resumes it; shares may still be dropped. Each desk answers the caller's own level on it. An agent
// may drop a share given to them. Tickets name the agents who watch them;
// each watcher must be able to write on the desk when named, and the search
// finds the tickets a given agent watches.
@service(#{ title: "Shared Tickets" })
namespace SharedTickets {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum AgentRole { agent: "agent", supervisor: "supervisor" }
  @entity @account("email", "agents.self,desks.read,desks.write,desks.supervise", "Bearer", "generated")
  @accountRoles("role", "agent", "agent=agents.self,desks.read,desks.write;supervisor=agents.self,desks.read,desks.write,desks.supervise", "supervisor")
  model Agent {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: AgentRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: AgentRole; }
  @route("/api/agents") @post @behavior("create", "Agent") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/agents/session") @post @behavior("login", "Agent") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/agents/me") @get @behavior("currentAccount", "Agent") @capability("agents.self")
  op me(): Me | Unauthorized;

  enum DeskLevel { read: "read", write: "write", admin: "admin" }

  @entity @view("Mesas")
  model Desk {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("desks.supervise") @minLength(1) @maxLength(128) keeper: string;
    @minLength(1) @maxLength(80) name: string;
    @writeLock paused?: boolean = false;
    @callerLevel level: DeskLevel;
  }
  model DeskPause { paused: boolean; }
  model DeskInput { @minLength(1) @maxLength(80) name: string; }
  model DeskPage { items: Desk[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/desks") @post @behavior("create", "Desk") @capability("desks.write")
  op openDesk(@body input: DeskInput): { @statusCode _: 201; @body desk: Desk; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/desks/{id}") @get @behavior("get", "Desk") @capability("desks.read")
  op getDesk(@path id: int32): Desk | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/desks") @get @behavior("listPage", "Desk") @capability("desks.read")
  op listDesks(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): DeskPage | Invalid | Unauthorized | Forbidden;
  @route("/api/desks/{id}/paused") @put @behavior("patchFields", "Desk") @editFields("paused") @capability("desks.write")
  op pauseDesk(@path id: int32, @body input: DeskPause): Desk | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/desks/{id}") @delete @behavior("delete", "Desk") @capability("desks.write")
  op closeDesk(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("desk", "agent", "level", "leave") @uniqueTogether("desk,agent")
  model DeskShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Desk", "cascade") desk: int32;
    @reference("Agent", "cascade") @minLength(36) @maxLength(36) agent: string;
    level: DeskLevel;
  }
  model DeskShareInput { desk: int32; @minLength(36) @maxLength(36) agent: string; level: DeskLevel; }
  model DeskSharePage { items: DeskShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/desk-shares") @post @behavior("create", "DeskShare") @capability("desks.write")
  op shareDesk(@body input: DeskShareInput): { @statusCode _: 201; @body share: DeskShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/desk-shares/{id}") @get @behavior("get", "DeskShare") @capability("desks.read")
  op getDeskShare(@path id: int32): DeskShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/desk-shares") @get @behavior("listPage", "DeskShare") @capability("desks.read")
  op listDeskShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): DeskSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/desk-shares/{id}") @delete @behavior("delete", "DeskShare") @capability("desks.write")
  op revokeDeskShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @minLength(36) @maxLength(36) scalar AgentId extends string;
  enum TicketStatus { open: "open", waiting: "waiting", closed: "closed" }
  @entity @accessVia("desk") @view("Tickets")
  model Ticket {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Desk", "cascade", "write") desk: int32;
    @minLength(1) @maxLength(120) title: string;
    @maxLength(500) notes?: string | null;
    status: TicketStatus;
    urgent: boolean;
    @minValue(1) @maxValue(5) priority: int32;
    dueAt?: utcDateTime | null;
    @maxItems(10) @distinctItems @referenceList("Agent", "id", "existing") @principalAccess("write") watchers?: AgentId[];
  }
  model TicketWatchers { @maxItems(10) watchers: AgentId[]; }
  model TicketInput {
    desk: int32;
    @minLength(1) @maxLength(120) title: string;
    @maxLength(500) notes?: string | null;
    status: TicketStatus;
    urgent: boolean;
    @minValue(1) @maxValue(5) priority: int32;
    dueAt?: utcDateTime | null;
  }
  model TicketChange {
    @minLength(1) @maxLength(120) title?: string;
    status?: TicketStatus;
    urgent?: boolean;
    @minValue(1) @maxValue(5) priority?: int32;
  }
  model TicketPage { items: Ticket[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/tickets") @post @behavior("create", "Ticket") @capability("desks.write")
  op raiseTicket(@body input: TicketInput): { @statusCode _: 201; @body ticket: Ticket; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/tickets/{id}") @get @behavior("get", "Ticket") @capability("desks.read")
  op getTicket(@path id: int32): Ticket | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/tickets/all") @get @behavior("listPage", "Ticket") @capability("desks.read")
  op listTickets(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TicketPage | Invalid | Unauthorized | Forbidden;
  @route("/api/tickets/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Ticket") @editFields("title,status,urgent,priority") @capability("desks.write")
  op changeTicket(@path id: int32, @body input: TicketChange): Ticket | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/tickets/{id}/watchers") @put @behavior("patchFields", "Ticket") @editFields("watchers") @capability("desks.write")
  op watchTicket(@path id: int32, @body input: TicketWatchers): Ticket | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/tickets/{id}") @delete @behavior("delete", "Ticket") @capability("desks.write")
  op dropTicket(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;
  // F2: several tickets changed or removed in one request; each ticket needs
  // the level the single request needs, and one refusal leaves all unchanged.
  model TicketIds { @minItems(1) @maxItems(25) ids: int32[]; }
  model TicketBatchChange { @minItems(1) @maxItems(25) ids: int32[]; changes: TicketChange; }
  model Tickets { items: Ticket[]; }
  @route("/api/tickets/batch/change") @post @behavior("batch", "Ticket") @batchOf("changeTicket") @capability("desks.write")
  op changeTickets(@body input: TicketBatchChange): Tickets | Missing | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/tickets/batch/drop") @post @behavior("batch", "Ticket") @batchOf("dropTicket") @capability("desks.write")
  op dropTickets(@body input: TicketIds): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/tickets") @get @behavior("queryPage", "Ticket") @queryOrder("priority", "desc") @capability("desks.read")
  op searchTickets(
    @query @queryFilter("title", "contains", "text") @minLength(1) @maxLength(60) q?: string,
    @query @queryFilter("notes", "contains", "text") @minLength(1) @maxLength(60) inNotes?: string,
    @query @queryFilter("desk", "eq") desk?: int32,
    @query @queryFilter("status", "in") status?: TicketStatus[],
    @query @queryFilter("urgent", "eq") urgent?: boolean,
    @query @queryFilter("priority", "gte") @minValue(1) @maxValue(5) priorityFrom?: int32,
    @query @queryFilter("dueAt", "lte", "due") dueBefore?: utcDateTime,
    @query @queryFilter("dueAt", "isNull", "due") dueUnset?: boolean,
    @query @queryFilter("watchers", "has") @minLength(36) @maxLength(36) watcher?: string,
    @query @querySort("title,priority,dueAt,status") sort?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): TicketPage | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Desk") @capability("public")
  op health(): Health;
}

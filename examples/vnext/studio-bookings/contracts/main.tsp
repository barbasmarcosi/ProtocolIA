import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F4 witness of levels per operation and per property on shared records, in a
// domain of its own. A studio's founder manages it and names its staff as
// instructors or managers (roles of the domain, each giving one level).
// Instructors book rooms and read them, but the room's cost is answered to
// managers only; only a manager cancels a booking, changes a room's exact
// rate or sees the studio's payouts, which an instructor does not even find.
@service(#{ title: "Studio Bookings" })
namespace StudioBookings {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  @entity @account("username", "studio.read,studio.write", "Bearer")
  model Member {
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
  @route("/api/members") @post @behavior("create", "Member") @issueToken("token") @capability("public")
  op signUp(@body input: SignUp): { @statusCode _: 201; @body member: SignedUp; } | Invalid | Conflict;
  @route("/api/session") @post @behavior("login", "Member") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Me | Invalid | Unauthorized;

  enum Level { read: "read", write: "write", admin: "admin" }
  @entity @view("Estudios")
  model Studio {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) founder: string;
    @minLength(1) @maxLength(80) name: string;
    @callerLevel level: Level;
  }
  model StudioInput { @minLength(1) @maxLength(80) name: string; }
  model StudioPage { items: Studio[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/studios") @post @behavior("create", "Studio") @capability("studio.write")
  op createStudio(@body input: StudioInput): { @statusCode _: 201; @body studio: Studio; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/studios/{id}") @get @behavior("get", "Studio") @capability("studio.read")
  op getStudio(@path id: int32): Studio | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/studios") @get @behavior("listPage", "Studio") @capability("studio.read")
  op listStudios(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): StudioPage | Invalid | Unauthorized | Forbidden;
  // Renaming the studio is a manager's.
  @route("/api/studios/{id}") @put @behavior("patchFields", "Studio") @editFields("name") @accessLevel("admin") @capability("studio.write")
  op renameStudio(@path id: int32, @body input: StudioInput): Studio | Missing | Invalid | Unauthorized | Forbidden;

  enum Role { instructor: "instructor", manager: "manager" }
  @entity @accessGrant("studio", "member", "role", "instructor=write,manager=admin") @uniqueTogether("studio,member") @view("Equipo")
  model Staff {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Studio", "cascade") studio: int32;
    @reference("Member", "cascade") @minLength(3) @maxLength(30) member: string;
    role: Role;
  }
  model StaffInput { studio: int32; @minLength(3) @maxLength(30) member: string; role: Role; }
  model StaffChange { role: Role; }
  model StaffPage { items: Staff[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/staff") @post @behavior("create", "Staff") @capability("studio.write")
  op addStaff(@body input: StaffInput): { @statusCode _: 201; @body staff: Staff; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/staff/{id}") @get @behavior("get", "Staff") @capability("studio.read")
  op getStaff(@path id: int32): Staff | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/staff") @get @behavior("listPage", "Staff") @capability("studio.read")
  op listStaff(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): StaffPage | Invalid | Unauthorized | Forbidden;
  @route("/api/staff/{id}") @put @behavior("patchFields", "Staff") @editFields("role") @capability("studio.write")
  op changeStaff(@path id: int32, @body input: StaffChange): Staff | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/staff/{id}") @delete @behavior("delete", "Staff") @capability("studio.write")
  op removeStaff(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // Rooms: read by the staff; the cost only by managers.
  @entity @accessVia("studio") @view("Salas")
  model Room {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Studio", "cascade", "admin") studio: int32;
    @minLength(1) @maxLength(80) name: string;
    @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyRate: decimal;
    @readLevel("admin") @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyCost?: decimal | null;
  }
  model RoomInput {
    studio: int32;
    @minLength(1) @maxLength(80) name: string;
    @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyRate: decimal;
    @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyCost?: decimal | null;
  }
  model RateChange { @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyRate: decimal; }
  model CostChange { @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyCost: decimal | null; }
  model RoomPage { items: Room[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/rooms") @post @behavior("create", "Room") @capability("studio.write")
  op createRoom(@body input: RoomInput): { @statusCode _: 201; @body room: Room; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/rooms/{id}") @get @behavior("get", "Room") @capability("studio.read")
  op getRoom(@path id: int32): Room | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/rooms/all") @get @behavior("listPage", "Room") @capability("studio.read")
  op listAllRooms(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): RoomPage | Invalid | Unauthorized | Forbidden;
  @route("/api/rooms") @get @behavior("queryPage", "Room") @queryOrder("name", "asc") @capability("studio.read")
  op listRooms(
    @query @queryFilter("studio", "eq") studio?: int32,
    @query @queryFilter("name", "contains") @minLength(1) @maxLength(40) q?: string,
    @query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): RoomPage | Invalid | Unauthorized | Forbidden;
  @route("/api/rooms/{id}/rate") @put @behavior("patchFields", "Room") @editFields("hourlyRate") @capability("studio.write")
  op changeRate(@path id: int32, @body input: RateChange): Room | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/rooms/{id}/cost") @put @behavior("patchFields", "Room") @editFields("hourlyCost") @capability("studio.write")
  op changeCost(@path id: int32, @body input: CostChange): Room | Missing | Invalid | Unauthorized | Forbidden;

  // Bookings: added by the staff; cancelled by a manager.
  @entity @accessVia("studio") @view("Reservas")
  model Booking {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Studio", "cascade", "write") studio: int32;
    @minLength(1) @maxLength(80) room: string;
    @minLength(1) @maxLength(120) title: string;
    @minValue(1) @maxValue(12) hours: int32;
  }
  model BookingInput { studio: int32; @minLength(1) @maxLength(80) room: string; @minLength(1) @maxLength(120) title: string; @minValue(1) @maxValue(12) hours: int32; }
  model BookingChange { @minLength(1) @maxLength(120) title?: string; @minValue(1) @maxValue(12) hours?: int32; }
  model BookingPage { items: Booking[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/bookings") @post @behavior("create", "Booking") @capability("studio.write")
  op book(@body input: BookingInput): { @statusCode _: 201; @body booking: Booking; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/bookings/{id}") @get @behavior("get", "Booking") @capability("studio.read")
  op getBooking(@path id: int32): Booking | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/bookings") @get @behavior("listPage", "Booking") @capability("studio.read")
  op listBookings(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): BookingPage | Invalid | Unauthorized | Forbidden;
  @route("/api/bookings/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Booking") @editFields("title,hours") @capability("studio.write")
  op changeBooking(@path id: int32, @body input: BookingChange): Booking | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/bookings/{id}") @delete @behavior("delete", "Booking") @accessLevel("admin") @capability("studio.write")
  op cancelBooking(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // Payouts: managers only, reads included; an instructor does not find one.
  @entity @accessVia("studio") @view("Pagos")
  model Payout {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Studio", "cascade", "write") studio: int32;
    @minLength(3) @maxLength(30) payee: string;
    @encode(string) @exactDecimal(12, 2, "0", "9999999999.99") amount: decimal;
  }
  model PayoutInput { studio: int32; @minLength(3) @maxLength(30) payee: string; @encode(string) @exactDecimal(12, 2, "0", "9999999999.99") amount: decimal; }
  model AmountChange { @encode(string) @exactDecimal(12, 2, "0", "9999999999.99") amount: decimal; }
  model PayoutPage { items: Payout[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/payouts") @post @behavior("create", "Payout") @accessLevel("admin") @capability("studio.write")
  op createPayout(@body input: PayoutInput): { @statusCode _: 201; @body payout: Payout; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/payouts/{id}") @get @behavior("get", "Payout") @accessLevel("admin") @capability("studio.read")
  op getPayout(@path id: int32): Payout | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/payouts") @get @behavior("listPage", "Payout") @accessLevel("admin") @capability("studio.read")
  op listPayouts(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): PayoutPage | Invalid | Unauthorized | Forbidden;
  @route("/api/payouts/{id}") @put @behavior("patchFields", "Payout") @editFields("amount") @accessLevel("admin") @capability("studio.write")
  op changePayout(@path id: int32, @body input: AmountChange): Payout | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Studio") @capability("public") op health(): Health;
}

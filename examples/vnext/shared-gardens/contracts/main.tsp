import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// F2 witness (a domain outside the known evaluation systems): access granted
// per record, to people and to groups, and reached through relations.
// Gardeners keep gardens and found crews. A garden's keeper shares it with a
// gardener or with a whole crew at read, write or admin level; a crew's
// founder adds members as plain members (read) or crew admins. Beds belong to
// a garden and are reached through it; notes are written on a bed by anyone
// who may read it, and only their author changes them. Nobody sees, counts or
// names a garden, bed or note they were not given, a revoked grant stops
// working on the next request, and removing a garden removes its beds, notes
// and grants with it. A steward holds admin on every garden.
@service(#{ title: "Shared Gardens" })
namespace SharedGardens {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum GardenerRole { gardener: "gardener", steward: "steward" }
  @entity @account("email", "gardeners.self,gardens.read,gardens.write,gardens.moderate", "Bearer", "generated")
  @accountRoles("role", "gardener", "gardener=gardeners.self,gardens.read,gardens.write;steward=gardeners.self,gardens.read,gardens.write,gardens.moderate", "steward")
  model Gardener {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: GardenerRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: GardenerRole; }
  @route("/api/gardeners") @post @behavior("create", "Gardener") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/gardeners/session") @post @behavior("login", "Gardener") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/gardeners/me") @get @behavior("currentAccount", "Gardener") @capability("gardeners.self")
  op me(): Me | Unauthorized;

  enum GardenLevel { read: "read", write: "write", admin: "admin" }
  enum CrewLevel { read: "read", admin: "admin" }

  @entity @view("Huertas")
  model Garden {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("gardens.moderate") @minLength(1) @maxLength(128) keeper: string;
    @minLength(1) @maxLength(80) name: string;
  }
  model GardenInput { @minLength(1) @maxLength(80) name: string; }
  model GardenPage { items: Garden[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/gardens") @post @behavior("create", "Garden") @capability("gardens.write")
  op createGarden(@body input: GardenInput): { @statusCode _: 201; @body garden: Garden; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/gardens/{id}") @get @behavior("get", "Garden") @capability("gardens.read")
  op getGarden(@path id: int32): Garden | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/gardens") @get @behavior("listPage", "Garden") @capability("gardens.read")
  op listGardens(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): GardenPage | Invalid | Unauthorized | Forbidden;
  @route("/api/gardens/{id}") @put @behavior("patchFields", "Garden") @editFields("name") @capability("gardens.write")
  op renameGarden(@path id: int32, @body input: GardenInput): Garden | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/gardens/{id}") @delete @behavior("delete", "Garden") @capability("gardens.write")
  op removeGarden(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @view("Cuadrillas")
  model Crew {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) founder: string;
    @minLength(1) @maxLength(80) name: string;
  }
  model CrewInput { @minLength(1) @maxLength(80) name: string; }
  model CrewPage { items: Crew[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/crews") @post @behavior("create", "Crew") @capability("gardens.write")
  op foundCrew(@body input: CrewInput): { @statusCode _: 201; @body crew: Crew; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/crews/{id}") @get @behavior("get", "Crew") @capability("gardens.read")
  op getCrew(@path id: int32): Crew | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/crews") @get @behavior("listPage", "Crew") @capability("gardens.read")
  op listCrews(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CrewPage | Invalid | Unauthorized | Forbidden;
  @route("/api/crews/{id}") @delete @behavior("delete", "Crew") @capability("gardens.write")
  op disbandCrew(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("crew", "gardener", "level") @uniqueTogether("crew,gardener")
  model CrewMember {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Crew", "cascade") crew: int32;
    @reference("Gardener", "cascade") @minLength(36) @maxLength(36) gardener: string;
    level: CrewLevel;
  }
  model CrewMemberInput { crew: int32; @minLength(36) @maxLength(36) gardener: string; level: CrewLevel; }
  model CrewMemberChange { level: CrewLevel; }
  model CrewMemberPage { items: CrewMember[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/crew-members") @post @behavior("create", "CrewMember") @capability("gardens.write")
  op addCrewMember(@body input: CrewMemberInput): { @statusCode _: 201; @body member: CrewMember; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/crew-members/{id}") @get @behavior("get", "CrewMember") @capability("gardens.read")
  op getCrewMember(@path id: int32): CrewMember | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/crew-members") @get @behavior("listPage", "CrewMember") @capability("gardens.read")
  op listCrewMembers(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CrewMemberPage | Invalid | Unauthorized | Forbidden;
  @route("/api/crew-members/{id}") @put @behavior("patchFields", "CrewMember") @editFields("level") @capability("gardens.write")
  op changeCrewMember(@path id: int32, @body input: CrewMemberChange): CrewMember | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/crew-members/{id}") @delete @behavior("delete", "CrewMember") @capability("gardens.write")
  op removeCrewMember(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("garden", "gardener", "level") @uniqueTogether("garden,gardener")
  model GardenShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Garden", "cascade") garden: int32;
    @reference("Gardener", "cascade") @minLength(36) @maxLength(36) gardener: string;
    level: GardenLevel;
  }
  model GardenShareInput { garden: int32; @minLength(36) @maxLength(36) gardener: string; level: GardenLevel; }
  model ShareChange { level: GardenLevel; }
  model GardenSharePage { items: GardenShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/garden-shares") @post @behavior("create", "GardenShare") @capability("gardens.write")
  op shareGarden(@body input: GardenShareInput): { @statusCode _: 201; @body share: GardenShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/garden-shares/{id}") @get @behavior("get", "GardenShare") @capability("gardens.read")
  op getGardenShare(@path id: int32): GardenShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/garden-shares") @get @behavior("listPage", "GardenShare") @capability("gardens.read")
  op listGardenShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): GardenSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/garden-shares/{id}") @put @behavior("patchFields", "GardenShare") @editFields("level") @capability("gardens.write")
  op changeGardenShare(@path id: int32, @body input: ShareChange): GardenShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/garden-shares/{id}") @delete @behavior("delete", "GardenShare") @capability("gardens.write")
  op revokeGardenShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessGrant("garden", "crew", "level") @uniqueTogether("garden,crew")
  model GardenCrewShare {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Garden", "cascade") garden: int32;
    @reference("Crew", "cascade", "read") crew: int32;
    level: GardenLevel;
  }
  model GardenCrewShareInput { garden: int32; crew: int32; level: GardenLevel; }
  model GardenCrewSharePage { items: GardenCrewShare[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/garden-crew-shares") @post @behavior("create", "GardenCrewShare") @capability("gardens.write")
  op shareGardenWithCrew(@body input: GardenCrewShareInput): { @statusCode _: 201; @body share: GardenCrewShare; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/garden-crew-shares/{id}") @get @behavior("get", "GardenCrewShare") @capability("gardens.read")
  op getGardenCrewShare(@path id: int32): GardenCrewShare | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/garden-crew-shares") @get @behavior("listPage", "GardenCrewShare") @capability("gardens.read")
  op listGardenCrewShares(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): GardenCrewSharePage | Invalid | Unauthorized | Forbidden;
  @route("/api/garden-crew-shares/{id}") @delete @behavior("delete", "GardenCrewShare") @capability("gardens.write")
  op revokeGardenCrewShare(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessVia("garden") @view("Canteros")
  model Bed {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Garden", "cascade", "write") garden: int32;
    @minLength(1) @maxLength(80) name: string;
  }
  model BedInput { garden: int32; @minLength(1) @maxLength(80) name: string; }
  model BedChange { garden?: int32; @minLength(1) @maxLength(80) name?: string; }
  model BedPage { items: Bed[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/beds") @post @behavior("create", "Bed") @capability("gardens.write")
  op addBed(@body input: BedInput): { @statusCode _: 201; @body bed: Bed; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/beds/{id}") @get @behavior("get", "Bed") @capability("gardens.read")
  op getBed(@path id: int32): Bed | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/beds") @get @behavior("listPage", "Bed") @capability("gardens.read")
  op listBeds(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): BedPage | Invalid | Unauthorized | Forbidden;
  @route("/api/beds/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Bed") @editFields("garden,name") @capability("gardens.write")
  op changeBed(@path id: int32, @body input: BedChange): Bed | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/beds/{id}") @delete @behavior("delete", "Bed") @capability("gardens.write")
  op removeBed(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @entity @accessVia("bed") @view("Notas")
  model Note {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) author: string;
    @reference("Bed", "cascade", "read") bed: int32;
    @minLength(1) @maxLength(400) text: string;
  }
  model NoteInput { bed: int32; @minLength(1) @maxLength(400) text: string; }
  model NoteChange { @minLength(1) @maxLength(400) text: string; }
  model NotePage { items: Note[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/notes") @post @behavior("create", "Note") @capability("gardens.write")
  op addNote(@body input: NoteInput): { @statusCode _: 201; @body note: Note; } | Invalid | Unauthorized | Forbidden | Conflict;
  @route("/api/notes/{id}") @get @behavior("get", "Note") @capability("gardens.read")
  op getNote(@path id: int32): Note | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/notes") @get @behavior("listPage", "Note") @capability("gardens.read")
  op listNotes(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): NotePage | Invalid | Unauthorized | Forbidden;
  @route("/api/notes/{id}") @put @behavior("patchFields", "Note") @editFields("text") @capability("gardens.write")
  op editNote(@path id: int32, @body input: NoteChange): Note | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/notes/{id}") @delete @behavior("delete", "Note") @capability("gardens.write")
  op removeNote(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Garden") @capability("public")
  op health(): Health;
}

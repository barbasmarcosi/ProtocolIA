import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// GEN-6 witness (a domain outside the known evaluation systems): structured
// values. Hosts list event venues. A venue carries an embedded contact (with a
// nested address and an optional map position, three levels deep), an ordered
// set of amenities, an ordered list of room capacities, an ordered set of
// features named by code (created on first use) and an ordered set of
// organizers that must already exist. Only the venue's host edits or removes
// it, and a curator may do the same to any venue; naming organizers needs
// their read grant, a venue write creates a missing feature only for a writer
// that holds the feature write grant (otherwise it is refused), and
// a feature or organizer in use by a venue cannot be removed. Every refusal
// leaves the rows and their links as they were.
@service(#{ title: "Venue Directory" })
namespace VenueDirectory {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum HostRole { host: "host", curator: "curator", scout: "scout" }
  @entity @account("email", "hosts.self,directory.read,venues.write,organizers.read,features.write,venues.curate,organizers.write", "Bearer", "generated")
  @accountRoles("role", "host", "host=hosts.self,directory.read,venues.write,organizers.read;curator=hosts.self,directory.read,venues.write,organizers.read,features.write,venues.curate,organizers.write;scout=hosts.self,directory.read,venues.write", "curator")
  model Host {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: HostRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: HostRole; }
  @route("/api/hosts") @post @behavior("create", "Host") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/hosts/session") @post @behavior("login", "Host") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/hosts/me") @get @behavior("currentAccount", "Host") @capability("hosts.self")
  op me(): Me | Unauthorized;

  // Features are named by code; a venue write may create the missing ones.
  @minLength(2) @maxLength(30) @pattern("^[a-z][a-z0-9-]{1,29}$") scalar FeatureCode extends string;
  @entity
  @view("Características")
  model Feature {
    @publicIdentity @unique @minLength(2) @maxLength(30) @pattern("^[a-z][a-z0-9-]{1,29}$") code: string;
  }
  model FeaturePage { items: Feature[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/features") @post @behavior("create", "Feature") @capability("features.write")
  op addFeature(@body input: Feature): { @statusCode _: 201; @body feature: Feature; } | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/features/{code}") @get @behavior("get", "Feature") @capability("directory.read")
  op getFeature(@path code: string): Feature | Missing | Unauthorized | Forbidden;
  @route("/api/features") @get @behavior("listPage", "Feature") @capability("directory.read")
  op listFeatures(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): FeaturePage | Invalid | Unauthorized | Forbidden;
  @route("/api/features/{code}") @delete @behavior("delete", "Feature") @capability("features.write")
  op removeFeature(@path code: string): { @statusCode _: 204; } | Missing | Conflict | Unauthorized | Forbidden;

  // Organizers exist before a venue names them.
  @minLength(3) @maxLength(24) @pattern("^[a-z][a-z0-9_]{2,23}$") scalar Handle extends string;
  @entity
  @view("Organizadores")
  model Organizer {
    @publicIdentity @unique @minLength(3) @maxLength(24) @pattern("^[a-z][a-z0-9_]{2,23}$") handle: string;
    @minLength(1) @maxLength(80) name: string;
  }
  model OrganizerPage { items: Organizer[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/organizers") @post @behavior("create", "Organizer") @capability("organizers.write")
  op addOrganizer(@body input: Organizer): { @statusCode _: 201; @body organizer: Organizer; } | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/organizers/{handle}") @get @behavior("get", "Organizer") @capability("organizers.read")
  op getOrganizer(@path handle: string): Organizer | Missing | Unauthorized | Forbidden;
  @route("/api/organizers") @get @behavior("listPage", "Organizer") @capability("organizers.read")
  op listOrganizers(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): OrganizerPage | Invalid | Unauthorized | Forbidden;
  @route("/api/organizers/{handle}") @delete @behavior("delete", "Organizer") @capability("organizers.write")
  op removeOrganizer(@path handle: string): { @statusCode _: 204; } | Missing | Conflict | Unauthorized | Forbidden;

  enum Amenity { parking: "parking", stage: "stage", kitchen: "kitchen", accessible: "accessible", wifi: "wifi", garden: "garden" }
  enum Country { ar: "ar", uy: "uy", cl: "cl", br: "br" }
  @minValue(1) @maxValue(5000) scalar Seats extends int32;
  model Position {
    @minValue(-90000000) @maxValue(90000000) latitudeE6: int32;
    @minValue(-180000000) @maxValue(180000000) longitudeE6: int32;
  }
  model Address {
    @minLength(1) @maxLength(120) street: string;
    @minLength(1) @maxLength(60) city: string;
    country: Country;
    position?: Position | null;
  }
  model Contact {
    @minLength(5) @maxLength(120) @pattern("^[^@ ]+@[^@ ]+$") email: string;
    @minLength(6) @maxLength(20) @pattern("^[+0-9 -]+$") phone?: string;
    address: Address;
    listed: boolean;
  }

  @entity
  @view("Salones")
  model Venue {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("venues.curate") @minLength(1) @maxLength(128) host: string;
    @minLength(1) @maxLength(80) name: string;
    contact?: Contact | null;
    @maxItems(6) @distinctItems amenities: Amenity[];
    @minItems(1) @maxItems(12) capacities: Seats[];
    @maxItems(10) @distinctItems @referenceList("Feature", "code", "create") features: FeatureCode[];
    @maxItems(5) @distinctItems @referenceList("Organizer", "handle", "existing") organizers?: Handle[];
  }
  model VenueInput {
    @minLength(1) @maxLength(80) name: string;
    contact?: Contact | null;
    @maxItems(6) amenities: Amenity[];
    @minItems(1) @maxItems(12) capacities: Seats[];
    @maxItems(10) features: FeatureCode[];
    @maxItems(5) organizers?: Handle[];
  }
  model VenueReplacement {
    @minLength(1) @maxLength(80) name: string;
    contact: Contact | null;
    @maxItems(6) amenities: Amenity[];
    @minItems(1) @maxItems(12) capacities: Seats[];
    @maxItems(10) features: FeatureCode[];
    @maxItems(5) organizers: Handle[];
  }
  model VenueChange {
    contact?: Contact | null;
    @maxItems(10) features?: FeatureCode[];
  }
  model VenuePage { items: Venue[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/venues") @post @behavior("create", "Venue") @capability("venues.write")
  op createVenue(@body input: VenueInput): { @statusCode _: 201; @body venue: Venue; } | Invalid | Unauthorized | Forbidden;
  @route("/api/venues/{id}") @get @behavior("get", "Venue") @capability("directory.read")
  op getVenue(@path id: int32): Venue | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/venues") @get @behavior("listPage", "Venue") @capability("directory.read")
  op listVenues(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): VenuePage | Invalid | Unauthorized | Forbidden;
  @route("/api/venues/{id}") @put @behavior("patchFields", "Venue") @editFields("name,contact,amenities,capacities,features,organizers") @capability("venues.write")
  op replaceVenue(@path id: int32, @body input: VenueReplacement): Venue | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/venues/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Venue") @editFields("contact,features") @capability("venues.write")
  op changeVenue(@path id: int32, @body input: VenueChange): Venue | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/venues/{id}") @delete @behavior("delete", "Venue") @capability("venues.write")
  op removeVenue(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Feature") @capability("public") op health(): Health;
}

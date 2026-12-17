import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// GEN-2 witness: server-generated integer identities, persisted booleans with
// declared defaults, explicit null versus absence, and a typed integer reference.
@service(#{ title: "Inspection Log" })
namespace InspectionLog {
  @entity
  @view("Sitios")
  model Site {
    @publicIdentity
    @serverIdentity
    @unique
    id: int32;

    @minLength(1)
    @maxLength(80)
    name: string;

    // Absent at creation: stored as declared. Explicit null is refused (not nullable).
    @uiLabel("Activo")
    active?: boolean = true;

    @uiLabel("Material peligroso")
    hazardous: boolean;
  }

  @entity
  @view("Inspecciones")
  model Inspection {
    @publicIdentity
    @serverIdentity
    @unique
    id: int32;

    @reference("Site", "restrict")
    site: int32;

    @uiLabel("Aprobada")
    passed: boolean;

    // Nullable without a default: absent and null both store null.
    @uiLabel("Requiere seguimiento")
    followUp?: boolean | null;

    @minLength(1)
    @maxLength(200)
    notes: string;
  }

  model SiteRequest {
    @minLength(1)
    @maxLength(80)
    name: string;
    active?: boolean = true;
    hazardous: boolean;
  }
  model SiteActivity {
    active: boolean;
  }
  model InspectionRequest {
    site: int32;
    passed: boolean;
    followUp?: boolean | null;
    @minLength(1)
    @maxLength(200)
    notes: string;
  }
  model SitePage {
    items: Site[];
    @minValue(1) @maxValue(50) limit: int32;
    @minValue(0) offset: int32;
    @minValue(0) total: int32;
  }
  model InspectionPage {
    items: Inspection[];
    @minValue(1) @maxValue(50) limit: int32;
    @minValue(0) offset: int32;
    @minValue(0) total: int32;
  }
  model Health { status: string; }

  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  @route("/api/sites")
  @post
  @behavior("create", "Site")
  @capability("sites.write")
  op createSite(@body input: SiteRequest):
      { @statusCode _: 201; @body site: Site; }
    | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/sites/{id}")
  @get
  @behavior("get", "Site")
  @capability("sites.read")
  op getSite(@path id: int32): Site | NotFound | Unauthorized | Forbidden;

  @route("/api/sites")
  @get
  @behavior("listPage", "Site")
  @capability("sites.read")
  op listSites(
    @query @minValue(1) @maxValue(50) limit?: int32 = 25,
    @query @minValue(0) @maxValue(1000000) offset?: int32 = 0
  ): SitePage | BadRequest | Unauthorized | Forbidden;

  @route("/api/sites/{id}/active")
  @patch
  @behavior("patchFields", "Site", "active", "active")
  @capability("sites.write")
  op setSiteActivity(@path id: int32, @body input: SiteActivity):
      Site | NotFound | BadRequest | Unauthorized | Forbidden;

  @route("/api/sites/{id}")
  @delete
  @behavior("delete", "Site")
  @capability("sites.write")
  op deleteSite(@path id: int32): { @statusCode _: 204; }
      | NotFound | Conflict | Unauthorized | Forbidden;

  @route("/api/inspections")
  @post
  @behavior("create", "Inspection")
  @capability("sites.write")
  op createInspection(@body input: InspectionRequest):
      { @statusCode _: 201; @body inspection: Inspection; }
    | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/inspections/{id}")
  @get
  @behavior("get", "Inspection")
  @capability("sites.read")
  op getInspection(@path id: int32): Inspection | NotFound | Unauthorized | Forbidden;

  @route("/api/inspections")
  @get
  @behavior("listPage", "Inspection")
  @capability("sites.read")
  op listInspections(
    @query @minValue(1) @maxValue(50) limit?: int32 = 25,
    @query @minValue(0) @maxValue(1000000) offset?: int32 = 0
  ): InspectionPage | BadRequest | Unauthorized | Forbidden;

  @route("/health")
  @get
  @behavior("health", "Site")
  @capability("public")
  op health(): Health;
}

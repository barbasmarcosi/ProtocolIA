import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// GEN-3 witness (second domain, not a known evaluation system): declared
// transport forms next to the canonical ones. A page/size list with its own
// envelope (base 0), a filtered page/size search (base 1, other names), a
// canonical limit/offset list, a delete that answers a 200 literal
// acknowledgment, a transition declared as PUT and a whole-body PUT edit.
// Body envelopes ({notice:{...}}) on the create, read and edit of a notice, and
// per-operation projections of a pin on its create, read, edit and transition,
// in a contract that also has paged and acknowledged operations.
// Authorization, guards and error responses stay those of the canonical form.
@service(#{ title: "Notice Board" })
namespace NoticeBoard {
  @entity
  @view("Tableros")
  model Board {
    @publicIdentity @unique @minLength(1) @maxLength(40)
    slug: string;
    @minLength(1) @maxLength(80)
    title: string;
  }

  @entity
  @view("Avisos")
  model Notice {
    @publicIdentity @unique @minLength(1) @maxLength(40)
    code: string;
    @reference("Board", "restrict")
    board: string;
    @minLength(1) @maxLength(120)
    headline: string;
    @minValue(0) @maxValue(9)
    priority: int32;
    @initial("draft") @minLength(1) @maxLength(20)
    status: string;
  }

  // Pins answer with declared projections, not the canonical row.
  @entity
  @view("Fijados")
  model Pin {
    @publicIdentity @unique @minLength(1) @maxLength(40)
    label: string;
    @minLength(1) @maxLength(200)
    note: string;
    @minValue(0) @maxValue(99)
    weight: int32;
    featured: boolean;
    @initial("draft") @minLength(1) @maxLength(20)
    state: string;
  }

  model BoardRequest {
    @minLength(1) @maxLength(40) slug: string;
    @minLength(1) @maxLength(80) title: string;
  }
  model NoticeRequest {
    @minLength(1) @maxLength(40) code: string;
    board: string;
    @minLength(1) @maxLength(120) headline: string;
    @minValue(0) @maxValue(9) priority: int32;
    @minLength(1) @maxLength(20) status: string;
  }
  model NoticeHeadline {
    @minLength(1) @maxLength(120) headline: string;
  }
  model BoardPage {
    items: Board[];
    @minValue(1) @maxValue(50) limit: int32;
    @minValue(0) offset: int32;
    @minValue(0) total: int32;
  }
  // Page/size envelope with total, page count and last-page indicator.
  model NoticePage {
    @pageRole("items") content: Notice[];
    @pageRole("index") page: int32;
    @pageRole("size") size: int32;
    @pageRole("total") totalElements: int32;
    @pageRole("pages") totalPages: int32;
    @pageRole("last") last: boolean;
  }
  // Another envelope for the search: other names, first indicator, no page count.
  model NoticeResults {
    @pageRole("items") results: Notice[];
    @pageRole("index") pageNumber: int32;
    @pageRole("total") count: int32;
    @pageRole("first") first: boolean;
  }
  model NoticeEnvelope { notice: NoticeRequest; }
  model NoticeReply { notice: Notice; }
  model HeadlineEnvelope { notice: NoticeHeadline; }
  model PinRequest {
    @minLength(1) @maxLength(40) label: string;
    @minLength(1) @maxLength(200) note: string;
    @minValue(0) @maxValue(99) weight: int32;
    featured: boolean;
    @minLength(1) @maxLength(20) state: string;
  }
  model PinNote { @minLength(1) @maxLength(200) note: string; }
  model PinCreated { pin: { label: string; featured: boolean; }; }
  model PinDetail { pin: { label: string; note: string; weight: int32; state: string; }; }
  model PinNoted { pin: { label: string; note: string; }; }
  model PinList { pins: { label: string; state: string; }[]; total: int32; }
  model PinState { pin: { label: string; state: string; }; }
  model Health { status: string; }

  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  @route("/api/boards")
  @post @behavior("create", "Board") @capability("notices.write")
  op createBoard(@body input: BoardRequest):
    { @statusCode _: 201; @body board: Board; }
    | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/boards/{slug}")
  @get @behavior("get", "Board") @capability("notices.read")
  op getBoard(@path slug: string): Board | NotFound | Unauthorized | Forbidden;

  @route("/api/boards")
  @get @behavior("listPage", "Board") @capability("notices.read")
  op listBoards(
    @query @minValue(1) @maxValue(50) limit?: int32 = 25,
    @query @minValue(0) @maxValue(1000000) offset?: int32 = 0
  ): BoardPage | BadRequest | Unauthorized | Forbidden;

  @route("/api/boards/{slug}")
  @delete @behavior("delete", "Board") @capability("notices.write")
  op deleteBoard(@path slug: string): { @statusCode _: 204; }
    | NotFound | Conflict | Unauthorized | Forbidden;

  @route("/api/notices")
  @post @behavior("create", "Notice") @capability("notices.write")
  @requestEnvelope("notice") @responseEnvelope("notice")
  op createNotice(@body input: NoticeEnvelope):
    { @statusCode _: 201; @body reply: NoticeReply; }
    | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/notices/{code}")
  @get @behavior("get", "Notice") @capability("notices.read")
  @responseEnvelope("notice")
  op getNotice(@path code: string): NoticeReply | NotFound | Unauthorized | Forbidden;

  @route("/api/notices")
  @get @behavior("listPage", "Notice") @capability("notices.read")
  op listNotices(
    @query @pageRole("index", 0) @minValue(0) @maxValue(1000) page?: int32 = 0,
    @query @pageRole("size") @minValue(1) @maxValue(20) size?: int32 = 5
  ): NoticePage | BadRequest | Unauthorized | Forbidden;

  @route("/api/notices/search")
  @get @behavior("queryPage", "Notice") @queryOrder("code", "asc") @capability("notices.read")
  op searchNotices(
    @query @pageRole("index", 1) @minValue(1) @maxValue(500) pageNumber?: int32 = 1,
    @query @pageRole("size") @minValue(1) @maxValue(10) pageSize?: int32 = 3,
    @query @queryFilter("board", "eq") board?: string,
    @query @queryFilter("priority", "gte") minPriority?: int32
  ): NoticeResults | BadRequest | Unauthorized | Forbidden;

  @route("/api/notices/{code}/headline")
  @put @behavior("patchFields", "Notice", "headline", "headline") @capability("notices.write")
  @requestEnvelope("notice") @responseEnvelope("notice")
  op replaceHeadline(@path code: string, @body input: HeadlineEnvelope):
    NoticeReply | NotFound | BadRequest | Unauthorized | Forbidden;

  @route("/api/notices/{code}/publish")
  @put @behavior("transition", "Notice", "status")
  @transition("draft", "published")
  @capability("notices.write")
  op publishNotice(@path code: string):
    Notice | NotFound | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/notices/{code}/archive")
  @post @behavior("transition", "Notice", "status")
  @transition("published", "archived")
  @capability("notices.write")
  op archiveNotice(@path code: string):
    Notice | NotFound | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/notices/{code}")
  @delete @behavior("delete", "Notice") @capability("notices.write")
  op removeNotice(@path code: string):
    { @statusCode _: 200; @body ack: { success: true; message: "Notice removed"; }; }
    | NotFound | Conflict | Unauthorized | Forbidden;

  @route("/api/pins")
  @post @behavior("create", "Pin") @readResponse("pin", "label,featured") @capability("notices.write")
  op createPin(@body input: PinRequest):
    { @statusCode _: 201; @body pin: PinCreated; }
    | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/api/pins/{label}")
  @get @behavior("get", "Pin") @readResponse("pin", "label,note,weight,state") @capability("notices.read")
  op getPin(@path label: string): PinDetail | NotFound | Unauthorized | Forbidden;

  @route("/api/pins")
  @get @behavior("listPage", "Pin") @readResponse("pins", "label,state", "total") @capability("notices.read")
  op listPins(
    @query @minValue(1) @maxValue(20) limit?: int32 = 10,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0
  ): PinList | BadRequest | Unauthorized | Forbidden;

  @route("/api/pins/{label}/note")
  @put @behavior("patchFields", "Pin", "note", "note") @readResponse("pin", "label,note") @capability("notices.write")
  op rewritePin(@path label: string, @body input: PinNote):
    PinNoted | NotFound | BadRequest | Unauthorized | Forbidden;

  @route("/api/pins/{label}/activate")
  @post @behavior("transition", "Pin", "state")
  @transition("draft", "active")
  @readResponse("pin", "label,state")
  @capability("notices.write")
  op activatePin(@path label: string):
    PinState | NotFound | Conflict | BadRequest | Unauthorized | Forbidden;

  @route("/health")
  @get @behavior("health", "Board") @capability("public")
  op health(): Health;
}

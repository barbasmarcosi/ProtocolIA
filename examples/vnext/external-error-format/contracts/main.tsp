import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S27c candidate: a contract that publishes its own refusal body. Like the
// Conduit external contract, an invalid request answers HTTP 422 with
// {"errors":{"<field>":["<code>"]}} instead of the engine's internal
// {statusCode,message,issues}. Success envelopes follow the source as well.
@service(#{title:"External error format"})
namespace ExternalErrorFormat {
  model Health { status: string; }

  // Open map of messages keyed by the offending field, exactly as the external
  // contract declares it.
  model ErrorBody { errors: Record<string[]>; }

  @error model Invalid {
    @statusCode _: 422;
    @body error: ErrorBody;
  }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }
  @error model Missing { @statusCode _: 404; message: string; }

  @entity model Article {
    @publicIdentity @unique @minLength(1) @maxLength(60) slug: string;
    @minLength(1) @maxLength(120) title: string;
    @minLength(1) @maxLength(400) body: string;
  }
  model ArticleInput {
    @minLength(1) @maxLength(60) slug: string;
    @minLength(1) @maxLength(120) title: string;
    @minLength(1) @maxLength(400) body: string;
  }
  model ArticlePage {
    items: Article[];
    @minValue(1) @maxValue(50) limit: int32;
    @minValue(0) offset: int32;
    @minValue(0) total: int32;
  }

  @route("/api/articles") @post @behavior("create","Article")
  @requestEnvelope("article") @responseEnvelope("article") @capability("articles.write")
  op createArticle(@body input: {article: ArticleInput;}):
      {@statusCode _: 201; @body result: {article: Article};} | Invalid | Unauthorized | Forbidden;

  @route("/api/articles/{slug}") @get @behavior("get","Article")
  @capability("public")
  op getArticle(@path slug: string): Article | Missing;

  // A read without a declared error body keeps the engine's own refusal shape.
  @route("/api/articles") @get @behavior("listPage","Article") @capability("public")
  op listArticles(@query @minValue(1) @maxValue(50) limit?: int32 = 25,
    @query @minValue(0) @maxValue(1000000) offset?: int32 = 0): ArticlePage | BadRequest;

  @route("/api/articles/{slug}") @delete @behavior("delete","Article")
  @capability("articles.write")
  op deleteArticle(@path slug: string): {@statusCode _: 204;} | Missing | Unauthorized | Forbidden;

  // GEN-7 witness: RFC 7807 problem details. Each refusal cause names its own
  // body: role fields (reason, status, message, request path, issues) next to
  // literal constants, and an absent bookmark answers 404 with no body at all.
  // Two 403 bodies coexist: a missing grant and a bookmark of someone else.
  @error @refusal("unauthenticated") model ProblemUnauthenticated {
    @statusCode _: 401; type: "about:blank";
    @errorField("reason") title: string; @errorField("status") status: int32;
    @errorField("message") detail: string; @errorField("path") instance: string;
  }
  @error @refusal("forbidden") model ProblemForbidden {
    @statusCode _: 403; type: "about:blank";
    @errorField("reason") title: string; @errorField("status") status: int32;
    @errorField("message") detail: string; @errorField("path") instance: string;
  }
  @error @refusal("owner") model ProblemNotOwner {
    @statusCode _: 403; type: "https://problems.example/not-owner";
    @errorField("reason") title: string; @errorField("status") status: int32;
    @errorField("message") detail: string; @errorField("path") instance: string;
  }
  @error @refusal("missing") model ProblemMissing { @statusCode _: 404; }
  @error @refusal("validation") model ProblemInvalid {
    @statusCode _: 400; type: "about:blank";
    @errorField("reason") title: string; @errorField("status") status: int32;
    @errorField("issues") errors: string[];
  }

  // Anyone with the grant reads bookmarks; only who saved one renames or removes it.
  @entity model Bookmark {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) owner: string;
    @minLength(9) @maxLength(200) url: string;
    @minLength(1) @maxLength(80) label: string;
  }
  model BookmarkInput {
    @minLength(9) @maxLength(200) url: string;
    @minLength(1) @maxLength(80) label: string;
  }
  model BookmarkRename { @minLength(1) @maxLength(80) label: string; }
  model BookmarkPage {
    items: Bookmark[];
    @minValue(1) @maxValue(50) limit: int32;
    @minValue(0) offset: int32;
    @minValue(0) total: int32;
  }
  @route("/api/bookmarks") @post @behavior("create","Bookmark") @capability("bookmarks.write")
  @errorMessage(400,"label","label must have 1 to 80 characters","invalid_format")
  op saveBookmark(@body input: BookmarkInput):
      {@statusCode _: 201; @body bookmark: Bookmark;} | ProblemInvalid | ProblemUnauthenticated | ProblemForbidden;
  @route("/api/bookmarks/{id}") @get @behavior("get","Bookmark") @capability("bookmarks.read")
  op getBookmark(@path id: int32): Bookmark | ProblemMissing | ProblemInvalid | ProblemUnauthenticated | ProblemForbidden;
  @route("/api/bookmarks") @get @behavior("listPage","Bookmark") @capability("bookmarks.read")
  op listBookmarks(@query @minValue(1) @maxValue(50) limit?: int32 = 20,
    @query @minValue(0) @maxValue(1000) offset?: int32 = 0): BookmarkPage | ProblemInvalid | ProblemUnauthenticated | ProblemForbidden;
  @route("/api/bookmarks/{id}") @put @behavior("patchFields","Bookmark") @editFields("label") @capability("bookmarks.write")
  @errorMessage(403,"detail","Only who saved this bookmark may rename it","owner")
  op renameBookmark(@path id: int32, @body input: BookmarkRename):
      Bookmark | ProblemMissing | ProblemInvalid | ProblemUnauthenticated | ProblemForbidden | ProblemNotOwner;
  @route("/api/bookmarks/{id}") @delete @behavior("delete","Bookmark") @capability("bookmarks.write")
  op removeBookmark(@path id: int32):
      {@statusCode _: 204;} | ProblemMissing | ProblemInvalid | ProblemUnauthenticated | ProblemForbidden | ProblemNotOwner;

  @route("/health") @get @behavior("health","Article") @capability("public")
  op health(): Health;
}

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

  @route("/health") @get @behavior("health","Article") @capability("public")
  op health(): Health;
}

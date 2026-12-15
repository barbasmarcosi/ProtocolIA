# S32 step 4 — first-run translation of Blog

Pre-registration: [S32.md](S32.md). Selection: [S32-SELECTION.md](S32-SELECTION.md). Oracle: [S32-ORACLE.md](S32-ORACLE.md).

- **Engine:** frozen at `79dd9fab585ca054411e73af4605805013cd0ec2` (CRITERIA_SHA). `git diff --exit-code 79dd9fa HEAD -- packages package.json package-lock.json` is empty on this branch. No engine change was made (M5 = none, as the first run requires).
- **Sources read:** the pinned schema `blogapi.json` and the pinned `README.md` only (hashes in S32-SELECTION.md). The business-logic source was not read. Black-box observations of the oracle are in S32-ORACLE.md.
- **Contract:** reproduced in full under [Contract](#contract), with its SHA-256. It is kept in this record rather than under `examples/vnext/`, because a new example directory selects the full CI suite and is picked up by the example checks; step 5 writes these two files to `examples/vnext/s32-blog/` in a scratch checkout and builds from there.
- **M2 (build, partial):** the final contract (attempt 12) compiles and generates both targets with the CLI (`protocolia build … --target nestjs` and `--target modular-spring`). Starting both on PostgreSQL is part of step 5 and is `NOT_RUN` here.

## M1 rule applied

S32.md defines the three M1 values but not the test for `TRANSLATED`. This record fixes it before any differential run, and applies it to every operation the same way:

- An operation is `TRANSLATED` when the contract declares it with the source's method and path, the same path, query and body parameters by name and location, and a request body with the same top-level fields. Parameter value types are not compared at M1, because value-level differences show up in M3 scenarios. Response differences are measured by M3 and M4, not M1.
- Otherwise it is `NOT_EXPRESSIBLE`, with the compiler or generator diagnostic that refused the source form, or the missing capability when no diagnostic applies.
- The contract also holds **nearest forms** (for example a list with `limit`/`offset` in place of `page`/`size`) so that dependent operations have data in step 5. A nearest form is still `NOT_EXPRESSIBLE` for its source operation.
- The schema declares seven query parameters (`firstName`, `lastName`, `password`, `id`, `email`, `authorities`, `username`) on operations that receive the signed-in principal. They look like a documentation artifact of an injected principal, but they are declared, so the rule counts them.
- `OUT_OF_SCOPE` applies only under S32.md's rule (binary transfer, external services, actuator, health, swagger). No Blog operation falls under it.

## Result

| M1 | Operations |
|---|---|
| `TRANSLATED` | 5 |
| `NOT_EXPRESSIBLE` | 49 |
| `OUT_OF_SCOPE` | 0 |
| Total | 54 (52 in the schema, plus sign-up and sign-in from the README) |

Every `TRANSLATED` operation is a single-record public read. The contract also declares `GET /health`, which is not a Blog operation and is not counted.

## Per operation

Reason codes are defined after the table.

| # | Operation | M1 | Contract form | Reason |
|---|---|---|---|---|
| R1 | POST /api/auth/signup (README) | NOT_EXPRESSIBLE | nearest: `{user:{…}}` envelope, 201 | ACC-ENV |
| R2 | POST /api/auth/signin (README) | NOT_EXPRESSIBLE | nearest: `{user:{username,password}}` envelope | ACC-ENV, ACC-LOGIN |
| 1 | GET /api/albums | NOT_EXPRESSIBLE | nearest: `limit`/`offset` page | PAGE |
| 2 | POST /api/albums | NOT_EXPRESSIBLE | nearest: client `id`, `title` | ID |
| 3 | DELETE /api/albums/{id} | NOT_EXPRESSIBLE | none | DEL |
| 4 | GET /api/albums/{id} | TRANSLATED | `getAlbum` | — |
| 5 | PUT /api/albums/{id} | NOT_EXPRESSIBLE | none | OWN-OPS |
| 6 | GET /api/albums/{id}/photos | NOT_EXPRESSIBLE | none | REL-READ |
| 7 | GET /api/categories | NOT_EXPRESSIBLE | nearest: `limit`/`offset` page | PAGE |
| 8 | POST /api/categories | NOT_EXPRESSIBLE | nearest: client `id`, `name` | ID |
| 9 | DELETE /api/categories/{id} | NOT_EXPRESSIBLE | none | DEL, PRINC |
| 10 | GET /api/categories/{id} | TRANSLATED | `getCategory` | — |
| 11 | PUT /api/categories/{id} | NOT_EXPRESSIBLE | none | OWN-OPS |
| 12 | GET /api/photos | NOT_EXPRESSIBLE | nearest: `limit`/`offset` page | PAGE |
| 13 | POST /api/photos | NOT_EXPRESSIBLE | nearest: client `id` added | ID, REF |
| 14 | DELETE /api/photos/{id} | NOT_EXPRESSIBLE | none | DEL |
| 15 | GET /api/photos/{id} | TRANSLATED | `getPhoto` | — |
| 16 | PUT /api/photos/{id} | NOT_EXPRESSIBLE | none | OWN-OPS |
| 17 | GET /api/posts | NOT_EXPRESSIBLE | nearest: `limit`/`offset` page | PAGE |
| 18 | POST /api/posts | NOT_EXPRESSIBLE | nearest: client `id`, no `tags` | ID, REF, LIST |
| 19 | GET /api/posts/category/{id} | NOT_EXPRESSIBLE | none | REL-READ |
| 20 | GET /api/posts/tag/{id} | NOT_EXPRESSIBLE | none | REL-READ |
| 21 | DELETE /api/posts/{id} | NOT_EXPRESSIBLE | none | DEL |
| 22 | GET /api/posts/{id} | TRANSLATED | `getPost` | — |
| 23 | PUT /api/posts/{id} | NOT_EXPRESSIBLE | none | OWN-OPS, ALIAS |
| 24 | GET /api/posts/{postId}/comments | NOT_EXPRESSIBLE | none | CHILD |
| 25 | POST /api/posts/{postId}/comments | NOT_EXPRESSIBLE | none | CHILD, OWN-X |
| 26 | DELETE /api/posts/{postId}/comments/{id} | NOT_EXPRESSIBLE | none | CHILD, DEL |
| 27 | GET /api/posts/{postId}/comments/{id} | NOT_EXPRESSIBLE | none | CHILD |
| 28 | PUT /api/posts/{postId}/comments/{id} | NOT_EXPRESSIBLE | none | CHILD, OWN-OPS |
| 29 | GET /api/tags | NOT_EXPRESSIBLE | nearest: `limit`/`offset` page | PAGE |
| 30 | POST /api/tags | NOT_EXPRESSIBLE | nearest: client `id`, `name` | ID |
| 31 | DELETE /api/tags/{id} | NOT_EXPRESSIBLE | none | DEL |
| 32 | GET /api/tags/{id} | TRANSLATED | `getTag` | — |
| 33 | PUT /api/tags/{id} | NOT_EXPRESSIBLE | none | OWN-OPS |
| 34 | GET /api/todos | NOT_EXPRESSIBLE | nearest: `limit`/`offset` page | PAGE, PRINC |
| 35 | POST /api/todos | NOT_EXPRESSIBLE | nearest: client `id`, `title`, no `completed` | ID, BOOL |
| 36 | DELETE /api/todos/{id} | NOT_EXPRESSIBLE | none | DEL, PRINC |
| 37 | GET /api/todos/{id} | NOT_EXPRESSIBLE | nearest: `getTodo` without principal parameters | PRINC |
| 38 | PUT /api/todos/{id} | NOT_EXPRESSIBLE | none | OWN-OPS, BOOL |
| 39 | PUT /api/todos/{id}/complete | NOT_EXPRESSIBLE | none | TRANS, BOOL |
| 40 | PUT /api/todos/{id}/unComplete | NOT_EXPRESSIBLE | none | TRANS, BOOL |
| 41 | POST /api/users | NOT_EXPRESSIBLE | none | ACC-ENV, NEST, ROLE |
| 42 | GET /api/users/checkEmailAvailability | NOT_EXPRESSIBLE | none | AVAIL |
| 43 | GET /api/users/checkUsernameAvailability | NOT_EXPRESSIBLE | none | AVAIL |
| 44 | GET /api/users/me | NOT_EXPRESSIBLE | nearest: `currentAccount` with envelope and reissued token | PRINC, ACC-ENV |
| 45 | PUT /api/users/setOrUpdateInfo | NOT_EXPRESSIBLE | none | ACC-SELF, NEST |
| 46 | DELETE /api/users/{username} | NOT_EXPRESSIBLE | none | ACC-SELF, ROLE |
| 47 | PUT /api/users/{username} | NOT_EXPRESSIBLE | none | ACC-SELF, NEST, ROLE |
| 48 | GET /api/users/{username}/albums | NOT_EXPRESSIBLE | none | ACC-SELF, REL-READ |
| 49 | PUT /api/users/{username}/giveAdmin | NOT_EXPRESSIBLE | none | ROLE |
| 50 | GET /api/users/{username}/posts | NOT_EXPRESSIBLE | none | ACC-SELF, REL-READ |
| 51 | GET /api/users/{username}/profile | NOT_EXPRESSIBLE | none | ACC-SELF |
| 52 | PUT /api/users/{username}/takeAdmin | NOT_EXPRESSIBLE | none | ROLE |

## Reason codes

Each code names the diagnostic seen in an attempt, or the missing capability when the form was not attempted.

| Code | What the engine lacks | Evidence |
|---|---|---|
| ACC-ENV | Account operations (sign-up, login, current account) require one-property request and response envelopes and an issued token. Blog uses flat bodies, returns `{success,message}` from sign-up and `{accessToken,tokenType}` from sign-in. | `protocolia-invalid-account-operation: signin requires one required string @password on account sign-up or login bodies, @issueToken on a string response field and one-property envelopes` (a1) |
| ACC-LOGIN | Login by a single declared login field; Blog signs in by `usernameOrEmail`. | Missing capability; not attempted beyond the declared login field. |
| ACC-SELF | A generated account is self-only: no read, update, delete or listing of an account by another key such as `username`. | Generator: `Invalid self-only account profile User` (a6). |
| AVAIL | No availability-check operation (`{available:boolean}` by query). Booleans are also unsupported (see BOOL). | Missing capability. |
| BOOL | Boolean fields are unsupported. | `protocolia-unsupported-field: Unsupported field type on Todo.completed` |
| CHILD | Nested child collections are tied to one shape (closed authored dependent collection, alias and integer child identity). | `protocolia-invalid-resource-children: addComment requires a closed authored dependent collection, alias and independent integer child identity` (also getAllComments, deleteComment) |
| DEL | Deletes must return 204, and only under the shared `writes` owner scope. Blog returns 200 with `{success,message}`. | `protocolia-delete-http: deleteCategory must DELETE and return 204` (a1) |
| ID | Non-account entities have no server-generated identity, so the client must send `id`; Blog generates integer ids. | Missing capability; generated identities exist only for accounts (UUID, 36 characters). |
| LIST | No list-of-scalars request field (`tags` on posts). | Missing capability. |
| NEST | No nested objects (`address`, `company`). | Missing capability. |
| OWN-OPS | Owner-scoped entities allow only create, get, listPage and at most one owner-guarded string PATCH. Blog updates with PUT over several fields. | `protocolia-owner-unsupported-behavior: Post requires create/get/listPage and at most one independently authorized owner-guarded string PATCH`; `protocolia-invalid-edit-fields: updatePost requires a projected stable-resource PATCH or PUT`; `protocolia-owner-field-dto: updateTodo must patch exactly its authorized field with unchanged constraints` |
| OWN-X | Only one owner-scoped foreign key, and only to a root owner-scoped parent. A comment by any user on another user's post cannot be declared. | `protocolia-owner-cross-entity: Comment supports only one required owner-scoped FK to a root owner-scoped parent` (a10) |
| PAGE | Pagination is `limit`/`offset` with `{items,limit,offset,total}`; Blog uses `page`/`size` with `{content,page,size,totalElements,totalPages,last}`. | Missing capability; the list behaviour has no other parameter or envelope form. |
| PRINC | The operation declares the seven principal-shaped query parameters; the contract cannot declare them on an owner-scoped or account read. | Not attempted on owner and account behaviours; counted by the M1 rule. |
| REF | A reference from an owned entity to another publicly read entity fails at generation. The final contract keeps `categoryId` and `albumId` as plain strings, so referential checks Blog performs are absent. | Generator: `Unsupported public read profile: referenced public entity` (a11) |
| REL-READ | No list of one entity filtered by a related key (posts by category or tag, photos by album, by user). | Missing capability. |
| ROLE | No roles beyond grant lists on the account; no owner-or-admin rule and no operation that changes another account's role. | Missing capability. |
| TRANS | Transitions must be POST without a body on an `@initial` string field; Blog uses PUT with a body on a boolean. | `protocolia-transition-http: completeTodo must POST without request body and return 200`; `protocolia-invalid-transition: …on an @initial string field, without a request body`; `protocolia-orphan-initial` |
| ALIAS | `@respondWith` and `@readResponse` are tied to one resource shape. | `protocolia-invalid-respond-with: updatePost @respondWith requires a relation GET or a checked resource mutation and its own public GET`; `protocolia-invalid-read-response: getPost requires a closed scalar GET projection and distinct page count binding` (a9) |

## Attempts

Twelve contract attempts were made on the frozen engine. Each change answered a diagnostic; none changed the engine.

| Attempt | Outcome | Main diagnostics |
|---|---|---|
| a1 | Compile failed | DEL; ACC-ENV; `protocolia-invalid-local-account-owner: Invalid local account owner reference Category.createdBy`; `protocolia-invalid-owner-identity: … owner field with maxLength >= 128`; `protocolia-invalid-server-timestamp: Category requires … explicit public GET pair and protected CREATE DTO` |
| a2–a4 | Compile failed | TRANS; `protocolia-orphan-initial`; OWN-OPS on Todo |
| a5–a7 | Compile passed, generation failed | a5: `Invalid S1a owner capability/status Todo`; a6: `Invalid self-only account profile User`; a7: `Generated account response must omit internal identity and include declared profile/token fields` |
| a8 | Both targets generated | Accounts, Category, Todo only |
| a9 | Compile failed | ALIAS; OWN-OPS on Post; `Invalid local account owner reference Post.createdBy` |
| a10 | Compile failed | OWN-X on Comment; `protocolia-invalid-account: … 1–32 grant names …` (a duplicated grant) |
| a11 | Compile passed, generation failed | REF |
| a12 | Both targets generated | Final contract: accounts, Category, Tag, Post, Album, Photo, Todo, health |

## Engine findings

These are recorded, not fixed, because the first run allows no engine change.

1. **Compiler and generator disagree.** Four contracts passed `tsp compile` and were refused by the NestJS generator (a5–a7 and a11). Diagnostics are therefore not all available at compile time, and the compiler's acceptance does not mean the contract can be built.
2. **Account behaviours are one shape.** Envelopes, a reissued token on the current-account read, UUID identities and a self-only profile are all fixed. A flat sign-up or sign-in body, the common REST form, cannot be declared.
3. **Server-generated identities exist only for accounts.** Every other create needs a client-supplied key.
4. **Owner scoping is narrow.** Create, get, list and one string PATCH; no PUT update, no 200 delete, no second owner key, no cross-owner children.
5. **Several reusable-looking decorators are bound to RealWorld shapes** (`resourceAlias`, `resourceTags`, `resourceChildren`, `readResponse`, `respondWith`).
6. **No booleans, nested objects, scalar lists, related-key filters or roles.**

## Contract

Write these two files to `examples/vnext/s32-blog/contracts/main.tsp` and `examples/vnext/s32-blog/tspconfig.yaml`, then run `node packages/cli/protocolia.mjs build examples/vnext/s32-blog --target nestjs|modular-spring --out DIR`.

| File | SHA-256 |
|---|---|
| contracts/main.tsp | f0ab65890b3707a9c77b89a136860278106eb7cf5e5883e4dc9de3a7e50a8beb |
| tspconfig.yaml | 56504190dcf64dc1f8048d29987ca864405fe1f5d571af2994629bc1e793d893 |

`contracts/main.tsp`:

```typespec
import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S32 first-run translation of the Blog API (EMB v5.0.0, blogapi), engine frozen at 79dd9fa.
// Sources: the pinned OpenAPI schema and README only. See experiments/five-system-holdout/S32-TRANSLATION.md.
@service(#{title:"S32 Blog — first-run translation"})
namespace S32Blog {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthorized {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 model Health {status:string;}

 // Users: sign-up and sign-in are in the README; the rest are in the schema.
 @entity @account("username","users.self,posts.write,albums.write,photos.write,todos.read,todos.write,categories.write,tags.write","Bearer","generated")
 model User {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @minLength(4) @maxLength(40) firstName:string;
  @minLength(4) @maxLength(40) lastName:string;
  @unique @minLength(3) @maxLength(15) username:string;
  @unique @minLength(5) @maxLength(120) @pattern("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}([.][A-Za-z0-9-]{1,63}){1,8}$") email:string;
 }
 model SignUpRequest {@minLength(4) @maxLength(40) firstName:string; @minLength(4) @maxLength(40) lastName:string; @minLength(3) @maxLength(15) username:string; @password password:string; @minLength(5) @maxLength(120) @pattern("^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}([.][A-Za-z0-9-]{1,63}){1,8}$") email:string;}
 model LoginRequest {@minLength(3) @maxLength(15) username:string; @password password:string;}
 model SignedIn {firstName:string; lastName:string; username:string; email:string; accessToken:string;}
 model JwtAuthenticationResponse {accessToken:string; tokenType:string;}
 model UserSummary {id:string; username:string; firstName:string; lastName:string;}
 @route("/api/auth/signup") @post @behavior("create","User") @requestEnvelope("user") @responseEnvelope("user") @issueToken("accessToken") @capability("public")
 op signup(@body input:{user:SignUpRequest}):{@statusCode _:201;@body result:{user:SignedIn};}|Invalid|Conflict;
 @route("/api/auth/signin") @post @behavior("login","User") @requestEnvelope("user") @responseEnvelope("user") @issueToken("accessToken") @capability("public")
 op signin(@body input:{user:LoginRequest}):{user:SignedIn}|Invalid|Unauthorized;
 @route("/api/users/me") @get @behavior("currentAccount","User") @responseEnvelope("user") @issueToken("accessToken") @capability("users.self")
 op me():{user:SignedIn}|Unauthorized;

 // Categories and tags: any signed-in user may create; the creator edits and deletes.
 @entity model Category {
  @publicIdentity @unique @minLength(1) @maxLength(19) id:string;
  @maxLength(255) name:string;
  @ownerIdentity("writes") @minLength(1) @maxLength(128) createdBy:string;
 }
 model CategoryInput {@minLength(1) @maxLength(19) id:string; @maxLength(255) name:string;}
 model CategoryPage {items:Category[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/categories") @get @behavior("listPage","Category") @capability("public")
 op getAllCategories(@query @minValue(1) @maxValue(50) limit?:int32=30,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CategoryPage|Invalid;
 @route("/api/categories") @post @behavior("create","Category") @capability("categories.write")
 op addCategory(@body input:CategoryInput):{@statusCode _:201;@body result:Category;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/categories/{id}") @get @behavior("get","Category") @capability("public")
 op getCategory(@path id:string):Category|Missing;

 // Todos: private to their owner.
 @entity model Todo {
  @publicIdentity @unique @minLength(1) @maxLength(19) id:string;
  @maxLength(255) title:string;
  @ownerIdentity @minLength(1) @maxLength(128) createdBy:string;
 }
 model TodoInput {@minLength(1) @maxLength(19) id:string; @maxLength(255) title:string;}
 model TodoPage {items:Todo[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/todos") @get @behavior("listPage","Todo") @capability("todos.read")
 op getAllTodos(@query @minValue(1) @maxValue(50) limit?:int32=30,@query @minValue(0) @maxValue(1000000) offset?:int32=0):TodoPage|Invalid|Unauthorized|Forbidden;
 @route("/api/todos") @post @behavior("create","Todo") @capability("todos.write")
 op addTodo(@body input:TodoInput):{@statusCode _:201;@body result:Todo;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/todos/{id}") @get @behavior("get","Todo") @capability("todos.read")
 op getTodo(@path id:string):Todo|Missing|Unauthorized|Forbidden;

 @entity model Tag {
  @publicIdentity @unique @minLength(1) @maxLength(19) id:string;
  @maxLength(255) name:string;
  @ownerIdentity("writes") @minLength(1) @maxLength(128) createdBy:string;
 }
 model TagInput {@minLength(1) @maxLength(19) id:string; @maxLength(255) name:string;}
 model TagPage {items:Tag[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/tags") @get @behavior("listPage","Tag") @capability("public")
 op getAllTags(@query @minValue(1) @maxValue(50) limit?:int32=30,@query @minValue(0) @maxValue(1000000) offset?:int32=0):TagPage|Invalid;
 @route("/api/tags") @post @behavior("create","Tag") @capability("tags.write")
 op addTag(@body input:TagInput):{@statusCode _:201;@body result:Tag;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/tags/{id}") @get @behavior("get","Tag") @capability("public")
 op getTag(@path id:string):Tag|Missing;

 @entity model Post {
  @publicIdentity @unique @minLength(1) @maxLength(19) id:string;
  @minLength(10) @maxLength(255) title:string;
  @minLength(50) @maxLength(10000) body:string;
  @minLength(1) @maxLength(19) categoryId:string;
  @ownerIdentity("writes") @minLength(1) @maxLength(128) createdBy:string;
 }
 model PostInput {@minLength(1) @maxLength(19) id:string; @minLength(10) @maxLength(255) title:string; @minLength(50) @maxLength(10000) body:string; @minLength(1) @maxLength(19) categoryId:string;}
 model PostPage {items:Post[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/posts") @get @behavior("listPage","Post") @capability("public")
 op getAllPosts(@query @minValue(1) @maxValue(50) limit?:int32=30,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PostPage|Invalid;
 @route("/api/posts") @post @behavior("create","Post") @capability("posts.write")
 op addPost(@body input:PostInput):{@statusCode _:201;@body result:Post;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/posts/{id}") @get @behavior("get","Post") @capability("public")
 op getPost(@path id:string):Post|Missing;

 @entity model Album {
  @publicIdentity @unique @minLength(1) @maxLength(19) id:string;
  @unique @maxLength(255) title:string;
  @ownerIdentity("writes") @minLength(1) @maxLength(128) createdBy:string;
 }
 model AlbumInput {@minLength(1) @maxLength(19) id:string; @maxLength(255) title:string;}
 model AlbumPage {items:Album[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/albums") @get @behavior("listPage","Album") @capability("public")
 op getAllAlbums(@query @minValue(1) @maxValue(50) limit?:int32=30,@query @minValue(0) @maxValue(1000000) offset?:int32=0):AlbumPage|Invalid;
 @route("/api/albums") @post @behavior("create","Album") @capability("albums.write")
 op addAlbum(@body input:AlbumInput):{@statusCode _:201;@body result:Album;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/albums/{id}") @get @behavior("get","Album") @capability("public")
 op getAlbum(@path id:string):Album|Missing;

 @entity model Photo {
  @publicIdentity @unique @minLength(1) @maxLength(19) id:string;
  @minLength(1) @maxLength(19) albumId:string;
  @unique @maxLength(255) title:string;
  @maxLength(255) url:string;
  @maxLength(255) thumbnailUrl:string;
  @ownerIdentity("writes") @minLength(1) @maxLength(128) createdBy:string;
 }
 model PhotoInput {@minLength(1) @maxLength(19) id:string; @minLength(1) @maxLength(19) albumId:string; @maxLength(255) title:string; @maxLength(255) url:string; @maxLength(255) thumbnailUrl:string;}
 model PhotoPage {items:Photo[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/photos") @get @behavior("listPage","Photo") @capability("public")
 op getAllPhotos(@query @minValue(1) @maxValue(50) limit?:int32=30,@query @minValue(0) @maxValue(1000000) offset?:int32=0):PhotoPage|Invalid;
 @route("/api/photos") @post @behavior("create","Photo") @capability("photos.write")
 op addPhoto(@body input:PhotoInput):{@statusCode _:201;@body result:Photo;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/photos/{id}") @get @behavior("get","Photo") @capability("public")
 op getPhoto(@path id:string):Photo|Missing;

 @route("/health") @get @behavior("health","Todo") @capability("public") op health():Health;
}
```

`tspconfig.yaml`:

```yaml
kind: project
entrypoint: contracts/main.tsp
emit:
  - "@protocolia/compiler"
  - "@typespec/openapi3"
options:
  "@typespec/openapi3":
    "file-type": json
    "openapi-versions":
      - 3.1.0
output-dir: "{project-root}/tsp-output"
```

## Next step

Step 5 runs the differential scenarios against the oracle and both generated targets from an empty state. It measures M2 (start on PostgreSQL), M3 and M4. Until then the S32 result stays `NOT_RUN` for M2's start, M3 and M4.

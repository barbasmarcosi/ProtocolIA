import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

// GEN-5 witness (a domain outside the known evaluation systems): ownership
// composed with roles, contextual actors and several mutation forms. Cooks
// publish recipes in a catalog of cuisines; every signed-in cook may read recipes,
// only the author edits, publishes or removes one, and a moderator may do the
// same to any recipe. Reviews live under their recipe and belong to whoever
// wrote them: the reviewer edits or removes a review, a moderator may remove
// any review, and the author of the recipe may remove reviews of their own
// recipe. A recipe names a cuisine of the catalog, which must exist; editing
// replaces several fields at once, publishing flips a boolean, and every
// refusal leaves the rows as they were. GEN-7: anyone, signed in or not,
// browses the cuisine catalog, while recipes keep their signed-in reads; each
// cuisine is kept by the moderator who added it, yet any cook may name it,
// since anyone may read it; a cook may state that a new recipe starts
// unpublished; each cook keeps a private shopping list that nobody else, not
// even a moderator, may read or change: an item of another cook is answered
// as missing, and a cook edits, ticks off or removes only their own items.
@service(#{ title: "Recipe Share" })
namespace RecipeShare {
  model Health { status: string; }
  @error model Missing { @statusCode _: 404; message: string; }
  @error model Invalid { @statusCode _: 400; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model Unauthorized { @statusCode _: 401; message: string; }
  @error model Forbidden { @statusCode _: 403; message: string; }

  enum CookRole { cook: "cook", moderator: "moderator" }
  @entity @account("email", "cooks.self,catalog.read,recipes.write,reviews.read,reviews.write,recipes.moderate,cuisines.write,pantry.read,pantry.write", "Bearer", "generated")
  @accountRoles("role", "cook", "cook=cooks.self,catalog.read,recipes.write,reviews.read,reviews.write,pantry.read,pantry.write;moderator=cooks.self,catalog.read,recipes.write,reviews.read,reviews.write,recipes.moderate,cuisines.write,pantry.read,pantry.write", "moderator")
  model Cook {
    @publicIdentity @unique @minLength(36) @maxLength(36) id: string;
    @unique @minLength(5) @maxLength(120) email: string;
    @minLength(1) @maxLength(60) displayName: string;
    role: CookRole;
  }
  model Joining { @minLength(5) @maxLength(120) email: string; @minLength(1) @maxLength(60) displayName: string; @password @minLength(8) @maxLength(64) password: string; }
  model Joined { joined: true; }
  model SignIn { @minLength(5) @maxLength(120) email: string; @password password: string; }
  model Token { token: string; }
  model Me { displayName: string; role: CookRole; }
  @route("/api/cooks") @post @behavior("create", "Cook") @capability("public")
  op join(@body input: Joining): { @statusCode _: 201; @body result: Joined; } | Invalid | Conflict;
  @route("/api/cooks/session") @post @behavior("login", "Cook") @issueToken("token") @capability("public")
  op signIn(@body input: SignIn): Token | Invalid | Unauthorized;
  @route("/api/cooks/me") @get @behavior("currentAccount", "Cook") @capability("cooks.self")
  op me(): Me | Unauthorized;

  @entity
  @view("Cocinas")
  model Cuisine {
    @publicIdentity @unique @minLength(2) @maxLength(20) @pattern("^[a-z-]+$") code: string;
    @minLength(1) @maxLength(60) name: string;
    @ownerIdentity("writes") @minLength(1) @maxLength(128) curator: string;
  }
  model CuisineInput { @pattern("^[a-z-]+$") @minLength(2) @maxLength(20) code: string; @minLength(1) @maxLength(60) name: string; }
  model CuisinePage { items: Cuisine[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/cuisines") @post @behavior("create", "Cuisine") @capability("cuisines.write")
  op addCuisine(@body input: CuisineInput): { @statusCode _: 201; @body cuisine: Cuisine; } | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/cuisines/{code}") @get @behavior("get", "Cuisine") @capability("public")
  op getCuisine(@path code: string): Cuisine | Missing | Unauthorized | Forbidden;
  @route("/api/cuisines") @get @behavior("listPage", "Cuisine") @capability("public")
  op listCuisines(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): CuisinePage | Invalid | Unauthorized | Forbidden;
  @route("/api/cuisines/{code}") @delete @behavior("delete", "Cuisine") @capability("cuisines.write")
  op removeCuisine(@path code: string): { @statusCode _: 204; } | Missing | Conflict | Unauthorized | Forbidden;

  @entity
  @view("Recetas")
  model Recipe {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author: string;
    @minLength(1) @maxLength(80) title: string;
    @reference("Cuisine", "restrict") @minLength(2) @maxLength(20) cuisine: string;
    @minValue(1) @maxValue(50) servings: int32;
    vegetarian?: boolean = false;
    published?: boolean = false;
  }
  model RecipeInput {
    @minLength(1) @maxLength(80) title: string;
    @minLength(2) @maxLength(20) cuisine: string;
    @minValue(1) @maxValue(50) servings: int32;
    vegetarian?: boolean;
    published?: boolean;
  }
  model RecipeReplacement {
    @minLength(1) @maxLength(80) title: string;
    @minLength(2) @maxLength(20) cuisine: string;
    @minValue(1) @maxValue(50) servings: int32;
    vegetarian: boolean;
  }
  model RecipeChange {
    @minLength(1) @maxLength(80) title?: string;
    @minValue(1) @maxValue(50) servings?: int32;
  }
  model RecipePage { items: Recipe[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/recipes") @post @behavior("create", "Recipe") @capability("recipes.write")
  op createRecipe(@body input: RecipeInput): { @statusCode _: 201; @body recipe: Recipe; } | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{id}") @get @behavior("get", "Recipe") @capability("catalog.read")
  op getRecipe(@path id: int32): Recipe | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes") @get @behavior("listPage", "Recipe") @capability("catalog.read")
  op listRecipes(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): RecipePage | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{id}") @put @behavior("patchFields", "Recipe") @editFields("title,cuisine,servings,vegetarian") @capability("recipes.write")
  op replaceRecipe(@path id: int32, @body input: RecipeReplacement): Recipe | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Recipe") @editFields("title,servings") @capability("recipes.write")
  op changeRecipe(@path id: int32, @body input: RecipeChange): Recipe | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{id}/publish") @put @behavior("transition", "Recipe", "published") @transition("false", "true") @capability("recipes.write")
  op publishRecipe(@path id: int32): Recipe | Missing | Conflict | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{id}/unpublish") @put @behavior("transition", "Recipe", "published") @transition("true", "false") @capability("recipes.write")
  op unpublishRecipe(@path id: int32): Recipe | Missing | Conflict | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{id}") @delete @behavior("delete", "Recipe") @capability("recipes.write")
  op removeRecipe(@path id: int32): { @statusCode _: 204; } | Missing | Conflict | Invalid | Unauthorized | Forbidden;

  @entity
  @view("Reseñas")
  model Review {
    @publicIdentity @unique @serverIdentity id: int32;
    @reference("Recipe", "restrict") recipe: int32;
    @ownerIdentity("writes") @ownerOverride("recipes.moderate", "delete") @minLength(1) @maxLength(128) reviewer: string;
    @minValue(1) @maxValue(5) rating: int32;
    @minLength(1) @maxLength(400) text: string;
  }
  model ReviewInput {
    @minValue(1) @maxValue(5) rating: int32;
    @minLength(1) @maxLength(400) text: string;
  }
  model ReviewChange {
    @minValue(1) @maxValue(5) rating?: int32;
    @minLength(1) @maxLength(400) text?: string;
  }
  model ReviewPage { items: Review[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/recipes/{recipe}/reviews") @post @behavior("create", "Review") @capability("reviews.write")
  op addReview(@path @parentPath("recipe") recipe: int32, @body input: ReviewInput): { @statusCode _: 201; @body review: Review; } | Invalid | Missing | Unauthorized | Forbidden;
  @route("/api/recipes/{recipe}/reviews/{id}") @get @behavior("get", "Review") @capability("reviews.read")
  op getReview(@path @parentPath("recipe") recipe: int32, @path id: int32): Review | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/reviews") @get @behavior("listPage", "Review") @capability("reviews.read")
  op listReviews(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ReviewPage | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{recipe}/reviews") @get @behavior("queryPage", "Review") @queryOrder("id", "asc") @capability("reviews.read")
  op recipeReviews(@path @parentPath("recipe") recipe: int32, @query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ReviewPage | Invalid | Missing | Unauthorized | Forbidden;
  @route("/api/recipes/{recipe}/reviews/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Review") @editFields("rating,text") @capability("reviews.write")
  op changeReview(@path @parentPath("recipe") recipe: int32, @path id: int32, @body input: ReviewChange): Review | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/recipes/{recipe}/reviews/{id}") @delete @behavior("delete", "Review") @capability("reviews.write")
  op removeReview(@path @parentPath("recipe") recipe: int32, @path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // GEN-7: a private shopping list. Only the cook who added an item reads or
  // changes it; another cook's item is answered as missing, for reads and writes.
  @entity
  @view("Compras")
  model ShoppingItem {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity @minLength(1) @maxLength(128) shopper: string;
    @minLength(1) @maxLength(80) item: string;
    @minValue(1) @maxValue(99) quantity: int32;
    bought?: boolean = false;
  }
  model ShoppingInput { @minLength(1) @maxLength(80) item: string; @minValue(1) @maxValue(99) quantity: int32; }
  model ShoppingPage { items: ShoppingItem[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/shopping") @post @behavior("create", "ShoppingItem") @capability("pantry.write")
  op addShoppingItem(@body input: ShoppingInput): { @statusCode _: 201; @body item: ShoppingItem; } | Invalid | Unauthorized | Forbidden;
  @route("/api/shopping/{id}") @get @behavior("get", "ShoppingItem") @capability("pantry.read")
  op getShoppingItem(@path id: int32): ShoppingItem | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/shopping") @get @behavior("listPage", "ShoppingItem") @capability("pantry.read")
  op listShopping(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): ShoppingPage | Invalid | Unauthorized | Forbidden;
  @route("/api/shopping/{id}") @put @behavior("patchFields", "ShoppingItem") @editFields("item,quantity") @capability("pantry.write")
  op replaceShoppingItem(@path id: int32, @body input: ShoppingInput): ShoppingItem | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/shopping/{id}/bought") @put @behavior("transition", "ShoppingItem", "bought") @transition("false", "true") @capability("pantry.write")
  op markBought(@path id: int32): ShoppingItem | Missing | Conflict | Invalid | Unauthorized | Forbidden;
  @route("/api/shopping/{id}") @delete @behavior("delete", "ShoppingItem") @capability("pantry.write")
  op removeShoppingItem(@path id: int32): { @statusCode _: 204; } | Missing | Invalid | Unauthorized | Forbidden;

  // Kitchen tips: the same ownership composed with declared responses (body
  // envelopes, projections and a delete acknowledgment); a projected entity
  // stays API-only on the generated screen.
  @entity
  model Tip {
    @publicIdentity @unique @serverIdentity id: int32;
    @ownerIdentity("writes") @ownerOverride("recipes.moderate") @minLength(1) @maxLength(128) author: string;
    @minLength(1) @maxLength(200) text: string;
    pinned?: boolean = false;
  }
  model TipInput { @minLength(1) @maxLength(200) text: string; }
  model TipEnvelope { tip: TipInput; }
  model TipBody { tip: Tip; }
  model TipSummary { tip: { id: int32; text: string; }; }
  @route("/api/tips") @post @behavior("create", "Tip") @requestEnvelope("tip") @responseEnvelope("tip") @capability("recipes.write")
  op addTip(@body input: TipEnvelope): { @statusCode _: 201; @body result: TipBody; } | Invalid | Unauthorized | Forbidden;
  @route("/api/tips/{id}") @get @behavior("get", "Tip") @readResponse("tip", "id,text") @capability("catalog.read")
  op getTip(@path id: int32): TipSummary | Missing | Invalid | Unauthorized | Forbidden;
  model TipPage { items: Tip[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  @route("/api/tips") @get @behavior("listPage", "Tip") @capability("catalog.read")
  op listTips(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): TipPage | Invalid | Unauthorized | Forbidden;
  @route("/api/tips/{id}") @put @behavior("patchFields", "Tip") @editFields("text") @requestEnvelope("tip") @responseEnvelope("tip") @capability("recipes.write")
  op replaceTip(@path id: int32, @body input: TipEnvelope): TipBody | Missing | Invalid | Unauthorized | Forbidden;
  @route("/api/tips/{id}/pin") @put @behavior("transition", "Tip", "pinned") @transition("false", "true") @readResponse("tip", "id,text") @capability("recipes.write")
  op pinTip(@path id: int32): TipSummary | Missing | Conflict | Invalid | Unauthorized | Forbidden;
  @route("/api/tips/{id}") @delete @behavior("delete", "Tip") @capability("recipes.write")
  op removeTip(@path id: int32): { @statusCode _: 200; @body ack: { removed: true; }; } | Missing | Invalid | Unauthorized | Forbidden;

  @route("/health") @get @behavior("health", "Cuisine") @capability("public") op health(): Health;
}

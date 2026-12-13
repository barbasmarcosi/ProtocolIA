import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// S29 candidate derived from coffee-round1 (kept unchanged): the CoffeeMaker main
// menu (the six actions of UC1) is declared as @uiTask entries; domain semantics are identical.

@service(#{title:"CoffeeMaker 2.0 — task menu candidate"})
namespace CoffeePartial {
  @entity @view("Inventory") model Ingredient {
    @publicIdentity @unique @minLength(1) @maxLength(40) name:string;
    @minValue(0) @maxValue(2147483647) units:int32;
  }
  model IngredientInput { @minLength(1) @maxLength(40) name:string; @minValue(1) @maxValue(2147483647) units:int32; }
  model IngredientPage {items:Ingredient[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @entity @view("Recipes") @maxCardinality(3)
  model Recipe {
    @publicIdentity @unique @minLength(1) @maxLength(40) code:string;
    @minValue(1) @maxValue(2147483647) price:int32;
  }
  @entity @view("Ingredients per recipe")
  @uniqueTogether("recipeCode,ingredient")
  model RecipeIngredient {
    @publicIdentity @unique @minLength(1) @maxLength(40) lineCode:string;
    @reference("Recipe","restrict") @minLength(1) @maxLength(40) recipeCode:string;
    @reference("Ingredient","restrict") @minLength(1) @maxLength(40) ingredient:string;
    @minValue(1) @maxValue(2147483647) units:int32;
  }
  model RecipeIngredientInput {
    @minLength(1) @maxLength(40) lineCode:string;
    @minLength(1) @maxLength(40) ingredient:string;
    @minValue(1) @maxValue(2147483647) units:int32;
  }
  model RecipeRequest {
    @minLength(1) @maxLength(40) code:string;
    @minValue(1) @maxValue(2147483647) price:int32;
    @minItems(1) @maxItems(20) lines:RecipeIngredientInput[];
  }
  model RecipeIngredientRequest {
    @minLength(1) @maxLength(40) lineCode:string;
    @minLength(1) @maxLength(40) recipeCode:string;
    @minLength(1) @maxLength(40) ingredient:string;
    @minValue(1) @maxValue(2147483647) units:int32;
  }
  model RecipePage {items:Recipe[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  model RecipeIngredientPage {items:RecipeIngredient[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  model Health {status:string;}
  @error model Missing {@statusCode _:404;message:string;}
  @error model Invalid {@statusCode _:400;message:string;}
  @error model Conflict {@statusCode _:409;message:string;}
  @error model Unauthorized {@statusCode _:401;message:string;}
  @error model Forbidden {@statusCode _:403;message:string;}
  @route("/api/recipes")
  @post @behavior("create","Recipe")
  @createDetails("RecipeIngredient","recipeCode","lines")
  @capability("recipes.write")
  @uiTask("Agregar receta", 10) op createRecipe(@body input:RecipeRequest):
    {@statusCode _:201;@body result:Recipe;} | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/recipes/{code}")
  @get @behavior("get","Recipe") @capability("recipes.read")
  op getRecipe(@path code:string):Recipe | Missing | Unauthorized | Forbidden;
  @route("/api/recipes")
  @get @behavior("listPage","Recipe") @capability("recipes.read")
  op listRecipes(@query @minValue(1) @maxValue(50) limit?:int32=25,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0):
    RecipePage | Invalid | Unauthorized | Forbidden;
  @route("/api/recipe-ingredients")
  @post @behavior("create","RecipeIngredient") @capability("lines.write")
  op createRecipeIngredient(@body input:RecipeIngredientRequest):
    {@statusCode _:201;@body result:RecipeIngredient;} | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/recipe-ingredients/{lineCode}")
  @get @behavior("get","RecipeIngredient") @capability("lines.read")
  op getRecipeIngredient(@path lineCode:string):RecipeIngredient | Missing | Unauthorized | Forbidden;
  @route("/api/recipe-ingredients")
  @get @behavior("listPage","RecipeIngredient") @capability("lines.read")
  op listRecipeIngredients(@query @minValue(1) @maxValue(50) limit?:int32=25,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0):
    RecipeIngredientPage | Invalid | Unauthorized | Forbidden;
  @route("/api/recipe-lines/search")
  @get @behavior("queryPage","RecipeIngredient") @queryOrder("lineCode","asc") @capability("lines.read")
  op searchRecipeLines(@query @minValue(1) @maxValue(50) limit?:int32=25,
    @query @minValue(0) @maxValue(1000000) offset?:int32=0,
    @query @queryFilter("recipeCode","eq") recipeCode?:string):
    RecipeIngredientPage | Invalid | Unauthorized | Forbidden;
  @route("/api/ingredients") @post @behavior("create","Ingredient") @capability("ingredients.write")
  @uiTask("Agregar ingrediente", 70) op createIngredient(@body input:IngredientInput):{@statusCode _:201;@body result:Ingredient;} | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/ingredients/{name}") @get @behavior("get","Ingredient") @capability("ingredients.read")
  op getIngredient(@path name:string):Ingredient | Missing | Unauthorized | Forbidden;
  @route("/api/ingredients") @get @behavior("listPage","Ingredient") @capability("ingredients.read")
  op listIngredients(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):IngredientPage | Invalid | Unauthorized | Forbidden;
  model InventoryAddition { @minLength(1) @maxLength(40) ingredient:string; @minValue(1) @maxValue(2147483647) units:int32; }
  model InventoryUpdate { @minItems(1) @maxItems(20) additions:InventoryAddition[]; }
  model InventoryUpdated { @minValue(1) @maxValue(20) updated:int32; }
  @route("/api/inventory") @post @behavior("atomicBatchIncrement","Ingredient","units","additions") @capability("ingredients.write")
  @uiTask("Agregar inventario", 40) op addInventory(@body input:InventoryUpdate):InventoryUpdated | Invalid | Conflict | Unauthorized | Forbidden;
  model PurchaseRequest { @minLength(1) @maxLength(40) recipe:string; @minValue(0) @maxValue(2147483647) payment:int32; }
  model PurchaseResult { @minValue(0) @maxValue(2147483647) change:int32; }
  @error model PurchaseInvalid { @statusCode _:400; message:string; refund?:float64; }
  @error model PurchaseConflict { @statusCode _:409; message:string; refund?:float64; }
  @route("/api/beverage-orders") @post @behavior("atomicRelatedDecrement","Recipe") @relatedEffect("ingredient","units","units","price","payment","change") @capability("ingredients.write")
  @uiTask("Preparar bebida", 60) op purchase(@body input:PurchaseRequest):PurchaseResult | PurchaseInvalid | PurchaseConflict | Unauthorized | Forbidden;
  model RecipeEdit { @minValue(1) @maxValue(2147483647) price:int32; @minItems(1) @maxItems(20) lines:RecipeIngredientInput[]; }
  model RecipeDeletion { @minItems(1) @maxItems(20) codes:string[]; }
  @route("/api/recipes/delete") @post @behavior("ownedCollectionDelete","Recipe","codes") @capability("recipes.write")
  @uiTask("Eliminar recetas", 20) op deleteRecipes(@body input:RecipeDeletion):{@statusCode _:204;} | Invalid | Missing | Conflict | Unauthorized | Forbidden;
  @route("/api/recipes/{code}") @put @behavior("ownedCollectionReplace","Recipe") @capability("recipes.write")
  @uiTask("Editar receta", 30) op editRecipe(@path code:string,@body input:RecipeEdit):Recipe | Invalid | Missing | Conflict | Unauthorized | Forbidden;
  @route("/health") @get @behavior("health","Recipe") @capability("public")
  op health():Health;
}

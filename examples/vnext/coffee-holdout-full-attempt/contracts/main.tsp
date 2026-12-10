import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;

@service(#{title:"CoffeeMaker 2.0 — all use-case server contract attempt"})
namespace CoffeeFullAttempt {
  @entity @view("Inventory") model Ingredient {
    @publicIdentity @unique @minLength(1) @maxLength(40) name:string;
    @minValue(0) @maxValue(2147483647) units:int32;
  }
  model IngredientInput { @minLength(1) @maxLength(40) name:string; @minValue(1) @maxValue(2147483647) units:int32; }
  model IngredientPage {items:Ingredient[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
  @entity @view("Recipes")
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
  op createRecipe(@body input:RecipeRequest):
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
  @route("/api/ingredients") @post @behavior("create","Ingredient") @capability("ingredients.write")
  op createIngredient(@body input:IngredientInput):{@statusCode _:201;@body result:Ingredient;} | Invalid | Conflict | Unauthorized | Forbidden;
  @route("/api/ingredients/{name}") @get @behavior("get","Ingredient") @capability("ingredients.read")
  op getIngredient(@path name:string):Ingredient | Missing | Unauthorized | Forbidden;
  @route("/api/ingredients") @get @behavior("listPage","Ingredient") @capability("ingredients.read")
  op listIngredients(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):IngredientPage | Invalid | Unauthorized | Forbidden;
  // Unbound requirements remain explicit; no fake CRUD annotation.
  model RecipeEdit { @minValue(1) @maxValue(2147483647) price:int32; @minItems(1) @maxItems(20) lines:RecipeIngredientInput[]; }
  model RecipeDeletion { @minItems(1) codes:string[]; }
  model InventoryAddition { ingredient:string; @minValue(1) @maxValue(2147483647) units:int32; }
  model InventoryUpdate { additions:InventoryAddition[]; }
  model BeverageOrder { recipe:string; @minValue(0) payment:int32; }
  model BeverageResult { change:int32; message:string; }
  @error model PaymentRejected {@statusCode _:409;message:string;refund:numeric;}
  model Menu { actions:string[]; }
  @route("/api/menu") @get op menu():Menu;
  @route("/api/recipes/delete") @post op deleteRecipes(@body input:RecipeDeletion):{@statusCode _:204;}|Invalid|Missing|Conflict|Unauthorized|Forbidden;
  @route("/api/recipes/{code}") @put op editRecipe(@path code:string,@body input:RecipeEdit):Recipe|Invalid|Missing|Conflict|Unauthorized|Forbidden;
  @route("/api/inventory") @post op addInventory(@body input:InventoryUpdate):IngredientPage|Invalid|Conflict|Unauthorized|Forbidden;
  @route("/api/beverage-orders") @post op orderBeverage(@body input:BeverageOrder):BeverageResult|Invalid|Missing|PaymentRejected|Unauthorized|Forbidden;
  @route("/health") @get @behavior("health","Recipe") @capability("public")
  op health():Health;
}

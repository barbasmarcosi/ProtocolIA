import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"CoffeeMaker — isolated ingredient witness"}) namespace CoffeeIngredient {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 model Health {status:string;}
 @entity model Ingredient { @publicIdentity @unique @minLength(1) @maxLength(40) name:string; @minValue(0) @maxValue(2147483647) units:int32; }
 model IngredientInput {@minLength(1) @maxLength(40) name:string; @minValue(1) @maxValue(2147483647) units:int32;}
 model IngredientPage {items:Ingredient[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
 @route("/api/ingredients") @post @behavior("create","Ingredient") @capability("ingredients.write") op createIngredient(@body input:IngredientInput):{@statusCode _:201;@body result:Ingredient;}|Invalid|Conflict|Unauthenticated|Forbidden;
 @route("/api/ingredients/{name}") @get @behavior("get","Ingredient") @capability("ingredients.read") op getIngredient(@path name:string):Ingredient|Missing|Unauthenticated|Forbidden;
 @route("/api/ingredients") @get @behavior("listPage","Ingredient") @capability("ingredients.read") op listIngredient(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):IngredientPage|Invalid|Unauthenticated|Forbidden;
 
 @route("/health") @get @behavior("health","Ingredient") @capability("public") op health():Health;
}

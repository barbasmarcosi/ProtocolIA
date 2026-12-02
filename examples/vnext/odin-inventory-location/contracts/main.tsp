import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Instrument inventory — external requirements pilot"})
namespace InstrumentInventory {
@entity @view("Category") model Category { @publicIdentity @unique @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(120) name:string;
@minLength(1) @maxLength(300) description:string;  }
model CategoryRequest { @minLength(1) @maxLength(40) code:string; @minLength(1) @maxLength(120) name:string;
@minLength(1) @maxLength(300) description:string; }
model CategoryPage {items:Category[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
@entity @view("Item") model Item { @publicIdentity @unique @minLength(1) @maxLength(40) sku:string; @minLength(1) @maxLength(120) name:string;
@minLength(1) @maxLength(300) description:string; @reference("Category","restrict") @minLength(1) @maxLength(40) categoryCode:string; @maxLength(120) storageLocation?:string | null; }
model ItemRequest { @minLength(1) @maxLength(40) sku:string; @minLength(1) @maxLength(120) name:string;
@minLength(1) @maxLength(300) description:string; @minLength(1) @maxLength(40) categoryCode:string; @maxLength(120) storageLocation?:string | null;}
model ItemPage {items:Item[]; @minValue(1) @maxValue(50) limit:int32; @minValue(0) offset:int32; @minValue(0) total:int32;}
@error model BadRequest { @statusCode _:400; message:string;}
@error model Unauthorized { @statusCode _:401; message:string;}
@error model Forbidden { @statusCode _:403; message:string;}
@error model NotFound { @statusCode _:404; message:string;}
@error model Conflict { @statusCode _:409; message:string;}
@route("/api/categories") @post @behavior("create","Category") @capability("inventory.write") op createCategory(@body input:CategoryRequest): {@statusCode _:201; @body item:Category;} | BadRequest | Unauthorized | Forbidden | Conflict;
@route("/api/categories/{code}") @get @behavior("get","Category") @capability("inventory.read") op getCategory(@path code:string): Category | NotFound | Unauthorized | Forbidden;
@route("/api/categories") @get @behavior("listPage","Category") @capability("inventory.read") op listCategory(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):CategoryPage | BadRequest | Unauthorized | Forbidden;
@route("/api/categories/{code}") @delete @behavior("delete","Category") @capability("inventory.write") op deleteCategory(@path code:string):{@statusCode _:204;} | NotFound | Conflict | Unauthorized | Forbidden;
@route("/api/items") @post @behavior("create","Item") @capability("inventory.write") op createItem(@body input:ItemRequest): {@statusCode _:201; @body item:Item;} | BadRequest | Unauthorized | Forbidden | Conflict;
@route("/api/items/{sku}") @get @behavior("get","Item") @capability("inventory.read") op getItem(@path sku:string): Item | NotFound | Unauthorized | Forbidden;
@route("/api/items") @get @behavior("listPage","Item") @capability("inventory.read") op listItem(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ItemPage | BadRequest | Unauthorized | Forbidden;
@route("/api/items/{sku}") @delete @behavior("delete","Item") @capability("inventory.write") op deleteItem(@path sku:string):{@statusCode _:204;} | NotFound | Conflict | Unauthorized | Forbidden;
model Reclassify { @minLength(1) @maxLength(40) expected:string; @minLength(1) @maxLength(40) categoryCode:string; }
@route("/api/items/{sku}/category") @patch @behavior("reassignReference","Item","categoryCode","categoryCode") @audit("categoryCode") @capability("inventory.assign")
op reclassify(@path sku:string,@body input:Reclassify):Item | NotFound | Conflict | BadRequest | Unauthorized | Forbidden;
@route("/api/items/search") @get @behavior("queryPage","Item") @queryOrder("sku","asc") @capability("inventory.read")
op searchItems(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0,@query @queryFilter("categoryCode","eq") categoryCode?:string):ItemPage | BadRequest | Unauthorized | Forbidden;
model Health {status:string;}
@route("/health") @get @behavior("health","Category") @capability("public") op health():Health;
model CategorynameChange { @minLength(1) @maxLength(120) expected:string; @minLength(1) @maxLength(120) name:string; }
@route("/api/categories/{code}/name") @patch @behavior("patchFields","Category","name","name") @audit("name") @capability("inventory.write")
op changeCategoryname(@path code:string,@body input:CategorynameChange):Category | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
model CategorydescriptionChange { @minLength(1) @maxLength(300) expected:string; @minLength(1) @maxLength(300) description:string; }
@route("/api/categories/{code}/description") @patch @behavior("patchFields","Category","description","description") @audit("description") @capability("inventory.write")
op changeCategorydescription(@path code:string,@body input:CategorydescriptionChange):Category | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
model ItemnameChange { @minLength(1) @maxLength(120) expected:string; @minLength(1) @maxLength(120) name:string; }
@route("/api/items/{sku}/name") @patch @behavior("patchFields","Item","name","name") @audit("name") @capability("inventory.write")
op changeItemname(@path sku:string,@body input:ItemnameChange):Item | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
model ItemdescriptionChange { @minLength(1) @maxLength(300) expected:string; @minLength(1) @maxLength(300) description:string; }
@route("/api/items/{sku}/description") @patch @behavior("patchFields","Item","description","description") @audit("description") @capability("inventory.write")
op changeItemdescription(@path sku:string,@body input:ItemdescriptionChange):Item | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
model ItemLocationChange { @maxLength(120) expected:string | null; @maxLength(120) storageLocation:string | null; }
@route("/api/items/{sku}/location") @patch @behavior("patchFields","Item","storageLocation","storageLocation") @audit("storageLocation") @capability("inventory.write")
op changeItemLocation(@path sku:string,@body input:ItemLocationChange):Item | NotFound | BadRequest | Conflict | Unauthorized | Forbidden;
}

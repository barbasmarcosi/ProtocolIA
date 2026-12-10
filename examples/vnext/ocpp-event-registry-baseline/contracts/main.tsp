import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// Deliberately reduced native registry baseline; not frozen normalized wire.
@service(#{title:"Charging event registry baseline"})
namespace ChargingRegistry {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 model Health {status:string;}
 @entity model Station {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @minLength(1) @maxLength(120) name:string;
 }
 @entity @uniqueTogether("station,transaction_id,seq") model ChargeEvent {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @reference("Station","restrict") @minLength(1) @maxLength(40) station:string;
  @minLength(1) @maxLength(40) transaction_id:string;
  @minValue(0) @maxValue(255) seq:int32;
  @minValue(0) @maxValue(2) kind:int32;
  @encode(string) @exactDecimal(10,0,"0","4102444800") timestamp:decimal;
  @encode(string) @exactDecimal(16,0,"0","1000000000000000") wh:decimal;
  @minValue(0) @maxValue(1) offline:int32;
 }
 model StationPage {items:Station[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/stations/{id}") @get @behavior("get","Station") @capability("stations.read") op getStation(@path id:string):Station | Missing | Unauthenticated | Forbidden;
 @route("/api/stations") @get @behavior("listPage","Station") @capability("stations.read") op listStation(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):StationPage | Invalid | Unauthenticated | Forbidden;
 model ChargeEventPage {items:ChargeEvent[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/charge-events/{id}") @get @behavior("get","ChargeEvent") @capability("events.read") op getChargeEvent(@path id:string):ChargeEvent | Missing | Unauthenticated | Forbidden;
 @route("/api/charge-events") @get @behavior("listPage","ChargeEvent") @capability("events.read") op listChargeEvent(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):ChargeEventPage | Invalid | Unauthenticated | Forbidden;
 model EventInput { @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) event_id:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) transaction_id:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) seq:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) kind:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) timestamp:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) wh:string; @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) offline:string; }
 model EventRow { @minLength(1) @maxLength(40) transaction_id:string; @minLength(1) @maxLength(40) seq:string; @minLength(1) @maxLength(40) kind:string; @minLength(1) @maxLength(40) timestamp:string; @minLength(1) @maxLength(40) wh:string; @minLength(1) @maxLength(40) offline:string; }
 model EventEffects {event:EventRow;}
 model EventResult {@pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string; effects:EventEffects;}
 @route("/api/record-event") @post @behavior("atomicCommand","ChargeEvent") @capability("events.command") @atomicCommand("{\"version\":\"atomic-command/create-v1\",\"name\":\"record_event\",\"scopeEntity\":\"Station\",\"parameters\":[{\"name\":\"event_id\",\"type\":\"id\"},{\"name\":\"transaction_id\",\"type\":\"id\"},{\"name\":\"seq\",\"type\":\"int\",\"min\":\"0\",\"max\":\"255\"},{\"name\":\"kind\",\"type\":\"int\",\"min\":\"0\",\"max\":\"2\"},{\"name\":\"timestamp\",\"type\":\"int\",\"min\":\"0\",\"max\":\"4102444800\"},{\"name\":\"wh\",\"type\":\"int\",\"min\":\"0\",\"max\":\"1000000000000000\"},{\"name\":\"offline\",\"type\":\"int\",\"min\":\"0\",\"max\":\"1\"}],\"resources\":[{\"alias\":\"event\",\"entity\":\"ChargeEvent\",\"scope\":\"station\",\"parameter\":\"event_id\",\"fields\":[\"transaction_id\",\"seq\",\"kind\",\"timestamp\",\"wh\",\"offline\"]}],\"links\":[],\"guards\":[],\"effects\":[{\"row\":\"event\",\"field\":\"transaction_id\",\"value\":{\"op\":\"param\",\"name\":\"transaction_id\"}},{\"row\":\"event\",\"field\":\"seq\",\"value\":{\"op\":\"param\",\"name\":\"seq\"}},{\"row\":\"event\",\"field\":\"kind\",\"value\":{\"op\":\"param\",\"name\":\"kind\"}},{\"row\":\"event\",\"field\":\"timestamp\",\"value\":{\"op\":\"param\",\"name\":\"timestamp\"}},{\"row\":\"event\",\"field\":\"wh\",\"value\":{\"op\":\"param\",\"name\":\"wh\"}},{\"row\":\"event\",\"field\":\"offline\",\"value\":{\"op\":\"param\",\"name\":\"offline\"}}],\"creation\":{\"anchor\":\"event\"}}")
 op recordEvent(@body input:EventInput):EventResult | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 @route("/health") @get @behavior("health","Station") @capability("public") op health():Health;
}

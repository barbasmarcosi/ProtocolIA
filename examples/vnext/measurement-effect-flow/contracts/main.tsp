import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{title:"Bounded measurement effect flow"})
namespace Measurement {
 @error model Invalid {@statusCode _:400;message:string;}
 @error model Unauthenticated {@statusCode _:401;message:string;}
 @error model Forbidden {@statusCode _:403;message:string;}
 @error model Missing {@statusCode _:404;message:string;}
 @error model Conflict {@statusCode _:409;message:string;}
 model Health {status:string;}
 @entity model Site {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @minLength(1) @maxLength(120) name:string;
 }
 @entity model Aggregate {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @reference("Site","restrict") @minLength(1) @maxLength(40) site:string;
  @minValue(0) @maxValue(20) units:int32;
  @minValue(0) @maxValue(2147483647) revision:int32;
  @minValue(0) @maxValue(1) access_enabled:int32;
  @minValue(0) @maxValue(3) access_level:int32;
  @minLength(1) @maxLength(40) operator:string;
  @minLength(1) @maxLength(40) delegate:string;
  @minValue(0) @maxValue(1) blocked:int32;
 }
 @entity model Meter {
  @publicIdentity @unique @minLength(1) @maxLength(40) id:string;
  @reference("Site","restrict") @minLength(1) @maxLength(40) site:string;
  @reference("Aggregate","restrict") @minLength(1) @maxLength(40) summary:string;
  @minValue(0) @maxValue(100) units:int32;
  @minValue(0) @maxValue(2147483647) revision:int32;
  @minValue(0) @maxValue(1) access_enabled:int32;
  @minValue(0) @maxValue(3) access_level:int32;
 }
 model SitePage {items:Site[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/sites/{id}") @get @behavior("get","Site") @capability("sites.read")
 op getSite(@path id:string):Site | Missing | Unauthenticated | Forbidden;
 @route("/api/sites") @get @behavior("listPage","Site") @capability("sites.read")
 op listSite(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):SitePage | Invalid | Unauthenticated | Forbidden;
 model AggregatePage {items:Aggregate[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/aggregates/{id}") @get @behavior("get","Aggregate") @capability("aggregates.read")
 op getAggregate(@path id:string):Aggregate | Missing | Unauthenticated | Forbidden;
 @route("/api/aggregates") @get @behavior("listPage","Aggregate") @capability("aggregates.read")
 op listAggregate(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):AggregatePage | Invalid | Unauthenticated | Forbidden;
 model MeterPage {items:Meter[];@minValue(1) @maxValue(50) limit:int32;@minValue(0) offset:int32;@minValue(0) total:int32;}
 @route("/api/meters/{id}") @get @behavior("get","Meter") @capability("meters.read")
 op getMeter(@path id:string):Meter | Missing | Unauthenticated | Forbidden;
 @route("/api/meters") @get @behavior("listPage","Meter") @capability("meters.read")
 op listMeter(@query @minValue(1) @maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):MeterPage | Invalid | Unauthenticated | Forbidden;
 model Input {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) meter_id:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) summary_id:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) delta:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) expected_source:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) expected_sink:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) revision_source:string;
  @pattern("^(0|-?[1-9][0-9]*)$") @minLength(1) @maxLength(32) revision_sink:string;
 }
 model UnitsEffect {@minLength(1) @maxLength(40) units:string; @minLength(1) @maxLength(40) revision:string;}
 model Effects {producer:UnitsEffect;consumer:UnitsEffect;}
 model Result {
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string;
  @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string;
  effects:Effects;
 }
 @route("/api/record-measurement") @post @behavior("atomicCommand","Meter") @capability("measurements.command")
 @atomicCommand("{\"version\":\"atomic-command/effect-flow-v1\",\"name\":\"record_measurement\",\"scopeEntity\":\"Site\",\"parameters\":[{\"name\":\"meter_id\",\"type\":\"id\"},{\"name\":\"summary_id\",\"type\":\"id\"},{\"name\":\"delta\",\"type\":\"int\",\"min\":\"-20\",\"max\":\"20\"},{\"name\":\"expected_source\",\"type\":\"int\",\"min\":\"0\",\"max\":\"100\"},{\"name\":\"expected_sink\",\"type\":\"int\",\"min\":\"0\",\"max\":\"20\"},{\"name\":\"revision_source\",\"type\":\"int\",\"min\":\"0\",\"max\":\"2147483647\"},{\"name\":\"revision_sink\",\"type\":\"int\",\"min\":\"0\",\"max\":\"2147483647\"}],\"resources\":[{\"alias\":\"producer\",\"entity\":\"Meter\",\"scope\":\"site\",\"parameter\":\"meter_id\",\"fields\":[\"summary\",\"units\",\"revision\",\"access_enabled\",\"access_level\"]},{\"alias\":\"consumer\",\"entity\":\"Aggregate\",\"scope\":\"site\",\"parameter\":\"summary_id\",\"fields\":[\"units\",\"revision\",\"operator\",\"access_enabled\",\"access_level\",\"delegate\",\"blocked\"]}],\"links\":[{\"from\":\"producer\",\"field\":\"summary\",\"to\":\"consumer\"}],\"guards\":[{\"op\":\"ne\",\"a\":{\"op\":\"param\",\"name\":\"delta\"},\"b\":{\"op\":\"integer\",\"value\":\"0\"}}],\"effects\":[{\"row\":\"producer\",\"field\":\"units\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"producer\",\"field\":\"units\"},\"b\":{\"op\":\"param\",\"name\":\"delta\"}}},{\"row\":\"consumer\",\"field\":\"units\",\"value\":{\"op\":\"add\",\"a\":{\"op\":\"effect_result\",\"row\":\"producer\",\"field\":\"units\"},\"b\":{\"op\":\"field\",\"row\":\"producer\",\"field\":\"units\"}}}],\"postconditions\":[{\"op\":\"lte\",\"a\":{\"op\":\"final_field\",\"row\":\"consumer\",\"field\":\"units\"},\"b\":{\"op\":\"integer\",\"value\":\"15\"}},{\"op\":\"eq\",\"a\":{\"op\":\"final_field\",\"row\":\"producer\",\"field\":\"units\"},\"b\":{\"op\":\"add\",\"a\":{\"op\":\"field\",\"row\":\"producer\",\"field\":\"units\"},\"b\":{\"op\":\"param\",\"name\":\"delta\"}}}],\"concurrency\":{\"mode\":\"compare-state-and-revision\",\"expectations\":[{\"row\":\"producer\",\"field\":\"units\",\"parameter\":\"expected_source\"},{\"row\":\"consumer\",\"field\":\"units\",\"parameter\":\"expected_sink\"}],\"revisions\":[{\"row\":\"producer\",\"field\":\"revision\",\"parameter\":\"revision_source\"},{\"row\":\"consumer\",\"field\":\"revision\",\"parameter\":\"revision_sink\"}]},\"idempotency\":{\"identity\":\"scope-command\",\"equivalence\":\"actor-operation-payload\",\"onRepeat\":\"replay\",\"onFailure\":\"release\"},\"collectionInvariants\":[{\"kind\":\"sum\",\"child\":\"producer\",\"parent\":\"consumer\",\"reference\":\"summary\",\"field\":\"units\",\"maxRows\":4,\"min\":\"0\",\"max\":\"15\"}],\"authorization\":{\"mode\":\"related-actor\",\"bindings\":[{\"row\":\"consumer\",\"field\":\"operator\",\"alternatives\":[\"delegate\"]}],\"stateConditions\":[{\"row\":\"consumer\",\"field\":\"access_enabled\",\"op\":\"eq\",\"value\":\"1\"},{\"row\":\"producer\",\"field\":\"access_enabled\",\"op\":\"eq\",\"value\":\"1\"}],\"statePolicy\":{\"op\":\"and\",\"args\":[{\"op\":\"or\",\"args\":[{\"row\":\"consumer\",\"field\":\"access_level\",\"op\":\"gte\",\"value\":\"2\"},{\"row\":\"producer\",\"field\":\"access_level\",\"op\":\"gte\",\"value\":\"2\"}]},{\"op\":\"not\",\"arg\":{\"row\":\"consumer\",\"field\":\"blocked\",\"op\":\"eq\",\"value\":\"1\"}}]},\"reads\":\"authorized-graph\"}}")
 op recordMeasurement(@body input:Input):Result | Invalid | Unauthenticated | Forbidden | Missing | Conflict;
 @route("/health") @get @behavior("health","Site") @capability("public")
 op health():Health;
}

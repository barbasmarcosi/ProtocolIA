import test from "node:test";
import assert from "node:assert/strict";
import {bindIntegerAssignment,bindIntegerAdjustment} from "../../packages/adapters/integer-effect.mjs";
import {integerBinaryRange} from "../../packages/adapters/integer-expression.mjs";
import {bindRowCreate,bindRowDelete,bindRowAssignment} from "../../packages/adapters/row-effect.mjs";
import {planEffectOrder} from "../../packages/adapters/effect-composition.mjs";
import {compileAtomicCommand,bindAtomicCommand} from "../../packages/adapters/atomic-command.mjs";
import {bindProjectionSum,planProjectionDataflow} from "../../packages/adapters/projection-dataflow.mjs";
import {integerCollectionBody} from "../../packages/adapters/batch-increment.mjs";
const int=(lo,hi)=>({type:"int",lo:BigInt(lo),hi:BigInt(hi)});
test("scalar and collection integer effects share one serializable assignment representation",()=>{
 const target=int(0,100),amount=int(1,20);
 for(const [direction,op,guard] of [["increment","add",{op:"lte",endpoint:"max",bound:"100"}],["decrement","sub",{op:"gte",endpoint:"min",bound:"0"}]]){
  const delta=bindIntegerAdjustment({resource:"Stock",field:"units",min:0,max:100,amountMax:20,direction});
  assert.deepEqual(delta.effect,bindIntegerAssignment({resource:"Stock",field:"units",target,value:integerBinaryRange(op,target,amount)}));
  assert.deepEqual(delta.guard,guard);
  assert.deepEqual(delta.expression,{op,a:{op:"current-field"},b:{op:"row-amount"}});
  assert.deepEqual(JSON.parse(JSON.stringify(delta.effect)),delta.effect);
  assert.equal(delta.effect.onViolation,"reject-transaction");
  assert.equal(delta.effect.evaluation,"locked-state");
 }
});
test("guarded positive adjustment exactly matches target invariant, without clamping",()=>{
 for(let min=0;min<=4;min++)for(let max=min;max<=8;max++){
  for(const direction of ["increment","decrement"]){
   const p=bindIntegerAdjustment({resource:"Item",field:"quantity",min,max,amountMax:8,direction});
   for(let old=min;old<=max;old++)for(let amount=1;amount<=8;amount++){
    const next=direction==="increment"?old+amount:old-amount;
    const allowed=p.guard.op==="lte"?old<=Number(p.guard.bound)-amount:old>=Number(p.guard.bound)+amount;
    assert.equal(allowed,next>=min&&next<=max);
    assert.ok(BigInt(next)>=BigInt(p.effect.result.min)&&BigInt(next)<=BigInt(p.effect.result.max));
   }
  }
 }
 const big=bindIntegerAdjustment({resource:"Part",field:"qty",min:0,max:2147483647,amountMax:2147483647,direction:"increment"});
 assert.equal(big.effect.result.max,"4294967294");assert.equal(big.guard.bound,"2147483647");
 for(const b of [{min:-1},{max:2147483648},{min:101},{amountMax:0},{direction:"overwrite"},{field:"x;drop"}]){
  assert.throws(()=>bindIntegerAdjustment({resource:"Stock",field:"units",min:0,max:100,amountMax:20,direction:"increment",...b}));
 }
 assert.throws(()=>bindIntegerAssignment({resource:"Stock",field:"units",target:int(0,100),value:{type:"text"}}));
});
test("existing SQL lowering uses the same bound destination and directional guard",()=>{
 const key={name:"code",type:"string",unique:true,required:true,nullable:false,minLength:1,maxLength:40};
 const value={name:"units",type:"int32",unique:false,required:true,nullable:false,min:3,max:100};
 const wire={key:"key",amount:"delta",maxRows:20,amountMax:10};
 const sql=direction=>integerCollectionBody({entity:{name:"Stock"},key,value,wire,direction});
 assert.ok(sql("increment").includes('UPDATE public."stock" SET "units"="units"+amount::integer WHERE "code"=item->>\'key\' AND "units"<=(100::bigint-amount)'));
 assert.ok(sql("decrement").includes('UPDATE public."stock" SET "units"="units"-amount::integer WHERE "code"=item->>\'key\' AND "units">=(3::bigint+amount)'));
});

test("row existence effects have closed destinations, sources and cardinality",()=>{
 const single={resource:"Asset",fields:["id","scope","value"],source:"bound-values",maxRows:1};
 const many={resource:"Part",fields:["assetId","id","units"],source:"input-rows",maxRows:20};
 const del={resource:"Part",field:"assetId",selector:"owned-reference",maxRows:20};
 assert.deepEqual(bindRowCreate(single),{kind:"create",destination:{resource:"Asset"},fields:single.fields,source:"bound-values",maxRows:1,evaluation:"locked-state",onViolation:"reject-transaction"});
 assert.deepEqual(bindRowDelete(del),{kind:"delete",destination:{resource:"Part"},selection:{kind:"owned-reference",field:"assetId"},maxRows:20,evaluation:"locked-state",onViolation:"reject-transaction"});
 assert.equal(bindRowCreate(many).maxRows,20);
 assert.equal(bindRowDelete({resource:"Asset",field:"id",selector:"identity",maxRows:1}).maxRows,1);
 const bound=bindRowCreate(many);many.fields.push("extra");assert.equal(bound.fields.length,3);
 for(const bad of [{...single,maxRows:2},{...single,fields:["id","id"]},{...single,fields:["bad;drop"]},{...single,source:"sql"},{...single,sql:"select 1"},{...many,maxRows:101}])assert.throws(()=>bindRowCreate(bad));
 for(const bad of [{...del,selector:"all"},{...del,selector:"identity"},{...del,maxRows:0},{...del,field:"id;drop"},{...del,where:"true"}])assert.throws(()=>bindRowDelete(bad));
});

test("effect ordering is deterministic, explicit and rejects cycles or unordered writes",()=>{
 const update=bindRowAssignment({resource:"Assembly",fields:["price"],source:"input-fields"});
 const remove=bindRowDelete({resource:"Part",field:"assemblyId",selector:"owned-reference",maxRows:20});
 const add=bindRowCreate({resource:"Part",fields:["assemblyId","id"],source:"input-rows",maxRows:20});
 const a={id:"header",effect:update,after:[]},b={id:"remove",effect:remove,after:["header"]},c={id:"create",effect:add,after:["remove"]};
 const expected=planEffectOrder([a,b,c]);
 assert.deepEqual(expected.steps.map(s=>s.id),["header","remove","create"]);
 for(const order of [[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]])assert.deepEqual(planEffectOrder(order),expected);
 assert.deepEqual(JSON.parse(JSON.stringify(expected)),expected);
 assert.throws(()=>planEffectOrder([a,{...b,after:["create"]},c]),/Cyclic/);
 assert.throws(()=>planEffectOrder([a,b,{...c,after:["unknown"]}]),/Unknown transaction dependency/);
 assert.throws(()=>planEffectOrder([a,b,{...c,after:["header"]}]),/Unordered transaction writes/);
 assert.throws(()=>planEffectOrder([a,{...b,id:"header"}]),/Invalid transaction step/);
 assert.throws(()=>planEffectOrder([{...a,effect:{...update,onViolation:"continue"}}]),/policy/);
 assert.throws(()=>planEffectOrder([{...a,effect:{...update,sql:"UPDATE anything"}}]),/malformed/);
 assert.throws(()=>planEffectOrder([{...a,effect:{...update,maxRows:2}}]),/malformed/);
 const copy=planEffectOrder([a,b,c]);a.effect.fields.push("other");assert.deepEqual(copy.steps[0].effect.fields,["price"]);
});

test("projection dataflow binds typed aggregate outputs before writes",()=>{
 const output={column:"amount",min:"-3",max:"7",maxRows:"4"};
 const producer={id:"allocation",outputs:[output],reads:[]};
 const source=bindProjectionSum({producer:producer.id,...output});
 assert.deepEqual(source,{producer:"allocation",column:"amount",type:"int",min:"-12",max:"28"});
 const consumer={id:"posting",outputs:[{...output,min:"0"}],reads:[{parameter:"total",source}]};
 const p=planProjectionDataflow([producer,consumer]);
 assert.deepEqual(p.steps.map(s=>s.after),[[],["allocation"]]);
 assert.deepEqual(p.steps[1].reads,[{parameter:"total",source}]);
 assert.equal(p.phase,"before-writes");assert.equal(p.onViolation,"reject-transaction");
 assert.deepEqual(JSON.parse(JSON.stringify(p)),p);
 assert.throws(()=>planProjectionDataflow([consumer,producer]),/forward/);
 assert.throws(()=>planProjectionDataflow([producer,{...consumer,reads:[{parameter:"total",source:{...source,max:"27"}}]}]),/mismatch/);
 assert.throws(()=>planProjectionDataflow([producer,{...consumer,reads:[{parameter:"total",source:{...source,type:"text"}}]}]),/read/);
 assert.throws(()=>planProjectionDataflow([producer,{...consumer,reads:[{parameter:"total",source:{...source,column:"unknown"}}]}]),/forward/);
 assert.throws(()=>bindProjectionSum({producer:"allocation",...output,max:"1000000000000000000000000000000"}),/bound/);
 assert.throws(()=>bindProjectionSum({producer:"allocation",...output,min:"-0"}),/integer/);
 const wide={...producer,outputs:[{...output,max:"1000000000000000000000000000000"}]};
 assert.equal(planProjectionDataflow([wide]).steps.length,1);
 assert.throws(()=>planProjectionDataflow([wide,consumer]),/bound/);
 for(let min=-3;min<=3;min++)for(let max=min;max<=4;max++)for(let n=1;n<=5;n++){
  const r=bindProjectionSum({producer:"stage",column:"amount",min:String(min),max:String(max),maxRows:String(n)});
  assert.equal(BigInt(r.min),BigInt(Math.min(0,min*n)));
  assert.equal(BigInt(r.max),BigInt(Math.max(0,max*n)));
 }
});

test("written effect references remain native-only, bounded and cross-row",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"}]}));
 const spec={version:"atomic-effect-flow/v1",name:"flow",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}]};
 const p=compileAtomicCommand(spec);
 assert.deepEqual(p.lockOrder,["sink","source"]);assert.deepEqual(p.writeOrder,["source","sink"]);
 assert.ok(p.ddl.indexOf('UPDATE public."source"')<p.ddl.indexOf('next_1:=(w_source."units")'));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.version="atomic-command/v0");
 reject(x=>x.effects.reverse());
 reject(x=>x.effects[1].value.row="unknown");
 reject(x=>x.effects[1].value.field="unknown");
 reject(x=>x.effects[0].value={op:"effect_result",row:"source",field:"units"});
 reject(x=>x.guards[0].a=x.effects[1].value);
 reject(x=>x.effects[1].value=literal);
 reject(x=>x.effects[1].value.sql="SELECT 1");
 reject(x=>{x.resources[0].fields.push({name:"second",type:"int",min:"0",max:"100"});x.effects.push({row:"source",field:"second",value:{op:"effect_result",row:"sink",field:"units"}});});
 reject(x=>x.resources[0].fields[0]={name:"units",type:"enum",values:["a","b"]});
 assert.throws(()=>bindAtomicCommand([],{...spec,scopeEntity:"Scope",links:[]},"Source"),/Unsupported logical command/);
});

test("postconditions observe persisted final state only after all writes",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"}]}));
 const final={op:"final_field",row:"sink",field:"units"};
 const spec={version:"atomic-effect-flow/v1",name:"post",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 postconditions:[{op:"eq",a:final,b:literal}]};
 const p=compileAtomicCommand(spec),lastWrite=p.ddl.lastIndexOf('UPDATE public."sink"'),reRead=p.ddl.indexOf('SELECT * INTO w_sink'),check=p.ddl.lastIndexOf('POSTCONDITION_FAILED'),seal=p.ddl.indexOf('INSERT INTO public.pia_atomic_command_outcome');
 assert.ok(lastWrite<reRead&&reRead<check&&check<seal);
 assert.ok(p.ddl.includes('w_sink."units" IS NOT DISTINCT FROM next_1'));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.postconditions=[]);
 reject(x=>x.postconditions[0].a=literal);
 reject(x=>x.postconditions[0].a.row="unknown");
 reject(x=>x.postconditions[0].a.field="unknown");
 reject(x=>x.postconditions[0].a={op:"effect_result",row:"source",field:"units"});
 reject(x=>x.postconditions[0].b={op:"text",value:"1"});
 reject(x=>x.guards[0].a=final);
 reject(x=>x.effects[0].value=final);
 reject(x=>x.version="atomic-command/v0");
 reject(x=>x.postconditions=Array.from({length:17},()=>x.postconditions[0]));
});

test("compare-state expectations are complete, typed and evaluated under locks before mutation",()=>{
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"}]}));
 const literal={op:"integer",value:"1"};
 const spec={version:"atomic-effect-flow/v1",name:"cas",parameters:[...resources.map(r=>({name:r.parameter,type:"id"})),...resources.map(r=>({name:"expect_"+r.alias,type:"int",min:"0",max:"100"}))],resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 concurrency:{mode:"compare-state",expectations:resources.map(r=>({row:r.alias,field:"units",parameter:"expect_"+r.alias}))}};
 const p=compileAtomicCommand(spec);
 assert.ok(p.ddl.indexOf("RETURN prior.result")<p.ddl.lastIndexOf("FOR UPDATE"));
 assert.ok(p.ddl.lastIndexOf("FOR UPDATE")<p.ddl.indexOf("STALE_STATE"));
 assert.ok(p.ddl.lastIndexOf("STALE_STATE")<p.ddl.indexOf('UPDATE public."source"'));
 assert.ok(p.ddl.includes('r_source."units"=v_expect_source'));
 const reversed=structuredClone(spec);reversed.concurrency.expectations.reverse();
 assert.equal(compileAtomicCommand(reversed).ddl,p.ddl);
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.concurrency.expectations.pop());
 reject(x=>x.concurrency.mode="none");
 reject(x=>x.concurrency.expectations[1]=x.concurrency.expectations[0]);
 reject(x=>x.concurrency.expectations[0].parameter="source_id");
 reject(x=>x.concurrency.expectations[0].parameter="expect_sink");
 reject(x=>x.parameters[2].max="99");
 reject(x=>x.concurrency.expectations[0].field="id");
 reject(x=>x.concurrency.expectations[0].sql="true");
 reject(x=>x.version="atomic-command/v0");
});

test("monotonic revision policy reserves and increments one counter per written row",()=>{
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"},{name:"revision",type:"int",min:"0",max:"2147483647"}]}));
 const literal={op:"integer",value:"1"};
 const spec={version:"atomic-effect-flow/v1",name:"revision_flow",parameters:[...resources.map(r=>({name:r.parameter,type:"id"})),...resources.map(r=>({name:"expect_"+r.alias,type:"int",min:"0",max:"100"})),...resources.map(r=>({name:"rev_"+r.alias,type:"int",min:"0",max:"2147483647"}))],resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 concurrency:{mode:"compare-state-and-revision",expectations:resources.map(r=>({row:r.alias,field:"units",parameter:"expect_"+r.alias})),revisions:resources.map(r=>({row:r.alias,field:"revision",parameter:"rev_"+r.alias}))}};
 const p=compileAtomicCommand(spec);
 assert.ok(p.ddl.includes('r_source."revision"=v_rev_source'));
 assert.ok(p.ddl.includes('REVISION_EXHAUSTED'));
 assert.ok(p.ddl.includes('"revision"=next_'));
 assert.ok(p.ddl.includes('SELECT * INTO w_source'));
 const reverse=structuredClone(spec);reverse.concurrency.revisions.reverse();assert.equal(compileAtomicCommand(reverse).ddl,p.ddl);
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.concurrency.revisions.pop());
 reject(x=>x.concurrency.revisions[1]=x.concurrency.revisions[0]);
 reject(x=>x.concurrency.revisions[0].field="units");
 reject(x=>x.concurrency.revisions[0].parameter="rev_sink");
 reject(x=>x.parameters.find(p=>p.name==="rev_source").max="100");
 reject(x=>x.resources[0].fields[1].max="2147483646");
 reject(x=>x.effects.push({row:"source",field:"revision",value:literal}));
 reject(x=>x.concurrency.mode="compare-state");
});

test("declared idempotency binds identity, equivalence, repeat mode and failure policy",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"}]}));
 const spec={version:"atomic-effect-flow/v1",name:"idem",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 idempotency:{"identity":"scope-command","equivalence":"actor-operation-payload","onRepeat":"replay","onFailure":"release"}};
 const replay=compileAtomicCommand(spec);
 assert.deepEqual(replay.idempotency,spec.idempotency);
 assert.ok(replay.ddl.includes("RETURN prior.result"));
 const seal=replay.ddl.indexOf("INSERT INTO public.pia_atomic_command_outcome");
 assert.ok(seal<replay.ddl.indexOf("OUTCOME_MISMATCH"));
 assert.ok(seal<replay.ddl.lastIndexOf("SELECT * INTO w_source"));
 const strict=structuredClone(spec);strict.idempotency.onRepeat="conflict";
 const plan=compileAtomicCommand(strict);
 assert.ok(plan.ddl.includes("ALREADY_COMMITTED"));assert.ok(!plan.ddl.includes("RETURN prior.result"));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.idempotency.identity="global");
 reject(x=>x.idempotency.equivalence="payload-only");
 reject(x=>x.idempotency.onRepeat="execute");
 reject(x=>x.idempotency.onFailure="reserve");
 reject(x=>x.idempotency.ttl=100);
 reject(x=>x.idempotency=null);
 reject(x=>delete x.idempotency.identity);
 reject(x=>x.version="atomic-command/v0");
});

test("scoped collection invariant binds a written child to a locked written parent",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"},...(alias==="source"?[{name:"parent",type:"id"}]:[])]}));
 const spec={version:"atomic-effect-flow/v1",name:"aggregate",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 idempotency:{identity:"scope-command",equivalence:"actor-operation-payload",onRepeat:"replay",onFailure:"release"},
 collectionInvariants:[{kind:"sum",child:"source",parent:"sink",reference:"parent",field:"units",maxRows:4,min:"0",max:"15"}]};
 const p=compileAtomicCommand(spec);
 assert.ok(p.ddl.includes("current_setting('transaction_isolation')='read committed'"));
 assert.ok(p.ddl.includes('WHERE "scope"=p_scope AND "parent"=v_sink_id LIMIT 5'));
 assert.ok(p.ddl.includes('r_source."parent"=v_sink_id'));
 assert.equal(p.ddl.split("COLLECTION_INVARIANT_FAILED").length-1,2);
 assert.ok(p.ddl.lastIndexOf("COLLECTION_INVARIANT_FAILED")>p.ddl.indexOf("INSERT INTO public.pia_atomic_command_outcome"));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>delete x.idempotency);
 reject(x=>x.collectionInvariants[0].kind="sql");
 reject(x=>x.collectionInvariants[0].maxRows=0);
 reject(x=>x.collectionInvariants[0].maxRows=101);
 reject(x=>x.collectionInvariants[0].reference="units");
 reject(x=>x.collectionInvariants[0].field="parent");
 reject(x=>x.collectionInvariants[0].parent="source");
 reject(x=>x.collectionInvariants[0].min="16");
 reject(x=>x.collectionInvariants.push(x.collectionInvariants[0]));
});

test("actor-match covers the locked graph and reauthorizes before replay",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"},{name:"operator",type:"id"},...(alias==="source"?[{name:"parent",type:"id"}]:[])]}));
 const spec={version:"atomic-effect-flow/v1",name:"actor_flow",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 idempotency:{identity:"scope-command",equivalence:"actor-operation-payload",onRepeat:"replay",onFailure:"release"},
 authorization:{mode:"actor-match",bindings:resources.map(r=>({row:r.alias,field:"operator"})),links:[{from:"source",field:"parent",to:"sink"}]}};
 const p=compileAtomicCommand(spec);
 assert.ok(p.ddl.lastIndexOf("FOR UPDATE")<p.ddl.indexOf('r_source."operator"=p_actor'));
 assert.ok(p.ddl.indexOf('r_sink."operator"=p_actor')<p.ddl.indexOf("RETURN prior.result"));
 assert.ok(p.ddl.indexOf('r_source."parent"=v_sink_id')<p.ddl.indexOf("RETURN prior.result"));
 assert.ok(p.ddl.indexOf("RETURN prior.result")<p.ddl.indexOf('UPDATE public."source"'));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>delete x.idempotency);
 reject(x=>x.authorization.mode="allow");
 reject(x=>x.authorization.bindings.pop());
 reject(x=>x.authorization.bindings[1]=x.authorization.bindings[0]);
 reject(x=>x.authorization.bindings[0].field="units");
 reject(x=>x.authorization.links=[]);
 reject(x=>x.authorization.links[0].field="units");
 reject(x=>x.authorization.links[0].to="source");
 reject(x=>x.authorization.actor="CLERK");
});

test("related actor authorization covers every proven authority target and not the anchor",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink","supervisor"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"},...(alias==="source"?[{name:"parent",type:"id"},{name:"supervisor",type:"id"}]:[{name:"operator",type:"id"}])]}));
 const spec={version:"atomic-effect-flow/v1",name:"related_actor",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 idempotency:{identity:"scope-command",equivalence:"actor-operation-payload",onRepeat:"replay",onFailure:"release"},
 authorization:{mode:"related-actor",bindings:[{row:"sink",field:"operator"},{row:"supervisor",field:"operator"}],links:[{from:"source",field:"parent",to:"sink"},{from:"source",field:"supervisor",to:"supervisor"}]}};
 const p=compileAtomicCommand(spec);
 assert.ok(!p.ddl.includes('r_source."operator"'));
 assert.ok(p.ddl.indexOf('r_sink."operator"=p_actor')<p.ddl.indexOf("RETURN prior.result"));
 assert.ok(p.ddl.indexOf('r_supervisor."operator"=p_actor')<p.ddl.indexOf("RETURN prior.result"));
 assert.ok(p.ddl.indexOf('r_source."supervisor"=v_supervisor_id')<p.ddl.indexOf("RETURN prior.result"));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.authorization.bindings.pop());
 reject(x=>x.authorization.bindings[1]={row:"source",field:"parent"});
 reject(x=>x.authorization.bindings[1]=x.authorization.bindings[0]);
 reject(x=>x.authorization.links[1].from="sink");
 reject(x=>x.authorization.links[1].to="sink");
 reject(x=>x.authorization.mode="actor-match");
});

test("state authorization uses stable typed persisted attributes before outcome replay",()=>{
 const literal={op:"integer",value:"1"};
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"},{name:"enabled",type:"int",min:"0",max:"1"},...(alias==="source"?[{name:"parent",type:"id"}]:[{name:"operator",type:"id"},{name:"status",type:"enum",values:["active","disabled"]}])]}));
 const spec={version:"atomic-effect-flow/v1",name:"state_auth",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,
 guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],
 idempotency:{identity:"scope-command",equivalence:"actor-operation-payload",onRepeat:"replay",onFailure:"release"},
 authorization:{mode:"related-actor",bindings:[{row:"sink",field:"operator"}],links:[{from:"source",field:"parent",to:"sink"}],stateConditions:[{row:"source",field:"enabled",op:"eq",value:"1"},{row:"sink",field:"status",op:"ne",value:"disabled"}]}};
 const p=compileAtomicCommand(spec);
 assert.ok(p.ddl.lastIndexOf("FOR UPDATE")<p.ddl.indexOf('r_source."enabled" = (1::numeric)'));
 assert.ok(p.ddl.indexOf('r_sink."status" <> \'disabled\'')<p.ddl.indexOf("RETURN prior.result"));
 assert.ok(p.ddl.includes("IN ('active','disabled')"));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.authorization.stateConditions=[]);
 reject(x=>x.authorization.stateConditions[0].field="units");
 reject(x=>x.authorization.stateConditions[0].value="2");
 reject(x=>x.authorization.stateConditions[0].value=1);
 reject(x=>x.authorization.stateConditions[0].value={op:"param",name:"source_id"});
 reject(x=>x.authorization.stateConditions[1].value="unknown");
 reject(x=>x.authorization.stateConditions[1].op="gte");
 reject(x=>x.authorization.stateConditions.push(x.authorization.stateConditions[0]));
 reject(x=>x.effects.push({row:"source",field:"enabled",value:literal}));
});

test("composed authorization keeps actor alternatives and all validity checks outside state negation",()=>{
 const resources=["source","sink"].map(alias=>({alias,table:alias,key:"id",scope:"scope",parameter:alias+"_id",fields:[{name:"units",type:"int",min:"0",max:"100"},{name:"level",type:"int",min:"0",max:"3"},...(alias==="source"?[{name:"parent",type:"id"}]:[{name:"operator",type:"id"},{name:"delegate",type:"id"},{name:"blocked",type:"int",min:"0",max:"1"}])]}));
 const literal={op:"integer",value:"1"};
 const spec={version:"atomic-effect-flow/v1",name:"composed_auth",parameters:resources.map(r=>({name:r.parameter,type:"id"})),resources,guards:[{op:"eq",a:literal,b:literal}],effects:[{row:"source",field:"units",value:literal},{row:"sink",field:"units",value:{op:"effect_result",row:"source",field:"units"}}],idempotency:{identity:"scope-command",equivalence:"actor-operation-payload",onRepeat:"replay",onFailure:"release"},authorization:{mode:"related-actor",bindings:[{row:"sink",field:"operator",alternatives:["delegate"]}],links:[{from:"source",field:"parent",to:"sink"}],statePolicy:{op:"and",args:[{op:"or",args:[{row:"sink",field:"level",op:"gte",value:"2"},{row:"source",field:"level",op:"gte",value:"2"}]},{op:"not",arg:{row:"sink",field:"blocked",op:"eq",value:"1"}}]}}};
 const p=compileAtomicCommand(spec);
 assert.ok(p.ddl.includes('(r_sink."operator"=p_actor) OR (r_sink."delegate"=p_actor)'));
 assert.ok(p.ddl.includes('NOT (r_sink."blocked" = (1::numeric))'));
 assert.ok(p.ddl.indexOf('trunc((r_sink."blocked")::numeric)')<p.ddl.indexOf('NOT (r_sink."blocked" = (1::numeric))'));
 assert.ok(p.ddl.indexOf('NOT (r_sink."blocked" = (1::numeric))')<p.ddl.indexOf("RETURN prior.result"));
 const reject=mutate=>{const b=structuredClone(spec);mutate(b);assert.throws(()=>compileAtomicCommand(b));};
 reject(x=>x.authorization.bindings[0].alternatives=["operator"]);
 reject(x=>x.authorization.bindings[0].alternatives=["units"]);
 reject(x=>x.authorization.statePolicy={op:"or",args:[]});
 reject(x=>x.authorization.statePolicy={op:"not",arg:{row:"sink",field:"operator",op:"eq",value:"A"}});
 reject(x=>x.authorization.statePolicy={op:"not",arg:{row:"sink",field:"units",op:"eq",value:"1"}});
 reject(x=>{for(let i=0;i<8;i++)x.authorization.statePolicy={op:"not",arg:x.authorization.statePolicy};});
 reject(x=>x.authorization.statePolicy={op:"and",args:Array.from({length:8},()=>({op:"or",args:Array.from({length:8},()=>({row:"sink",field:"level",op:"eq",value:"1"}))}))});
});

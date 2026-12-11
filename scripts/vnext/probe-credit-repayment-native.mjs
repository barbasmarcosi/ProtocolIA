import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {compileExactTable} from '../../packages/adapters/exact-table.mjs';
import {atomicCommandComposition,compileAtomicCommand,atomicAppendStorage} from '../../packages/adapters/atomic-command.mjs';
const fixture='examples/vnext/credit-repayment-boundary';
const r=spawnSync('node_modules/.bin/tsp',['compile',fixture],{encoding:'utf8',timeout:60000});
assert.equal(r.status,0,(r.stdout??'')+(r.stderr??''));
const ir=JSON.parse(readFileSync(fixture+'/tsp-output/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(fixture+'/tsp-output/@typespec/openapi3/openapi.json','utf8'));
const composition=atomicCommandComposition(ir,api);
assert.equal(composition.commands.length,2);
const spec=ir.operations.find(x=>x.name==='repayCredit').behavior.atomicCommand.spec,plan=spec.appends[0].projection;
assert.equal(plan.version,'exact-table/v2');
assert.match(compileExactTable(plan).sql,/UNBOUNDED PRECEDING AND 1 PRECEDING/);
for(const op of ['column','prior_sum']){
 const bad=structuredClone(plan);bad.columns[0].expression={op,name:'allocated'};assert.throws(()=>compileExactTable(bad),/forward/);
}
const bad=structuredClone(ir);bad.operations.find(x=>x.name==='repayCredit').behavior.atomicCommand.spec.appends[1].bindings.principal={op:'projection_sum',collection:'payment_posting',column:'signed_amount'};
assert.throws(()=>atomicCommandComposition(bad,api),/forward/);
const legacy=structuredClone(plan);legacy.version='exact-table/v1';assert.throws(()=>compileExactTable(legacy));
console.log('CREDIT_REPAYMENT_NATIVE_PASS: real compiler, exact checked prefix, forward and self-reference rejection');

// Domain-neutral native witness: one assignment and two derived projections.
 // The second projection consumes the exact aggregate of the first. A value
 // outside its narrower input range must roll back every write and outcome.
const integer=value=>({op:'integer',value:String(value)});
const param=name=>({op:'param',name});
const field=(row,field)=>({op:'field',row,field});
const projection=(count,max)=>({version:'exact-table/v1',
 parameters:[{name:'count',min:String(count),max:String(count)},{name:'amount',min:'1',max:String(max)}],
 count:'count',guards:[],columns:[{name:'value',min:'1',max:String(max),expression:param('amount')}]});
const witness={version:'atomic-append/v1',name:'dataflow_probe',
 parameters:[{name:'item_id',type:'id'},{name:'amount',type:'int',min:'1',max:'10'}],
 resources:[{alias:'item',table:'dataflow_resource',key:'id',scope:'scope',parameter:'item_id',fields:[{name:'units',type:'int',min:'0',max:'100'}]}],
 guards:[{op:'gte',a:param('amount'),b:integer(1)}],
 effects:[{row:'item',field:'units',value:{op:'add',a:field('item','units'),b:param('amount')}}],
 appends:[
 {table:'pia_append_source',projection:projection(2,10),bindings:{count:integer(2),amount:param('amount')},
  invariants:[{column:'value',equals:{op:'add',a:param('amount'),b:param('amount')}}]},
 {table:'pia_append_sink',projection:projection(1,12),bindings:{count:integer(1),amount:{op:'projection_sum',collection:'pia_append_source',column:'value'}},
  invariants:[{column:'value',equals:{op:'add',a:param('amount'),b:param('amount')}}]}
 ]};
const flow=compileAtomicCommand(witness);
const sql=[
 'BEGIN;',
 'CREATE TABLE public.dataflow_resource(id text PRIMARY KEY,scope text NOT NULL,units numeric NOT NULL);',
 'CREATE TABLE public.pia_atomic_command_outcome(scope_key text NOT NULL,command_key text NOT NULL,actor_key text NOT NULL,operation text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key),UNIQUE(scope_key,command_key,actor_key));',
 "CREATE FUNCTION public.pia_atomic_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable'; END; $$;",
 ...atomicAppendStorage(flow),flow.ddl,
 "INSERT INTO public.dataflow_resource VALUES ('item','scope',3);",
 `DO $verify$
 DECLARE result jsonb;
 BEGIN
  BEGIN
   PERFORM public.pia_cmd_dataflow_probe('scope','actor','bad','{"item_id":"item","amount":"7"}');
   RAISE EXCEPTION 'Expected range rejection';
  EXCEPTION WHEN SQLSTATE 'PZ409' THEN
   IF SQLERRM <> 'PROJECTION_INPUT_BOUND' THEN RAISE; END IF;
  END;
  IF (SELECT units FROM public.dataflow_resource WHERE id='item')<>3
     OR EXISTS(SELECT 1 FROM public.pia_append_source)
     OR EXISTS(SELECT 1 FROM public.pia_append_sink)
     OR EXISTS(SELECT 1 FROM public.pia_atomic_command_outcome)
  THEN RAISE EXCEPTION 'Partial write'; END IF;
  result:=public.pia_cmd_dataflow_probe('scope','actor','good','{"item_id":"item","amount":"5"}');
  IF (SELECT units FROM public.dataflow_resource WHERE id='item')<>8
     OR (SELECT count(*) FROM public.pia_append_source)<>2
     OR (SELECT sum(value) FROM public.pia_append_source)<>10
     OR (SELECT count(*) FROM public.pia_append_sink)<>1
     OR (SELECT sum(value) FROM public.pia_append_sink)<>10
     OR (SELECT count(*) FROM public.pia_atomic_command_outcome)<>1
  THEN RAISE EXCEPTION 'Dataflow mismatch'; END IF;
  IF result IS DISTINCT FROM public.pia_cmd_dataflow_probe('scope','actor','good','{"item_id":"item","amount":"5"}')
  THEN RAISE EXCEPTION 'Idempotency mismatch'; END IF;
 END; $verify$;
 SET CONSTRAINTS ALL IMMEDIATE;
 ROLLBACK;`
].join('\n');
const native=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:60000});
assert.equal(native.status,0,(native.stdout??'')+(native.stderr??''));
console.log('PROJECTION_DATAFLOW_NATIVE_PASS: typed aggregate, guarded input, no partial writes, idempotent result');

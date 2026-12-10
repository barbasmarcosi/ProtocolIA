import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {compileOrderedReplayTotals,compileOrderedReplayPair} from '../../packages/adapters/ordered-replay.mjs';
const [baseline,candidate]=process.argv.slice(2);
const read=root=>readFileSync(join(root,'src/schema.sql'),'utf8');
const a=read(baseline),b=read(candidate),spec={version:'ordered-replay/v0',maxSlots:180,maxEvents:256,maxAmount:'1000000000000000'};
const single='$replay$'+compileOrderedReplayTotals(spec).sql+'$replay$',pair='$replay$'+compileOrderedReplayPair(spec).sql+'$replay$';
assert.equal(a.split(single).length,5);assert.equal(b.split(pair).length,3);
const re=/EXECUTE \$replay\$[\s\S]*?\$replay\$ INTO replay_pair USING replay_slots,replay_events,([^;]+),-1,replay_events\|\|jsonb_build_array\(replay_new\);\s*replay_before:=replay_pair->'before'; replay_after:=replay_pair->'after';/g;
assert.equal([...b.matchAll(re)].length,2);
// Match exact old before/after statements from baseline (including whitespace).
const originals=[...a.matchAll(/EXECUTE \$replay\$[\s\S]*?\$replay\$ INTO replay_before USING replay_slots,replay_events,([^;]+),-1;\s*EXECUTE \$replay\$[\s\S]*?\$replay\$ INTO replay_after USING replay_slots,replay_events\|\|jsonb_build_array\(replay_new\),\1,-1;/g)];
assert.equal(originals.length,2);
let i=0;const restored=b.replace(re,(match,args)=>{assert.equal(args,originals[i][1]);return originals[i++][0];}).replace(/replay_pair jsonb;\s*/g,'');
assert.equal(restored,a,'Only paired replay statements and private declaration may change');
console.log('GENERATED_REPLAY_PAIR_SCHEMA_DELTA_PASS');

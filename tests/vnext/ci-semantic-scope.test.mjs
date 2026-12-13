import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {select,groups} from "../../scripts/ci/select-suites.mjs";
const profile=[
 "packages/contracts/src/ir.ts","packages/compiler/src/index.ts",
 "packages/adapters/create-integer-bounds.mjs","packages/adapters/nest/generate.mjs",
 "packages/adapters/modular/generate.mjs","scripts/research/project-passport.mjs",
 "packages/cli/passport-bundle.mjs","tests/vnext/owned-collection.test.mjs"
];
const selected=(paths,names)=>assert.deepEqual(select(paths),Object.fromEntries(groups.map(g=>[g,names.includes(g)?"smoke":"none"])));
test("semantic capabilities select only technical consumers",()=>{
 selected(profile,["semantic"]);
 selected(["scripts/ci/select-suites.mjs",".github/workflows/integration.yml","tests/vnext/ci-semantic-scope.test.mjs","docs/CI.md"],["semantic"]);
 selected(["examples/vnext/coffee-round1/contracts/main.tsp"],["semantic"]);
 selected(["packages/adapters/relation-selection.mjs","packages/adapters/related-collection-candidate.mjs","packages/cli/passport-bundle.mjs","tests/vnext/related-decrement.test.mjs","scripts/ci/select-suites.mjs"],["semantic"]);
 selected(["packages/adapters/integer-expression.mjs","packages/adapters/atomic-command.mjs","packages/adapters/batch-increment.mjs","packages/adapters/related-collection-candidate.mjs","packages/cli/passport-bundle.mjs","tests/vnext/integer-expression.test.mjs"],["semantic","atomic"]);
 assert.ok(Object.values(select(profile,{full:true})).every(v=>v==="full"));
});
test("owned edit browser probe keeps its technical consumers and conservative fallback",()=>{
 const probe="experiments/five-system-holdout/s15-collection-actions.mjs";
 selected([probe],["semantic"]);
 const edits=[probe,"examples/vnext/coffee-round1/contracts/main.tsp",
   "experiments/five-system-holdout/probe-owned-collection-http.mjs",
   "packages/adapters/cardinality.mjs","packages/adapters/batch-increment.mjs",
   "packages/adapters/modular/templates/web/src/App.jsx","packages/adapters/nest/generate.mjs"];
 selected(edits,["semantic","atomic"]);
 assert.equal(select([...edits,"packages/adapters/auth-runtime.mjs"]).security,"full");
 assert.equal(select([...edits,"examples/vnext/credit-foundation/contracts/main.tsp"]).credit,"full");
 assert.ok(Object.values(select([...edits,probe+".unknown"])).every(v=>v==="full"));
});
test("mixed sensitive or unclassified changes cannot silently opt out",()=>{
 assert.ok(Object.values(select([...profile,"unknown-executable.mjs"])).every(v=>v==="full"));
 assert.equal(select([...profile,"packages/adapters/auth-runtime.mjs"]).security,"full");
 selected([...profile,"packages/adapters/atomic-command.mjs"],["semantic","atomic"]);
 selected(["packages/adapters/atomic-command.mjs"],["atomic"]);
 selected(["packages/compiler/src/index.ts"],["semantic","atomic"]);
 assert.ok(Object.values(select(["docs/CI.md"])).every(v=>v==="none"));
 assert.equal(select([...profile,"examples/vnext/credit-foundation/contracts/main.tsp"]).credit,"full");
});
test("gate requires exactly the chosen witnesses and preserves full regression",()=>{
 const yaml=readFileSync(".github/workflows/integration.yml","utf8");
 assert.match(yaml,/types: \[opened, synchronize, reopened\]/);
 assert.match(yaml,/PR_HEAD_SHA:/);assert.doesNotMatch(yaml,/BASE_SHA:/);
 assert.match(yaml,/semantic-operation-input-runtime:\s+needs: \[scope\]\s+if:/);
 assert.match(yaml,/\{"id":"semantic-operation-input-runtime","group":"semantic","level":"smoke"\}/);
 for(const [job,group] of [["credit-composed-native","atomic"],["credit-foundation-exact-table","exact"],["credit-repayment-native","replay"]]){
  assert.ok(yaml.includes('{"id":"'+job+'","group":"credit","level":"smoke","also":"'+group+'"}'));
  assert.ok(yaml.includes("needs.scope.outputs."+group+" != 'none'"));
 }
 assert.match(yaml,/needs: \[scope, semantic-operation-input-runtime,/);
 const regression=readFileSync(".github/workflows/regression.yml","utf8");
 assert.match(regression,/uses: \.\/\.github\/workflows\/integration\.yml\s+with:\s+full: true/);
});

test("shared integer assignment effects run both technical consumers only",()=>{
 selected(["packages/adapters/integer-effect.mjs","packages/adapters/atomic-command.mjs","packages/adapters/batch-increment.mjs","packages/cli/passport-bundle.mjs","tests/vnext/integer-effect.test.mjs","scripts/ci/select-suites.mjs","tests/vnext/ci-semantic-scope.test.mjs"],["semantic","atomic"]);
});

test("projection dataflow selects its real dependent projection witness without full credit",()=>{
 selected(["packages/adapters/projection-dataflow.mjs","scripts/vnext/probe-credit-repayment-native.mjs","packages/adapters/atomic-command.mjs","packages/cli/passport-bundle.mjs","tests/vnext/integer-effect.test.mjs","scripts/ci/select-suites.mjs","tests/vnext/ci-semantic-scope.test.mjs"],["semantic","atomic","replay"]);
});

test("native written effect flow selects only atomic capability and its unit coverage",()=>{
 selected(["packages/adapters/atomic-command.mjs","scripts/vnext/probe-atomic-command-composition.mjs","tests/vnext/integer-effect.test.mjs","scripts/ci/select-suites.mjs","tests/vnext/ci-semantic-scope.test.mjs"],["semantic","atomic"]);
});

test("contractual written effect flow selects real runtime and atomic witnesses",()=>{
 selected(["packages/adapters/atomic-command.mjs","examples/vnext/measurement-effect-flow/contracts/main.tsp","examples/vnext/measurement-effect-flow/tspconfig.yaml","scripts/vnext/probe-measurement-effect-flow-http.mjs","scripts/vnext/probe-atomic-command-composition.mjs",".github/workflows/integration.yml","scripts/ci/select-suites.mjs","tests/vnext/ci-semantic-scope.test.mjs"],["semantic","atomic"]);
});

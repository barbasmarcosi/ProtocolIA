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
const onlySemantic=paths=>assert.deepEqual(select(paths),Object.fromEntries(groups.map(g=>[g,g==="semantic"?"smoke":"none"])));
test("operation input profile and CI routing run the two-target semantic suite only",()=>{
 onlySemantic(profile);
 onlySemantic(["scripts/ci/select-suites.mjs",".github/workflows/integration.yml","tests/vnext/ci-semantic-scope.test.mjs","docs/CI.md"]);
 onlySemantic(["examples/vnext/coffee-round1/contracts/main.tsp"]);
 onlySemantic(["packages/adapters/relation-selection.mjs","packages/adapters/related-collection-candidate.mjs","packages/cli/passport-bundle.mjs","tests/vnext/related-decrement.test.mjs","scripts/ci/select-suites.mjs","tests/vnext/ci-semantic-scope.test.mjs"]);
 assert.equal(select(["packages/adapters/relation-selection.mjs","packages/adapters/auth-runtime.mjs"]).security,"full");
 assert.ok(Object.values(select(profile,{full:true})).every(v=>v==="full"));
});
test("unclassified and mixed sensitive changes cannot opt into narrow selection",()=>{
 assert.ok(Object.values(select([...profile,"unknown-executable.mjs"])).every(v=>v==="full"));
 assert.equal(select([...profile,"packages/adapters/auth-runtime.mjs"]).security,"full");
 assert.ok(Object.values(select([...profile,"packages/adapters/atomic-command.mjs"])).every(v=>v==="full"));
 assert.equal(select(["packages/adapters/atomic-command.mjs"]).credit,"smoke");
 assert.equal(select(["packages/compiler/src/index.ts"]).credit,"smoke");
 assert.ok(Object.values(select(["docs/CI.md"])).every(v=>v==="none"));
});
test("integration gate requires semantic matrix and does not run on research label events",()=>{
 const yaml=readFileSync(".github/workflows/integration.yml","utf8");
 assert.match(yaml,/types: \[opened, synchronize, reopened\]/);
 assert.match(yaml,/semantic-operation-input-runtime:\s+needs: \[scope\]\s+if:/);
 assert.match(yaml,/\{"id":"semantic-operation-input-runtime","group":"semantic","level":"smoke"\}/);
 assert.match(yaml,/needs: \[scope, semantic-operation-input-runtime,/);
 const regression=readFileSync(".github/workflows/regression.yml","utf8");
 assert.match(regression,/uses: \.\/\.github\/workflows\/integration\.yml\s+with:\s+full: true/);
});

test("shared integer expression profile checks both consumers, not unrelated domains",()=>{
 const paths=["packages/adapters/integer-expression.mjs","packages/adapters/atomic-command.mjs","packages/adapters/batch-increment.mjs","packages/adapters/related-collection-candidate.mjs","packages/cli/passport-bundle.mjs","tests/vnext/integer-expression.test.mjs","scripts/ci/select-suites.mjs","tests/vnext/ci-semantic-scope.test.mjs"];
 assert.deepEqual(select(paths),Object.fromEntries(groups.map(g=>[g,["semantic","credit"].includes(g)?"smoke":"none"])));
 assert.ok(Object.values(select(paths,{full:true})).every(v=>v==="full"));
 assert.equal(select([...paths,"packages/adapters/auth-runtime.mjs"]).security,"full");
});

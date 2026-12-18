import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Source-derived inventory, not runtime capability or acceptance evidence.
// Explicit categories force review when the semantic surface changes.
const families = {
  resource: ["create", "get", "listPage", "delete", "patchFields", "patchTogether", "resourceChildCreate", "resourceChildList", "resourceChildDelete", "resourceTagList", "resourceFeed"],
  projection: ["queryPage", "selectOne", "view", "sumRelated", "sumDetails", "windowedDistinctAggregate"],
  lifecycle: ["reset", "transition", "batch", "reassignReference", "recompute", "atomicIncrement", "atomicBatchIncrement", "atomicRelatedDecrement", "ownedCollectionDelete", "ownedCollectionReplace", "replaceDetails"],
  operational: ["auditPage", "inboxPage", "ackNotification", "health"],
  // F3: a declared calculation computed by an owner-provided implementation.
  extension: ["compute"],
  identity: ["login", "managedProvision", "managedLogout", "managedPasswordChange", "managedPasswordResetRequest", "managedPasswordResetComplete", "managedContextRead", "managedContextTransition", "managedContextCreate", "managedContextList", "managedContextEdit", "managedContextReassign", "managedContextProfile", "managedContextUpsert", "managedCatalogCreate", "managedCatalogView", "managedCatalogList", "managedCatalogEdit", "managedCatalogDelete", "managedRecordCreate", "managedRecordView", "managedRecordList", "managedRecordEdit", "managedRecordDelete", "managedTransactionLog", "managedAdminView", "managedAdminList", "managedAdminUpdate", "managedAdminDelete", "currentAccount", "updateAccount", "keyAvailable", "accountRole", "accountDelete", "accountProfile", "accountRelate", "accountUnrelate", "relate", "unrelate", "resourceRelate", "resourceUnrelate"],
  transport: ["importRecords", "exportRecords"],
  compositionEngine: ["atomicCommand", "atomicHistory", "exactTablePreview", "rankedTransaction", "rankedCollectionTransaction", "partitionedPendingJob"],
  boundedProfile: ["completedOrderDurationPage", "placeGroupedDocument", "groupedStockPage",
    "receiveFrozenOrder", "commitPricedDocument", "lookupExactAdjustment", "adjustExact", "reconcileExact"],
};
const parse = (path) => ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
function only(items, label) {
  assert.equal(items.length, 1, label);
  return items[0];
}
function strings(nodes, label) {
  const values = nodes.map(node => {
    assert.ok(ts.isStringLiteral(node), label + " must be explicit string literals");
    return node.text;
  });
  assert.equal(new Set(values).size, values.length, label + " duplicates");
  return values.sort();
}
function compilerKinds(source) {
  const declarations = source.statements.filter(ts.isVariableStatement)
    .flatMap(node => [...node.declarationList.declarations]);
  const declaration = only(declarations.filter(node => ts.isIdentifier(node.name) &&
    node.name.text === "supported"), "compiler supported declaration");
  assert.ok(declaration.initializer && ts.isArrayLiteralExpression(declaration.initializer));
  return strings(declaration.initializer.elements, "compiler behavior kinds");
}
function property(members, name) {
  return only(members.filter(node => ts.isPropertySignature(node) &&
    ts.isIdentifier(node.name) && node.name.text === name), name);
}
function irKinds(source) {
  const op = only(source.statements.filter(ts.isInterfaceDeclaration)
    .filter(node => node.name.text === "IrOperation"), "IrOperation");
  const behavior = property(op.members, "behavior");
  assert.ok(behavior.type && ts.isTypeLiteralNode(behavior.type));
  const kind = property(behavior.type.members, "kind");
  assert.ok(kind.type && ts.isUnionTypeNode(kind.type));
  return strings(kind.type.types.map(node => {
    assert.ok(ts.isLiteralTypeNode(node));
    return node.literal;
  }), "IR behavior kinds");
}
function taxonomyKinds() {
  const values = Object.values(families).flat();
  assert.equal(new Set(values).size, values.length, "one primary family per kind");
  return [...values].sort();
}

test("semantic surface: compiler whitelist, IR kind union and reviewed inventory agree", t => {
  const compiler = compilerKinds(parse("../../packages/compiler/src/index.ts"));
  const ir = irKinds(parse("../../packages/contracts/src/ir.ts"));
  assert.deepEqual(compiler, ir, "compiler and IR behavior kinds diverged");
  assert.deepEqual(ir, taxonomyKinds(), "review the semantic surface classification");
  const passport=readFileSync(new URL("../../scripts/research/project-passport.mjs",import.meta.url),"utf8");
  const kinds=passport.match(/const KINDS=new Set\("([^"]+)"\.split\(" "\)\);/);
  assert.ok(kinds,"explicit Passport operation whitelist");
  assert.deepEqual(kinds[1].split(" ").sort(),ir,"Passport and compiler semantic surface diverged");
  t.diagnostic(JSON.stringify({ kinds: ir.length, families }));
});

test("semantic surface extraction rejects nonliteral and duplicate declarations", () => {
  const source = text => ts.createSourceFile("fixture.ts", text, ts.ScriptTarget.Latest, true);
  assert.throws(() => compilerKinds(source('const supported = ["get", "get"];')), /duplicates/);
  assert.throws(() => compilerKinds(source('const supported = ["get", other];')), /explicit string literals/);
  assert.throws(() => compilerKinds(source('const supported = ["get"]; const supported = ["create"];')), /declaration/);
  assert.throws(() => irKinds(source('interface IrOperation { behavior: { kind: "get" | Other } }')));
});

test("IR ownership is neutral, legacy adapter retains type-only compatibility", () => {
  const core = parse("../../packages/contracts/src/ir.ts");
  assert.equal(core.statements.length, 4);
  assert.ok(core.statements.every(ts.isInterfaceDeclaration));
  assert.deepEqual(core.statements.map(n => n.name.text).sort(),
    ["IrDocument", "IrEntity", "IrField", "IrOperation"]);
  const adapter = parse("../../packages/adapters/jhipster/src/index.ts");
  assert.ok(!adapter.statements.some(n => ts.isInterfaceDeclaration(n) &&
    n.name.text.startsWith("Ir")));
  const reexport = only(adapter.statements.filter(n => ts.isExportDeclaration(n) &&
    n.moduleSpecifier?.text === "@protocolia/domain/ir"), "legacy type reexport");
  assert.ok(reexport.isTypeOnly);
  const compiler = parse("../../packages/compiler/src/index.ts");
  const imports = compiler.statements.filter(ts.isImportDeclaration);
  const from = name => only(imports.filter(n => n.moduleSpecifier.text === name), name);
  const irImport = from("@protocolia/domain/ir").importClause;
  assert.ok(irImport.isTypeOnly);
  const domain = irImport.namedBindings;
  assert.ok(ts.isNamedImports(domain));
  const types = domain.elements.map(n => n.name.text).sort();
  const packageJson = JSON.parse(readFileSync(new URL("../../packages/contracts/package.json", import.meta.url), "utf8"));
  assert.equal(packageJson.exports["./ir"].types, "./dist/ir.d.ts");
  assert.equal(packageJson.exports["./ir"].default, "./dist/ir.js");
  assert.deepEqual(types, ["IrDocument", "IrEntity", "IrField", "IrOperation"]);
  const projection = from("@protocolia/jhipster").importClause.namedBindings;
  assert.ok(ts.isNamedImports(projection));
  assert.deepEqual(projection.elements.map(n => n.name.text).sort(),
    ["emitJdl", "emitJhipsterApplicationJdl", "planJhipster"]);
});

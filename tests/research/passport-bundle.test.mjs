import test from "node:test";
import {createHash} from "node:crypto";
import {verifyContractSource} from "../../packages/cli/contract-source-snapshot.mjs";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,symlinkSync,existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {spawnSync} from "node:child_process";
import {bundlePassport} from "../../packages/cli/passport-bundle.mjs";
import {sealApp,verifyApp} from "../../packages/cli/ownership.mjs";
import {verifyPassport} from "../../scripts/research/project-passport.mjs";

function ir(){
  return {irVersion:"vnext-a0.1",namespace:"KioskDomain",entities:[
    {name:"Product",publicIdentity:"sku",fields:[
      {name:"sku",type:"string",required:true,nullable:false,unique:true},
      {name:"quantity",type:"int32",required:true,nullable:false,min:0}
    ]}
  ],operations:[
    {name:"createProduct",entity:"Product",method:"POST",path:"/api/products",
      behavior:{kind:"create"},capability:"product.write"}
  ]};
}
function fixture(run){
  const temp=mkdtempSync(join(tmpdir(),"protocolia-bundled-passport-"));
  const app=join(temp,"generated");
  const inputs=join(temp,"input");
  const project=join(temp,"source");
  try{
    // A minimal fake app is sufficient for testing the ownership boundary.
    // CI separately uses the actual TypeSpec and generated NestJS pipeline.
    mkdirSync(app);mkdirSync(inputs);mkdirSync(project);mkdirSync(join(project,"contracts"));
    writeFileSync(join(project,"contracts/main.tsp"),"namespace KioskDomain {}\\n");
    writeFileSync(join(project,"tspconfig.yaml"),"kind: project\\nentrypoint: contracts/main.tsp\\n");
    const hash=createHash("sha256");
    for(const name of ["contracts/main.tsp","tspconfig.yaml"]){
      hash.update(name);hash.update(readFileSync(join(project,name)));
    }
    const options={project,contractSha256:hash.digest("hex")};
    writeFileSync(join(app,"protocolia-contract-ir.json"),JSON.stringify(ir()));
    writeFileSync(join(app,"protocolia-contract-openapi.json"),"{}");
    writeFileSync(join(app,"protocolia-build.json"),"{}");
    return run({temp,app,inputs,options});
  }finally{rmSync(temp,{recursive:true,force:true});}
}
const requirements=()=>({schemaVersion:"protocolia-requirements/v1",requirements:[
  {id:"K-01",text:"Products must persist",origin:"source_brief_unverified",
    evidenceRefs:["test-brief"],operations:["createProduct"]}
]});
const decisions=()=>({schemaVersion:"protocolia-decision-ledger/v0.1",
  authority:"SELF_DECLARED_UNVERIFIED",sourceSha256:"a".repeat(64),
  decisions:[{id:"K-Q01",question:"What refund policy?",classification:"material_business",
    state:"unresolved",affectsSupported:false,origin:"agent_assumption",evidenceRefs:[]}]});

test("opt-in Passport builds immutable source snapshots and seals every doc",()=>fixture(({app,inputs,options})=>{
  const req=join(inputs,"requirements.json"),dec=join(inputs,"decisions.json");
  writeFileSync(req,JSON.stringify(requirements()));
  writeFileSync(dec,JSON.stringify(decisions()));
  const output=bundlePassport(app,{...options,requirements:req,decisions:dec});
  assert.equal(output.status,"GENERATED_PORTABLE_INTEGRITY_ONLY");
  assert.equal(output.requirementsProvided,true);
  assert.equal(output.decisionsProvided,true);
  const reqSnap=join(app,"protocolia-passport-inputs/requirements.json");
  const decSnap=join(app,"protocolia-passport-inputs/decisions.json");
  assert.deepEqual(readFileSync(req),readFileSync(reqSnap));
  assert.deepEqual(readFileSync(dec),readFileSync(decSnap));
  assert.equal(verifyPassport(join(app,"protocolia-contract-ir.json"),join(app,"passport"),reqSnap,decSnap).status,
    "PASS_PORTABLE_INTEGRITY_ONLY");
  assert.match(readFileSync(join(app,"passport/docs/domain/decisions.md"),"utf8"),/What refund policy/);
  const portable=spawnSync(process.execPath,[join(app,"protocolia-passport-verify.mjs"),
    "verify","--ir",join(app,"protocolia-contract-ir.json"),"--out",join(app,"passport"),
    "--requirements",reqSnap,"--decisions",decSnap],{encoding:"utf8"});
  assert.equal(portable.status,0,portable.stderr);
  assert.match(portable.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
  assert.match(readFileSync(join(app,"AGENTS.md"),"utf8"),/PROJECT_HANDOFF.md/);
  const command=readFileSync(join(app,"PROJECT_HANDOFF.md"),"utf8")
    .split("\n").find(line=>line.startsWith("3. ")).split("verify documents: ")[1];
  const documented=spawnSync(process.execPath,command.split(" ").slice(1),{cwd:app,encoding:"utf8"});
  assert.equal(documented.status,0,documented.stderr);
  sealApp(app);verifyApp(app);
  writeFileSync(req,JSON.stringify({...requirements(),requirements:[]}));
  // External files are no longer needed for verification of this app bundle.
  verifyApp(app);
  writeFileSync(join(app,"passport/docs/domain/entities.md"),"tampered");
  assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("Passport is optional and cannot be replaced or silently changed",()=>fixture(({app,options})=>{
  assert.equal(bundlePassport(app,options).requirementsProvided,false);
  assert.equal(verifyPassport(join(app,"protocolia-contract-ir.json"),join(app,"passport")).status,
    "PASS_PORTABLE_INTEGRITY_ONLY");
  assert.throws(()=>bundlePassport(app,options),/replace existing/);
  assert.equal(existsSync(join(app,"protocolia-passport-verify.mjs")),true);
  sealApp(app);verifyApp(app);
  writeFileSync(join(app,"protocolia-contract-ir.json"),JSON.stringify({...ir(),namespace:"Another"}));
  assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("rejects symlinked or invalid source evidence",()=>fixture(({app,inputs,options})=>{
  const req=join(inputs,"requirements.json"),link=join(inputs,"linked.json");
  writeFileSync(req,JSON.stringify(requirements()));symlinkSync(req,link);
  assert.throws(()=>bundlePassport(app,{...options,requirements:link}),/Unsafe requirements input file/);
  assert.equal(existsSync(join(app,"passport")),false);
}));

test("unknown operations cannot be declared verified via bundled requirements",()=>fixture(({app,inputs,options})=>{
  const req=join(inputs,"requirements.json");
  const m=requirements();m.requirements[0].operations=["inventedOperation"];
  writeFileSync(req,JSON.stringify(m));
  assert.throws(()=>bundlePassport(app,{...options,requirements:req}),/unknown mapped operation/);
}));

test("CLI refuses provenance args without explicit Passport opt-in",()=>{
  const cli=resolve("packages/cli/protocolia.mjs");
  const result=spawnSync(process.execPath,[cli,"build","/not-a-project",
    "--target","nestjs","--out","/tmp/protocolia-test-only",
    "--passport-requirements","/tmp/claims.json"],{encoding:"utf8"});
  assert.equal(result.status,1);
  assert.match(result.stderr,/Passport source options require explicit --passport/);
});

test("ownership seal detects replacement of the self-contained verifier",()=>fixture(({app,options})=>{
  bundlePassport(app,options);
  sealApp(app);
  const tool=join(app,"protocolia-passport-verify.mjs");
  writeFileSync(tool,readFileSync(tool,"utf8")+"\\n// altered\\n");
  assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("TypeSpec source handoff is independently verifiable and can detect drift",()=>fixture(({app,options})=>{
  const result=bundlePassport(app,options);
  assert.equal(result.contractSource.contractSha256,options.contractSha256);
  const source=join(app,"protocolia-contract-source");
  const lock=join(app,"protocolia-contract-source.lock.json");
  const tool=join(app,"protocolia-contract-source-verify.mjs");
  assert.equal(verifyContractSource(source,lock).status,"SOURCE_BYTES_REHYDRATABLE_NOT_ATTESTED");
  const fresh=spawnSync(process.execPath,[tool,"verify",source,lock],{encoding:"utf8"});
  assert.equal(fresh.status,0,fresh.stderr);
  assert.match(fresh.stdout,/SOURCE_BYTES_REHYDRATABLE_NOT_ATTESTED/);
  sealApp(app);verifyApp(app);
  writeFileSync(join(source,"contracts/main.tsp"),"namespace Other {}\\n");
  assert.throws(()=>verifyContractSource(source,lock),/snapshot drift/);
  assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("TypeSpec snapshot fails closed for symlinks and source drift before copying",()=>fixture(({app,options})=>{
  const src=join(options.project,"contracts/main.tsp");
  writeFileSync(src,"namespace EditedSinceBuild {}\\n");
  assert.throws(()=>bundlePassport(app,options),/changed since build fingerprint/);
  assert.equal(existsSync(join(app,"protocolia-contract-source")),false);
}));

test("TypeSpec snapshot refuses unsafe directory entries",()=>fixture(({app,options})=>{
  const projectFile=join(options.project,"contracts/evil.json");
  writeFileSync(projectFile,"{}");
  assert.throws(()=>bundlePassport(app,options),/Only TypeSpec/);
  assert.equal(existsSync(join(app,"protocolia-contract-source")),false);
}));

test("root agent guidance is protected and existing instructions are preserved",()=>fixture(({app,options})=>{
  writeFileSync(join(app,"AGENTS.md"),"Existing instructions");
  assert.throws(()=>bundlePassport(app,options),/replace existing/);
  assert.equal(readFileSync(join(app,"AGENTS.md"),"utf8"),"Existing instructions");
  assert.equal(existsSync(join(app,"passport")),false);
  rmSync(join(app,"AGENTS.md"));
  bundlePassport(app,options);
  sealApp(app);
  writeFileSync(join(app,"AGENTS.md"),"changed");
  assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("portable exact-table verifier includes checked dependency and rejects drift",()=>fixture(({app,options})=>{
 const contract=ir();
 contract.operations.push({name:"getProduct",entity:"Product",method:"GET",path:"/api/products/{sku}",behavior:{kind:"get"},capability:"product.read",statuses:[200,401,403,404]});
 contract.operations.push({name:"preview",entity:"Product",method:"POST",path:"/api/preview",capability:"product.read",statuses:[200,400,401,403],
  behavior:{kind:"exactTablePreview",exactTable:{profile:"exact-table-v1",spec:{version:"exact-table/v1",parameters:[{name:"count",min:"1",max:"4"}],count:"count",guards:[],columns:[{name:"index",min:"0",max:"3",expression:{op:"index"}}]}}}});
 const irPath=join(app,"protocolia-contract-ir.json");writeFileSync(irPath,JSON.stringify(contract));
 bundlePassport(app,options);const seal=sealApp(app);verifyApp(app);
 const dependency="protocolia-passport-runtime/exact-table.mjs";
 assert.ok(seal.files[dependency]);
 assert.deepEqual(readFileSync(join(app,dependency)),readFileSync(resolve("packages/adapters/exact-table.mjs")));
 const args=["protocolia-passport-verify.mjs","verify","--ir","protocolia-contract-ir.json","--out","passport"];
 const run=()=>spawnSync(process.execPath,args,{cwd:app,encoding:"utf8"});
 const result=run();assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 contract.operations.at(-1).behavior.exactTable.spec.parameters[0].min="0";
 writeFileSync(irPath,JSON.stringify(contract));
 const bad=run();assert.notEqual(bad.status,0);assert.match(bad.stderr,/Unbounded rows/);
 writeFileSync(join(app,dependency),readFileSync(join(app,dependency),"utf8")+"\n// drift\n");
 assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("portable Passport seals the transitive replay dependency even for legacy applications",()=>fixture(({app,options})=>{
 bundlePassport(app,options);
 const seal=sealApp(app);verifyApp(app);
 const path="protocolia-passport-runtime/ordered-replay.mjs";
 assert.ok(seal.files[path]);
 assert.deepEqual(readFileSync(join(app,path)),readFileSync(resolve("packages/adapters/ordered-replay.mjs")));
 const result=spawnSync(process.execPath,["protocolia-passport-verify.mjs","verify","--ir","protocolia-contract-ir.json","--out","passport"],{cwd:app,encoding:"utf8"});
 assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 writeFileSync(join(app,path),readFileSync(join(app,path),"utf8")+"\n// drift\n");
 assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

test("portable batch verifier contains checked planner and rejects unsafe IR",()=>fixture(({app,options})=>{
 const contract=ir(),product=contract.entities[0];
 Object.assign(product.fields[0],{minLength:1,maxLength:40});
 Object.assign(product.fields[1],{unique:false,max:100});
 contract.operations[0].statuses=[201,400,401,403,409];
 contract.operations.push({name:"replenish",entity:"Product",method:"POST",path:"/api/replenish",capability:"product.write",statuses:[200,400,401,403,409],
  behavior:{kind:"atomicBatchIncrement",field:"quantity",input:"rows",batchIncrement:{key:"sku",amount:"delta",maxRows:20,amountMax:100}}});
 const irPath=join(app,"protocolia-contract-ir.json");writeFileSync(irPath,JSON.stringify(contract));
 bundlePassport(app,options);const seal=sealApp(app);verifyApp(app);
 const dep="protocolia-passport-runtime/batch-increment.mjs";
 assert.ok(seal.files[dep]);assert.deepEqual(readFileSync(join(app,dep)),readFileSync(resolve("packages/adapters/batch-increment.mjs")));
 const run=()=>spawnSync(process.execPath,["protocolia-passport-verify.mjs","verify","--ir","protocolia-contract-ir.json","--out","passport"],{cwd:app,encoding:"utf8"});
 const ok=run();assert.equal(ok.status,0,ok.stderr);assert.match(ok.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 contract.operations.at(-1).behavior.batchIncrement.maxRows=0;writeFileSync(irPath,JSON.stringify(contract));
 const bad=run();assert.notEqual(bad.status,0);assert.match(bad.stderr,/Invalid bound collection increment/);
 writeFileSync(join(app,dep),readFileSync(join(app,dep),"utf8")+"\n// drift\n");
 assert.throws(()=>verifyApp(app),/Managed files modified/);
}));

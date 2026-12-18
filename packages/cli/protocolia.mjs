#!/usr/bin/env node
// ProtocolIA vNext — one command, one authoritative TypeSpec contract.
// No agent loops, hidden per-entity source edits, or paid services.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { sealApp } from "./ownership.mjs";
import { resolveExtensions } from "../adapters/extension.mjs";
import { bundlePassport } from "./passport-bundle.mjs";
import { validatePassportInputs } from "../../scripts/research/project-passport.mjs";
import { createHash } from "node:crypto";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot=resolve(dirname(fileURLToPath(import.meta.url)),"../..");
const sha=(value)=>createHash("sha256").update(value).digest("hex");
function run(cmd,args,cwd=repoRoot){
  console.log("PROTOCOLIA_EXEC "+cmd+" "+args.join(" "));
  const child=spawnSync(cmd,args,{cwd,stdio:"inherit",env:process.env,timeout:600000});
  if(child.error)throw child.error;
  if(child.status!==0)throw Error(cmd+" failed with exit status "+child.status);
}
function projectDigest(directory){
  const base=join(directory,"contracts");
  function collect(dir){
    return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
      const full=join(dir,entry.name);
      return entry.isDirectory()?collect(full):entry.isFile()&&entry.name.endsWith(".tsp")?[full]:[];
    });
  }
  const files=[...collect(base),join(directory,"tspconfig.yaml")].sort();
  const fingerprint=createHash("sha256");
  for(const file of files){fingerprint.update(file.slice(directory.length+1));fingerprint.update(readFileSync(file));}
  return fingerprint.digest("hex");
}
function parse(argv){
  if(argv[0]!=="build"||!argv[1])throw Error("Usage: protocolia build <project> --target <modular-spring|nestjs> --out <directory> [--passport] [--passport-requirements <json>] [--passport-decisions <json>]");
  const options={};
  for(let i=2;i<argv.length;i++){
    const option=argv[i];
    if(option==="--passport"){
      if(options[option])throw Error("Duplicate --passport");
      options[option]=true;
      continue;
    }
    if(!["--target","--out","--passport-requirements","--passport-decisions"].includes(option)||
       !argv[i+1]||argv[i+1].startsWith("--")||options[option])
      throw Error("Unexpected or missing option "+option);
    options[option]=argv[++i];
  }
  if(!["modular-spring","nestjs"].includes(options["--target"])||!options["--out"])
    throw Error("Only explicit --target modular-spring or nestjs is supported");
  if((options["--passport-requirements"]||options["--passport-decisions"])&&!options["--passport"])
    throw Error("Passport source options require explicit --passport");
  return {project:resolve(argv[1]),out:resolve(options["--out"]),target:options["--target"],
    passport:options["--passport"]===true,
    passportRequirements:options["--passport-requirements"],
    passportDecisions:options["--passport-decisions"]};
}
// F3: owner Java implementations are compiled apart from the generated
// application (they depend only on the JDK) and loaded by the runtime from
// target/protocolia-extensions, which the image copies to /app/extensions.
function compileJavaExtensions(out,extensions){
  const classes=join(out,"target","protocolia-extensions");
  mkdirSync(classes,{recursive:true});
  run("javac",["--release","21","-proc:none","-d",classes,...extensions.map(x=>join(out,"extensions",x.file))]);
}
function main(){
  const {project,out,target,passport,passportRequirements,passportDecisions}=parse(process.argv.slice(2));
  if(!existsSync(join(project,"tspconfig.yaml"))||!existsSync(join(project,"contracts")))
    throw Error("Project requires tspconfig.yaml and contracts/");
  if(out===project||out.startsWith(project+sep))
    throw Error("Refusing to write generated application inside its source contract project");
  if(existsSync(out)&&readdirSync(out).length>0)
    throw Error("Output must be empty; refusing to overwrite consumer files");
  if(target==="modular-spring"){
    const java=spawnSync("java",["-version"],{encoding:"utf8"});
    if(java.status!==0||!/version "21[."]/.test((java.stderr||"")+(java.stdout||"")))
      throw Error("Java 21 is required by the modular-spring profile");
    const maven=spawnSync("mvn",["--version"],{encoding:"utf8",timeout:10000});
    if(maven.status!==0)
      throw Error("Maven is required for modular-spring. Install Maven or fix PATH, then verify with mvn --version.");
  }
  if(Number(process.versions.node.split(".")[0])<24)
    throw Error("Node.js 24 is required by the pinned React/Vite toolchain");
  if(/["']?analysis-only["']?\s*:\s*true/.test(readFileSync(join(project,"tspconfig.yaml"),"utf8")))
    throw Error("Project is declared analysis-only; it is not a buildable application contract");
  const contractSha256=projectDigest(project);
  run("npm",["run","build:vnext"]);
  run(join(repoRoot,"node_modules/.bin/tsp"),["compile",project]);
  const base=join(project,"tsp-output");
  const irPath=join(base,"@protocolia/compiler/ir.json");
  const openapiPath=join(base,"@typespec/openapi3/openapi.json");
  if(!existsSync(irPath)||!existsSync(openapiPath))
    throw Error("TypeSpec emitters did not produce IR and official OpenAPI3");
  if(passport)
    validatePassportInputs(irPath,passportRequirements,passportDecisions);
  // F3: every declared extension needs a registered, compatible owner
  // implementation for this target before anything is generated.
  const extensions=resolveExtensions(project,JSON.parse(readFileSync(irPath,"utf8")),target);
  const generator=target==="nestjs"?"packages/adapters/nest/generate.mjs":
    "packages/adapters/modular/generate.mjs";
  run(process.execPath,[join(repoRoot,generator),irPath,openapiPath,out]);
  // Owner implementations live in the consumer-owned extensions/ folder,
  // outside the managed tree, and are preserved by regeneration.
  if(extensions.length){
    const folder=join(out,"extensions");
    if(existsSync(folder))throw Error("Generated output already owns extensions/");
    mkdirSync(join(folder,target),{recursive:true});
    cpSync(join(project,"extensions","protocolia-extensions.json"),join(folder,"protocolia-extensions.json"),{force:false,errorOnExist:true});
    for(const x of extensions)cpSync(join(project,"extensions",x.file),join(folder,x.file),{force:false,errorOnExist:true});
  }
  if(target==="nestjs"){
    run("npm",["install","--ignore-scripts","--no-audit","--no-fund"],out);
    run("npm",["run","build"],out);
  }
  run("npm",["install","--ignore-scripts","--no-audit","--no-fund"],join(out,"web"));
  run("npm",["run","build"],join(out,"web"));
  if(target==="modular-spring"){
  const tooling=join(out,".protocolia-toolchain");
  mkdirSync(tooling,{recursive:true});
  run("mvn",["-B","-ntp","org.apache.maven.plugins:maven-dependency-plugin:3.9.0:copy",
    "-Dartifact=org.openapitools:openapi-generator-cli:7.26.0:jar",
    "-DoutputDirectory="+tooling]);
  const jar=join(tooling,"openapi-generator-cli-7.26.0.jar");
  if(!existsSync(jar))throw Error("Expected OpenAPI Generator 7.26.0 jar not found");
  const props="library=spring-boot,interfaceOnly=true,skipDefaultInterface=true,useSpringBoot4=true,useJackson3=true,useResponseEntity=false,useSpringBuiltInValidation=true,useTags=true,openApiNullable=false,useSwaggerUI=false,annotationLibrary=none,documentationProvider=none,hideGenerationTimestamp=true,apiPackage=dev.protocolia.generated.api,modelPackage=dev.protocolia.generated.model,basePackage=dev.protocolia.generated";
  const globals="apis,models,apiTests=false,modelTests=false,apiDocs=false,modelDocs=false,supportingFiles=ApiUtil.java";
  const upstream=join(tooling,"generated");
  // OpenAPI Generator 7.26 emits uncompilable Java for boolean enums (a
  // literal such as `registered: true`). The runtime serves the contract's
  // own OpenAPI; only the generator's typing input drops boolean enums.
  // Contracts without boolean enums keep the original input byte for byte.
  let relaxed=false;
  const relax=v=>{if(Array.isArray(v))return v.map(relax);if(!v||typeof v!=="object")return v;
    const o=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,relax(x)]));
    if(o.type==="boolean"&&Array.isArray(o.enum)){delete o.enum;relaxed=true;}return o;};
  const codegenInput=relax(JSON.parse(readFileSync(openapiPath,"utf8")));
  const codegenSpec=relaxed?join(tooling,"openapi-codegen.json"):openapiPath;
  if(relaxed)writeFileSync(codegenSpec,JSON.stringify(codegenInput,null,2)+"\n");
  run("java",["-jar",jar,"generate","-g","spring","-i",codegenSpec,"-o",upstream,
    "--additional-properties="+props,"--global-property="+globals]);
  const from=join(upstream,"src/main/java/dev/protocolia/generated");
  const to=join(out,"src/main/java/dev/protocolia/generated");
  if(!existsSync(from)||existsSync(to))throw Error("OpenAPI generated files missing or target path already owned");
  cpSync(from,to,{recursive:true,force:false,errorOnExist:true});
  run("mvn",["-B","-ntp","-DskipTests","package"],out);
  if(extensions.length)compileJavaExtensions(out,extensions);
  }
  const metadata={
    builder:"protocolia-cli-vnext-a3",target,
    contractSha256,irSha256:sha(readFileSync(irPath)),
    openapiSha256:sha(readFileSync(openapiPath)),
    typespec:"1.17.0",openapiGenerator:target==="modular-spring"?"7.26.0":null,
    note:"Compiled artifact; HTTP/DB/browser conformance must be tested independently",
  };
  // F3: what is extended, by which owner files, apart from what is generated.
  if(extensions.length)metadata.extensions=extensions.map(x=>({name:x.name,version:x.version,signature:x.signature,
    implementation:"extensions/"+x.file,sha256:sha(readFileSync(join(out,"extensions",x.file))),origin:"owner-provided, not generated"}));
  cpSync(irPath,join(out,"protocolia-contract-ir.json"),{force:false,errorOnExist:true});
  cpSync(openapiPath,join(out,"protocolia-contract-openapi.json"),{force:false,errorOnExist:true});
  if(passport){
    metadata.passport=bundlePassport(out,{project,contractSha256,requirements:passportRequirements,decisions:passportDecisions});
  }
  writeFileSync(join(out,"protocolia-build.json"),JSON.stringify(metadata,null,2)+"\n");
  const ownership=sealApp(out);
  console.log("PROTOCOLIA_OWNERSHIP_SEALED "+Object.keys(ownership.files).length);
  console.log("PROTOCOLIA_APP_BUILD_SUCCESS "+JSON.stringify({output:out,...metadata}));
}
try {
  if(process.argv[2]==="check"){
    // F1: per-target capability report (explicit partial analysis, never emits an app).
    if(process.argv.length!==4)throw Error("Usage: protocolia check <TypeSpec-project>");
    const {checkProject}=await import("./capability-report.mjs");
    process.exitCode=await checkProject(resolve(process.argv[3]))?0:1;
  }else if(process.argv[2]==="doctor"){
    const {doctor}=await import("./doctor.mjs");
    doctor(process.argv.slice(3));
  }else if(process.argv[2]==="evolve:verified"){
    if(process.argv.length!==9||process.argv[5]!=="--checkpoint"||
       process.argv[7]!=="--report")
      throw Error("Usage: protocolia evolve:verified <TypeSpec-project> <generated-dir> --checkpoint <archive.dump> --report <passed-report.json>");
    const {evolve}=await import("./regeneration.mjs");
    await evolve("evolve",process.argv[3],process.argv[4],{
      requireApproval:true,archivePath:process.argv[6],reportPath:process.argv[8]
    });
  }else if(process.argv[2]==="db:preflight"){
    const {preflightMigration}=await import("./database-preflight.mjs");
    await preflightMigration(process.argv.slice(3));
  }else if(process.argv[2]==="db:stage"){
    const {stageRuntime}=await import("./runtime-stage.mjs");
    await stageRuntime(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:candidate"){
    const {createCandidate}=await import("./deployment-candidate.mjs");
    createCandidate(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:candidate:verify"){
    const {candidateOptions,verifyCandidate}=await import("./deployment-candidate.mjs");
    const options=candidateOptions(process.argv.slice(3),{verify:true});
    const candidate=verifyCandidate(options);
    console.log("PROTOCOLIA_V11_DEPLOYMENT_CANDIDATE_VERIFIED "+JSON.stringify({
      imageRef:candidate.imageRef,imageMode:candidate.imageMode,
      stagedImageId:candidate.stagedImageId
    }));
  }else if(process.argv[2]==="deploy:precheck"){
    const {precheckCandidate}=await import("./deployment-candidate.mjs");
    precheckCandidate(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:permit:verify"){
    const {verifyExternalApproval}=await import("./disposable-approval.mjs");
    verifyExternalApproval(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:migrator:overlay"){
    const {writeOneShotOverlay}=await import("./disposable-one-shot-migrator.mjs");
    writeOneShotOverlay(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:runtime:prepare"){
    const {provisionDisposableRuntime}=await import("./disposable-runtime-principal.mjs");
    provisionDisposableRuntime(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:roles:prepare"){
    const {disposableRolePolicy}=await import("./disposable-role-policy.mjs");
    await disposableRolePolicy(process.argv.slice(3),{mode:"prepare"});
  }else if(process.argv[2]==="deploy:roles:blocked"){
    const {disposableRolePolicy}=await import("./disposable-role-policy.mjs");
    await disposableRolePolicy(process.argv.slice(3),{mode:"blocked"});
  }else if(process.argv[2]==="deploy:roles:activate"){
    const {disposableRolePolicy}=await import("./disposable-role-policy.mjs");
    await disposableRolePolicy(process.argv.slice(3),{mode:"activate"});
  }else if(process.argv[2]==="deploy:db-gate:engage"){
    const {databaseGate}=await import("./disposable-db-gate.mjs");
    databaseGate(process.argv.slice(3),{mode:"engage"});
  }else if(process.argv[2]==="deploy:db-gate:release"){
    const {databaseGate}=await import("./disposable-db-gate.mjs");
    databaseGate(process.argv.slice(3),{mode:"release"});
  }else if(process.argv[2]==="deploy:fence:verify"){
    const {verifyDisposableFence}=await import("./disposable-fence.mjs");
    verifyDisposableFence(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:recovery:drill"){
    const {rehearseRecovery}=await import("./cutover-recovery.mjs");
    await rehearseRecovery(process.argv.slice(3));
  }else if(process.argv[2]==="deploy:recovery:verify"){
    const {recoveryOptions,verifyRecoveryRecord}=await import("./cutover-recovery.mjs");
    const verified=verifyRecoveryRecord(recoveryOptions(process.argv.slice(3),{verify:true}));
    console.log("PROTOCOLIA_V11_RECOVERY_RECEIPT_VERIFIED "+JSON.stringify({
      oldImageId:verified.oldImageId,stagedImageId:verified.stagedImageId,
      originalCheckpointSha256:verified.originalCheckpointSha256
    }));
  }else if(process.argv[2]==="deploy:postcheck"){
    const {postcheckCandidate}=await import("./deployment-candidate.mjs");
    await postcheckCandidate(process.argv.slice(3));
  }else if(process.argv[2]==="db:source:verify"){
    const {verifySourceFreshness}=await import("./source-freshness.mjs");
    verifySourceFreshness(process.argv.slice(3));
  }else if(process.argv[2]==="db:stage:verify"){
    if(process.argv.length!==10)
      throw Error("Usage: protocolia db:stage:verify <generated-dir> --checkpoint <archive.dump> --report <preflight.json> --out <receipt.json>");
    const {verifyStageReceipt,stageOptions}=await import("./runtime-stage.mjs");
    const receipt=verifyStageReceipt(stageOptions(process.argv.slice(3),{verify:true}));
    console.log("PROTOCOLIA_V11_RUNTIME_STAGE_RECEIPT_VERIFIED "+JSON.stringify({
      target:receipt.target,evolvedIrSha256:receipt.evolvedIrSha256,
      checkpointSha256:receipt.checkpointSha256,
      stagedImageId:receipt.stagedImageId
    }));
  }else if(process.argv[2]==="db:checkpoint"){
    const {createCheckpoint}=await import("./database-checkpoint.mjs");
    createCheckpoint(process.argv.slice(3));
  }else if(process.argv[2]==="db:verify"){
    if(process.argv.length!==4)throw Error("Usage: protocolia db:verify <archive.dump>");
    const {verifyCheckpoint}=await import("./database-checkpoint.mjs");
    verifyCheckpoint(process.argv[3]);
  }else if(["plan","evolve"].includes(process.argv[2])){
    if(process.argv.length!==5)throw Error("Usage: protocolia "+process.argv[2]+" <TypeSpec-project> <generated-directory>");
    const {evolve}=await import("./regeneration.mjs");
    await evolve(process.argv[2],process.argv[3],process.argv[4]);
  }else if(["run","test"].includes(process.argv[2])){
    if(process.argv.length!==4)throw Error("Usage: protocolia "+process.argv[2]+" <generated-directory>");
    const {composeAction}=await import("./compose.mjs");
    await composeAction(process.argv[2],process.argv[3]);
  }else main();
}catch(e){
  console.error("PROTOCOLIA_APP_"+(process.argv[2]??"COMMAND").toUpperCase()+"_FAILED "+e.message);
  process.exitCode=1;
}

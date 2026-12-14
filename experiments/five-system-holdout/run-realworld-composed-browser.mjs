// Two independent campaigns: unmodified fullstack and origin-adapted local SPA.
// Neither modifies the pinned upstream source or counts skipped tests as passed.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync,writeFileSync,readdirSync,mkdirSync,mkdtempSync,rmSync,existsSync,cpSync} from "node:fs";
import {createHash,randomBytes} from "node:crypto";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createServer} from "node:net";
const [srcArg,appArg,reportArg,target,mode="fullstack"]=process.argv.slice(2);
assert.ok(["fullstack","local-spa"].includes(mode),"Unknown acceptance mode");
const localSpa=mode==="local-spa";
assert.ok(srcArg&&appArg&&reportArg&&["nestjs","modular-spring"].includes(target));
const src=resolve(srcArg),app=resolve(appArg),reports=resolve(reportArg);
mkdirSync(reports,{recursive:true});
const run=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:"utf8",timeout:300000,maxBuffer:64*1024*1024,...opts});
const git=(cwd,...args)=>{const r=run("git",["-C",cwd,...args]);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const revision="4248dbe042138a357578c15a655a38c12abba353";
assert.equal(git(src,"rev-parse","HEAD"),revision);
assert.equal(git(src,"status","--porcelain","--untracked-files=no"),"");
const walk=dir=>readdirSync(join(src,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+"/"+e.name):[dir+"/"+e.name]);
const hash=p=>createHash("sha256").update(readFileSync(p)).digest("hex");
const sourceFiles=walk("specs/e2e").sort().map(path=>({path,sha256:hash(join(src,path))}));
const files=sourceFiles.filter(x=>x.path.endsWith(".spec.ts")).map(x=>x.path);
assert.equal(files.length,12);
const cli=join(src,"specs/node_modules/@playwright/test/cli.js"),version=run(process.execPath,[cli,"--version"]);
assert.equal(version.status,0);assert.match(version.stdout,/1\.56\.1/);
const irPath=join(app,"protocolia-contract-ir.json"),buildPath=join(app,"protocolia-build.json");
const ir=JSON.parse(readFileSync(irPath,"utf8"));assert.equal(ir.namespace,"RealWorldComposed");assert.equal(ir.operations.filter(o=>o.uiPublication).length,1);
const port=await new Promise((ok,bad)=>{const server=createServer();server.once("error",bad);server.listen(0,"127.0.0.1",()=>{const p=server.address().port;server.close(e=>e?bad(e):ok(p));});});
const base="http://127.0.0.1:"+port;
const scratch=mkdtempSync(join(tmpdir(),"pia-realworld-browser-")),project="pia_rwb_"+randomBytes(8).toString("hex");
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString("hex"),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString("hex"),PROTOCOLIA_ALLOW_DEMO_AUTH:"true",PROTOCOLIA_MANAGER_USERNAME:"rw_admin",PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString("hex"),PROTOCOLIA_READER_USERNAME:"rw_reader",PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString("hex"),PROTOCOLIA_HOST_PORT:String(port)};
const envFile=join(scratch,"env");writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+"="+v).join("\n"),{mode:0o600});
const docker=(...args)=>run("docker",["compose","--project-name",project,"--env-file",envFile,...args],{cwd:app,env:{...process.env,...env},timeout:600000});
const config=join(src,"specs","protocolia-playwright.config.ts");
const copy=join(src,"specs","protocolia-local-spa-"+randomBytes(8).toString("hex"));
assert.equal(existsSync(copy),false);
assert.equal(existsSync(config),false);
const output=join(scratch,"playwright.json");
const report={campaign:localSpa?"S26d-realworld-local-spa-adapted":"S26d-realworld-composed-original-browser",target,engine:git(process.cwd(),"rev-parse","HEAD"),revision,sourceFiles,irSha256:hash(irPath),buildSha256:hash(buildPath),playwrightVersion:version.stdout.trim(),mode,adaptations:[],retries:0,originalFiles:files.length,browser:"NOT_RUN",fullSystem:"NOT_APPROVED"};
const prefix=localSpa?"local-spa":"original";
const save=()=>writeFileSync(join(reports,prefix+"-browser-summary.json"),JSON.stringify(report,null,2)+"\n");
let started=false,infra=false;save();
try{
 started=true;
 const up=docker("up","--detach","--build");if(up.status!==0||up.error)throw Error("Compose startup failed");
 let ready=false;for(let i=0;i<120;i++){try{const r=await fetch(base+"/health",{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 if(!ready)throw Error("Generated health endpoint unavailable");
 // A copied suite receives ONLY the known demo API origin substitution.
 // Keep original source hashes and record both copies' hashes and exact replacement counts.
 let configImport="./e2e/playwright.base",testDir;
 if(localSpa){
  cpSync(join(src,"specs","e2e"),copy,{recursive:true});
  const expected=new Map([["error-handling.spec.ts",1],["user-fetch-errors.spec.ts",1],["health.spec.ts",1],["helpers/config.ts",1]]);
  for(const {path,sha256} of sourceFiles){
   const relative=path.slice("specs/e2e/".length),dest=join(copy,relative);
   const before=readFileSync(dest,"utf8"),from="https://api.realworld.show/api",count=before.split(from).length-1;
   if(count!==0||expected.has(relative)){
    assert.equal(count,expected.get(relative),"Unexpected origin binding in "+relative);
    writeFileSync(dest,before.replaceAll(from,base+"/api"));
    report.adaptations.push({path,kind:"api-origin-only",count,before:sha256,after:hash(dest)});
   }else assert.equal(hash(dest),sha256);
  }
  assert.equal(report.adaptations.length,expected.size);
  configImport="./"+copy.split("/").at(-1)+"/playwright.base";
  testDir=copy;
  // Upstream SPA tests assume an existing demo author and article. Provision
  // a deterministic synthetic identity through the real local API, not SQL.
  const post=async(path,body,token)=>{
   const response=await fetch(base+"/api"+path,{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:"Token "+token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
   assert.equal(response.status,201,"Local fixture POST "+path);
   return response.json();
  };
  const account=await post("/users",{user:{username:"johndoe",email:"johndoe@example.test",password:randomBytes(18).toString("hex")}});
  assert.ok(typeof account.user?.token==="string"&&account.user.token.length>0);
  await post("/articles",{article:{title:"Local demo article",description:"Local fixture",body:"Local fixture content",tagList:["demo"]}},account.user.token);
  report.fixture={kind:"local API",username:"johndoe",articles:1};
 }
 // Use the upstream base config; only target, suite directory, reporting and retries are adapted.
 writeFileSync(config,`import {defineConfig} from "@playwright/test";\nimport {baseConfig} from ${JSON.stringify(configImport)};\nexport default defineConfig({...baseConfig,${testDir?"testDir:"+JSON.stringify(testDir)+",":""}use:{...baseConfig.use,baseURL:${JSON.stringify(base)}},retries:0,reporter:[["json",{outputFile:${JSON.stringify(output)}}],["list"]],outputDir:${JSON.stringify(join(scratch,"test-results"))}});\n`);
 const result=run(process.execPath,[cli,"test","--config",config],{cwd:join(src,"specs"),env:{...process.env,CI:"true",TEST_MODE:localSpa?"spa":"fullstack",API_BASE:base+"/api"},timeout:1200000});
 const log=(result.stdout??"")+"\n"+(result.stderr??"")+(result.error?"\n"+String(result.error):"");
 writeFileSync(join(reports,prefix+"-playwright.log"),log);
 report.suiteExit=result.status;
 if(result.error||result.signal!==null||result.status===null||!existsSync(output))throw Error("Incomplete Playwright execution");
 const raw=JSON.parse(readFileSync(output,"utf8"));
 const suites=[];const scan=x=>{if(x.file)suites.push(x.file);for(const child of x.suites??[])scan(child);};for(const x of raw.suites??[])scan(x);
 const observed=[...new Set(suites.map(x=>x.replaceAll("\\","/").split("/").at(-1)).filter(x=>x.endsWith(".spec.ts")))];
 assert.deepEqual(observed.sort(),files.map(x=>x.split("/").at(-1)).sort(),"Not every upstream spec discovered");
 report.stats=raw.stats;report.files=observed;
 const stats=raw.stats;
 assert.ok(stats&&Number.isInteger(stats.expected)&&Number.isInteger(stats.unexpected)&&Number.isInteger(stats.skipped)&&Number.isInteger(stats.flaky)&&stats.expected+stats.unexpected+stats.flaky>0);
 report.browser=stats.unexpected||stats.flaky||result.status!==0?"FAIL":localSpa?(stats.skipped?"PASS_LOCAL_SPA_WITH_SKIPS":"PASS_LOCAL_SPA_ADAPTED"):(stats.skipped?"PASS_FULLSTACK_WITH_SKIPS":"PASS_FULLSTACK");
 if(raw.errors?.length){report.browser="INFRA_ERROR";infra=true;}
 // Preserve original machine report and stdout, not traces with transient credentials.
 writeFileSync(join(reports,prefix+"-playwright.json"),JSON.stringify(raw,null,2)+"\n");
 if(!["PASS_FULLSTACK","PASS_LOCAL_SPA_ADAPTED"].includes(report.browser))console.log("::warning::Browser campaign: "+report.browser+"; skipped cases are not counted as passed.");
}catch(e){infra=true;report.browser="INFRA_ERROR";report.error=String(e.message).slice(0,300);}
finally{
 rmSync(config,{force:true});
 rmSync(copy,{recursive:true,force:true});
 if(started){const down=docker("down","--volumes","--remove-orphans");if(down.status!==0){infra=true;report.browser="INFRA_ERROR";report.cleanup="INFRA_ERROR";}else report.cleanup="PASS";}
 rmSync(scratch,{recursive:true,force:true});save();
}
for(const x of sourceFiles)assert.equal(hash(join(src,x.path)),x.sha256);
assert.equal(git(src,"status","--porcelain","--untracked-files=no"),"");
assert.equal(hash(irPath),report.irSha256);assert.equal(hash(buildPath),report.buildSha256);
console.log((localSpa?"REALWORLD_COMPOSED_LOCAL_SPA ":"REALWORLD_COMPOSED_ORIGINAL_BROWSER ")+JSON.stringify(report));assert.equal(infra,false,"Browser evidence incomplete");assert.ok((localSpa?["PASS_LOCAL_SPA_ADAPTED","PASS_LOCAL_SPA_WITH_SKIPS"]:["PASS_FULLSTACK","PASS_FULLSTACK_WITH_SKIPS"]).includes(report.browser),"Browser acceptance failed; see preserved report");

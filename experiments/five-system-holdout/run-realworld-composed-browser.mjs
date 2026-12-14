// Unmodified upstream browser tests, same generated app, fresh database.
// Fullstack is an upstream-supported mode; SPA-only tests remain explicitly skipped.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync,writeFileSync,readdirSync,mkdirSync,mkdtempSync,rmSync,existsSync} from "node:fs";
import {createHash,randomBytes} from "node:crypto";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createServer} from "node:net";
const [srcArg,appArg,reportArg,target]=process.argv.slice(2);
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
assert.equal(existsSync(config),false);
const output=join(scratch,"playwright.json");
const report={campaign:"S26d-realworld-composed-original-browser",target,engine:git(process.cwd(),"rev-parse","HEAD"),revision,sourceFiles,irSha256:hash(irPath),buildSha256:hash(buildPath),playwrightVersion:version.stdout.trim(),mode:"fullstack",retries:0,originalFiles:files.length,browser:"NOT_RUN",fullSystem:"NOT_APPROVED"};
const save=()=>writeFileSync(join(reports,"original-browser-summary.json"),JSON.stringify(report,null,2)+"\n");
let started=false,infra=false;save();
try{
 started=true;
 const up=docker("up","--detach","--build");if(up.status!==0||up.error)throw Error("Compose startup failed");
 let ready=false;for(let i=0;i<120;i++){try{const r=await fetch(base+"/health",{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 if(!ready)throw Error("Generated health endpoint unavailable");
 // Upstream base config, only address, reporter, retries, and artifact destination adapted.
 writeFileSync(config,`import {defineConfig} from "@playwright/test";\nimport {baseConfig} from "./e2e/playwright.base";\nexport default defineConfig({...baseConfig,use:{...baseConfig.use,baseURL:${JSON.stringify(base)}},retries:0,reporter:[["json",{outputFile:${JSON.stringify(output)}}],["list"]],outputDir:${JSON.stringify(join(scratch,"test-results"))}});\n`);
 const result=run(process.execPath,[cli,"test","--config",config],{cwd:join(src,"specs"),env:{...process.env,CI:"true",TEST_MODE:"fullstack",API_BASE:base+"/api"},timeout:1200000});
 const log=(result.stdout??"")+"\n"+(result.stderr??"")+(result.error?"\n"+String(result.error):"");
 writeFileSync(join(reports,"original-playwright.log"),log);
 report.suiteExit=result.status;
 if(result.error||result.signal!==null||result.status===null||!existsSync(output))throw Error("Incomplete Playwright execution");
 const raw=JSON.parse(readFileSync(output,"utf8"));
 const suites=[];const scan=x=>{if(x.file)suites.push(x.file);for(const child of x.suites??[])scan(child);};for(const x of raw.suites??[])scan(x);
 const observed=[...new Set(suites.map(x=>x.replaceAll("\\","/").split("/").at(-1)).filter(x=>x.endsWith(".spec.ts")))];
 assert.deepEqual(observed.sort(),files.map(x=>x.split("/").at(-1)).sort(),"Not every upstream spec discovered");
 report.stats=raw.stats;report.files=observed;
 const stats=raw.stats;
 assert.ok(stats&&Number.isInteger(stats.expected)&&Number.isInteger(stats.unexpected)&&Number.isInteger(stats.skipped)&&Number.isInteger(stats.flaky)&&stats.expected+stats.unexpected+stats.flaky>0);
 report.browser=stats.unexpected||stats.flaky||result.status!==0?"FAIL":stats.skipped?"PASS_FULLSTACK_WITH_SKIPS":"PASS_FULLSTACK";
 if(raw.errors?.length){report.browser="INFRA_ERROR";infra=true;}
 // Preserve original machine report and stdout, not traces with transient credentials.
 writeFileSync(join(reports,"original-playwright.json"),JSON.stringify(raw,null,2)+"\n");
 if(report.browser!=="PASS_FULLSTACK")console.log("::warning::Original browser baseline: "+report.browser+"; skipped cases are not counted as passed.");
}catch(e){infra=true;report.browser="INFRA_ERROR";report.error=String(e.message).slice(0,300);}
finally{
 rmSync(config,{force:true});
 if(started){const down=docker("down","--volumes","--remove-orphans");if(down.status!==0){infra=true;report.browser="INFRA_ERROR";report.cleanup="INFRA_ERROR";}else report.cleanup="PASS";}
 rmSync(scratch,{recursive:true,force:true});save();
}
for(const x of sourceFiles)assert.equal(hash(join(src,x.path)),x.sha256);
assert.equal(git(src,"status","--porcelain","--untracked-files=no"),"");
assert.equal(hash(irPath),report.irSha256);assert.equal(hash(buildPath),report.buildSha256);
console.log("REALWORLD_COMPOSED_ORIGINAL_BROWSER "+JSON.stringify(report));assert.equal(infra,false,"Browser evidence incomplete");assert.ok(["PASS_FULLSTACK","PASS_FULLSTACK_WITH_SKIPS"].includes(report.browser),"Original browser acceptance failed; see preserved report");

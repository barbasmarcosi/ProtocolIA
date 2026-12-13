// S21 frozen-engine diagnostic. An expected rejection is not acceptance.
import {spawnSync} from "node:child_process";
import {mkdirSync,writeFileSync,existsSync} from "node:fs";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
const repo=fileURLToPath(new URL("../../",import.meta.url));
const baseline="f2613a355b3f4b8d466eb3b4c472406577e35850";
const out=process.argv[2];
if(!out)throw Error("Usage: node experiments/five-system-holdout/s21-preflight.mjs NEW_EVIDENCE_DIR");
const evidence=resolve(out);
mkdirSync(evidence,{recursive:false});
const run=(args)=>spawnSync("git",args,{cwd:repo,encoding:"utf8"});
const head=run(["rev-parse","HEAD"]);
const diff=run(["diff","--exit-code",baseline,"--","packages","schemas","package.json","package-lock.json","scripts"]);
const untracked=run(["ls-files","--others","--exclude-standard","--","packages","schemas","scripts"]);
const report={baseline,head:head.stdout?.trim()??null,engineUnchanged:diff.status===0&&untracked.status===0&&!untracked.stdout?.trim(),results:[]};
const finish=()=>writeFileSync(join(evidence,"report.json"),JSON.stringify(report,null,2)+"\n");
if(head.status!==0||!report.engineUnchanged){report.blocker="Engine differs from S20 baseline or git unavailable";finish();process.exit(2);}
const tsp=join(repo,"node_modules","@typespec","compiler","cmd","tsp.js");
if(!existsSync(tsp)){report.blocker="Install locked dependencies and run npm run build:vnext first";finish();process.exit(2);}
for(const name of ["schedule-events","order-lines"]){
 const project=join(repo,"experiments","five-system-holdout","s21-candidates",name);
 const result=spawnSync(process.execPath,[tsp,"compile",project,"--output-dir",join(evidence,name)],{cwd:repo,encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024,env:{...process.env,NO_COLOR:"1",FORCE_COLOR:"0"}});
 const log=(result.stdout??"")+"\n"+(result.stderr??"");
 writeFileSync(join(evidence,name+".log"),log);
 const clean=log.replace(/\x1b\[[0-9;]*m/g,"");
 const diagnostics=[...clean.matchAll(/ - error ([^:]+): ([^\n]+)/g)].map(([,code,reason])=>({code,reason}));
 const expected=result.status===1&&diagnostics.length>0&&diagnostics.every(d=>d.code==="protocolia-invalid-read-collection");
 const outcome=result.error||result.signal||result.status===null?"blocked":result.status===0?"compiled-not-accepted":expected?"expected-rejection":"other-rejection";
 report.results.push({name,status:result.status,signal:result.signal,error:result.error?.message??null,diagnostics,outcome});
}
finish();
console.log(JSON.stringify(report,null,2));
if(report.results.some(r=>r.outcome!=="expected-rejection"))process.exitCode=1;

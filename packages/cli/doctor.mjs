import { spawnSync } from "node:child_process";

// Read-only probes: no installation, containers, database writes or credentials.
export function diagnose(target,{execute=spawnSync,nodeVersion=process.versions.node}={}){
  if(!["nestjs","modular-spring"].includes(target))throw Error("Unsupported doctor target");
  const checks=[];
  checks.push({name:"node",pass:Number(nodeVersion.split(".")[0])>=24,
    remedy:"Use Node.js 24 or newer (Node 24 is the verified baseline)."});
  function probe(name,command,args,remedy,accept=()=>true){
    let result;
    try {result=execute(command,args,{encoding:"utf8",timeout:10000,maxBuffer:1024*1024});}
    catch {result={status:null};}
    const pass=!result.error&&result.status===0&&accept((result.stdout||"")+(result.stderr||""));
    checks.push({name,pass,remedy});
  }
  probe("npm","npm",["--version"],"Install npm alongside Node.js; verify npm --version.");
  probe("docker-compose","docker",["compose","version"],"Install Docker with the Compose v2 plugin; verify docker compose version.");
  probe("docker-daemon","docker",["info","--format","{{.ServerVersion}}"],
    "Start Docker and check access to the selected Docker context; verify docker info.");
  if(target==="modular-spring"){
    probe("java","java",["-version"],"Select Java 21 using JAVA_HOME and PATH; verify java -version.",
      output=>/version "21[."]/.test(output));
    probe("maven","mvn",["--version"],"Install Maven and check PATH; verify mvn --version.");
  }
  return {target,pass:checks.every(check=>check.pass),checks};
}

export function doctor(argv){
  if(argv.length!==2||argv[0]!=="--target"||!["nestjs","modular-spring"].includes(argv[1]))
    throw Error("Usage: protocolia doctor --target <nestjs|modular-spring>");
  const report=diagnose(argv[1]);
  for(const check of report.checks)
    console.log(`${check.pass?"PASS":"FAIL"} ${check.name}${check.pass?"":": "+check.remedy}`);
  console.log("Tool availability only; does not verify dependencies, network, application behavior or production readiness.");
  if(!report.pass)throw Error("Toolchain incomplete; correct the failed checks above and rerun app:doctor.");
  console.log("PROTOCOLIA_DOCTOR_SUCCESS "+report.target);
}

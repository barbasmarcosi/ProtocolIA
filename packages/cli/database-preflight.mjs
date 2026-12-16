// Offline migration rehearsal. Never attach to, restore into, or alter the
// original Compose database. Only a SHA-256 verified snapshot is accepted.
import {spawnSync} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {closeSync,existsSync,openSync,readFileSync,readSync,rmSync,
  mkdtempSync,writeFileSync,unlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join,relative,resolve,sep} from "node:path";
import {verifyApp} from "./ownership.mjs";
import {verifyCheckpoint} from "./database-checkpoint.mjs";
import {evolve,additiveSql} from "./regeneration.mjs";

const deny=message=>{throw Error("DB preflight refused: "+message);};
const sha256=value=>createHash("sha256").update(value).digest("hex");
const quoted=value=>'"'+value.replaceAll('"','""')+'"';
function docker(args,{input,stdin,allowFailure=false,timeout=120000}={}){
  const child=spawnSync("docker",args,{encoding:"utf8",
    stdio:[stdin??"pipe","pipe","pipe"],input:stdin?undefined:input??"",
    timeout,maxBuffer:4*1024*1024});
  if(child.error)deny("Docker unavailable: "+child.error.message);
  if(!allowFailure&&child.status!==0)
    deny("Isolated PostgreSQL command failed: "+(child.stderr??"").slice(-750));
  return allowFailure?{status:child.status,stderr:child.stderr??"",
    stdout:child.stdout??""}:(child.stdout??"").trim();
}
const inside=(root,path)=>{
  const rel=relative(root,path);
  return rel===""||(!rel.startsWith(".."+sep)&&rel!==".."&&!rel.startsWith(sep));
};
export function preflightOptions(args){
  if(args.length!==6||args[2]!=="--checkpoint"||args[4]!=="--report")
    deny("Usage: app:db:preflight <TypeSpec-project> <generated-dir> --checkpoint <verified.dump> --report <new-report.json>");
  const project=resolve(args[0]),dir=resolve(args[1]),
    archive=resolve(args[3]),report=resolve(args[5]);
  if(!archive.endsWith(".dump")||!report.endsWith(".json")||
    inside(dir,report)||inside(project,report)||
    archive===report||archive+".json"===report)
    deny("Unsafe checkpoint or report destination");
  if(existsSync(report)||!existsSync(dirname(report)))
    deny("Report must be a new file in an existing directory (no overwrite)");
  if(!existsSync(join(project,"tspconfig.yaml"))||
    !existsSync(join(dir,"protocolia-build.json")))
    deny("Explicit source contracts and sealed generated application required");
  return {project,dir,archive,report};
}
// Hash each complete *old-column* row with PostgreSQL's built-in SHA-256,
// sort the row digests (including duplicates) and stream the result to a
// private temporary file. A second SHA-256 attests to the ordered multiset.
// Unlike SUM(hashtextextended), no cancellation can hide two changed rows.
// A column renamed in place is read under its new name and hashed under its
// old one, so the digest still proves every stored value is unchanged. A
// column with declared rewrites is hashed, before the SQL, with those values
// already replaced, so the digest after it proves that only they changed.
function exactRowsDigest(container,table,columns,database="protocolia",renamed={},rewritten={},recomputed={}){
  const value=c=>Object.hasOwn(recomputed,c)?"CAST(("+recomputed[c].expression+") AS "+recomputed[c].type+")":Object.hasOwn(rewritten,c)?"CASE "+quoted(c)+" "+rewritten[c].map(([from,to])=>
    "WHEN '"+from+"' THEN '"+to+"'").join(" ")+" ELSE "+quoted(c)+" END":quoted(c);
  const select=columns.map(c=>Object.hasOwn(renamed,c)?quoted(renamed[c])+" AS "+quoted(c):
    Object.hasOwn(rewritten,c)||Object.hasOwn(recomputed,c)?value(c)+" AS "+quoted(c):quoted(c)).join(",");
  const sql="COPY (SELECT h FROM (SELECT encode(sha256(convert_to("+
    "row_to_json(t)::text,'UTF8')),'hex') AS h FROM (SELECT "+select+
    " FROM "+quoted(table)+") t) hashes ORDER BY h) TO STDOUT";
  const path=join(tmpdir(),"pia-row-digest-"+randomBytes(16).toString("hex")+".tmp");
  let fd;
  try{
    fd=openSync(path,"wx",0o600);
    const proc=spawnSync("docker",["exec",container,"psql","-X","-q",
      "-U","protocolia","-d",database,"-v","ON_ERROR_STOP=1","-c",sql],
      {encoding:"utf8",timeout:600000,maxBuffer:1024*1024,
        stdio:["ignore",fd,"pipe"]});
    if(proc.error||proc.status!==0)
      deny("Failed to stream the isolated PostgreSQL row digest: "+
        (proc.stderr??proc.error?.message??"").slice(-450));
    closeSync(fd);fd=undefined;
    const reader=openSync(path,"r"),buf=Buffer.allocUnsafe(1024*1024);
    const sha=createHash("sha256");
    let rows=0,lineLength=0,n=0;
    try{
      while((n=readSync(reader,buf,0,buf.length,null))!==0){
        sha.update(buf.subarray(0,n));
        for(let i=0;i<n;i++){
          const byte=buf[i];
          if(byte===10){
            if(lineLength!==64)deny("Unexpected PostgreSQL digest row format");
            rows++;lineLength=0;
          }else if((byte>=48&&byte<=57)||(byte>=97&&byte<=102)){
            lineLength++;
            if(lineLength>64)deny("Invalid PostgreSQL digest row length");
          }else deny("Unexpected nonhexadecimal PostgreSQL digest output");
        }
      }
      if(lineLength!==0)deny("Truncated PostgreSQL digest stream");
      return {count:rows,sha256:sha.digest("hex")};
    }finally{closeSync(reader);}
  }finally{
    if(fd!==undefined)closeSync(fd);
    if(existsSync(path))unlinkSync(path);
  }
}
function queryCatalog(container,sql,database="protocolia"){
  return docker(["exec",container,"psql","-X","-U","protocolia",
    "-d",database,"-v","ON_ERROR_STOP=1","-At","-c",sql]);
}
export function tableSnapshot(container,database="protocolia",{rewritten={},recomputed={}}={}){
  const tables=queryCatalog(container,"SELECT tablename FROM pg_catalog.pg_tables "+
    "WHERE schemaname='public' ORDER BY tablename",database).split("\n").filter(Boolean);
  const snapshot={};
  let totalRows=0;
  for(const name of tables){
    const escaped=name.replaceAll("'","''");
    const columns=queryCatalog(container,"SELECT column_name FROM information_schema.columns "+
      "WHERE table_schema='public' AND table_name='"+escaped+"' "+
      "ORDER BY ordinal_position",database).split("\n").filter(Boolean);
    if(!columns.length)deny("Missing columns in "+name);
    const result=exactRowsDigest(container,name,columns,database,{},rewritten[name]??{},recomputed[name]??{});
    snapshot[name]={columns,...result};
    totalRows+=result.count;
  }
  return {snapshot,totalRows};
}
// I9: the columns a rename step moves, taken only from the plan's own validated
// RENAME COLUMN statements, one for each renameField change.
export function renamedColumns(plan,sql){
  const renames=plan.changes.filter(change=>change.kind==="renameField");
  const map={};
  if(!renames.length)return map;
  const statements=sql.split("\n").map(line=>line.trim()).filter(Boolean);
  const found=statements.map(line=>/^ALTER TABLE ([a-z_][a-z0-9_]*) RENAME COLUMN ([a-z_][a-z0-9_]*) TO ([a-z_][a-z0-9_]*);$/.exec(line));
  if(found.some(match=>!match)||found.length!==renames.length)
    deny("A rename step must contain only one RENAME COLUMN statement for each renamed field");
  for(const [,table,from,to] of found){
    map[table]??={};
    if(Object.hasOwn(map[table],from)||Object.values(map[table]).includes(to))deny("Column renamed twice: "+table+"."+from);
    map[table][from]=to;
  }
  return map;
}
// I12: the stored values a choice step rewrites, taken only from the plan's own
// validated UPDATE statements, one for each declared rewrite.
export function rewrittenColumns(plan,sql){
  const declared=plan.changes.filter(change=>change.kind==="changeChoices").flatMap(change=>change.rewrites??[]);
  const map={};
  const found=sql.split("\n").map(line=>line.trim()).filter(line=>line.startsWith("UPDATE "))
    .map(line=>/^UPDATE ([a-z_][a-z0-9_]*) SET ([a-z_][a-z0-9_]*) = '([a-z][a-z0-9_-]*)' WHERE \2 = '([a-z][a-z0-9_-]*)';$/.exec(line));
  if(!plan.changes.some(change=>change.kind==="changeChoices"))return map;
  if(found.some(match=>!match)||found.length!==declared.length)
    deny("A choice step must contain one UPDATE statement for each declared rewrite");
  for(const [,table,column,to,from] of found){
    if(!declared.some(r=>r.from===from&&r.to===to))deny("Undeclared rewrite: "+table+"."+column);
    map[table]??={};map[table][column]??=[];
    if(map[table][column].some(([old])=>old===from))deny("Value rewritten twice: "+table+"."+column);
    map[table][column].push([from,to]);
  }
  return map;
}
// I16: the computed columns a rule change recomputes. Each is one DROP COLUMN
// followed by one ADD COLUMN of a stored generated column with the same name;
// the rows are expected to hold the new rule computed from the old row.
const generatedColumn=/^ALTER TABLE ([a-z_][a-z0-9_]*) ADD COLUMN ([a-z_][a-z0-9_]*) ([A-Z]+(?:\(\d+(?:,\d+)?\))?) GENERATED ALWAYS AS \(([a-z0-9_ *+\-(),.:]+?)\) STORED NOT NULL[^;]*;$/;
function recomputedPairs(statements){
  const map={};
  for(let i=0;i<statements.length;i++){
    const drop=/^ALTER TABLE ([a-z_][a-z0-9_]*) DROP COLUMN ([a-z_][a-z0-9_]*);$/.exec(statements[i]);
    if(!drop)continue;
    const add=generatedColumn.exec(statements[i+1]??"");
    if(!add||add[1]!==drop[1]||add[2]!==drop[2])deny("A dropped column must be added again as the same computed column: "+drop[1]+"."+drop[2]);
    map[drop[1]]??={};
    if(Object.hasOwn(map[drop[1]],drop[2]))deny("Computed column recomputed twice: "+drop[1]+"."+drop[2]);
    map[drop[1]][drop[2]]={type:add[3],expression:add[4]};
    i++;
  }
  return map;
}
export function recomputedColumns(plan,sql){
  const changes=plan.changes.filter(change=>change.kind==="changeComputedRule");
  const statements=sql.split("\n").map(line=>line.trim()).filter(Boolean);
  if(!changes.length){
    if(statements.some(line=>/ DROP COLUMN /.test(line)))deny("Only a computed rule change may drop a column");
    return {};
  }
  if(statements.length!==changes.length*2)deny("A computed rule step must contain one DROP and one ADD COLUMN for each changed rule");
  const map=recomputedPairs(statements);
  if(Object.values(map).reduce((n,columns)=>n+Object.keys(columns).length,0)!==changes.length)
    deny("A computed rule step must contain one DROP and one ADD COLUMN for each changed rule");
  return map;
}
// db:stage: the installed migration is bound by hash to a preflight that passed,
// so the columns it renames and the stored values it rewrites are read from its
// own statements, in the forms that renamedColumns and rewrittenColumns accept.
export function migrationColumnMoves(sql){
  const renamed={},rewritten={};
  const recomputed=recomputedPairs(sql.split("\n").map(l=>l.trim()).filter(Boolean));
  for(const line of sql.split("\n").map(l=>l.trim())){
    const rename=/^ALTER TABLE ([a-z_][a-z0-9_]*) RENAME COLUMN ([a-z_][a-z0-9_]*) TO ([a-z_][a-z0-9_]*);$/.exec(line);
    if(rename){
      const table=(renamed[rename[1]]??={});
      if(Object.hasOwn(table,rename[2]))deny("Column renamed twice: "+rename[1]+"."+rename[2]);
      table[rename[2]]=rename[3];continue;
    }
    const rewrite=/^UPDATE ([a-z_][a-z0-9_]*) SET ([a-z_][a-z0-9_]*) = '([a-z][a-z0-9_-]*)' WHERE \2 = '([a-z][a-z0-9_-]*)';$/.exec(line);
    if(rewrite){
      const values=((rewritten[rewrite[1]]??={})[rewrite[2]]??=[]);
      if(values.some(([old])=>old===rewrite[4]))deny("Value rewritten twice: "+rewrite[1]+"."+rewrite[2]);
      values.push([rewrite[4],rewrite[3]]);
    }
  }
  return {renamed,rewritten,recomputed};
}
export function verifyRows(container,before,database="protocolia",{renamed={}}={}){
  const current=queryCatalog(container,"SELECT tablename FROM pg_catalog.pg_tables "+
    "WHERE schemaname='public' ORDER BY tablename",database).split("\n").filter(Boolean);
  const oldTables=Object.keys(before.snapshot);
  for(const table of oldTables){
    if(!current.includes(table))deny("Existing table disappeared: "+table);
    const {columns,count,sha256}=before.snapshot[table];
    const result=exactRowsDigest(container,table,columns,database,renamed[table]??{});
    if(result.count!==count||result.sha256!==sha256)
      deny("Existing row count/cryptographic digest differs after SQL: "+table);
  }
  return {tablesChecked:oldTables.length,rowsChecked:before.totalRows,
    newTables:current.length-oldTables.length};
}
export async function preflightMigration(args){
  const options=preflightOptions(args);
  verifyApp(options.dir);
  const build=JSON.parse(readFileSync(join(options.dir,"protocolia-build.json"),"utf8"));
  const archive=verifyCheckpoint(options.archive);
  if(!archive.contractSha256||archive.contractSha256!==build.contractSha256||
    archive.target!==build.target)
    deny("Checkpoint source contract/adapter differs from the generated app");
  const plan=await evolve("plan",options.project,options.dir);
  if(!plan.compatible)deny("TypeSpec evolution is not additive: "+plan.blockers.join("; "));
  const nextIr=JSON.parse(readFileSync(join(options.project,
    "tsp-output/@protocolia/compiler/ir.json"),"utf8"));
  const sql=additiveSql(plan,nextIr);
  // A step that only moves operations between capabilities changes no schema.
  // It is still rehearsed: the checkpoint must restore and every row must be
  // read back unchanged, but no SQL is applied.
  const schemaless=plan.changes.length>0&&
    plan.changes.every(change=>change.kind==="changeCapability");
  if(!sql.trim()&&!schemaless)deny("No SQL schema migration to rehearse");
  if(sql.trim()&&schemaless)deny("A capability change must not produce SQL");
  const renamed=renamedColumns(plan,sql);
  const rewritten=rewrittenColumns(plan,sql);
  const recomputed=recomputedColumns(plan,sql);
  const sqlHash=sha256(sql);
  const id="pia_preflight_"+randomBytes(8).toString("hex");
  const temp=mkdtempSync(join(tmpdir(),"pia-preflight-"));
  const started=Date.now();
  let startedContainer=false;
  try{
    const env=join(temp,"db.env");
    writeFileSync(env,"POSTGRES_DB=protocolia\nPOSTGRES_USER=protocolia\n"+
      "POSTGRES_PASSWORD="+randomBytes(24).toString("hex")+"\n",
      {mode:0o600,flag:"wx"});
    // Network access is categorically disabled. The container has its own
    // anonymous PGDATA volume, removed with --rm. The user DB is never mounted.
    docker(["run","--detach","--rm","--network","none","--name",id,
      "--memory","1g","--cpus","2","--env-file",env,
      "postgres:16.15-alpine"],{timeout:120000});
    startedContainer=true;
    let ready=false;
    for(let i=0;i<90;i++){
      // The official PostgreSQL image briefly runs a bootstrap server and
      // shuts it down. A premature pg_isready succeeds on that server;
      // restoration must wait until initdb finishes and the final server starts.
      const logs=docker(["logs",id],{allowFailure:true,timeout:10000});
      const initialized=logs.status===0&&
        (logs.stderr+logs.stdout).includes("PostgreSQL init process complete; ready for start up.");
      if(initialized){
        const response=docker(["exec",id,"psql","-X","-U","protocolia",
          "-d","protocolia","-At","-c","SELECT 1"],{allowFailure:true,timeout:10000});
        if(response.status===0){ready=true;break;}
      }
      await new Promise(done=>setTimeout(done,550));
    }
    if(!ready)deny("Isolated PostgreSQL final server did not become ready");
    const fd=openSync(options.archive,"r");
    try{
      docker(["exec","-i",id,"pg_restore","-U","protocolia","-d","protocolia",
        "--no-owner","--no-acl","--exit-on-error","--single-transaction"],
        {stdin:fd,timeout:600000});
    }finally{closeSync(fd);}
    const before=tableSnapshot(id,"protocolia",{rewritten,recomputed});
    // Applying only the SQL built from the already validated canonical diff.
    // -1 enforces transactional DDL: incompatible old rows leave no partial
    // schema changes. Network, application volume and original DB are absent.
    if(!schemaless)docker(["exec","-i",id,"psql","-X","-1","-v","ON_ERROR_STOP=1",
      "-U","protocolia","-d","protocolia","-f","-"],
      {input:sql+"\n",timeout:600000});
    const preserved=verifyRows(id,before,"protocolia",{renamed});
    const report={schema:2,status:"pass",target:build.target,
      rowAttestation:"sha256-sorted-row-json-v1",
      sourceContractSha256:build.contractSha256,
      checkpointSha256:archive.archiveSha256,
      proposedSqlSha256:sqlHash,
      proposedIrSha256:sha256(JSON.stringify(nextIr)),
      changeCount:plan.changes.length,schemaChange:!schemaless,
      ...preserved,postgresImage:"postgres:16.15-alpine",
      isolatedNetwork:"none",originDatabaseAccess:false,
      elapsedSeconds:Math.round((Date.now()-started)/1000),
      warning:"Streams PostgreSQL SHA-256 of every old-column row in every public table, verifies exact row multiset after SQL. This is a single restored snapshot, not proof of live-db freshness, DB isolation from local Docker admins or production readiness."};
    writeFileSync(options.report,JSON.stringify(report,null,2)+"\n",
      {flag:"wx",mode:0o600});
    console.log("PROTOCOLIA_DB_PREFLIGHT_PASS "+JSON.stringify(report));
    return report;
  }finally{
    if(startedContainer)try{
      docker(["rm","--force","--volumes",id],{timeout:60000});
    }catch(error){
      console.error("PROTOCOLIA_DB_PREFLIGHT_CLEANUP_FAILED "+error.message);
      process.exitCode=1;
    }
    rmSync(temp,{recursive:true,force:true});
  }
}

// Standalone native PostgreSQL witness: uses a random disposable Docker DB,
// no production data, no real credentials, no external provider. No CI added.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {authenticationSessionSql} from "../../packages/adapters/authentication-session-sql.mjs";
const name="pia-auth-"+randomBytes(8).toString("hex"),password=randomBytes(24).toString("hex");
const spec={idleSeconds:600,absoluteSeconds:86400,attempt:{accountFailures:3,originFailures:6,lockSeconds:3600,lockoutsToBan:3,banWindowSeconds:86400}};
const plan=authenticationSessionSql(spec);
const A="00000000-0000-4000-8000-000000000001",B="00000000-0000-4000-8000-000000000002";
const X="a".repeat(64),Y="b".repeat(64),Z="c".repeat(64),T="d".repeat(64),U="e".repeat(64);
function docker(args,{input,allowFailure=false}={}){
 const r=spawnSync("docker",args,{input,encoding:"utf8",timeout:120000,maxBuffer:4*1024*1024});
 if(!allowFailure&&(r.error||r.status!==0))throw Error((r.stderr||r.error?.message||"Docker failed").replaceAll(password,"[redacted]"));
 return r;
}
function query(sql,{allowFailure=false}={}){
 const r=docker(["exec","-i",name,"psql","-X","-A","-t","-q","-v","ON_ERROR_STOP=1","-U","protocolia","-d","protocolia"],{input:sql,allowFailure});
 return allowFailure?r:r.stdout.trim();
}
const login=(a,origin,match,epoch=null,token=null)=>JSON.parse(query("SELECT public.pia_auth_login_settle("+[a,origin,match,epoch,token].map(v=>v===null?"NULL":typeof v==="string"?"'"+v+"'":String(v)).join(",")+");"));
const access=(token,logout=false)=>JSON.parse(query("SELECT public.pia_auth_session_access('"+token+"',"+logout+");"));
let started=false;
try{
 // Existing local image is preferred; this is a disposable isolated DB, no ports.
 docker(["run","--detach","--name",name,"--network","none","-e","POSTGRES_USER=protocolia","-e","POSTGRES_DB=protocolia","-e","POSTGRES_PASSWORD="+password,"postgres:16"]);started=true;
 for(let i=0;i<60;i++){
  if(docker(["exec",name,"pg_isready","-h","127.0.0.1","-U","protocolia","-d","protocolia"],{allowFailure:true}).status===0)break;
  if(i===59)throw Error("PostgreSQL did not become ready");
  await new Promise(r=>setTimeout(r,1000));
 }
 query("CREATE TABLE protocolia_account_credential(account_id text PRIMARY KEY,password_hash text NOT NULL);\n"+plan.schema.join("\n"));
 query("INSERT INTO protocolia_account_credential(account_id,password_hash) VALUES ('"+A+"','synthetic-a'),('"+B+"','synthetic-b');");
 const fail=()=>login(A,X,false,0);
 assert.equal(fail().admitted,false);assert.equal(fail().admitted,false);
 const third=fail();assert.ok(third.events.some(e=>e.subject==="account"&&e.kind==="locked"));
 assert.equal(login(A,X,true,0,T).admitted,false);
 assert.equal(query("SELECT count(*) FROM protocolia_auth_session;"),"0");
 for(let i=0;i<3;i++)login(null,X,false);
 // Account-blocked request did not consume origin failures; unknown identity did.
 assert.equal(query("SELECT (locked_until IS NOT NULL)::text FROM protocolia_auth_attempt WHERE subject_kind='origin' AND subject_key='"+X+"';"),"true");
 assert.equal(login(B,X,true,0,T).admitted,false);
 // Explicit administrative release (authorization exercised at future HTTP edge).
 query("SELECT public.pia_auth_release_settle('account','"+A+"'); SELECT public.pia_auth_release_settle('origin','"+X+"');");
 assert.equal(login(A,X,true,0,T).admitted,true);
 assert.deepEqual(access(T),{admitted:true,account:A});
 // Database-owned time: alter the disposable fixture's stored timestamps,
 // never expose a caller-controlled clock in production functions.
 query("UPDATE protocolia_auth_session SET issued_at=issued_at-601,last_seen=last_seen-601,absolute_until=absolute_until-601 WHERE token_digest='"+T+"';");
 assert.equal(access(T).admitted,false);
 assert.equal(query("SELECT revoke_reason FROM protocolia_auth_session WHERE token_digest='"+T+"';"),"idle");
 assert.equal(access(T).admitted,false);
 assert.equal(query("SELECT count(*) FROM protocolia_auth_event WHERE subject='session' AND kind='idle';"),"1");
 assert.equal(login(A,Y,true,0,U).admitted,true);
 query("UPDATE protocolia_account_credential SET password_hash='synthetic-rotated' WHERE account_id='"+A+"';");
 assert.equal(access(U).admitted,false);
 assert.equal(query("SELECT revoke_reason FROM protocolia_auth_session WHERE token_digest='"+U+"';"),"credential");
 const stale=query("SELECT public.pia_auth_login_settle('"+A+"','"+Y+"',true,0,'"+T+"');",{allowFailure:true});
 assert.notEqual(stale.status,0);assert.match(stale.stderr,/Credential changed/);
 const V="f".repeat(64);assert.equal(login(A,Z,true,1,V).admitted,true);
 assert.deepEqual(access(V,true),{admitted:false,loggedOut:true});
 assert.equal(access(V).admitted,false);
 // A settlement error must undo counters, events and session alike.
 const before=query("SELECT count(*) FROM protocolia_auth_event;");
 const beforeState=query("SELECT row_to_json(t) FROM (SELECT * FROM protocolia_auth_attempt WHERE subject_kind='account' AND subject_key='"+B+"') t;");
 const conflict=query("SELECT public.pia_auth_login_settle('"+B+"','"+Y+"',true,0,'"+V+"');",{allowFailure:true});
 assert.notEqual(conflict.status,0);
 assert.equal(query("SELECT count(*) FROM protocolia_auth_event;"),before);
 assert.equal(query("SELECT count(*) FROM protocolia_auth_session WHERE account_id='"+B+"';"),"0");
 assert.equal(query("SELECT row_to_json(t) FROM (SELECT * FROM protocolia_auth_attempt WHERE subject_kind='account' AND subject_key='"+B+"') t;"),beforeState);
 console.log("AUTH_SESSION_SQL_PASS idle=pass credential_epoch=pass logout=pass rollback=pass");
}finally{
 if(started)docker(["rm","--force","--volumes",name],{allowFailure:true});
}

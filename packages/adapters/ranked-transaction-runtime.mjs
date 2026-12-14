/** Candidate PostgreSQL executor. The adapter must supply an authenticated
 * principal's actual grants, never grants from the request. No HTTP binding.
 * No retry of ambiguous COMMIT outcomes or non-transactional side effects.
 */
import {bindRankedCommand} from "./ranked-command-candidate.mjs";
import {exactMinorUnits} from "./ranked-transaction-plan.mjs";
import {bindRankedCommandWire,normalizeRankedWire} from "./ranked-command-wire.mjs";
export class RankedCommandProblem extends Error{
 constructor(status,message){super(message);this.status=status;}
}
const problem=(s,m)=>{throw new RankedCommandProblem(s,m);};
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const sameKeys=(x,keys)=>plain(x)&&Object.keys(x).sort().join(",")===[...keys].sort().join(",");
function value(p,v){
 if(p.type==="int32"){if(!Number.isInteger(v)||v<p.min||v>p.max)problem(400,"Invalid criterion");}
 else if(typeof v!=="string"||v.includes("\u0000")||[...v].length<p.minLength||[...v].length>p.maxLength)problem(400,"Invalid criterion");
 return v;
}
function canonical(p,v){
 let n;
 try{n=exactMinorUnits(v,p.precision,p.scale);if(n<exactMinorUnits(p.min,p.precision,p.scale)||n>exactMinorUnits(p.max,p.precision,p.scale))throw Error();}
 catch{problem(400,"Invalid exact amount");}
 const sign=n<0n?"-":"",digits=(n<0n?-n:n).toString().padStart(p.scale+1,"0");
 return sign+(p.scale?digits.slice(0,-p.scale)+"."+digits.slice(-p.scale):digits);
}
const one=(r,status,message)=>{if(!Array.isArray(r.rows)||r.rows.length!==1)problem(status,message);return r.rows[0];};
export async function executeRankedCommand(pool,ir,name,input,principal){
 const p=bindRankedCommand(ir,name);
 if(!principal)problem(401,"Authentication required");
 if(!(principal.grants instanceof Set)||p.requiredCapabilities.some(g=>!principal.grants.has(g)))problem(403,"Missing command authority");
 const roots=p.roles.filter(r=>r.alternatives);
 if(!sameKeys(input,["roles","amounts"])||!sameKeys(input.roles,roots.map(r=>r.alias))||!sameKeys(input.amounts,p.parameters.map(x=>x.name)))problem(400,"Invalid command input");
 const selected=new Map(),amounts=new Map();
 for(const r of roots){
  const body=input.roles[r.alias],a=r.alternatives.find(a=>sameKeys(body,a.parameters.map(x=>x.name)));
  if(!a)problem(400,"Invalid selection alternative");
  selected.set(r.alias,{a,args:a.parameters.map(x=>value(x,body[x.name]))});
 }
 for(const x of p.parameters)amounts.set(x.name,canonical(x,input.amounts[x.name]));
 for(let attempt=1;attempt<=3;attempt++){
  const client=await pool.connect();let begun=false,committing=false,retry=false,discard=false;
  try{
   await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");begun=true;
   const ids=new Map();
   for(const r of p.roles){
    let row;
    if(r.alternatives){
     const {a,args}=selected.get(r.alias);
     row=one(await client.query(a.nest,args),404,"Selection missing");
     if(a.position==="only"&&String(row.matched)!=="1")problem(409,"Selection ambiguous");
    }else row=one(await client.query(r.resolveSql.nest,[ids.get(r.from.role)]),404,"Reference missing");
    if(typeof row.identity!=="string"||!row.identity)problem(409,"Invalid resolved identity");
    ids.set(r.alias,row.identity);
   }
   for(const lock of p.locks){
    const keys=[...new Set(lock.roles.map(r=>ids.get(r)))];
    const rows=(await client.query(lock.nest,[keys])).rows;
    if(rows.length!==keys.length||new Set(rows.map(r=>r.identity)).size!==keys.length||rows.some(r=>!keys.includes(r.identity)))problem(409,"Lock set changed");
   }
   for(const u of p.updates){
    const args=[ids.get(u.role),...u.fields.map(f=>f.amount.one?"1":amounts.get(f.amount.parameter))];
    one(await client.query(u.nest,args),409,"Effect invariant");
   }
   for(const u of p.textUpdates){
    const args=u.bindings.map(b=>b.role?ids.get(b.role):amounts.get(b.parameter));
    one(await client.query(u.nest,args),409,"Text effect invariant");
   }
   const args=p.create.bindings.map(v=>v.kind==="role"?ids.get(v.role):amounts.get(v.parameter));
   const created=one(await client.query(p.create.nest,args),409,"Authored row missing").result;
   const row=one(await client.query(p.result.nest,[ids.get(p.result.role)]),409,"Result missing").result;
   if(!plain(row)||!plain(created))problem(409,"Invalid result");
   committing=true;await client.query("COMMIT");begun=false;
   return {[p.result.roleKey]:row,[p.result.createdKey]:created};
  }catch(e){
   // Only explicit PostgreSQL serialization/deadlock failures are safe to
   // retry, after a successful rollback. Network/unknown COMMIT outcomes
   // must be reconciled by a future idempotency policy, never replayed here.
   if(begun)try{await client.query("ROLLBACK");begun=false;}catch{discard=true;throw e;}
   else discard=true;
   if(committing&&!["40001","40P01"].includes(e.code))discard=true;
   if(["40001","40P01"].includes(e.code)&&!discard)retry=true;
   else if(!committing&&["23505","23503","23514","22003"].includes(e.code))problem(409,"Write invariant");
   else throw e;
  }finally{client.release(discard?true:undefined);}
  if(!retry||attempt===3)problem(409,"Transaction contention");
 }
}

// Source DTO binding is separate from the transaction executor. Only the
// generated/validated OpenAPI contract can establish the mapping.
export async function executeRankedWire(pool,ir,name,api,input,principal){
 const w=bindRankedCommandWire(ir,name,api);
 if(!principal)problem(401,"Authentication required");
 if(!(principal.grants instanceof Set)||w.plan.requiredCapabilities.some(g=>!principal.grants.has(g)))problem(403,"Missing command authority");
 let normalized;try{normalized=normalizeRankedWire(w,input);}catch{problem(400,"Invalid command input");}
 return executeRankedCommand(pool,ir,name,normalized,principal);
}

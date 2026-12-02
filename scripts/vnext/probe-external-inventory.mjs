import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {randomBytes,createHash} from "node:crypto";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,cpSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createServer} from "node:net";
import {createRequire} from "node:module";


const root=resolve(process.argv[2]);
const scratch=mkdtempSync(join(tmpdir(),"pia-financial-guard-"));
const project="pia_financial_"+randomBytes(5).toString("hex");
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString("hex"),
  PROTOCOLIA_ALLOW_DEMO_AUTH:"true",
  PROTOCOLIA_MANAGER_USERNAME:"payment_manager",
  PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString("hex"),
  PROTOCOLIA_READER_USERNAME:"payment_reader",
  PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString("hex")
};
let started=false;
const cases=[];
function pass(id){assert.ok(!cases.includes(id));cases.push(id);
  console.log("PROTOCOLIA_V12D_FINANCE_CASE_PASS "+id);}
function docker(...args){
  const cmd=spawnSync("docker",["compose","--project-name",project,"--env-file",
    join(scratch,"env"),...args],{cwd:root,env:{...process.env,...env},
    encoding:"utf8",timeout:600000,maxBuffer:3*1024*1024});
  if(cmd.error||cmd.status!==0)throw Error("Compose "+args.join(" ")+": "+
    (cmd.stderr??cmd.error?.message??"").slice(-1600));
  return cmd.stdout?.trim();
}
const sql=statement=>docker("exec","-T","db","psql","-v","ON_ERROR_STOP=1",
    "-U","protocolia","-d","protocolia","-Atc",statement);
async function freePort(){return await new Promise((yes,no)=>{
  const s=createServer();s.once("error",no);
  s.listen(0,"127.0.0.1",()=>{const p=s.address().port;
    s.close(err=>err?no(err):yes(p));});
});}
async function ready(base){for(let i=0;i<120;i++){
  try{const res=await fetch(base+"/health",{signal:AbortSignal.timeout(2000)});
    if(res.status===200)return;}catch{}
  await new Promise(r=>setTimeout(r,1000));
}throw Error("Generated application not healthy");}
function auth(role){const m=role==="reader";
  return "Basic "+Buffer.from((m?env.PROTOCOLIA_READER_USERNAME:env.PROTOCOLIA_MANAGER_USERNAME)+":"+
    (m?env.PROTOCOLIA_READER_PASSWORD:env.PROTOCOLIA_MANAGER_PASSWORD)).toString("base64");}
function verifyInventoryPassport(){
 const req=join(root,"protocolia-passport-inputs/requirements.json");
 const decisions=join(root,"protocolia-passport-inputs/decisions.json");
 const result=spawnSync(process.execPath,[join(root,"protocolia-passport-verify.mjs"),"verify",
  "--ir",join(root,"protocolia-contract-ir.json"),"--out",join(root,"passport"),
  "--requirements",req,"--decisions",decisions],{encoding:"utf8"});
 assert.equal(result.status,0,result.stdout+result.stderr);
 const trace=JSON.parse(readFileSync(join(root,"passport/docs/traceability.json"),"utf8"));
 assert.equal(trace.requirementMappingProvided,true);
 assert.equal(trace.requirements.find(r=>r.id==="INV-02").operations.includes("createItem"),true);
 assert.deepEqual(trace.requirements.find(r=>r.id==="DEMO-LOCATION").operations,[]);
 assert.ok(trace.requirements.every(r=>r.verification==="NOT_RUN"));
 const ledger=JSON.parse(readFileSync(decisions,"utf8"));
 assert.ok(ledger.decisions.every(d=>d.state==="unresolved"));
 return {requirements:readFileSync(req,"utf8"),decisions:readFileSync(decisions,"utf8")};
}
let base;
async function request(path,{method="GET",role="manager",body}={}){
  const res=await fetch(base+path,{
    method,headers:{Authorization:auth(role),
      ...(body===undefined?{}:{"Content-Type":"application/json"})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const raw=await res.text();let data;
  try{data=JSON.parse(raw);}catch{data=raw;}
  return {status:res.status,data};
}
async function status(path,expected,opts){const res=await request(path,opts);
  assert.equal(res.status,expected,path+" "+JSON.stringify(res.data));
  return res.data;}


try {
 const metadata=JSON.parse(readFileSync(join(root,"protocolia-build.json"),"utf8"));
 assert.ok(metadata.passport?.requirementsProvided&&metadata.passport?.decisionsProvided,
  "Inventory acceptance requires --passport-requirements and --passport-decisions; see the example README");
 const passportInputs=verifyInventoryPassport();
 const port=await freePort();env.PROTOCOLIA_HOST_PORT=String(port);
 writeFileSync(join(scratch,"env"),Object.entries(env).map(([k,v])=>k+"="+v).join("\n"),{mode:0o600});
 started=true;docker("up","--detach","--build");base="http://127.0.0.1:"+port;await ready(base);
 for(const code of ["STRINGS","KEYS"])await status("/api/categories",201,{method:"POST",body:{code,name:code,description:"Demo category"}});
 await status("/api/items",201,{method:"POST",body:{sku:"GUITAR",name:"Guitar",description:"Demo instrument",categoryCode:"STRINGS"}});
 const {chromium}=await import("playwright");
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.on("pageerror",error=>console.error("INVENTORY_BROWSER_ERROR",error.message));
  page.on("response",async response=>{
    if(response.status()>=400&&response.url().startsWith(base))
      console.error("INVENTORY_HTTP_ERROR",response.status(),new URL(response.url()).pathname,await response.text());
  });
  await page.goto(base);
  await page.getByTestId("username").fill(env.PROTOCOLIA_MANAGER_USERNAME);
  await page.getByTestId("password").fill(env.PROTOCOLIA_MANAGER_PASSWORD);
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  const navigate=async name=>page.getByRole("navigation",{name:"Secciones de la aplicación"}).getByRole("button",{name,exact:true}).click();
  await navigate("Category");
  await page.getByTestId("open-detail-KEYS").click();
  let listed=page.waitForResponse(r=>r.url().includes("/api/items/search?")&&new URL(r.url()).searchParams.get("categoryCode")==="KEYS");
  await page.getByTestId("related-Item-categoryCode").click();
  assert.equal((await (await listed).json()).total,0);
  assert.equal(new URL(page.url()).searchParams.get("filter.categoryCode"),"KEYS");
  await page.goBack();
  await page.getByTestId("open-detail-STRINGS").click();
  listed=page.waitForResponse(r=>r.url().includes("/api/items/search?")&&new URL(r.url()).searchParams.get("categoryCode")==="STRINGS");
  await page.getByTestId("related-Item-categoryCode").click();
  assert.equal((await (await listed).json()).total,1);
  await page.reload();
  await page.getByTestId("username").fill(env.PROTOCOLIA_MANAGER_USERNAME);
  await page.getByTestId("password").fill(env.PROTOCOLIA_MANAGER_PASSWORD);
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  assert.equal(new URL(page.url()).searchParams.get("filter.categoryCode"),"STRINGS");
  try{await page.getByTestId("open-detail-GUITAR").click();}
  catch(error){console.error("INVENTORY_VISIBLE_STATE",await page.locator("body").innerText());throw error;}
  const dialog=page.getByTestId("detail-dialog");
  for(const [operation,value,field] of [["changeItemname","Browser guitar","name"],["changeItemdescription","Browser description","description"]]){
   await dialog.getByTestId("root-edit-field").selectOption(operation);
   await dialog.getByTestId("rename").fill(value);
   const response=page.waitForResponse(r=>r.request().method()==="PATCH"&&r.url().endsWith("/"+field));
   await dialog.getByRole("button",{name:"Guardar cambios",exact:true}).click();
   assert.equal((await response).status(),200);
   assert.equal((await status("/api/items/GUITAR",200))[field],value);
  }
  console.log("EXTERNAL_INVENTORY_ROOT_EDIT_BROWSER_PASS");
  await dialog.getByRole("button",{name:"Cerrar detalle",exact:true}).click();
  await navigate("Category");
  await page.getByTestId("open-create").click();
  for(const [field,value] of Object.entries({code:"BROWSER",name:"Browser category",description:"Created in UI"}))
    await page.getByTestId("create-"+field).fill(value);
  let changed=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/api/categories"));
  await page.getByTestId("create-dialog").getByRole("button",{name:"Crear",exact:true}).click();
  assert.equal((await changed).status(),201);
  await page.getByTestId("open-detail-BROWSER").click();
  await page.getByTestId("related-Item-categoryCode").click();
  await page.getByTestId("open-create").click();
  for(const [field,value] of Object.entries({sku:"BROWSER-ITEM",name:"Browser item",description:"Created in UI"}))
    await page.getByTestId("create-"+field).fill(value);
  await page.getByTestId("create-categoryCode").click();
  await page.getByRole("option",{name:/Browser category/}).click();
  changed=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/api/items"));
  await page.getByTestId("create-dialog").getByRole("button",{name:"Crear",exact:true}).click();
  assert.equal((await changed).status(),201);
  assert.equal((await status("/api/items/BROWSER-ITEM",200)).categoryCode,"BROWSER");
  page.on("dialog",dialog=>dialog.accept());
  for(const [resource,code,path] of [["Item","BROWSER-ITEM","items"],["Category","BROWSER","categories"]]){
    await navigate(resource);
    await page.getByTestId("open-detail-"+code).click();
    changed=page.waitForResponse(r=>r.request().method()==="DELETE"&&r.url().endsWith("/api/"+path+"/"+code));
    await page.getByTestId("detail-dialog").getByRole("button",{name:"Eliminar",exact:true}).click();
    assert.equal((await changed).status(),204);
    await status("/api/"+path+"/"+code,404);
  }
  console.log("EXTERNAL_INVENTORY_NAVIGATION_CREATE_DELETE_BROWSER_PASS");
 }finally{await browser.close();}
 assert.equal((await status("/api/items/search?categoryCode=STRINGS",200)).total,1);
 assert.equal((await status("/api/items/search?categoryCode=KEYS",200)).total,0);
 await status("/api/categories/STRINGS",409,{method:"DELETE"});
 await status("/api/items/GUITAR/name",200,{method:"PATCH",body:{expected:"Browser guitar",name:"Acoustic guitar"}});
 await status("/api/items/GUITAR/name",409,{method:"PATCH",body:{expected:"Browser guitar",name:"Stale overwrite"}});
 assert.equal((await status("/api/items/GUITAR",200)).name,"Acoustic guitar");
 await status("/api/categories/KEYS/description",200,{method:"PATCH",body:{expected:"Demo category",description:"Keyboard instruments"}});
 await status("/api/items/GUITAR/category",200,{method:"PATCH",body:{expected:"STRINGS",categoryCode:"KEYS"}});
 await status("/api/items/GUITAR/category",409,{method:"PATCH",body:{expected:"STRINGS",categoryCode:"KEYS"}});
 // Evolve while both categories, the reclassified item and its audit are populated.
 const evolutionSource=resolve(process.argv[3]??"examples/vnext/odin-inventory-location");
 const tables=["category","item","protocolia_audit_event"];
 const snapshot=()=>Object.fromEntries(tables.map(table=>[table,sql(
  "SELECT COALESCE(jsonb_agg(row ORDER BY row::text),'[]'::jsonb)::text FROM "+
  "(SELECT to_jsonb(t) - 'storage_location' AS row FROM "+table+" t) rows")]));
 const before=snapshot();
 const cli=(...args)=>{
  const result=spawnSync(process.execPath,["packages/cli/protocolia.mjs",...args],
   {encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
  assert.equal(result.status,0,(result.stdout+"\n"+result.stderr).slice(-5000));
 };
 const archive=join(scratch,"inventory.dump"),report=join(scratch,"preflight.json");
 cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
 cli("db:preflight",evolutionSource,root,"--checkpoint",archive,"--report",report);
 assert.equal(JSON.parse(readFileSync(report,"utf8")).status,"pass");
 docker("stop","app");
 cli("evolve:verified",evolutionSource,root,"--checkpoint",archive,"--report",report);
 docker("up","--detach","--build","app");await ready(base);
 assert.deepEqual(snapshot(),before,"Existing categories, items and audit must survive evolution");
 assert.deepEqual(verifyInventoryPassport(),passportInputs,"Evolution preserves requirements and unresolved decisions");
 console.log("EXTERNAL_INVENTORY_PASSPORT_CONTEXT_PASS");
 assert.equal((await status("/api/items/GUITAR",200)).storageLocation,null);
 const evolvedBrowser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await evolvedBrowser.newPage({viewport:{width:390,height:844}});
  await page.goto(base);
  await page.getByTestId("username").fill(env.PROTOCOLIA_MANAGER_USERNAME);
  await page.getByTestId("password").fill(env.PROTOCOLIA_MANAGER_PASSWORD);
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  await page.getByRole("navigation",{name:"Secciones de la aplicación"}).getByRole("button",{name:"Item",exact:true}).click();
  await page.getByTestId("open-create").click();
  for(const [field,value] of Object.entries({sku:"LOCATED",name:"Located item",description:"Evolved UI",storageLocation:"Shelf A-3"}))
   await page.getByTestId("create-"+field).fill(value);
  await page.getByTestId("create-categoryCode").click();
  await page.getByRole("option",{name:"KEYS",exact:true}).click();
  const created=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/api/items"));
  await page.getByTestId("create-dialog").getByRole("button",{name:"Crear",exact:true}).click();
  assert.equal((await created).status(),201);
 }finally{await evolvedBrowser.close();}
 const legacy={sku:"LEGACY",name:"Old client",description:"Field omitted",categoryCode:"KEYS"};
 await status("/api/items",201,{method:"POST",body:legacy});
 assert.equal((await status("/api/items/LEGACY",200)).storageLocation,null);
 await status("/api/items",400,{method:"POST",body:{...legacy,sku:"LONG",storageLocation:"x".repeat(121)}});
 await status("/api/items",403,{method:"POST",role:"reader",body:{...legacy,sku:"DENIED",storageLocation:"Shelf B"}});
 docker("restart","app");await ready(base);
 assert.equal((await status("/api/items/LOCATED",200)).storageLocation,"Shelf A-3");
 assert.equal((await status("/api/items/GUITAR",200)).categoryCode,"KEYS");
 await status("/api/items/LOCATED",204,{method:"DELETE"});
 await status("/api/items/LEGACY",204,{method:"DELETE"});
 assert.deepEqual(snapshot(),before,"Old rows and audit remain intact after new-client operations");
 const locationAudit=()=>Number(sql("SELECT count(*) FROM protocolia_audit_event WHERE field_name='storageLocation'"));
 assert.equal(locationAudit(),0);
 const editBrowser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await editBrowser.newPage({viewport:{width:390,height:844}});
  await page.goto(base);
  await page.getByTestId("username").fill(env.PROTOCOLIA_MANAGER_USERNAME);
  await page.getByTestId("password").fill(env.PROTOCOLIA_MANAGER_PASSWORD);
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  await page.getByRole("navigation",{name:"Secciones de la aplicación"}).getByRole("button",{name:"Item",exact:true}).click();
  await page.getByTestId("open-detail-GUITAR").click();
  await page.getByTestId("root-edit-field").selectOption("changeItemLocation");
  await page.getByTestId("rename").fill("Shelf C");
  for(const clear of [false,true]){
   if(clear)await page.getByTestId("clear-root-value").check();
   const changed=page.waitForResponse(r=>r.request().method()==="PATCH"&&r.url().endsWith("/location"));
   await page.getByTestId("detail-dialog").getByRole("button",{name:"Guardar cambios",exact:true}).click();
   assert.equal((await changed).status(),200);
   assert.equal((await status("/api/items/GUITAR",200)).storageLocation,clear?null:"Shelf C");
  }
 }finally{await editBrowser.close();}
 assert.equal(locationAudit(),2);
 assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE field_name='storageLocation' AND before_value IS NULL AND after_value='Shelf C'"),"1");
 assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE field_name='storageLocation' AND before_value='Shelf C' AND after_value IS NULL"),"1");
 const race=await Promise.all(["Shelf D","Shelf E"].map(storageLocation=>request("/api/items/GUITAR/location",{method:"PATCH",body:{expected:null,storageLocation}})));
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 for(const body of [{storageLocation:"Missing expected"},{expected:null},{expected:null,storageLocation:"x".repeat(121)}])
  await status("/api/items/GUITAR/location",400,{method:"PATCH",body});
 await status("/api/items/GUITAR/location",403,{method:"PATCH",role:"reader",body:{expected:null,storageLocation:"Denied"}});
 assert.equal(locationAudit(),3,"Only successful mutations are audited");
 console.log("EXTERNAL_INVENTORY_NULLABLE_EDIT_PASS");
 console.log("EXTERNAL_INVENTORY_VERIFIED_EVOLUTION_PASS");
 await status("/api/categories/STRINGS",204,{method:"DELETE"});
 await status("/api/items",400,{method:"POST",body:{sku:"BAD",name:"Bad",description:"No category",categoryCode:"MISSING"}});
 await status("/api/items/GUITAR",403,{method:"DELETE",role:"reader"});
 await status("/api/items/GUITAR",204,{method:"DELETE"});
 await status("/api/categories/KEYS",204,{method:"DELETE"});
 console.log("EXTERNAL_INVENTORY_HTTP_PASS");
}finally{
 if(started)try{docker("down","--volumes","--remove-orphans");}catch(e){process.exitCode=1;console.error(e.message);}
 rmSync(scratch,{recursive:true,force:true});
}

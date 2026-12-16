#!/usr/bin/env node
// Actual PostgreSQL transaction oracle for frozen PG-01..PG-12; only isolated
// randomly named Compose and synthetic data. No production payment operations.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {randomBytes,createHash} from "node:crypto";
import {mkdtempSync,mkdirSync,readFileSync,readdirSync,writeFileSync,rmSync,cpSync,existsSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {createServer} from "node:net";
import {createRequire} from "node:module";

const root=resolve(process.argv[2]??"");
const build=JSON.parse(readFileSync(join(root,"protocolia-build.json"),"utf8"));
assert.ok(["nestjs","modular-spring"].includes(build.target));
const irBytes=readFileSync(join(root,"protocolia-contract-ir.json"));
const ir=JSON.parse(irBytes);
assert.equal(createHash("sha256").update(irBytes).digest("hex"),build.irSha256);
assert.deepEqual(ir.entities.map(e=>e.name).sort(),["ChargeLine","Customer","Payment","Vehicle","WorkOrder"]);
const post=ir.operations.find(x=>x.entity==="Payment"&&x.behavior.kind==="create");
const reversed=ir.operations.find(x=>x.entity==="Payment"&&x.behavior.kind==="transition");
const recon=ir.operations.find(x=>x.entity==="WorkOrder"&&x.behavior.kind==="reconcileExact");
assert.deepEqual(post?.behavior.debitExact,{
  stockEntity:"WorkOrder",availableField:"available",referenceField:"orderNumber",quantityField:"amount"
});
assert.deepEqual(reversed?.behavior.reverseExact,post.behavior.debitExact);
assert.ok(recon?.behavior.reconcileExact);
assert.equal(recon.behavior.reconcileExact.chargeSource,"chargeTotal");
assert.equal(recon.behavior.reconcileExact.lifecycle,true);
assert.ok(!ir.operations.some(x=>x.entity==="Payment"&&x.behavior.kind==="delete"),
  "Deleting receipts must not bypass the journal");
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
  try{const res=await fetch(base+"/health",{headers:{Connection:"close"},signal:AbortSignal.timeout(2000)});
    if(res.status===200)return;}catch{}
  await new Promise(r=>setTimeout(r,1000));
}throw Error("Generated application not healthy");}
function cents(x){assert.equal(typeof x,"string","Decimal must be an exact JSON string");
  assert.match(x,/^(0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/);
  const [whole,fraction=""]=x.split(".");
  return BigInt(whole)*100n+BigInt(fraction.padEnd(2,"0"));
}
function auth(role){const m=role==="reader";
  return "Basic "+Buffer.from((m?env.PROTOCOLIA_READER_USERNAME:env.PROTOCOLIA_MANAGER_USERNAME)+":"+
    (m?env.PROTOCOLIA_READER_PASSWORD:env.PROTOCOLIA_MANAGER_PASSWORD)).toString("base64");}
let base;
// Each request opens its own connection. The probe blocks its event loop on
// docker and psql for several seconds at a time, longer than a generated app's
// keep-alive; a pooled socket that the app closed meanwhile is otherwise reused
// before the client sees the close, and the request fails with "other side closed".
async function request(path,{method="GET",role="manager",body}={}){
  const res=await fetch(base+path,{
    method,headers:{Authorization:auth(role),Connection:"close",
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

// Every table of a fresh build of the app's current contract, created in a
// scratch schema of the same database, must match the evolved public schema:
// columns, constraints, indexes and triggers.
const catalog=schema=>sql(`SET search_path TO ${schema};
WITH t AS (SELECT c.oid,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='${schema}' AND c.relkind='r' AND c.relname IN
  (SELECT c2.relname FROM pg_class c2 JOIN pg_namespace n2 ON n2.oid=c2.relnamespace
   WHERE n2.nspname='pia_fresh' AND c2.relkind='r'))
SELECT line FROM (
 SELECT 'column '||t.relname||'.'||a.attname||' '||format_type(a.atttypid,a.atttypmod)||
   CASE WHEN a.attnotnull THEN ' not null' ELSE '' END||' '||
   COALESCE(pg_get_expr(d.adbin,d.adrelid),'') AS line
 FROM t JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped
 LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum
 UNION ALL SELECT 'constraint '||t.relname||' '||k.contype::text||' '||pg_get_constraintdef(k.oid)
 FROM t JOIN pg_constraint k ON k.conrelid=t.oid
 UNION ALL SELECT 'index '||t.relname||' '||replace(pg_get_indexdef(i.indexrelid),'${schema}.','')
 FROM t JOIN pg_index i ON i.indrelid=t.oid
 UNION ALL SELECT 'trigger '||t.relname||' '||g.tgname FROM t JOIN pg_trigger g ON g.tgrelid=t.oid AND NOT g.tgisinternal
 UNION ALL SELECT 'function '||p.proname||' '||md5(p.prosrc) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='${schema}' AND p.proname IN (SELECT p2.proname FROM pg_proc p2 JOIN pg_namespace n2
   ON n2.oid=p2.pronamespace WHERE n2.nspname='pia_fresh')
) x ORDER BY line;`).split("\n").filter(line=>line&&line!=="SET");
async function freshSchemaDiff(){
  const {generatedBaseline}=await import("../../packages/cli/regeneration.mjs");
  const freshIr=JSON.parse(readFileSync(join(root,"protocolia-contract-ir.json"),"utf8"));
  const freshApi=JSON.parse(readFileSync(join(root,"protocolia-contract-openapi.json"),"utf8"));
  const baseline=(await generatedBaseline(freshIr,freshApi,build.target)).join("\n");
  const load=spawnSync("docker",["compose","--project-name",project,"--env-file",join(scratch,"env"),
    "exec","-T","db","psql","-v","ON_ERROR_STOP=1","-U","protocolia","-d","protocolia","-q","-f","-"],
    {cwd:root,env:{...process.env,...env},encoding:"utf8",timeout:300000,maxBuffer:8*1024*1024,
     input:"DROP SCHEMA IF EXISTS pia_fresh CASCADE;\nCREATE SCHEMA pia_fresh;\nSET search_path TO pia_fresh;\n"+baseline+"\n"});
  assert.equal(load.status,0,"Fresh baseline failed: "+(load.stderr??"").slice(-2000));
  try{
    const evolved=catalog("public"),fresh=catalog("pia_fresh");
    assert.ok(fresh.length>20,"Fresh schema catalog is unexpectedly small");
    return [...evolved.filter(x=>!fresh.includes(x)).map(x=>"only evolved: "+x),
      ...fresh.filter(x=>!evolved.includes(x)).map(x=>"only fresh: "+x)];
  }finally{sql("DROP SCHEMA pia_fresh CASCADE;");}
}

const charge=(lineId,amount,kind="labor")=>({lineId,kind,
  description:"Cargo sintético "+lineId,amount});
const order=(number,charges)=>({
  number,vehiclePlate:"AA123BB",symptom:"Orden sintética sin datos personales",
  charges,openedAt:null
});
const pay=(receipt,orderNumber,amount)=>({
  receipt,orderNumber,amount,method:"cash",destinationAccount:"Caja sintética"
});
async function balance(number){
  const record=await status("/api/work-orders/"+number,200);
  const snapshot=await status("/api/work-orders/"+number+"/reconciliation",200);
  assert.equal(snapshot.balanced,true,"Ledger must balance at every accepted mutation");
  assert.equal(cents(snapshot.difference),0n);
  assert.equal(cents(record.available),cents(snapshot.available));
  return {record,snapshot};
}
async function auditAccessibility(page,state){
  const require=createRequire(import.meta.url);
  await page.addScriptTag({path:require.resolve("axe-core/axe.min.js")});
  const result=await page.evaluate(async()=>window.axe.run(document,{
    runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21aa"]}
  }));
  const violations=result.violations.map(rule=>({
    id:rule.id,impact:rule.impact,
    nodes:rule.nodes.map(node=>({target:node.target,summary:node.failureSummary}))
  }));
  for(const rule of result.incomplete){
    console.log("PROTOCOLIA_WORKSHOP_AXE_REVIEW "+JSON.stringify({
      state,id:rule.id,nodes:rule.nodes.map(node=>({
        target:node.target,html:node.html,
        checks:[...node.any,...node.all,...node.none].map(check=>({
          id:check.id,message:check.message,data:check.data
        }))
      }))
    }));
  }
  assert.deepEqual(result.incomplete.filter(rule=>rule.id==="aria-prohibited-attr"),[],
    "Named controls must have supported ARIA semantics at "+state);
  assert.deepEqual(violations,[],"Accessibility violations at "+state);
  console.log("PROTOCOLIA_WORKSHOP_AXE_PASS "+JSON.stringify({
    state,version:result.testEngine.version,passes:result.passes.length,
    manualReview:result.incomplete.map(rule=>rule.id)
  }));
}
async function browserSmoke(){
  if(process.env.PROTOCOLIA_BROWSER_VERIFY!=="true")return;
  const {chromium}=await import("playwright");
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(base+"/",{waitUntil:"domcontentloaded"});
    await page.getByRole("textbox",{name:"Usuario",exact:true}).waitFor();
    await auditAccessibility(page,"login");
    await page.getByRole("textbox",{name:"Usuario",exact:true}).focus();
    await page.keyboard.type(env.PROTOCOLIA_MANAGER_USERNAME);
    await page.keyboard.press("Tab");
    assert.equal(await page.getByLabel("Contraseña",{exact:true}).evaluate(
      element=>element===document.activeElement),true,"Tab must reach the password field");
    await page.keyboard.type(env.PROTOCOLIA_MANAGER_PASSWORD);
    await page.keyboard.press("Enter");
    const nav=page.getByRole("navigation",{name:"Secciones de la aplicación"});
    await nav.waitFor({timeout:30000});
    const orders=nav.getByRole("button",{name:"Órdenes de trabajo",exact:true});
    await orders.focus();
    await page.keyboard.press("Enter");
    const opener=page.getByTestId("open-create");
    await opener.waitFor();
    await auditAccessibility(page,"work-orders");
    const tableRegion=page.getByRole("region",{name:"Registros de Órdenes de trabajo",exact:true});
    await tableRegion.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(()=>document.querySelector(
      '.records-panel .data-table-scroll')?.scrollLeft>0);
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog=page.getByTestId("create-dialog");
    await dialog.waitFor({timeout:20000});
    await page.waitForFunction(()=>document.querySelector(
      '[data-testid="create-dialog"]')?.contains(document.activeElement));
    const close=dialog.getByRole("button",{name:"Cerrar creación",exact:true});
    await close.focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await dialog.evaluate(element=>element.contains(document.activeElement)),
      true,"Reverse Tab must remain within the modal");
    await page.keyboard.press("Tab");
    assert.equal(await dialog.evaluate(element=>element.contains(document.activeElement)),
      true,"Tab must remain within the modal");
    await page.keyboard.press("Escape");
    await dialog.waitFor({state:"hidden"});
    await page.waitForFunction(()=>document.querySelector(
      '[data-testid="open-create"]')===document.activeElement);
    assert.equal(await opener.evaluate(element=>element===document.activeElement),
      true,"Closing creation must restore keyboard focus");
    await page.keyboard.press("Enter");
    const form=page.getByTestId("create-form-WorkOrder");
    await form.waitFor({timeout:20000});
    for(const field of ["openingBalance","available","chargeTotal"])
      assert.equal(await form.getByTestId("create-"+field).count(),0,
        "No client-authoritative money: "+field);
    await form.getByTestId("dynamic-detail-editor").waitFor();
    const rows=page.getByTestId("detail-row-0");
    assert.equal(await rows.count(),1);
    await page.getByTestId("add-detail-row").click();
    assert.equal(await page.getByTestId("detail-row-1").count(),1);
    for(const index of [0,1]){
      const group=page.getByRole("group",{name:"Renglón "+(index+1),exact:true});
      assert.equal(await group.count(),1,"Each detail row must have an accessible group name");
      assert.equal(await group.getAttribute("data-testid"),"detail-row-"+index);
    }
    await auditAccessibility(page,"create-work-order-two-lines");
    // Error text is a description, never part of the field's stable name.
    const number=form.getByRole("textbox",{name:"Número *",exact:true});
    assert.equal(await number.count(),1);
    await form.getByRole("button",{name:"Crear",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector(
      '[data-testid="create-number"]')?.getAttribute("aria-invalid")==="true");
    assert.equal(await number.count(),1,"Validation must preserve the accessible field name");
    assert.equal(await number.evaluate(element=>element===document.activeElement),true,
      "Failed validation must focus the first invalid field");
    assert.equal(await number.evaluate(element=>{
      const ids=(element.getAttribute("aria-describedby")||"").split(/\s+/).filter(Boolean);
      return ids.some(id=>document.getElementById(id)?.textContent==="Este campo es obligatorio.");
    }),true,"Required-field errors must be associated with the control");
    await number.fill("OT-ACCESSIBILITY-PREVIEW");
    assert.equal(await number.getAttribute("aria-invalid"),"false");
    assert.equal(await number.getAttribute("aria-describedby"),null,
      "Correcting a field must remove its obsolete error description");
    assert.equal(await number.count(),1);
    console.log("PROTOCOLIA_S2B_ACCESSIBLE_VALIDATION_PASS");
    assert.deepEqual(errors,[],"Generated mobile UI must have zero JS exceptions");
    console.log("PROTOCOLIA_S2B_KEYBOARD_DIALOG_PASS");
    console.log("PROTOCOLIA_S2B_ITEMIZED_MOBILE_PASS");
  }finally{await browser.close();}
}
async function previewMobileSmoke(){
  if(process.env.PROTOCOLIA_BROWSER_VERIFY!=="true")return;
  const {chromium}=await import("playwright");
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.goto(base+"/",{waitUntil:"domcontentloaded"});
    await page.getByTestId("username").fill(env.PROTOCOLIA_MANAGER_USERNAME);
    await page.getByTestId("password").fill(env.PROTOCOLIA_MANAGER_PASSWORD);
    await page.getByRole("button",{name:"Entrar"}).click();
    const nav=page.getByRole("navigation",{name:"Secciones de la aplicación"});
    await nav.waitFor({timeout:30000});
    await nav.getByRole("button",{name:"Órdenes de trabajo",exact:true}).click();
    await page.getByTestId("open-detail-OT-EXACT").waitFor({timeout:15000});
    await page.getByTestId("open-detail-OT-EXACT").click();
    await page.getByTestId("exact-adjustment-preview").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("max-safe-decrease").textContent(),"0.30");
    assert.equal(await page.getByTestId("max-safe-increase").textContent(),"999999999999.69");
    await page.getByTestId("external-proof-boundary").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("unverified-posted-total").textContent(),"0");
    await page.getByTestId("detail-dialog").getByRole("button",{name:"Cerrar detalle"}).click();
    await page.getByTestId("open-detail-OT-PROVIDER-PROOF").click();
    await page.getByTestId("external-proof-boundary").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("unverified-posted-total").textContent(),"2.00");
    assert.equal(await page.getByTestId("unverified-posting-count").textContent(),"2");
    assert.match(await page.getByTestId("external-proof-boundary").textContent(),
      /No acredita liquidación/);
    await page.getByTestId("detail-dialog").getByRole("button",{name:"Cerrar detalle"}).click();
    await page.getByTestId("open-detail-OT-UI-ADJUST").click();
    await page.getByTestId("exact-adjustment-composer").waitFor({timeout:15000});
    await page.getByTestId("exact-adjustment-toggle").click();
    const form=page.getByTestId("exact-adjustment-form");
    await form.getByTestId("exact-adjustment-direction").selectOption("increase");
    const direction=form.getByLabel("Tipo de corrección",{exact:true});
    await direction.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await direction.evaluate(element=>{
      const style=getComputedStyle(element);
      return element===document.activeElement&&style.outlineStyle==="solid"&&
        parseFloat(style.outlineWidth)>=3;
    }),true,"Native selects must expose a visible keyboard focus indicator");
    await form.getByTestId("exact-adjustment-amount").fill("0.05");
    await form.getByTestId("exact-adjustment-reason").fill(
      "Corrección autorizada y aprobada en navegador móvil");
    const original=await status("/api/work-orders/OT-UI-ADJUST",200);
    assert.equal(cents(original.chargeTotal),100n);
    assert.equal(await page.getByTestId("exact-adjustment-confirm").count(),0,
      "A financial write is never shown as an initial one-click button");
    await form.getByTestId("exact-adjustment-review").click();
    await page.getByTestId("exact-adjustment-confirmation").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("exact-adjustment-after").textContent(),"1.05");
    assert.equal(cents((await status("/api/work-orders/OT-UI-ADJUST",200)).chargeTotal),100n,
      "Preview and explicit review must not mutate the ledger");
    const width=await page.getByTestId("exact-adjustment-confirmation").evaluate(
      el=>({right:el.getBoundingClientRect().right,
        viewport:document.documentElement.clientWidth}));
    assert.ok(width.right<=width.viewport+1,"Mobile correction confirmation must not overflow viewport");
    const [write]=await Promise.all([
      page.waitForResponse(response=>
        response.url().includes("/api/work-orders/OT-UI-ADJUST/adjustments")&&
        response.request().method()==="POST",{timeout:20000}),
      page.getByTestId("exact-adjustment-confirm").click()
    ]);
    assert.equal(write.status(),201,
      "Generated UI must send one authorized adjustment POST: "+await write.text());
    const changed=await status("/api/work-orders/OT-UI-ADJUST",200);
    assert.equal(cents(changed.chargeTotal),105n);
    assert.equal(cents(changed.available),105n);
    assert.equal((await balance("OT-UI-ADJUST")).snapshot.balanced,true);
    await page.getByTestId("exact-adjustment-toggle").click();
    const nextForm=page.getByTestId("exact-adjustment-form");
    await nextForm.getByTestId("exact-adjustment-direction").selectOption("increase");
    await nextForm.getByTestId("exact-adjustment-amount").fill("0.02");
    await nextForm.getByTestId("exact-adjustment-reason").fill(
      "Segunda corrección revisada antes de un cambio concurrente");
    await nextForm.getByTestId("exact-adjustment-review").click();
    await page.getByTestId("exact-adjustment-confirmation").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("exact-adjustment-after").textContent(),"1.07");
    const live=(await balance("OT-UI-ADJUST")).snapshot;
    const concurrent=await request("/api/work-orders/OT-UI-ADJUST/adjustments",{
      method:"POST",body:{adjustmentId:"UI-OTHER-01",delta:"0.01",
        reason:"Cambio concurrente de otra sesión autorizada",
        expectedOpening:live.openingBalance,expectedAvailable:live.available,
        expectedPostingCount:live.postingCount,expectedReversedTotal:live.reversedTotal,
        expectedAdjustmentCount:live.adjustmentCount}
    });
    assert.equal(concurrent.status,201,JSON.stringify(concurrent.data));
    const journalBefore=sql("SELECT COUNT(*) FROM protocolia_exact_adjustment_work_order "+
      "WHERE parent_id='OT-UI-ADJUST'");
    const [staleWrite]=await Promise.all([
      page.waitForResponse(response=>response.url().includes(
        "/api/work-orders/OT-UI-ADJUST/adjustments")&&
        response.request().method()==="POST",{timeout:20000}),
      page.getByTestId("exact-adjustment-confirm").click()
    ]);
    assert.equal(staleWrite.status(),409,"Stale mobile approval must fail closed");
    await page.getByTestId("exact-adjustment-refresh-required").waitFor({timeout:10000});
    assert.equal(sql("SELECT COUNT(*) FROM protocolia_exact_adjustment_work_order "+
      "WHERE parent_id='OT-UI-ADJUST'"),journalBefore);
    await page.getByTestId("exact-adjustment-recover").click();
    await page.getByTestId("exact-adjustment-composer").waitFor({timeout:15000});
    await page.getByTestId("exact-adjustment-toggle").click();
    await page.getByTestId("exact-adjustment-form").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("exact-adjustment-amount").inputValue(),"",
      "Recovery must require fresh human review rather than replaying the stale amount");
    const staleId=staleWrite.request().postDataJSON().adjustmentId;
    const freshForm=page.getByTestId("exact-adjustment-form");
    await freshForm.getByTestId("exact-adjustment-direction").selectOption("increase");
    await freshForm.getByTestId("exact-adjustment-amount").fill("0.02");
    await freshForm.getByTestId("exact-adjustment-reason").fill(
      "Nueva revisión humana después del conflicto concurrente");
    await freshForm.getByTestId("exact-adjustment-review").click();
    await page.getByTestId("exact-adjustment-confirmation").waitFor({timeout:15000});
    assert.equal(await page.getByTestId("exact-adjustment-after").textContent(),"1.08");
    const [freshWrite]=await Promise.all([
      page.waitForResponse(response=>response.url().includes(
        "/api/work-orders/OT-UI-ADJUST/adjustments")&&
        response.request().method()==="POST",{timeout:20000}),
      page.getByTestId("exact-adjustment-confirm").click()
    ]);
    assert.equal(freshWrite.request().postDataJSON().adjustmentId,staleId,
      "Unknown or rejected result must preserve the idempotency key");
    assert.equal(freshWrite.status(),201);
    assert.equal(cents((await balance("OT-UI-ADJUST")).record.chargeTotal),108n);
    // Simulate a server-side COMMIT whose HTTP response is lost in transit.
    // The client must consult the immutable journal rather than POST again.
    await page.getByTestId("exact-adjustment-toggle").click();
    const lostForm=page.getByTestId("exact-adjustment-form");
    await lostForm.getByTestId("exact-adjustment-direction").selectOption("increase");
    await lostForm.getByTestId("exact-adjustment-amount").fill("0.03");
    await lostForm.getByTestId("exact-adjustment-reason").fill(
      "Confirmación registrada con respuesta HTTP perdida");
    await lostForm.getByTestId("exact-adjustment-review").click();
    await page.getByTestId("exact-adjustment-confirmation").waitFor({timeout:15000});
    let lostWriteStatus=null,lostWriteId=null;
    const lostRoute="**/api/work-orders/OT-UI-ADJUST/adjustments";
    await page.route(lostRoute,async route=>{
      if(route.request().method()!=="POST"){await route.continue();return;}
      lostWriteId=route.request().postDataJSON().adjustmentId;
      const upstream=await route.fetch();
      lostWriteStatus=upstream.status();
      await route.abort("failed");
    });
    await page.getByTestId("exact-adjustment-confirm").click();
    await page.getByTestId("exact-adjustment-refresh-required").waitFor({timeout:15000});
    await page.unroute(lostRoute);
    assert.equal(lostWriteStatus,201,"Synthetic response loss must occur AFTER real commit");
    assert.equal(cents((await balance("OT-UI-ADJUST")).record.chargeTotal),111n);
    const journalBeforeRecovery=sql("SELECT COUNT(*) FROM protocolia_exact_adjustment_work_order "+
      "WHERE parent_id='OT-UI-ADJUST'");
    const [lookupResponse]=await Promise.all([
      page.waitForResponse(r=>r.url().includes(
        "/api/work-orders/OT-UI-ADJUST/adjustments/"+lostWriteId)&&
        r.request().method()==="GET",{timeout:20000}),
      page.getByTestId("exact-adjustment-check-outcome").click()
    ]);
    assert.equal(lookupResponse.status(),200);
    await page.getByTestId("exact-adjustment-outcome-committed").waitFor({timeout:10000});
    assert.equal(sql("SELECT COUNT(*) FROM protocolia_exact_adjustment_work_order "+
      "WHERE parent_id='OT-UI-ADJUST'"),journalBeforeRecovery,
      "Outcome recovery must never issue another correction");
    console.log("PROTOCOLIA_S2C1B5_MOBILE_LOST_RESPONSE_PASS "+build.target);
    console.log("PROTOCOLIA_S2C1B3_MOBILE_CAS_PASS "+build.target);
    assert.deepEqual(errors,[],"Generated mobile correction must have no JS exceptions");
    console.log("PROTOCOLIA_S2C1B2_MOBILE_ADJUST_PASS "+build.target);
    assert.deepEqual(errors,[],"Generated repricing preview must have zero JS errors");
    console.log("PROTOCOLIA_S2C1A_PREVIEW_MOBILE_PASS "+build.target);
  }finally{await browser.close();}
}
// Phase J: the steps a new owner takes with the delivered tree before running it.
// The handoff's own verification commands must pass as written; they run again on
// the evolved tree at the end.
function runHandoff(){
  const handoff=readFileSync(join(root,"PROJECT_HANDOFF.md"),"utf8");
  const commands=[...handoff.matchAll(/: node (protocolia-[a-z-]+\.mjs verify [^\n]+)/g)].map(m=>m[1].split(" "));
  assert.equal(commands.length,2,"The handoff lists the source and Passport checks");
  const statuses=commands.map(args=>{
    const result=spawnSync(process.execPath,args,{cwd:root,encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024});
    assert.equal(result.status,0,args.join(" ")+"\n"+result.stdout+result.stderr);
    return /"status": ?"([A-Z_]+)"/.exec(result.stdout)?.[1];
  });
  assert.deepEqual(statuses,["SOURCE_BYTES_REHYDRATABLE_NOT_ATTESTED","PASS_PORTABLE_INTEGRITY_ONLY"]);
}
try{
  runHandoff();
  // Requirements intake: the workshop's requirement map binds to operations the
  // contract has, and every requirement stays NOT_RUN until its owner checks it.
  const {generatePassport,verifyPassport}=await import("../research/project-passport.mjs");
  const requirementMap=resolve("examples/vnext/workshop-context/requirements.json");
  const journeyPassport=join(scratch,"journey-passport"),irPath=join(root,"protocolia-contract-ir.json");
  generatePassport(irPath,journeyPassport,requirementMap);
  verifyPassport(irPath,journeyPassport,requirementMap);
  const trace=JSON.parse(readFileSync(join(journeyPassport,"docs/traceability.json"),"utf8"));
  const operationNames=new Set(ir.operations.map(o=>o.name));
  assert.equal(trace.requirementMappingProvided,true);
  assert.ok(trace.requirements.filter(r=>r.operations.length).length>=9,"W01 to W09 map to operations");
  for(const requirement of trace.requirements){
    assert.equal(requirement.verification,"NOT_RUN",requirement.id+" must wait for its owner");
    for(const name of requirement.operations)assert.ok(operationNames.has(name),requirement.id+" names "+name);
  }
  assert.ok(trace.requirements.some(r=>r.id.startsWith("W-GAP-")&&r.operations.length===0),"Open gaps stay without operations");
  // Diagnosis: a contract error stops the build with its file, line and rule, and
  // leaves no application behind.
  const brokenSource=mkdtempSync(resolve("examples/vnext/.workshop-diagnosis-"));
  try{
    cpSync(join(root,"protocolia-contract-source"),brokenSource,{recursive:true});
    const brokenFile=join(brokenSource,"contracts/main.tsp"),contractText=readFileSync(brokenFile,"utf8");
    assert.ok(contractText.includes('@reference("Customer","restrict")'));
    writeFileSync(brokenFile,contractText.replace('@reference("Customer","restrict")','@reference("Client","restrict")'));
    const brokenOut=join(scratch,"diagnosis-app");
    const failed=spawnSync(process.execPath,["packages/cli/protocolia.mjs","build",brokenSource,"--target",build.target,
      "--out",brokenOut],{encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    assert.notEqual(failed.status,0,"A broken contract must not build");
    // The TypeSpec compiler colours its diagnostics when CI asks for colour.
    const diagnosis=(failed.stdout+failed.stderr).replace(/\x1B\[[0-9;]*m/g,"");
    assert.match(diagnosis,/contracts\/main\.tsp:\d+:\d+ - error protocolia-invalid-reference: Vehicle\.customerCode must reference/);
    assert.match(diagnosis,/PROTOCOLIA_APP_BUILD_FAILED/);
    assert.equal(existsSync(brokenOut),false,"A failed build must leave no application");
  }finally{rmSync(brokenSource,{recursive:true,force:true});}
  console.log("PROTOCOLIA_WORKSHOP_DELIVERY_JOURNEY_PASS "+build.target);
  const port=await freePort();env.PROTOCOLIA_HOST_PORT=String(port);
  writeFileSync(join(scratch,"env"),
    Object.entries(env).map(([k,v])=>k+"="+v).join("\n")+"\n",{mode:0o600});
  docker("config","--quiet");
  started=true;docker("up","--detach","--build");
  base="http://127.0.0.1:"+port;await ready(base);
  await status("/api/customers",201,{method:"POST",body:{
    customerCode:"C-001",name:"Cliente de prueba",contactNote:"Sin PII"
  }});
  await status("/api/vehicles",201,{method:"POST",body:{
    plate:"AA123BB",customerCode:"C-001",modelName:"Modelo sintético",mileageKm:0
  }});
  await browserSmoke();
  const orderA=order("OT-EXACT",[
    charge("L-001","0.10","labor"),charge("P-001","0.20","parts")
  ]);
  await status("/api/work-orders",201,{method:"POST",body:orderA});
  await status("/api/work-orders",201,{method:"POST",body:order("OT-UI-ADJUST",[
    charge("UI-CORRECTION-LINE","1.00")
  ])});
  const baseline=await balance("OT-EXACT");
  for(const field of ["openingBalance","available","chargeTotal"])
    assert.equal(cents(baseline.record[field]),30n,field+" must equal exact line sum");
  assert.equal(baseline.snapshot.coverageState,"unpaid");
  assert.equal(baseline.snapshot.adjustmentPreviewEligible,true);
  assert.equal(cents(baseline.snapshot.maxSafeDecrease),30n);
  assert.equal(cents(baseline.snapshot.maxSafeIncrease),99999999999969n);
  console.log("PROTOCOLIA_S2C1A_PREVIEW_PASS unpaid");
  // A locally posted receipt is never evidence of bank/card clearing.
  // The source of truth for external settlement is intentionally absent.
  await status("/api/work-orders",201,{method:"POST",body:order("OT-PROVIDER-PROOF",[
    charge("PROOF-LABOR","3.00")
  ])});
  const proofBefore=await balance("OT-PROVIDER-PROOF");
  const forgedProof=await request("/api/payments",{method:"POST",body:{
    ...pay("PROOF-FORGE","OT-PROVIDER-PROOF","1.00"),
    method:"card",providerSettlementState:"settled"
  }});
  assert.equal(forgedProof.status,400,"A caller must not claim provider settlement");
  await status("/api/payments/PROOF-FORGE",404);
  await status("/api/payments",400,{method:"POST",body:{
    ...pay("PROOF-FORGE-SAME","OT-PROVIDER-PROOF","1.00"),
    providerSettlementState:"unverified"
  }});
  await status("/api/payments/PROOF-FORGE-SAME",404);
  assert.equal((await balance("OT-PROVIDER-PROOF")).record.available,
    proofBefore.record.available,"Forged provider proof must not debit the ledger");
  for(const method of ["cash","bank_transfer","card"]){
    const receipt="PROOF-"+method.toUpperCase().replace(/_/g,"-");
    const created=await status("/api/payments",201,{method:"POST",body:{
      ...pay(receipt,"OT-PROVIDER-PROOF","1.00"),method
    }});
    assert.equal(created.providerSettlementState,"unverified",
      "Internal receipt must never imply provider verification: "+method);
    assert.equal(created.status,"posted");
    const persisted=await status("/api/payments/"+receipt,200);
    assert.equal(persisted.providerSettlementState,"unverified");
    assert.equal(sql("SELECT provider_settlement_state FROM payment WHERE receipt='"+
      receipt+"'"),"unverified");
  }
  assert.throws(()=>sql("UPDATE payment SET provider_settlement_state='settled' "+
    "WHERE receipt='PROOF-CARD'"),"PostgreSQL must reject forged external proof");
  const proofCovered=await balance("OT-PROVIDER-PROOF");
  assert.equal(proofCovered.snapshot.coverageState,"covered",
    "Coverage is internal ledger coverage, not provider clearing");
  assert.equal(proofCovered.record.available,"0.00");
  assert.equal(proofCovered.snapshot.unverifiedPostedTotal,"3.00");
  assert.equal(proofCovered.snapshot.unverifiedPostingCount,"3");
  assert.equal(proofCovered.snapshot.postedTotal,"3.00");
  assert.equal(proofCovered.snapshot.balanced,true);
  // This is a read-only projection, never an externally settled amount.
  assert.equal(sql("SELECT SUM(amount) FROM payment WHERE order_number='OT-PROVIDER-PROOF' "+
    "AND status='posted' AND provider_settlement_state='unverified'"),"3.00");
  const reversedProvider=await status("/api/payments/PROOF-BANK-TRANSFER/reverse",200,
    {method:"POST"});
  assert.equal(reversedProvider.providerSettlementState,"unverified",
    "An internal reversal is not an external refund");
  const proofAfterReversal=(await balance("OT-PROVIDER-PROOF")).snapshot;
  assert.equal(proofAfterReversal.coverageState,"partial");
  assert.equal(proofAfterReversal.unverifiedPostedTotal,"2.00");
  assert.equal(proofAfterReversal.unverifiedPostingCount,"2");
  assert.equal(proofAfterReversal.reversedTotal,"1.00");
  console.log("PROTOCOLIA_S2C1B6_PROVIDER_PROOF_PASS "+build.target);
  console.log("PROTOCOLIA_S2C1B7_UNVERIFIED_PROJECTION_PASS "+build.target);
  await previewMobileSmoke();
  const audit=await status("/api/work-orders/OT-EXACT/audit",200);
  assert.ok(audit.items.some(row=>row.fieldName==="chargeTotal"&&
    cents(String(row.afterValue).replace(/^"|"$/g,""))===30n),
    "The authoritative exact line sum must be durably audited");
  await status("/api/work-orders",201,{method:"POST",body:
    order("OT-NO-CHARGE",[charge("ZERO-1","0.00")])});
  const zeroSnapshot=(await balance("OT-NO-CHARGE")).snapshot;
  assert.equal(zeroSnapshot.coverageState,"no_charge");
  assert.equal(zeroSnapshot.adjustmentPreviewEligible,true);
  assert.equal(cents(zeroSnapshot.maxSafeDecrease),0n);
  console.log("PROTOCOLIA_S2C1A_PREVIEW_PASS zero_charge");
  console.log("PROTOCOLIA_S2B_ITEMIZED_PASS S2B-06 durable derived-total audit and zero-charge policy");
  assert.equal(cents((await status("/api/charge-lines/L-001",200)).amount),10n);
  assert.equal(cents((await status("/api/charge-lines/P-001",200)).amount),20n);
  console.log("PROTOCOLIA_S2B_ITEMIZED_PASS S2B-01 exact atomic 0.10 + 0.20");

  const forged={...order("OT-FORGED",[charge("F-1","1.00")]),chargeTotal:"999.00"};
  await status("/api/work-orders",400,{method:"POST",body:forged});
  await status("/api/work-orders/OT-FORGED",404);
  await status("/api/work-orders",400,{method:"POST",
    body:{...order("OT-OPEN",[charge("OPEN-1","1.00")]),openingBalance:"1.00"}});
  await status("/api/work-orders/OT-OPEN",404);
  console.log("PROTOCOLIA_S2B_ITEMIZED_PASS S2B-02 forged scalar denial");

  const bad=[
    ["OT-EMPTY",[] ,400],
    ["OT-NEG",[charge("NEG-1","-0.01")],400],
    ["OT-WIRE",[charge("WIRE-1",0.2)],400],
    ["OT-NULL",[charge("NULL-1",null)],400],
    ["OT-EXTRA",[{...charge("EXTRA-1","1.00"),unauthorized:"x"}],400],
    ["OT-INJECT",[{...charge("INJECT-1","1.00"),orderNumber:"OT-EXACT"}],400],
    ["OT-OVERFLOW",[charge("OVER-1","999999999999.99"),charge("OVER-2","0.01")],400],
    ["OT-DUP",[charge("DUP-1","1.00"),charge("DUP-1","1.00")],409]
  ];
  for(const [number,lines,code] of bad){
    await status("/api/work-orders",code,{method:"POST",body:order(number,lines)});
    await status("/api/work-orders/"+number,404);
  }
  const twenty=Array.from({length:20},(_,i)=>
    charge("TWENTY-"+i,"0.01",i%2?"parts":"labor"));
  await status("/api/work-orders",201,{method:"POST",body:order("OT-TWENTY",twenty)});
  const full=(await balance("OT-TWENTY"));
  assert.equal(cents(full.record.chargeTotal),20n);
  assert.equal(full.snapshot.adjustmentPreviewEligible,false);
  assert.equal(cents(full.snapshot.maxSafeDecrease),0n);
  assert.equal(cents(full.snapshot.maxSafeIncrease),0n);
  console.log("PROTOCOLIA_S2C1A_PREVIEW_PASS 20_row_limit");
  await status("/api/work-orders",400,{method:"POST",body:order("OT-21",[
    ...twenty.map((x,i)=>({...x,lineId:"MANY-"+i})),charge("MANY-20","0.01")
  ])});
  await status("/api/work-orders/OT-21",404);
  console.log("PROTOCOLIA_S2B_ITEMIZED_PASS S2B-03 bounds, rollback and duplicate PK");

  await status("/api/charge-lines",409,{method:"POST",body:{
    ...charge("EVIL-1","5.00"),orderNumber:"OT-EXACT"
  }});
  await status("/api/charge-lines/EVIL-1",404);
  await status("/api/charge-lines",403,{method:"POST",role:"reader",body:{
    ...charge("EVIL-2","5.00"),orderNumber:"OT-EXACT"
  }});
  assert.equal(cents((await balance("OT-EXACT")).record.chargeTotal),30n);
  console.log("PROTOCOLIA_S2B_ITEMIZED_PASS S2B-04 direct charge mutation denied");

  const stored=docker("exec","-T","db","psql","-U","protocolia","-d","protocolia",
    "-Atc","SELECT COALESCE(SUM(amount),0)::text FROM charge_line WHERE order_number='OT-EXACT'");
  assert.equal(cents(stored),30n,"Persisted child rows are authoritative");
  await status("/api/work-orders",201,{method:"POST",body:order("OT-CONCURRENT",[
    charge("CON-1","3.00")
  ])});
  const attempts=await Promise.all(Array.from({length:10},(_,i)=>
    request("/api/payments",{method:"POST",body:pay("P-CON-"+i,"OT-CONCURRENT","1.00")})));
  assert.equal(attempts.filter(x=>x.status===201).length,3);
  assert.equal(attempts.filter(x=>x.status===409).length,7);
  const covered=await balance("OT-CONCURRENT");
  assert.equal(covered.snapshot.coverageState,"covered");
  assert.equal(covered.snapshot.adjustmentPreviewEligible,true);
  assert.equal(cents(covered.snapshot.maxSafeDecrease),0n);
  console.log("PROTOCOLIA_S2C1A_PREVIEW_PASS covered");
  const winning=attempts.findIndex(x=>x.status===201);
  await status("/api/payments/P-CON-"+winning+"/reverse",200,{method:"POST"});
  await status("/api/payments/P-CON-"+winning+"/reverse",409,{method:"POST"});
  const partial=await balance("OT-CONCURRENT");
  assert.equal(partial.snapshot.coverageState,"partial");
  assert.equal(cents(partial.record.available),100n);
  assert.equal(partial.snapshot.adjustmentPreviewEligible,true);
  assert.equal(cents(partial.snapshot.maxSafeDecrease),100n);
  console.log("PROTOCOLIA_S2C1A_PREVIEW_PASS partial");
  console.log("PROTOCOLIA_S2B_ITEMIZED_PASS S2B-05 concurrent receipts and reversal");
  // S2c-0: simulate a privileged, out-of-band PostgreSQL source mutation.
  // These are fixed synthetic records in the disposable Compose DB, never production.

  const driftId="OT-SOURCE-DRIFT";
  const driftPath="/api/work-orders/"+driftId+"/reconciliation";
  await status("/api/work-orders",201,{method:"POST",body:order(driftId,[
    charge("DRIFT-L","2.00"),charge("DRIFT-P","1.00","parts")
  ])});
  await status("/api/payments",201,{method:"POST",body:pay("PD-BASE",driftId,"1.00")});
  assert.equal((await balance(driftId)).snapshot.coverageState,"partial");
  const mutations=[
    ["amount","UPDATE charge_line SET amount=2.50 WHERE line_id='DRIFT-L'",
      "UPDATE charge_line SET amount=2.00 WHERE line_id='DRIFT-L'"],
    ["insert","INSERT INTO charge_line (line_id,order_number,kind,description,amount) "+
      "VALUES ('DRIFT-EXTRA','OT-SOURCE-DRIFT','parts','Privileged addition',0.50)",
      "DELETE FROM charge_line WHERE line_id='DRIFT-EXTRA'"],
    ["delete","DELETE FROM charge_line WHERE line_id='DRIFT-P'",
      "INSERT INTO charge_line (line_id,order_number,kind,description,amount) "+
      "VALUES ('DRIFT-P','OT-SOURCE-DRIFT','parts','Cargo sintético DRIFT-P',1.00)"],
    ["parent_total","UPDATE work_order SET charge_total=4.00 WHERE number='OT-SOURCE-DRIFT'",
      "UPDATE work_order SET charge_total=3.00 WHERE number='OT-SOURCE-DRIFT'"],
    ["parent_opening","UPDATE work_order SET opening_balance=4.00 WHERE number='OT-SOURCE-DRIFT'",
      "UPDATE work_order SET opening_balance=3.00 WHERE number='OT-SOURCE-DRIFT'"]
  ];
  for(const [name,mutation,restore] of mutations){
    sql(mutation);
    try{
      const snapshot=await status(driftPath,200);
      assert.equal(snapshot.balanced,false,"Untrusted "+name+" cannot appear reconciled");
      assert.equal(snapshot.coverageState,"inconsistent",name);
      assert.equal(snapshot.adjustmentPreviewEligible,false);
      assert.equal(cents(snapshot.maxSafeDecrease),0n);
      assert.equal(cents(snapshot.maxSafeIncrease),0n);
      // The journal difference can remain zero even with an inconsistent source.
      if(name==="parent_opening")assert.notEqual(snapshot.difference,"0.00");
      else assert.equal(cents(snapshot.difference),0n);
      const denied="PD-DENIED-"+name;
      await status("/api/payments",409,{method:"POST",body:pay(denied,driftId,"0.01")});
      await status("/api/payments/"+denied,404);
      await status("/api/payments/PD-BASE/reverse",409,{method:"POST"});
      assert.equal(sql("SELECT COUNT(*) FROM payment WHERE order_number='OT-SOURCE-DRIFT'"),"1");
      assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event WHERE entity_name='Payment' "+
        "AND resource_id='"+denied+"'"),"0");
      assert.equal(cents((await status("/api/work-orders/"+driftId,200)).available),200n);
      console.log("PROTOCOLIA_S2C0_DRIFT_DENIED "+name);
    }finally{sql(restore);}
    const restored=(await balance(driftId)).snapshot;
    assert.equal(restored.coverageState,"partial",
      "Restored source must reconcile again");
    assert.equal(restored.adjustmentPreviewEligible,true);
    assert.equal(cents(restored.maxSafeDecrease),200n);
  }
  await status("/api/payments",201,{method:"POST",body:
    pay("PD-AFTER-RESTORE",driftId,"0.50")});
  assert.equal(cents((await balance(driftId)).record.available),150n);
  await status("/api/payments/PD-BASE/reverse",200,{method:"POST"});
  assert.equal(cents((await balance(driftId)).record.available),250n);
  console.log("PROTOCOLIA_S2C0_DRIFT_ALL_PASS "+build.target);
  // S2c-1b0: actual PostgreSQL-only journal rehearsal. There is deliberately
  // NO adjustment HTTP write route; this isolated SQL validates its future
  // durable constraints and exact snapshot math, not customer authorization.
  const jtable="protocolia_exact_adjustment_work_order";
  const directInsert=(orderNo,id,delta)=>
    "INSERT INTO "+jtable+" (parent_id,adjustment_id,delta,reason,actor) VALUES ("+
    "'"+orderNo+"','"+id+"',"+delta+",'Ajuste firmado de ensayo','fixture_qa')";
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE parent_id='OT-ADJ-NEG'"),"0");
  await status("/api/work-orders",201,{method:"POST",body:order("OT-ADJ-NEG",[
    charge("J-ORIG-L","2.00"),charge("J-ORIG-P","1.00","parts")
  ])});
  await status("/api/payments",201,{method:"POST",body:
    pay("J-POSTED-1","OT-ADJ-NEG","1.00")});
  sql(directInsert("OT-ADJ-NEG","J-NEG-0001","-0.50"));
  assert.equal((await request("/api/work-orders/OT-ADJ-NEG/adjustments/J-NEG-0001")).status,404,
    "A manager cannot claim another actor's journal row as its lost response");
  const journalDrift=await status("/api/work-orders/OT-ADJ-NEG/reconciliation",200);
  assert.equal(journalDrift.balanced,false);
  assert.equal(journalDrift.coverageState,"inconsistent");
  assert.equal(journalDrift.adjustmentPreviewEligible,false);
  assert.equal(cents(journalDrift.maxSafeDecrease),0n);
  await status("/api/payments",409,{method:"POST",body:
    pay("J-POSTED-DENIED","OT-ADJ-NEG","0.10")});
  await status("/api/payments/J-POSTED-DENIED",404);
  await status("/api/payments/J-POSTED-1/reverse",409,{method:"POST"});
  assert.throws(()=>sql("UPDATE "+jtable+" SET delta=-0.25 "+
    "WHERE parent_id='OT-ADJ-NEG'"),/append-only|Compose/i);
  assert.throws(()=>sql("DELETE FROM "+jtable+
    " WHERE parent_id='OT-ADJ-NEG'"),/append-only|Compose/i);
  assert.throws(()=>sql(directInsert("OT-ADJ-NEG","J-NEG-0001","-0.30")),
    /duplicate|Compose/i);
  assert.throws(()=>sql(directInsert("OT-ADJ-NEG","J-NEG-ZERO","0.00")),
    /check constraint|Compose/i);
  assert.throws(()=>sql(directInsert("OT-JOURNAL-ORPHAN","J-ORPHAN","1.00")),
    /foreign key|Compose/i);
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE parent_id='OT-ADJ-NEG'"),"1");
  console.log("PROTOCOLIA_S2C1B0_JOURNAL_PASS immutable idempotency and source-drift denial");
  // Test fixture explicitly models the transaction that a future *reviewed*
  // authorized API must atomically execute. It bypasses no generated HTTP gate.
  sql("BEGIN; UPDATE work_order SET charge_total=2.50,"+
    " opening_balance=2.50,available=1.50 WHERE number='OT-ADJ-NEG'; COMMIT;");
  const signed=(await balance("OT-ADJ-NEG")).snapshot;
  assert.equal(signed.balanced,true);
  assert.equal(signed.coverageState,"partial");
  assert.equal(cents(signed.openingBalance),250n);
  assert.equal(cents(signed.available),150n);
  assert.equal(cents(signed.postedTotal),100n);
  assert.equal(cents(signed.maxSafeDecrease),150n);
  assert.equal(cents((await status("/api/charge-lines/J-ORIG-L",200)).amount),200n);
  assert.equal(cents((await status("/api/charge-lines/J-ORIG-P",200)).amount),100n);
  await status("/api/payments",201,{method:"POST",body:
    pay("J-POSTED-AFTER","OT-ADJ-NEG","0.50")});
  assert.equal(cents((await balance("OT-ADJ-NEG")).record.available),100n);
  await status("/api/work-orders",201,{method:"POST",body:order("OT-ADJ-POS",[
    charge("J-ORIG-0","0.00")
  ])});
  sql("BEGIN; "+directInsert("OT-ADJ-POS","J-POS-0001","0.30")+"; "+
    "UPDATE work_order SET charge_total=0.30,opening_balance=0.30,available=0.30 "+
    "WHERE number='OT-ADJ-POS'; COMMIT;");
  const plus=(await balance("OT-ADJ-POS")).snapshot;
  assert.equal(plus.coverageState,"unpaid");
  assert.equal(cents(plus.openingBalance),30n);
  assert.equal(cents(plus.maxSafeDecrease),30n);
  // S2c-1b1: real, authenticated, independent HTTP adjustment capability.
  const reviewedFields=record=>({
    expectedOpening:record.openingBalance,
    expectedAvailable:record.available,
    expectedPostingCount:record.postingCount,
    expectedReversedTotal:record.reversedTotal,
    expectedAdjustmentCount:record.adjustmentCount
  });
  const apply=async(number,id,delta,reason="Corrección autorizada de ensayo",extra={})=>{
    const snap=await request("/api/work-orders/"+number+"/reconciliation");
    const reviewed=snap.status===200?reviewedFields(snap.data):{
      expectedOpening:"0.00",expectedAvailable:"0.00",expectedPostingCount:"0",
      expectedReversedTotal:"0.00",expectedAdjustmentCount:"0"
    };
    return request("/api/work-orders/"+number+"/adjustments",{method:"POST",body:{
      adjustmentId:id,delta,reason,...reviewed,...extra
    }});
  };
  await status("/api/work-orders",201,{method:"POST",body:order("OT-HTTP-ADJ",[
    charge("AH-L","2.00"),charge("AH-P","1.00","parts")
  ])});
  await status("/api/payments",201,{method:"POST",body:
    pay("AH-PAY-1","OT-HTTP-ADJ","1.00")});
  let adjusted=await apply("OT-HTTP-ADJ","AH-PLUS-01","0.20");
  assert.equal(adjusted.status,201,JSON.stringify(adjusted.data));
  assert.equal(cents(adjusted.data.chargeTotal),320n);
  assert.equal(cents(adjusted.data.available),220n);
  // S2c-1b5: after an ambiguous HTTP outcome, read the committed journal
  // without reissuing a financial POST. This is not external PSP settlement.
  const outcomePath=(number,id)=>"/api/work-orders/"+number+"/adjustments/"+id;
  const auditBeforeLookup=sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-HTTP-ADJ'");
  const outcomeHttp=await fetch(base+outcomePath("OT-HTTP-ADJ","AH-PLUS-01"),
    {headers:{Authorization:auth("manager"),Connection:"close"}});
  assert.equal(outcomeHttp.headers.get("cache-control"),"no-store");
  const observed=await status(outcomePath("OT-HTTP-ADJ","AH-PLUS-01"),200);
  assert.deepEqual(observed,{adjustmentId:"AH-PLUS-01",delta:"0.20",
    reason:"Corrección autorizada de ensayo",status:"committed"});
  assert.equal((await request(outcomePath("OT-HTTP-ADJ","AH-UNKNOWN-1"))).status,404);
  assert.equal((await request(outcomePath("OT-HTTP-ADJ","AH-PLUS-01"),{role:"reader"})).status,403);
  assert.equal((await request(outcomePath("OT-HTTP-ADJ","BAD"))).status,400);
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-HTTP-ADJ'"),
    auditBeforeLookup,"Read-only recovery must not create audit writes");
  // S2c-1b4: one correction id must never settle a second parent.
  // This is a DB uniqueness guarantee, not merely an HTTP or UI check.
  await status("/api/work-orders",201,{method:"POST",body:order("OT-ADJ-CROSS",[
    charge("AH-CROSS-L","1.00")
  ])});
  assert.equal((await request(outcomePath("OT-ADJ-CROSS","AH-PLUS-01"))).status,404,
    "Journal-wide unique keys must not reveal another order's correction");
  const firstBeforeCross=await balance("OT-HTTP-ADJ");
  const crossBefore=await balance("OT-ADJ-CROSS");
  const duplicateAcrossParents=await apply("OT-ADJ-CROSS","AH-PLUS-01","0.10");
  assert.equal(duplicateAcrossParents.status,409,
    "A previously committed correction id cannot be replayed on another parent");
  assert.equal(cents((await balance("OT-ADJ-CROSS")).record.chargeTotal),
    cents(crossBefore.record.chargeTotal));
  assert.equal(cents((await balance("OT-HTTP-ADJ")).record.chargeTotal),
    cents(firstBeforeCross.record.chargeTotal));
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE parent_id='OT-ADJ-CROSS'"),"0");
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-ADJ-CROSS'"),"0");
  assert.throws(()=>sql(directInsert("OT-ADJ-CROSS","AH-PLUS-01","0.10")),
    /duplicate|unique|Compose/i,
    "Direct SQL must not bypass journal-wide key uniqueness");
  assert.equal((await apply("OT-ADJ-CROSS","AH-CROSS-01","0.10")).status,201,
    "A fresh id must remain usable after the rejected replay");
  assert.equal(cents((await balance("OT-ADJ-CROSS")).record.chargeTotal),110n);
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE adjustment_id='AH-PLUS-01'"),"1");
  // Concurrent requests on distinct parents cannot bypass the global unique index.
  const raceParents=Array.from({length:10},(_,i)=>"OT-GLOBAL-"+String(i).padStart(2,"0"));
  for(let i=0;i<raceParents.length;i++)
    await status("/api/work-orders",201,{method:"POST",body:order(raceParents[i],[
      charge("GL-"+String(i).padStart(2,"0"),"1.00")
    ])});
  const crossRace=await Promise.all(raceParents.map(number=>
    apply(number,"AH-GLOBAL-RACE-01","0.01")));
  assert.equal(crossRace.filter(x=>x.status===201).length,1,
    "Exactly one cross-parent correction can commit with a shared key");
  assert.equal(crossRace.filter(x=>x.status===409).length,9,
    "All other cross-parent correction requests must conflict");
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE adjustment_id='AH-GLOBAL-RACE-01'"),"1");
  let total=0n;
  for(const number of raceParents){
    const record=(await balance(number)).record;
    total+=cents(record.chargeTotal);
  }
  assert.equal(total,1001n,
    "Ten independent orders must receive exactly one 0.01 correction in total");
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id LIKE 'OT-GLOBAL-%'"),"4",
    "Nine rejected cross-parent writes must leave no audit fragments");
// The winner is discovered from committed PostgreSQL, never inferred from response order.
  const committedWinner=sql("SELECT parent_id FROM "+jtable+
    " WHERE adjustment_id='AH-GLOBAL-RACE-01'");
  assert.ok(raceParents.includes(committedWinner));
  assert.equal((await status(outcomePath(committedWinner,"AH-GLOBAL-RACE-01"),200)).delta,"0.01");
  for(const number of raceParents.filter(x=>x!==committedWinner))
    assert.equal((await request(outcomePath(number,"AH-GLOBAL-RACE-01"))).status,404);
  console.log("PROTOCOLIA_S2C1B5_OUTCOME_PASS exact committed read, privacy and zero writes "+build.target);
  console.log("PROTOCOLIA_S2C1B4_GLOBAL_KEY_PASS cross-parent replay, race and rollback "+build.target);
  adjusted=await apply("OT-HTTP-ADJ","AH-MINUS-1","-0.10");
  assert.equal(adjusted.status,201,JSON.stringify(adjusted.data));
  assert.equal(cents(adjusted.data.chargeTotal),310n);
  assert.equal(cents(adjusted.data.available),210n);
  assert.equal((await balance("OT-HTTP-ADJ")).snapshot.coverageState,"partial");
  assert.equal(cents((await status("/api/charge-lines/AH-L",200)).amount),200n);
  assert.equal(cents((await status("/api/charge-lines/AH-P",200)).amount),100n);
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE parent_id='OT-HTTP-ADJ'"),"2");
  assert.equal(sql("SELECT actor FROM "+jtable+
    " WHERE adjustment_id='AH-PLUS-01'"),env.PROTOCOLIA_MANAGER_USERNAME);
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE entity_name='WorkOrder' AND resource_id='OT-HTTP-ADJ' "+
    "AND operation_name='adjustWorkOrder'"),"8");
  const beforeDuplicate=await balance("OT-HTTP-ADJ");
  adjusted=await apply("OT-HTTP-ADJ","AH-PLUS-01","0.20");
  assert.equal(adjusted.status,409);
  assert.equal(cents((await balance("OT-HTTP-ADJ")).record.available),
    cents(beforeDuplicate.record.available));
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-HTTP-ADJ'"),"8");
  console.log("PROTOCOLIA_S2C1B1_ADJUST_PASS signed money, actor, audit and idempotency");
  const invalidAdjustment=[
    ["AH-ZERO-01","0.00","Corrección autorizada de ensayo",{},400],
    ["AH-WIRE-01",0.1,"Corrección autorizada de ensayo",{},400],
    ["AH-PRECI-1","0.001","Corrección autorizada de ensayo",{},400],
    ["AH-OVER-01","999999999999.99","Corrección autorizada de ensayo",{},409],
    ["BAD","0.10","Corrección autorizada de ensayo",{},400],
    ["AH-REASON","0.10","   ",{},400],
    ["AH-FORGE-1","0.10","Corrección autorizada de ensayo",{actor:"fake"},400],
    ["AH-FORGE-2","0.10","Corrección autorizada de ensayo",{chargeTotal:"999.00"},400],
    ["AH-FORGE-3","0.10","Corrección autorizada de ensayo",{orderNumber:"OT-OTHER"},400]
  ];
  for(const [id,delta,reason,extra,code] of invalidAdjustment){
    const result=await apply("OT-HTTP-ADJ",id,delta,reason,extra);
    assert.equal(result.status,code,id+" "+JSON.stringify(result.data));
  }
  const forbidden=await request("/api/work-orders/OT-HTTP-ADJ/adjustments",{
    method:"POST",role:"reader",body:{adjustmentId:"AH-READER-1",delta:"0.10",
      reason:"Sin permiso para corregir"}
  });
  assert.equal(forbidden.status,403);
  assert.equal((await apply("OT-NOT-FOUND","AH-NO-ORD","0.10")).status,404);
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+" WHERE parent_id='OT-HTTP-ADJ'"),"2");
  assert.equal((await apply("OT-HTTP-ADJ","AH-COVER-1","-2.10")).status,201);
  const exactlyCovered=(await balance("OT-HTTP-ADJ")).snapshot;
  assert.equal(exactlyCovered.coverageState,"covered");
  assert.equal(cents(exactlyCovered.available),0n);
  assert.equal((await apply("OT-HTTP-ADJ","AH-OVERPAY","-0.01")).status,409);
  assert.equal((await apply("OT-HTTP-ADJ","AH-REOPEN","0.15")).status,201);
  assert.equal((await balance("OT-HTTP-ADJ")).snapshot.coverageState,"partial");
  console.log("PROTOCOLIA_S2C1B1_ADJUST_PASS forged inputs, read authority and covered guard");

  await status("/api/work-orders",201,{method:"POST",body:
    order("OT-ADJ-RACE",[charge("AR-FIRST","3.00")])});
  const reviewedRace=reviewedFields((await balance("OT-ADJ-RACE")).snapshot);
  const decreasing=await Promise.all(Array.from({length:10},(_,i)=>
    apply("OT-ADJ-RACE","AR-NEG-"+String(i).padStart(3,"0"),"-1.00",
      "Corrección autorizada de ensayo",reviewedRace)));
  assert.equal(decreasing.filter(x=>x.status===201).length,1);
  assert.equal(decreasing.filter(x=>x.status===409).length,9);
  assert.equal((await balance("OT-ADJ-RACE")).snapshot.coverageState,"unpaid");
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+" WHERE parent_id='OT-ADJ-RACE'"),"1");
  const reviewedSame=reviewedFields((await balance("OT-ADJ-RACE")).snapshot);
  const sameId=await Promise.all(Array.from({length:5},()=>
    apply("OT-ADJ-RACE","AR-SAME-ID","0.10",
      "Corrección autorizada de ensayo",reviewedSame)));
  assert.equal(sameId.filter(x=>x.status===201).length,1);
  assert.equal(sameId.filter(x=>x.status===409).length,4);
  const afterRace=await balance("OT-ADJ-RACE");
  assert.equal(cents(afterRace.record.chargeTotal),210n);
  assert.equal(cents(afterRace.record.available),210n);
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+" WHERE parent_id='OT-ADJ-RACE'"),"2");
  assert.throws(()=>sql("UPDATE "+jtable+" SET delta=9.00 "+
    "WHERE adjustment_id='AR-SAME-ID'"),/append-only|Compose/i);
  const beforeAba=reviewedFields(afterRace.snapshot);
  assert.equal((await apply("OT-ADJ-RACE","AR-ABA-UP","0.10")).status,201);
  assert.equal((await apply("OT-ADJ-RACE","AR-ABA-DN","-0.10")).status,201);
  const afterAba=await balance("OT-ADJ-RACE");
  assert.equal(afterAba.snapshot.openingBalance,afterRace.snapshot.openingBalance);
  assert.equal(afterAba.snapshot.available,afterRace.snapshot.available);
  assert.equal(afterAba.snapshot.adjustmentCount,"4");
  const auditBeforeStale=sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-ADJ-RACE'");
  const staleAba=await apply("OT-ADJ-RACE","AR-ABA-OLD","0.01",
    "Intento de confirmación con saldo anterior",beforeAba);
  assert.equal(staleAba.status,409,JSON.stringify(staleAba.data));
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+" WHERE parent_id='OT-ADJ-RACE'"),"4");
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-ADJ-RACE'"),auditBeforeStale);
  await status("/api/work-orders",201,{method:"POST",body:
    order("OT-REVIEW-REVERSE",[charge("RR-LINE-1","2.00")])});
  const beforeReversal=reviewedFields((await balance("OT-REVIEW-REVERSE")).snapshot);
  await status("/api/payments",201,{method:"POST",body:
    pay("RR-PAY-1","OT-REVIEW-REVERSE","0.10")});
  await status("/api/payments/RR-PAY-1/reverse",200,{method:"POST"});
  const afterReversal=await balance("OT-REVIEW-REVERSE");
  assert.equal(afterReversal.snapshot.openingBalance,beforeReversal.expectedOpening);
  assert.equal(afterReversal.snapshot.available,beforeReversal.expectedAvailable);
  assert.equal(afterReversal.snapshot.postingCount,"1");
  assert.equal(cents(afterReversal.snapshot.reversedTotal),10n);
  const staleReceipt=await apply("OT-REVIEW-REVERSE","RR-STALE-1","0.01",
    "Confirmación obsoleta tras cobro y reversión",beforeReversal);
  assert.equal(staleReceipt.status,409);
  assert.equal(sql("SELECT COUNT(*) FROM "+jtable+
    " WHERE parent_id='OT-REVIEW-REVERSE'"),"0");
  assert.equal(sql("SELECT COUNT(*) FROM protocolia_audit_event "+
    "WHERE operation_name='adjustWorkOrder' AND resource_id='OT-REVIEW-REVERSE'"),"0");
  console.log("PROTOCOLIA_S2C1B3_CAS_PASS stale and ABA-safe reviewed snapshot "+build.target);
  console.log("PROTOCOLIA_S2C1B1_ADJUST_ALL_PASS "+build.target);
  console.log("PROTOCOLIA_S2C1B0_JOURNAL_ALL_PASS "+build.target);
  console.log("PROTOCOLIA_S2C1A_PREVIEW_ALL_PASS "+build.target);
  console.log("PROTOCOLIA_S2B_ITEMIZED_ALL_PASS "+build.target);
  // Rehearse a synthetic nullable field using the actual populated workshop.
  const evolutionSource=mkdtempSync(resolve("examples/vnext/.workshop-evolution-"));
  try{
    cpSync(join(root,"protocolia-contract-source"),evolutionSource,{recursive:true});
    const sourceFile=join(evolutionSource,"contracts/main.tsp");
    const source=readFileSync(sourceFile,"utf8");
    assert.equal(source.split("contactNote: string;").length-1,2);
    writeFileSync(sourceFile,source.replaceAll("contactNote: string;",
      "contactNote: string;\n    @maxLength(140) evolutionNote?: string | null;"));
    const tables=["customer","vehicle","work_order","charge_line","payment",
      "protocolia_audit_event",jtable];
    const snapshot=()=>Object.fromEntries(tables.map(table=>[table,sql(
      "SELECT COALESCE(jsonb_agg(row ORDER BY row::text),'[]'::jsonb)::text FROM "+
      "(SELECT to_jsonb(t) - 'evolution_note' - 'priority' - 'estimate' AS row FROM "+table+" t) rows")]));
    const before=snapshot();
    const cli=(...args)=>{
      const result=spawnSync(process.execPath,["packages/cli/protocolia.mjs",...args],
        {encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
      assert.equal(result.status,0,(result.stdout+"\n"+result.stderr).slice(-5000));
      return result.stdout;
    };
    // Phase I: human extensions on the workshop. The owner's files under extensions/
    // must come through every evolution step byte for byte, and evolution must refuse
    // while a generated file is edited or a stray file sits outside extensions/.
    const ownedFiles={"extensions/README.md":"# Workshop extensions\nOwned by the workshop, not by ProtocolIA.\n",
      "extensions/labor/rates.mjs":"export const weekendSurcharge=\"1.25\";\n",
      "extensions/labor/notes/handover.txt":"Synthetic handover note, no personal data.\n"};
    for(const [path,text] of Object.entries(ownedFiles)){
      mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),text);
    }
    const refusedPlan=()=>spawnSync(process.execPath,["packages/cli/protocolia.mjs","plan",evolutionSource,root],
      {encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    const sealedFile=join(root,"protocolia-contract-ir.json"),sealedBytes=readFileSync(sealedFile);
    writeFileSync(sealedFile,Buffer.concat([sealedBytes,Buffer.from("\n")]));
    const editedGenerated=refusedPlan();
    writeFileSync(sealedFile,sealedBytes);
    assert.notEqual(editedGenerated.status,0,"Evolution must refuse an edited generated file");
    assert.match(editedGenerated.stdout+editedGenerated.stderr,/Managed files modified\/removed\/added; refusing overwrite/);
    writeFileSync(join(root,"workshop-notes.txt"),"stray\n");
    const strayFile=refusedPlan();
    rmSync(join(root,"workshop-notes.txt"));
    assert.notEqual(strayFile.status,0,"Evolution must refuse a consumer file outside extensions/");
    assert.match(strayFile.stdout+strayFile.stderr,/Unexpected consumer file outside extensions\//);
    const ownedIntact=()=>{for(const [path,text] of Object.entries(ownedFiles))
      assert.equal(readFileSync(join(root,path),"utf8"),text,"Owned extension changed: "+path);};
    const archive=join(scratch,"workshop.dump"),report=join(scratch,"preflight.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
    cli("db:preflight",evolutionSource,root,"--checkpoint",archive,"--report",report);
    assert.equal(JSON.parse(readFileSync(report,"utf8")).status,"pass");
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",archive,"--report",report);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(snapshot(),before,"All business rows, receipts, journal and audit must survive evolution");
    const customer={customerCode:"EVOLUTION-CUSTOMER",name:"Synthetic evolution",
      contactNote:"Disposable CI",evolutionNote:"New optional field"};
    await status("/api/customers",201,{method:"POST",body:customer});
    assert.equal((await status("/api/customers/EVOLUTION-CUSTOMER",200)).evolutionNote,
      customer.evolutionNote);
    await status("/api/customers",403,{method:"POST",role:"reader",
      body:{...customer,customerCode:"EVOLUTION-DENIED"}});
    docker("restart","app");
    await ready(base);
    assert.equal((await status("/api/customers/EVOLUTION-CUSTOMER",200)).evolutionNote,
      customer.evolutionNote);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_EVOLUTION_PASS "+build.target);
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS field "+build.target);

    // I1: add a whole entity, related to an existing one, as its own verified step.
    const withEntity=readFileSync(sourceFile,"utf8");
    const vehicleAnchor='  @entity\n  @view("Vehículos")';
    const routeAnchor='  @route("/api/vehicles")\n  @post @behavior("create","Vehicle")';
    assert.equal(withEntity.split(vehicleAnchor).length-1,1);
    assert.equal(withEntity.split(routeAnchor).length-1,1);
    writeFileSync(sourceFile,withEntity.replace(vehicleAnchor,`  @entity
  @view("Recordatorios")
  model ServiceReminder {
    @publicIdentity @unique @minLength(1) @maxLength(32)
    reminderId: string;
    @reference("Vehicle","restrict") @minLength(1) @maxLength(32)
    vehiclePlate: string;
    @minLength(1) @maxLength(140)
    note: string;
    @minValue(0)
    dueKm: int32;
  }
  model ServiceReminderRequest {
    @minLength(1) @maxLength(32) reminderId: string;
    @minLength(1) @maxLength(32) vehiclePlate: string;
    @minLength(1) @maxLength(140) note: string;
    @minValue(0) dueKm: int32;
  }
  model ServiceReminderPage {
    items: ServiceReminder[];
    @minValue(1) @maxValue(50) limit: int32;
    @minValue(0) offset: int32;
    @minValue(0) total: int32;
  }

`+vehicleAnchor).replace(routeAnchor,`  @route("/api/service-reminders")
  @post @behavior("create","ServiceReminder") @capability("vehicles.write")
  op createServiceReminder(@body input: ServiceReminderRequest):
    { @statusCode _: 201; @body item: ServiceReminder; }
    | Conflict | BadRequest | Unauthorized | Forbidden;
  @route("/api/service-reminders/{reminderId}")
  @get @behavior("get","ServiceReminder") @capability("vehicles.read")
  op getServiceReminder(@path reminderId: string):
    ServiceReminder | NotFound | Unauthorized | Forbidden;
  @route("/api/service-reminders")
  @get @behavior("listPage","ServiceReminder") @capability("vehicles.read")
  op listServiceReminder(
    @query @minValue(1) @maxValue(50) limit?: int32 = 25,
    @query @minValue(0) @maxValue(1000000) offset?: int32 = 0
  ): ServiceReminderPage | BadRequest | Unauthorized | Forbidden;
  @route("/api/service-reminders/{reminderId}")
  @delete @behavior("delete","ServiceReminder") @capability("vehicles.write")
  op deleteServiceReminder(@path reminderId: string):
    { @statusCode _: 204; } | NotFound | Conflict | Unauthorized | Forbidden;

`+routeAnchor));
    const plan=cli("plan",evolutionSource,root);
    assert.match(plan,/"kind":"addEntity","entity":"ServiceReminder"/);
    assert.match(plan,/"compatible":true/);
    const beforeEntity=snapshot();
    const archive2=join(scratch,"workshop-entity.dump"),report2=join(scratch,"preflight-entity.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive2);
    cli("db:preflight",evolutionSource,root,"--checkpoint",archive2,"--report",report2);
    assert.equal(JSON.parse(readFileSync(report2,"utf8")).status,"pass");
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",archive2,"--report",report2);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(snapshot(),beforeEntity,"Existing rows must survive the entity addition");
    assert.equal(sql("SELECT COUNT(*) FROM service_reminder"),"0");
    const vehicle={plate:"EVO-PLATE-1",customerCode:"EVOLUTION-CUSTOMER",modelName:"Synthetic",mileageKm:10};
    await status("/api/vehicles",201,{method:"POST",body:vehicle});
    const reminder={reminderId:"EVO-REM-1",vehiclePlate:vehicle.plate,note:"Rotate tyres",dueKm:15000};
    await status("/api/service-reminders",201,{method:"POST",body:reminder});
    assert.deepEqual(await status("/api/service-reminders/EVO-REM-1",200),reminder);
    assert.equal((await status("/api/service-reminders?limit=10&offset=0",200,{role:"reader"})).total,1);
    await status("/api/service-reminders",403,{method:"POST",role:"reader",
      body:{...reminder,reminderId:"EVO-REM-DENIED"}});
    const orphan=await request("/api/service-reminders",{method:"POST",
      body:{...reminder,reminderId:"EVO-REM-ORPHAN",vehiclePlate:"NO-SUCH-PLATE"}});
    assert.ok([400,409].includes(orphan.status),"Unknown vehicle must be refused, got "+orphan.status);
    assert.equal(sql("SELECT COUNT(*) FROM service_reminder"),"1");
    await status("/api/vehicles/"+vehicle.plate,409,{method:"DELETE"});
    docker("restart","app");
    await ready(base);
    assert.deepEqual(await status("/api/service-reminders/EVO-REM-1",200),reminder);
    await status("/api/service-reminders/EVO-REM-1",204,{method:"DELETE"});
    await status("/api/vehicles/"+vehicle.plate,204,{method:"DELETE"});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS entity "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_ENTITY_EVOLUTION_PASS "+build.target);

    // I2: new optional fields of other kinds (a choice list and an exact decimal)
    // on an existing, populated table, with constraints taken from the generator.
    const withFields=readFileSync(sourceFile,"utf8");
    const vehicleFields="    @minValue(0)\n    mileageKm: int32;\n  }";
    const requestFields="    @minValue(0) mileageKm: int32;\n  }";
    for(const anchor of [vehicleAnchor,vehicleFields,requestFields])
      assert.equal(withFields.split(anchor).length-1,1,anchor);
    writeFileSync(sourceFile,withFields
      .replace(vehicleAnchor,'  enum ServicePriority { Low: "low", High: "high" }\n'+vehicleAnchor)
      .replace(vehicleFields,`    @minValue(0)
    mileageKm: int32;
    priority?: ServicePriority | null;
    @encode(string) @exactDecimal(10,2,"0","99999999.99")
    estimate?: decimal | null;
  }`).replace(requestFields,`    @minValue(0) mileageKm: int32;
    priority?: ServicePriority | null;
    @encode(string) @exactDecimal(10,2,"0","99999999.99") estimate?: decimal | null;
  }`));
    const fieldPlan=cli("plan",evolutionSource,root);
    assert.match(fieldPlan,/"kind":"addField","entity":"Vehicle","field":\{"name":"priority"/);
    assert.match(fieldPlan,/"compatible":true/);
    assert.match(fieldPlan,/ADD COLUMN priority [^;]*CHECK \(priority IN/);
    assert.match(fieldPlan,/ADD COLUMN estimate NUMERIC\(10,2\)/);
    const beforeFields=snapshot();
    const vehiclesBefore=Number(sql("SELECT COUNT(*) FROM vehicle"));
    assert.ok(vehiclesBefore>0,"The field step must run on a populated table");
    const archive3=join(scratch,"workshop-fields.dump"),report3=join(scratch,"preflight-fields.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive3);
    cli("db:preflight",evolutionSource,root,"--checkpoint",archive3,"--report",report3);
    assert.equal(JSON.parse(readFileSync(report3,"utf8")).status,"pass");
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",archive3,"--report",report3);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(snapshot(),beforeFields,"Existing rows must survive the new fields");
    assert.equal(sql("SELECT COUNT(*) FROM vehicle WHERE priority IS NULL AND estimate IS NULL"),
      String(vehiclesBefore));
    const plate=sql("SELECT plate FROM vehicle ORDER BY plate LIMIT 1");
    const old=await status("/api/vehicles/"+plate,200,{role:"reader"});
    assert.ok(old.priority===null||old.priority===undefined,"Existing rows read without a priority");
    assert.ok(old.estimate===null||old.estimate===undefined,"Existing rows read without an estimate");
    const graded={plate:"EVO-PLATE-2",customerCode:"EVOLUTION-CUSTOMER",modelName:"Synthetic",
      mileageKm:20,priority:"high",estimate:"1234.50"};
    await status("/api/vehicles",201,{method:"POST",body:graded});
    const stored=await status("/api/vehicles/EVO-PLATE-2",200);
    assert.equal(stored.priority,"high");
    assert.equal(cents(stored.estimate),cents("1234.50"));
    for(const [label,bad] of [["unknown choice",{priority:"urgent"}],["negative",{estimate:"-1.00"}],
      ["too precise",{estimate:"1.234"}]]){
      const res=await request("/api/vehicles",{method:"POST",
        body:{...graded,plate:"EVO-PLATE-BAD",...bad}});
      assert.equal(res.status,400,label);
    }
    assert.equal(sql("SELECT COUNT(*) FROM vehicle WHERE plate='EVO-PLATE-BAD'"),"0");
    docker("restart","app");
    await ready(base);
    const again=await status("/api/vehicles/EVO-PLATE-2",200);
    assert.equal(again.priority,"high");
    assert.equal(cents(again.estimate),cents("1234.50"));
    await status("/api/vehicles/EVO-PLATE-2",204,{method:"DELETE"});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS fields "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_FIELD_KINDS_EVOLUTION_PASS "+build.target);

    // I3: move the vehicle writes to a capability the old contract never named.
    // No data changes; the manager keeps access, the reader gains none.
    const withCapability=readFileSync(sourceFile,"utf8");
    const writes=['@post @behavior("create","Vehicle") @capability("vehicles.write")',
      '@delete @behavior("delete","Vehicle") @capability("vehicles.write")'];
    for(const anchor of writes)assert.equal(withCapability.split(anchor).length-1,1,anchor);
    writeFileSync(sourceFile,writes.reduce((text,anchor)=>
      text.replace(anchor,anchor.replace("vehicles.write","vehicles.manage")),withCapability));
    const capabilityPlan=cli("plan",evolutionSource,root);
    assert.match(capabilityPlan,/"kind":"changeCapability","operation":"createVehicle","from":"vehicles.write","to":"vehicles.manage"/);
    assert.match(capabilityPlan,/"compatible":true/);
    assert.match(capabilityPlan,/"statements":0/);
    const beforeCapability=snapshot();
    const archive4=join(scratch,"workshop-capability.dump"),report4=join(scratch,"preflight-capability.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive4);
    cli("db:preflight",evolutionSource,root,"--checkpoint",archive4,"--report",report4);
    assert.equal(JSON.parse(readFileSync(report4,"utf8")).status,"pass");
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",archive4,"--report",report4);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(snapshot(),beforeCapability,"A capability change must not touch data");
    const managed={plate:"EVO-PLATE-3",customerCode:"EVOLUTION-CUSTOMER",modelName:"Synthetic",mileageKm:30};
    await status("/api/vehicles",403,{method:"POST",role:"reader",body:managed});
    await status("/api/vehicles",201,{method:"POST",body:managed});
    await status("/api/vehicles/EVO-PLATE-3",200,{role:"reader"});
    await status("/api/vehicles/EVO-PLATE-3",403,{method:"DELETE",role:"reader"});
    await status("/api/vehicles/EVO-PLATE-3",204,{method:"DELETE"});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS capability "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_CAPABILITY_EVOLUTION_PASS "+build.target);

    // I4: a text field's maximum length. Longer is applied without touching rows;
    // shorter is refused while a stored value is too long, and then applied when all fit.
    const lengthStep=async(from,to,name)=>{
      const text=readFileSync(sourceFile,"utf8");
      const anchors=["    @minLength(1) @maxLength("+from+")\n    modelName: string;",
        "@minLength(1) @maxLength("+from+") modelName: string;"];
      for(const anchor of anchors)assert.equal(text.split(anchor).length-1,1,anchor);
      writeFileSync(sourceFile,anchors.reduce((value,anchor)=>
        value.replace(anchor,anchor.replace("@maxLength("+from+")","@maxLength("+to+")")),text));
      const plan=cli("plan",evolutionSource,root);
      assert.ok(plan.includes('"kind":"changeMaxLength","entity":"Vehicle","field":"modelName","from":'+from+',"to":'+to),plan.slice(-3000));
      assert.ok(plan.includes('"sql":"ALTER TABLE vehicle ALTER COLUMN model_name TYPE VARCHAR('+to+');"'),plan.slice(-3000));
      const archive=join(scratch,"workshop-length-"+name+".dump"),report=join(scratch,"preflight-length-"+name+".json");
      cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
      return {archive,report};
    };
    const widened=await lengthStep(80,120,"widen");
    cli("db:preflight",evolutionSource,root,"--checkpoint",widened.archive,"--report",widened.report);
    const beforeLength=snapshot();
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",widened.archive,"--report",widened.report);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(snapshot(),beforeLength,"A longer text limit must not touch stored rows");
    const longName="M".repeat(100);
    await status("/api/vehicles",201,{method:"POST",body:{plate:"EVO-PLATE-4",
      customerCode:"EVOLUTION-CUSTOMER",modelName:longName,mileageKm:40}});
    await status("/api/vehicles",400,{method:"POST",body:{plate:"EVO-PLATE-5",
      customerCode:"EVOLUTION-CUSTOMER",modelName:"M".repeat(121),mileageKm:40}});
    assert.equal((await status("/api/vehicles/EVO-PLATE-4",200)).modelName,longName);
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS length-widen "+build.target);
    // A shorter limit than a stored value: the rehearsal on the checkpoint fails and
    // nothing is applied. The running database and app stay as they were.
    const tooShort=await lengthStep(120,99,"too-short");
    const refused=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",tooShort.archive,"--report",tooShort.report],{encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    assert.notEqual(refused.status,0,"A limit shorter than stored data must not pass the rehearsal");
    assert.match(refused.stdout+refused.stderr,/value too long for type character varying\(99\)/);
    assert.equal(existsSync(tooShort.report),false,"A refused rehearsal must not leave an approval report");
    // The app kept running through the refused rehearsal; wait on its health check
    // so the next request opens a fresh connection after the idle period.
    await ready(base);
    const afterRefusal=snapshot();
    assert.equal((await status("/api/vehicles/EVO-PLATE-4",200)).modelName,longName);
    // The same limit that every stored row fits is applied, with every row unchanged.
    writeFileSync(sourceFile,readFileSync(sourceFile,"utf8").replaceAll("@maxLength(99)","@maxLength(120)"));
    const narrowed=await lengthStep(120,100,"narrow");
    cli("db:preflight",evolutionSource,root,"--checkpoint",narrowed.archive,"--report",narrowed.report);
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",narrowed.archive,"--report",narrowed.report);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(snapshot(),afterRefusal,"A shorter limit that every row fits must not touch stored rows");
    assert.equal((await status("/api/vehicles/EVO-PLATE-4",200)).modelName,longName);
    await status("/api/vehicles",400,{method:"POST",body:{plate:"EVO-PLATE-5",
      customerCode:"EVOLUTION-CUSTOMER",modelName:"M".repeat(101),mileageKm:40}});
    await status("/api/vehicles/EVO-PLATE-4",204,{method:"DELETE"});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS length-narrow "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_TEXT_LENGTH_EVOLUTION_PASS "+build.target);

    // I5: an integer field's bounds. A bound that stored rows break is refused on the
    // checkpoint; one they all meet is added; a wider one replaces the old check.
    const bounds=max=>"@minValue(0)"+(max===null?"":" @maxValue("+max+")");
    const rangeStep=async(from,to,name)=>{
      const text=readFileSync(sourceFile,"utf8");
      const anchors=[[`    ${bounds(from)}\n    mileageKm: int32;`,`    ${bounds(to)}\n    mileageKm: int32;`],
        [`${bounds(from)} mileageKm: int32;`,`${bounds(to)} mileageKm: int32;`]];
      for(const [anchor] of anchors)assert.equal(text.split(anchor).length-1,1,anchor);
      writeFileSync(sourceFile,anchors.reduce((value,[anchor,next])=>value.replace(anchor,next),text));
      const plan=cli("plan",evolutionSource,root);
      assert.ok(plan.includes('"kind":"changeIntRange","entity":"Vehicle","field":"mileageKm","from":{"min":0,"max":'+from+'},"to":{"min":0,"max":'+to+'}'),plan.slice(-3000));
      const archive=join(scratch,"workshop-range-"+name+".dump"),report=join(scratch,"preflight-range-"+name+".json");
      cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
      return {archive,report,plan,source:text};
    };
    const applyRange=async(step)=>{
      cli("db:preflight",evolutionSource,root,"--checkpoint",step.archive,"--report",step.report);
      const before=snapshot();
      docker("stop","app");
      cli("evolve:verified",evolutionSource,root,"--checkpoint",step.archive,"--report",step.report);
      docker("up","--detach","--build","app");
      await ready(base);
      assert.deepEqual(snapshot(),before,"A range change must not touch stored rows");
      assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    };
    const rangeVehicle=(plate,mileageKm)=>({plate,customerCode:"EVOLUTION-CUSTOMER",modelName:"Synthetic",mileageKm});
    await status("/api/vehicles",201,{method:"POST",body:rangeVehicle("EVO-PLATE-6",600000)});
    const tooLow=await rangeStep(null,500000,"too-low");
    const refusedRange=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",tooLow.archive,"--report",tooLow.report],{encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    assert.notEqual(refusedRange.status,0,"A bound that a stored row breaks must not pass the rehearsal");
    assert.match(refusedRange.stdout+refusedRange.stderr,/is violated by some row/);
    assert.equal(existsSync(tooLow.report),false,"A refused rehearsal must not leave an approval report");
    await ready(base);
    assert.equal((await status("/api/vehicles/EVO-PLATE-6",200)).mileageKm,600000);
    // Back to the contract the app runs; the refused bound was never applied.
    writeFileSync(sourceFile,tooLow.source);
    const added=await rangeStep(null,1000000,"add");
    assert.ok(added.plan.includes('"sql":"ALTER TABLE vehicle ADD CHECK (mileage_km<=1000000);"'),added.plan.slice(-2000));
    await applyRange(added);
    await status("/api/vehicles",400,{method:"POST",body:rangeVehicle("EVO-PLATE-7",1000001)});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS range-add "+build.target);
    const wider=await rangeStep(1000000,2000000,"widen");
    assert.match(wider.plan,/DROP CONSTRAINT %I/);
    await applyRange(wider);
    await status("/api/vehicles",201,{method:"POST",body:rangeVehicle("EVO-PLATE-7",1500000)});
    await status("/api/vehicles",400,{method:"POST",body:rangeVehicle("EVO-PLATE-8",2000001)});
    for(const plate of ["EVO-PLATE-6","EVO-PLATE-7"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS range-widen "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_INT_RANGE_EVOLUTION_PASS "+build.target);

    // I7: a field becomes optional, then required again. Making it required is
    // rehearsed on the checkpoint and refused while a stored row has no value;
    // no value is ever filled in for a row.
    const requiredStep=async(required,name)=>{
      const text=readFileSync(sourceFile,"utf8");
      const [from,to]=required?["modelName?: string | null;","modelName: string;"]:["modelName: string;","modelName?: string | null;"];
      const anchors=["    @minLength(1) @maxLength(100)\n    "+from,"@minLength(1) @maxLength(100) "+from];
      for(const anchor of anchors)assert.equal(text.split(anchor).length-1,1,anchor);
      writeFileSync(sourceFile,anchors.reduce((value,anchor)=>value.replace(anchor,anchor.replace(from,to)),text));
      const plan=cli("plan",evolutionSource,root);
      assert.ok(plan.includes('"kind":"changeRequired","entity":"Vehicle","field":"modelName","required":'+required),plan.slice(-3000));
      const archive=join(scratch,"workshop-required-"+name+".dump"),report=join(scratch,"preflight-required-"+name+".json");
      cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
      return {archive,report,plan,source:text};
    };
    const applyRequired=async(step)=>{
      cli("db:preflight",evolutionSource,root,"--checkpoint",step.archive,"--report",step.report);
      const before=snapshot();
      docker("stop","app");
      cli("evolve:verified",evolutionSource,root,"--checkpoint",step.archive,"--report",step.report);
      docker("up","--detach","--build","app");
      await ready(base);
      assert.deepEqual(snapshot(),before,"A required/optional change must not touch stored rows");
      assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    };
    const unnamed={plate:"EVO-PLATE-9",customerCode:"EVOLUTION-CUSTOMER",mileageKm:50};
    const relaxed=await requiredStep(false,"optional");
    assert.match(relaxed.plan,/ALTER COLUMN model_name DROP NOT NULL/);
    assert.match(relaxed.plan,/Responses may carry no value for Vehicle\.modelName/);
    await applyRequired(relaxed);
    await status("/api/vehicles",201,{method:"POST",body:unnamed});
    assert.equal((await status("/api/vehicles/EVO-PLATE-9",200)).modelName??null,null);
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS required-relax "+build.target);
    const blocked=await requiredStep(true,"blocked");
    const refusedRequired=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",blocked.archive,"--report",blocked.report],{encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    assert.notEqual(refusedRequired.status,0,"A required field that a stored row lacks must not pass the rehearsal");
    assert.match(refusedRequired.stdout+refusedRequired.stderr,/contains null values/);
    assert.equal(existsSync(blocked.report),false,"A refused rehearsal must not leave an approval report");
    await ready(base);
    assert.equal((await status("/api/vehicles/EVO-PLATE-9",200)).modelName??null,null);
    writeFileSync(sourceFile,blocked.source);
    // The operator removes the one synthetic vehicle without a model, then tries again.
    await status("/api/vehicles/EVO-PLATE-9",204,{method:"DELETE"});
    const tightened=await requiredStep(true,"required");
    assert.match(tightened.plan,/ALTER COLUMN model_name SET NOT NULL/);
    assert.match(tightened.plan,/ADD CHECK \(char_length\(btrim\(model_name\)\) > 0\)/);
    assert.match(tightened.plan,/Requests without Vehicle\.modelName are refused/);
    await applyRequired(tightened);
    await status("/api/vehicles",400,{method:"POST",body:unnamed});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS required-tighten "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_REQUIRED_EVOLUTION_PASS "+build.target);

    // I8: an exact decimal field's bounds. A maximum that a stored estimate exceeds
    // is refused on the checkpoint; one it meets is applied; the wider one returns.
    // No stored value is changed. OpenAPI does not show these bounds, so the plan says so.
    const decimalStep=async(from,to,name)=>{
      const text=readFileSync(sourceFile,"utf8");
      const old='@exactDecimal(10,2,"0","'+from+'") estimate?: decimal | null;';
      const oldLines='@exactDecimal(10,2,"0","'+from+'")\n    estimate?: decimal | null;';
      assert.equal(text.split(old).length-1,1,old);
      assert.equal(text.split(oldLines).length-1,1,oldLines);
      writeFileSync(sourceFile,text.replace(old,old.replace(from,to)).replace(oldLines,oldLines.replace(from,to)));
      const plan=cli("plan",evolutionSource,root);
      assert.ok(plan.includes('"kind":"changeDecimalRange","entity":"Vehicle","field":"estimate","from":{"min":"0","max":"'+
        from+'"},"to":{"min":"0","max":"'+to+'"}'),plan.slice(-3000));
      assert.match(plan,/OpenAPI does not show these bounds/);
      const archive=join(scratch,"workshop-decimal-"+name+".dump"),report=join(scratch,"preflight-decimal-"+name+".json");
      cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
      return {archive,report,plan,source:text};
    };
    // Recovery rehearsal on the workshop itself. It runs after a step's files are
    // regenerated and before the live app is rebuilt, while the old image exists.
    // The checkpoint is restored into new disposable Compose projects: one runs the
    // evolved app, the other the old app image recorded with the checkpoint, which
    // must recover from an injected outage. The live database is never touched,
    // and there is no command that restores a checkpoint over it.
    const recoveryDrill=async(step)=>{
      const drillDb=docker("ps","--quiet","db"),drillRows=snapshot();
      const stageReceipt=join(scratch,"workshop-stage.json");
      const stageArgs=[root,"--checkpoint",step.archive,"--report",step.report,"--out",stageReceipt];
      assert.match(cli("db:stage",...stageArgs),/PROTOCOLIA_V11_RUNTIME_STAGE_PASS/);
      assert.match(cli("db:stage:verify",...stageArgs),/PROTOCOLIA_V11_RUNTIME_STAGE_RECEIPT_VERIFIED/);
      const stagedImage=JSON.parse(readFileSync(stageReceipt,"utf8")).stagedImageId;
      const candidateFile=join(scratch,"workshop-candidate.json");
      const candidateArgs=[root,"--checkpoint",step.archive,"--report",step.report,
        "--receipt",stageReceipt,"--image",stagedImage,"--out",candidateFile];
      assert.match(cli("deploy:candidate",...candidateArgs),/PROTOCOLIA_V11_DEPLOYMENT_CANDIDATE_PASS/);
      assert.match(cli("deploy:candidate:verify",...candidateArgs),/PROTOCOLIA_V11_DEPLOYMENT_CANDIDATE_VERIFIED/);
      const recoveryFile=join(scratch,"workshop-recovery.json");
      const recoveryArgs=[root,"--checkpoint",step.archive,"--report",step.report,
        "--receipt",stageReceipt,"--candidate",candidateFile,"--out",recoveryFile];
      assert.match(cli("deploy:recovery:drill",...recoveryArgs),/PROTOCOLIA_V11_ISOLATED_RECOVERY_PASS/);
      assert.match(cli("deploy:recovery:verify",...recoveryArgs),/PROTOCOLIA_V11_RECOVERY_RECEIPT_VERIFIED/);
      const recovered=JSON.parse(readFileSync(recoveryFile,"utf8"));
      assert.equal(recovered.status,"pass");
      assert.equal(recovered.recoveredFromInjectedOutage,true);
      assert.equal(docker("ps","--quiet","db"),drillDb,"The drill must not replace the live database");
      assert.deepEqual(snapshot(),drillRows,"The drill must not change the live database");
    };
    // The staged runtime rehearsal alone, for a step that moves stored values:
    // the evolved app must start on a restored checkpoint and hold the rows as the
    // migration declares them (renamed columns, rewritten values), nothing else.
    const stageOnly=(archive,report,name)=>{
      const stageArgs=[root,"--checkpoint",archive,"--report",report,"--out",join(scratch,"workshop-stage-"+name+".json")];
      assert.match(cli("db:stage",...stageArgs),/PROTOCOLIA_V11_RUNTIME_STAGE_PASS/);
      assert.match(cli("db:stage:verify",...stageArgs),/PROTOCOLIA_V11_RUNTIME_STAGE_RECEIPT_VERIFIED/);
    };
    const applyDecimal=async(step,beforeRebuild)=>{
      cli("db:preflight",evolutionSource,root,"--checkpoint",step.archive,"--report",step.report);
      const before=snapshot();
      docker("stop","app");
      cli("evolve:verified",evolutionSource,root,"--checkpoint",step.archive,"--report",step.report);
      if(beforeRebuild)await beforeRebuild(step);
      docker("up","--detach","--build","app");
      await ready(base);
      assert.deepEqual(snapshot(),before,"A decimal range change must not touch stored rows");
      assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    };
    const estimated=(plate,estimate)=>({plate,customerCode:"EVOLUTION-CUSTOMER",modelName:"Synthetic",mileageKm:10,estimate});
    await status("/api/vehicles",201,{method:"POST",body:estimated("EVO-PLATE-10","1234.50")});
    const storedEstimate=()=>sql("SELECT estimate::text FROM vehicle WHERE plate='EVO-PLATE-10'");
    assert.equal(storedEstimate(),"1234.50");
    const belowStored=await decimalStep("99999999.99","1000.00","too-low");
    const refusedDecimal=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",belowStored.archive,"--report",belowStored.report],{encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    assert.notEqual(refusedDecimal.status,0,"A decimal bound that a stored row breaks must not pass the rehearsal");
    assert.match(refusedDecimal.stdout+refusedDecimal.stderr,/is violated by some row/);
    assert.equal(existsSync(belowStored.report),false,"A refused rehearsal must not leave an approval report");
    await ready(base);
    assert.equal(storedEstimate(),"1234.50");
    writeFileSync(sourceFile,belowStored.source);
    const decimalNarrowed=await decimalStep("99999999.99","5000.00","narrow");
    assert.match(decimalNarrowed.plan,/"narrows":true/);
    assert.match(decimalNarrowed.plan,/DROP CONSTRAINT %I/);
    assert.ok(decimalNarrowed.plan.includes("ALTER TABLE vehicle ADD CHECK (estimate<=5000.00);"),decimalNarrowed.plan.slice(-2000));
    await applyDecimal(decimalNarrowed);
    assert.equal(storedEstimate(),"1234.50");
    await status("/api/vehicles",400,{method:"POST",body:estimated("EVO-PLATE-11","5000.01")});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS decimal-narrow "+build.target);
    const decimalWidened=await decimalStep("5000.00","99999999.99","widen");
    assert.match(decimalWidened.plan,/"narrows":false/);
    await applyDecimal(decimalWidened,recoveryDrill);
    console.log("PROTOCOLIA_WORKSHOP_RECOVERY_DRILL_PASS "+build.target);
    await status("/api/vehicles",201,{method:"POST",body:estimated("EVO-PLATE-11","6000.00")});
    for(const plate of ["EVO-PLATE-10","EVO-PLATE-11"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS decimal-widen "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_DECIMAL_RANGE_EVOLUTION_PASS "+build.target);

    // I9: the vehicle model name is renamed in place, declared by an @protocolia-evolution
    // comment in the contract. The column keeps every stored value; clients use the new name.
    await status("/api/vehicles",201,{method:"POST",body:{plate:"EVO-PLATE-12",customerCode:"EVOLUTION-CUSTOMER",
      modelName:"Renamed synthetic",mileageKm:12}});
    const renameText=readFileSync(sourceFile,"utf8");
    assert.equal(renameText.split("\n    modelName: string;").length-1,1,"entity model name");
    assert.equal(renameText.split(" modelName: string;").length-1,2,"entity and request model name");
    writeFileSync(sourceFile,renameText.replaceAll(" modelName: string;"," modelLabel: string;"));
    // Without the declaration the old field counts as removed and the step is refused.
    const undeclared=spawnSync(process.execPath,["packages/cli/protocolia.mjs","plan",evolutionSource,root],{encoding:"utf8"});
    assert.match(undeclared.stdout+undeclared.stderr,/Removed field Vehicle\.modelName/);
    const undeclaredText=readFileSync(sourceFile,"utf8");
    writeFileSync(sourceFile,undeclaredText.replace("\n    modelLabel: string;",
      "\n    // @protocolia-evolution rename Vehicle.modelName to modelLabel\n    modelLabel: string;"));
    assert.notEqual(readFileSync(sourceFile,"utf8"),undeclaredText,"rename directive");
    const renamePlan=cli("plan",evolutionSource,root);
    assert.ok(renamePlan.includes('"kind":"renameField","entity":"Vehicle","from":"modelName","to":"modelLabel"'),renamePlan.slice(-3000));
    assert.match(renamePlan,/Clients must send and read Vehicle\.modelLabel instead of modelName; stored values are kept/);
    assert.ok(renamePlan.includes("ALTER TABLE vehicle RENAME COLUMN model_name TO model_label;"),renamePlan.slice(-3000));
    const renameArchive=join(scratch,"workshop-rename.dump"),renameReport=join(scratch,"preflight-rename.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",renameArchive);
    cli("db:preflight",evolutionSource,root,"--checkpoint",renameArchive,"--report",renameReport);
    // Rows compared by content, with the vehicle column under its new name.
    const rowsOf=(state,rename)=>Object.fromEntries(Object.entries(state).map(([table,text])=>[table,
      JSON.parse(text).map(row=>{
        const copy={...row};
        if(rename&&table==="vehicle"){copy.model_label=copy.model_name;delete copy.model_name;}
        return JSON.stringify(Object.fromEntries(Object.keys(copy).sort().map(key=>[key,copy[key]])));
      }).sort()]));
    const beforeRename=rowsOf(snapshot(),true);
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",renameArchive,"--report",renameReport);
    stageOnly(renameArchive,renameReport,"rename");
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(rowsOf(snapshot(),false),beforeRename,"A rename must keep every stored value");
    assert.equal(sql("SELECT model_label FROM vehicle WHERE plate='EVO-PLATE-12'"),"Renamed synthetic");
    const renamedVehicle=await status("/api/vehicles/EVO-PLATE-12",200);
    assert.equal(renamedVehicle.modelLabel,"Renamed synthetic");
    assert.equal("modelName" in renamedVehicle,false);
    await status("/api/vehicles",400,{method:"POST",body:{plate:"EVO-PLATE-13",customerCode:"EVOLUTION-CUSTOMER",
      modelName:"Old name",mileageKm:13}});
    await status("/api/vehicles",201,{method:"POST",body:{plate:"EVO-PLATE-13",customerCode:"EVOLUTION-CUSTOMER",
      modelLabel:"New name",mileageKm:13}});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    // The declaration stays in the contract and changes nothing once applied.
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    for(const plate of ["EVO-PLATE-12","EVO-PLATE-13"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS rename "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_FIELD_RENAME_EVOLUTION_PASS "+build.target);

    // I10: a new required vehicle field. Every stored row gets the value the owner
    // declared with @protocolia-evolution backfill; nothing else changes.
    await status("/api/vehicles",201,{method:"POST",body:{plate:"EVO-PLATE-14",customerCode:"EVOLUTION-CUSTOMER",
      modelLabel:"Backfilled synthetic",mileageKm:14}});
    const storedVehicles=Number(sql("SELECT count(*) FROM vehicle"));
    assert.ok(storedVehicles>0,"stored vehicles");
    const fuelText=readFileSync(sourceFile,"utf8");
    const addFuel=(text,model,line)=>{
      const pattern=new RegExp("(\\n  model "+model+" \\{[^}]*?)(\\n  \\})");
      assert.match(text,pattern,model);
      return text.replace(pattern,"$1"+line+"$2");
    };
    const undeclaredFuel=addFuel(addFuel(fuelText,"Vehicle","\n    @minLength(1) @maxLength(20)\n    fuelType: string;"),
      "VehicleRequest","\n    @minLength(1) @maxLength(20) fuelType: string;");
    writeFileSync(sourceFile,undeclaredFuel);
    const refusedFuel=spawnSync(process.execPath,["packages/cli/protocolia.mjs","plan",evolutionSource,root],{encoding:"utf8"});
    assert.match(refusedFuel.stdout+refusedFuel.stderr,/New field must be optional, nullable and nonunique: Vehicle\.fuelType/);
    writeFileSync(sourceFile,undeclaredFuel.replace("\n    @minLength(1) @maxLength(20)\n    fuelType: string;",
      '\n    // @protocolia-evolution backfill Vehicle.fuelType with "not recorded"\n    @minLength(1) @maxLength(20)\n    fuelType: string;'));
    const fuelPlan=cli("plan",evolutionSource,root);
    assert.ok(fuelPlan.includes('"kind":"addRequiredField","entity":"Vehicle"'),fuelPlan.slice(-3000));
    assert.match(fuelPlan,/Requests without Vehicle\.fuelType are refused; every stored row gets \\"not recorded\\"/);
    for(const statement of ["UPDATE vehicle SET fuel_type = 'not recorded';","ALTER TABLE vehicle ALTER COLUMN fuel_type SET NOT NULL;"])
      assert.ok(fuelPlan.includes(statement),statement+"\n"+fuelPlan.slice(-3000));
    const fuelArchive=join(scratch,"workshop-backfill.dump"),fuelReport=join(scratch,"preflight-backfill.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",fuelArchive);
    cli("db:preflight",evolutionSource,root,"--checkpoint",fuelArchive,"--report",fuelReport);
    const withoutFuel=state=>Object.fromEntries(Object.entries(state).map(([table,text])=>[table,
      JSON.parse(text).map(row=>{
        const copy={...row};
        if(table==="vehicle")delete copy.fuel_type;
        return JSON.stringify(Object.fromEntries(Object.keys(copy).sort().map(key=>[key,copy[key]])));
      }).sort()]));
    const beforeFuel=withoutFuel(snapshot());
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",fuelArchive,"--report",fuelReport);
    stageOnly(fuelArchive,fuelReport,"backfill");
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(withoutFuel(snapshot()),beforeFuel,"A backfill must leave every other stored value as it was");
    assert.equal(sql("SELECT count(*) FROM vehicle"),String(storedVehicles));
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE fuel_type IS DISTINCT FROM 'not recorded'"),"0");
    assert.equal((await status("/api/vehicles/EVO-PLATE-14",200)).fuelType,"not recorded");
    await status("/api/vehicles",400,{method:"POST",body:{plate:"EVO-PLATE-15",customerCode:"EVOLUTION-CUSTOMER",
      modelLabel:"No fuel",mileageKm:15}});
    await status("/api/vehicles",201,{method:"POST",body:{plate:"EVO-PLATE-15",customerCode:"EVOLUTION-CUSTOMER",
      modelLabel:"Diesel synthetic",mileageKm:15,fuelType:"diesel"}});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    for(const plate of ["EVO-PLATE-14","EVO-PLATE-15"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS backfill "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_REQUIRED_BACKFILL_EVOLUTION_PASS "+build.target);

    // I11: a new required reference on an existing entity. Every stored vehicle is
    // billed to one declared customer that already exists; the foreign key is added
    // only after the rows are filled, and a target that does not exist is refused.
    await status("/api/customers",201,{method:"POST",body:{customerCode:"EVOLUTION-BILLING",
      name:"Synthetic billing",contactNote:"Disposable CI"}});
    await status("/api/vehicles",201,{method:"POST",body:{plate:"EVO-PLATE-16",customerCode:"EVOLUTION-CUSTOMER",
      modelLabel:"Billed synthetic",mileageKm:16,fuelType:"petrol"}});
    const billedVehicles=Number(sql("SELECT count(*) FROM vehicle"));
    const billingText=readFileSync(sourceFile,"utf8");
    const billingField=target=>'\n    // @protocolia-evolution backfill Vehicle.billingCustomerCode with "'+target+'"'+
      '\n    @reference("Customer","restrict") @minLength(1) @maxLength(32)\n    billingCustomerCode: string;';
    const billingSource=target=>addFuel(addFuel(billingText,"Vehicle",billingField(target)),
      "VehicleRequest","\n    @minLength(1) @maxLength(32) billingCustomerCode: string;");
    writeFileSync(sourceFile,billingSource("EVOLUTION-CUSTOMER").replace(/\n    \/\/ @protocolia-evolution backfill Vehicle\.billingCustomerCode[^\n]*/,""));
    const refusedBilling=spawnSync(process.execPath,["packages/cli/protocolia.mjs","plan",evolutionSource,root],{encoding:"utf8"});
    assert.match(refusedBilling.stdout+refusedBilling.stderr,/New field must be optional, nullable and nonunique: Vehicle\.billingCustomerCode/);
    const billingArchive=join(scratch,"workshop-reference.dump");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",billingArchive);
    // A declared target with no stored customer cannot pass the rehearsal, and the
    // live database is not touched.
    writeFileSync(sourceFile,billingSource("EVOLUTION-NOBODY"));
    const missingTarget=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",billingArchive,"--report",join(scratch,"preflight-reference-missing.json")],{encoding:"utf8"});
    assert.notEqual(missingTarget.status,0,"A backfill to a customer that does not exist must fail the rehearsal");
    assert.equal(sql("SELECT count(*) FROM information_schema.columns WHERE table_name='vehicle' AND column_name='billing_customer_code'"),"0");
    writeFileSync(sourceFile,billingSource("EVOLUTION-CUSTOMER"));
    const billingPlan=cli("plan",evolutionSource,root);
    assert.ok(billingPlan.includes('"kind":"addRequiredField","entity":"Vehicle"'),billingPlan.slice(-3000));
    const billingStatements=["UPDATE vehicle SET billing_customer_code = 'EVOLUTION-CUSTOMER';",
      "ALTER TABLE vehicle ALTER COLUMN billing_customer_code SET NOT NULL;",
      "ALTER TABLE vehicle ADD CONSTRAINT fk_vehicle_billing_customer_code FOREIGN KEY (billing_customer_code) REFERENCES customer (customer_code) ON DELETE RESTRICT;"];
    for(const statement of billingStatements)assert.ok(billingPlan.includes(statement),statement+"\n"+billingPlan.slice(-3000));
    assert.ok(billingPlan.indexOf(billingStatements[0])<billingPlan.indexOf(billingStatements[2]),"Rows are filled before the foreign key");
    const billingReport=join(scratch,"preflight-reference.json");
    cli("db:preflight",evolutionSource,root,"--checkpoint",billingArchive,"--report",billingReport);
    const withoutBilling=state=>Object.fromEntries(Object.entries(state).map(([table,text])=>[table,
      JSON.parse(text).map(row=>{
        const copy={...row};
        if(table==="vehicle")delete copy.billing_customer_code;
        return JSON.stringify(Object.fromEntries(Object.keys(copy).sort().map(key=>[key,copy[key]])));
      }).sort()]));
    const beforeBilling=withoutBilling(snapshot());
    docker("stop","app");
    cli("evolve:verified",evolutionSource,root,"--checkpoint",billingArchive,"--report",billingReport);
    docker("up","--detach","--build","app");
    await ready(base);
    assert.deepEqual(withoutBilling(snapshot()),beforeBilling,"A reference backfill must leave every other stored value as it was");
    assert.equal(sql("SELECT count(*) FROM vehicle"),String(billedVehicles));
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE billing_customer_code IS DISTINCT FROM 'EVOLUTION-CUSTOMER'"),"0");
    assert.equal(sql("SELECT count(*) FROM pg_constraint WHERE conname='fk_vehicle_billing_customer_code' AND contype='f'"),"1");
    assert.equal((await status("/api/vehicles/EVO-PLATE-16",200)).billingCustomerCode,"EVOLUTION-CUSTOMER");
    const billed={plate:"EVO-PLATE-17",customerCode:"EVOLUTION-CUSTOMER",modelLabel:"Billed elsewhere",mileageKm:17,fuelType:"petrol"};
    await status("/api/vehicles",400,{method:"POST",body:billed});
    const unknownBilling=await request("/api/vehicles",{method:"POST",
      body:{...billed,billingCustomerCode:"EVOLUTION-NOBODY"}});
    assert.ok([400,409].includes(unknownBilling.status),"Unknown billing customer must be refused, got "+unknownBilling.status);
    await status("/api/vehicles",201,{method:"POST",body:{...billed,billingCustomerCode:"EVOLUTION-BILLING"}});
    await status("/api/customers/EVOLUTION-BILLING",409,{method:"DELETE"});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    for(const plate of ["EVO-PLATE-16","EVO-PLATE-17"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    await status("/api/customers/EVOLUTION-BILLING",204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS reference-backfill "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_REFERENCE_BACKFILL_EVOLUTION_PASS "+build.target);

    // I12: the values of a choice field. A new optional choice field is added first;
    // then a new value is accepted, a removed value that stored rows still hold
    // fails the rehearsal, and a declared rewrite moves exactly those rows.
    let tierStep=0;
    const evolveTier=()=>{
      tierStep++;
      const archive=join(scratch,"workshop-tier-"+tierStep+".dump"),report=join(scratch,"preflight-tier-"+tierStep+".json");
      cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
      cli("db:preflight",evolutionSource,root,"--checkpoint",archive,"--report",report);
      return {archive,report};
    };
    const applyTier=async({archive,report},staged)=>{
      docker("stop","app");
      cli("evolve:verified",evolutionSource,root,"--checkpoint",archive,"--report",report);
      if(staged)stageOnly(archive,report,staged);
      docker("up","--detach","--build","app");
      await ready(base);
    };
    const tierEnum=values=>"  enum ServiceTier { "+values.map(v=>v[0].toUpperCase()+v.slice(1)+': "'+v+'"').join(", ")+" }\n";
    const tierText=readFileSync(sourceFile,"utf8");
    assert.match(tierText,/\n  model Health /);
    const withTiers=(values,directive="")=>addFuel(addFuel(tierText.replace("\n  model Health ","\n"+directive+tierEnum(values)+"  model Health "),
      "Vehicle","\n    serviceTier?: ServiceTier | null;"),"VehicleRequest","\n    serviceTier?: ServiceTier | null;");
    writeFileSync(sourceFile,withTiers(["basic","plus","fleet"]));
    assert.match(cli("plan",evolutionSource,root),/service_tier VARCHAR\(255\) CHECK \(service_tier IN \('basic','plus','fleet'\)\)/);
    await applyTier(evolveTier());
    const tiered=(plate,serviceTier)=>({plate,customerCode:"EVOLUTION-CUSTOMER",modelLabel:"Tiered synthetic",
      mileageKm:18,fuelType:"petrol",billingCustomerCode:"EVOLUTION-CUSTOMER",...(serviceTier===undefined?{}:{serviceTier})});
    await status("/api/vehicles",201,{method:"POST",body:tiered("EVO-PLATE-18","fleet")});
    await status("/api/vehicles",201,{method:"POST",body:tiered("EVO-PLATE-19","basic")});
    await status("/api/vehicles",201,{method:"POST",body:tiered("EVO-PLATE-20")});
    await status("/api/vehicles",400,{method:"POST",body:tiered("EVO-PLATE-21","electric")});
    // A new value: stored rows stay as they are.
    writeFileSync(sourceFile,withTiers(["basic","plus","fleet","electric"]));
    const addedPlan=cli("plan",evolutionSource,root);
    assert.ok(addedPlan.includes('"kind":"changeChoices"'),addedPlan.slice(-3000));
    assert.ok(addedPlan.includes("Vehicle.serviceTier now accepts \\\"electric\\\""),addedPlan.slice(-3000));
    const beforeAdded=snapshot();
    await applyTier(evolveTier());
    assert.deepEqual(snapshot(),beforeAdded,"Adding a choice must leave every stored value as it was");
    await status("/api/vehicles",201,{method:"POST",body:tiered("EVO-PLATE-21","electric")});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    // A removed value that a stored row holds fails the rehearsal; the live database
    // keeps its rows and its check.
    writeFileSync(sourceFile,withTiers(["basic","plus","electric"]));
    const narrowArchive=join(scratch,"workshop-tier-narrow.dump");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",narrowArchive);
    const refusedNarrow=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",narrowArchive,"--report",join(scratch,"preflight-tier-narrow.json")],{encoding:"utf8"});
    assert.notEqual(refusedNarrow.status,0,"Removing a value that stored rows hold must fail the rehearsal");
    assert.equal(sql("SELECT service_tier FROM vehicle WHERE plate='EVO-PLATE-18'"),"fleet");
    // The declared rewrite: rows with "fleet" get "plus" and nothing else changes.
    writeFileSync(sourceFile,withTiers(["basic","plus","electric"],'  // @protocolia-evolution rewrite Vehicle.serviceTier "fleet" to "plus"\n'));
    const rewritePlan=cli("plan",evolutionSource,root);
    assert.ok(rewritePlan.includes("UPDATE vehicle SET service_tier = 'plus' WHERE service_tier = 'fleet';"),rewritePlan.slice(-3000));
    assert.ok(rewritePlan.includes("stored rows with \\\"fleet\\\" get \\\"plus\\\""),rewritePlan.slice(-3000));
    const rewriteStep=evolveTier();
    assert.equal(JSON.parse(readFileSync(rewriteStep.report,"utf8")).status,"pass");
    const tierRows=(state,rewrite=row=>row)=>Object.fromEntries(Object.entries(state).map(([table,text])=>[table,
      JSON.parse(text).map(row=>table==="vehicle"?rewrite(row):row)
        .map(row=>JSON.stringify(Object.fromEntries(Object.keys(row).sort().map(key=>[key,row[key]])))).sort()]));
    const expectedRows=tierRows(snapshot(),row=>row.service_tier==="fleet"?{...row,service_tier:"plus"}:row);
    const fleetRows=Number(sql("SELECT count(*) FROM vehicle WHERE service_tier='fleet'"));
    assert.ok(fleetRows>=1,"stored fleet rows");
    await applyTier(rewriteStep,"rewrite");
    assert.deepEqual(tierRows(snapshot()),expectedRows,"A rewrite must change only the declared stored values");
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE service_tier='fleet'"),"0");
    assert.equal((await status("/api/vehicles/EVO-PLATE-18",200)).serviceTier,"plus");
    assert.equal((await status("/api/vehicles/EVO-PLATE-19",200)).serviceTier,"basic");
    assert.equal((await status("/api/vehicles/EVO-PLATE-20",200)).serviceTier??null,null);
    await status("/api/vehicles",400,{method:"POST",body:tiered("EVO-PLATE-22","fleet")});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    for(const plate of ["EVO-PLATE-18","EVO-PLATE-19","EVO-PLATE-20","EVO-PLATE-21"])
      await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS choices "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_CHOICE_REWRITE_EVOLUTION_PASS "+build.target);

    // I13: a new computed field on an existing entity. Two stored decimals are added
    // first, each with a declared backfill; then a generated column reads them, so
    // every stored row gets the computed value and its other columns stay as they were.
    await status("/api/vehicles",201,{method:"POST",body:tiered("EVO-PLATE-23","basic")});
    const rateText=readFileSync(sourceFile,"utf8");
    const withRates=addFuel(addFuel(rateText,"Vehicle",
      '\n    // @protocolia-evolution backfill Vehicle.hourlyRate with 40.00\n    @encode(string) @exactDecimal(10,2,"0")\n    hourlyRate: decimal;'+
      '\n    // @protocolia-evolution backfill Vehicle.serviceHours with 1.50\n    @encode(string) @exactDecimal(6,2,"0")\n    serviceHours: decimal;'),
      "VehicleRequest",'\n    @encode(string) @exactDecimal(10,2,"0") hourlyRate: decimal;\n    @encode(string) @exactDecimal(6,2,"0") serviceHours: decimal;');
    writeFileSync(sourceFile,withRates);
    await applyTier(evolveTier());
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE hourly_rate <> 40.00 OR service_hours <> 1.50"),"0");
    const ratedVehicles=Number(sql("SELECT count(*) FROM vehicle"));
    writeFileSync(sourceFile,addFuel(withRates,"Vehicle",
      '\n    @encode(string) @exactDecimal(16,4,"0") @computedProduct("hourlyRate","serviceHours")\n    laborValue: decimal;'));
    const computedPlan=cli("plan",evolutionSource,root);
    assert.ok(computedPlan.includes('"kind":"addComputedField","entity":"Vehicle"'),computedPlan.slice(-3000));
    assert.match(computedPlan,/ALTER TABLE vehicle ADD COLUMN labor_value NUMERIC\(16,4\) GENERATED ALWAYS AS \(hourly_rate \* service_hours\) STORED NOT NULL/);
    const withoutLabor=state=>Object.fromEntries(Object.entries(state).map(([table,text])=>[table,
      JSON.parse(text).map(row=>{
        const copy={...row};
        if(table==="vehicle")delete copy.labor_value;
        return JSON.stringify(Object.fromEntries(Object.keys(copy).sort().map(key=>[key,copy[key]])));
      }).sort()]));
    const beforeLabor=withoutLabor(snapshot());
    const computedStep=evolveTier();
    assert.equal(JSON.parse(readFileSync(computedStep.report,"utf8")).status,"pass");
    await applyTier(computedStep);
    assert.deepEqual(withoutLabor(snapshot()),beforeLabor,"A computed field must leave every stored value as it was");
    assert.equal(sql("SELECT count(*) FROM vehicle"),String(ratedVehicles));
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE labor_value IS DISTINCT FROM hourly_rate * service_hours"),"0");
    assert.equal(sql("SELECT is_generated FROM information_schema.columns WHERE table_name='vehicle' AND column_name='labor_value'"),"ALWAYS");
    assert.equal(Number((await status("/api/vehicles/EVO-PLATE-23",200)).laborValue),60);
    await status("/api/vehicles",201,{method:"POST",body:{...tiered("EVO-PLATE-24","plus"),hourlyRate:"55.50",serviceHours:"2.25"}});
    assert.equal(Number((await status("/api/vehicles/EVO-PLATE-24",200)).laborValue),124.875);
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    for(const plate of ["EVO-PLATE-23","EVO-PLATE-24"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS computed "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_COMPUTED_FIELD_EVOLUTION_PASS "+build.target);

    // I14: an existing field loses its reference, then gains it again. Dropping the
    // foreign key keeps every stored value; adding it checks every stored row, so
    // the rehearsal fails while a row names no customer and the live database keeps
    // its schema, and passes once those rows are gone.
    const referencedText=readFileSync(sourceFile,"utf8");
    const referencedLine='@reference("Customer","restrict") @minLength(1) @maxLength(32)\n    billingCustomerCode: string;';
    assert.equal(referencedText.split(referencedLine).length,2,"one referenced billing field");
    const plainText=referencedText.replace(referencedLine,"@minLength(1) @maxLength(32)\n    billingCustomerCode: string;");
    writeFileSync(sourceFile,plainText);
    const dropPlan=cli("plan",evolutionSource,root);
    assert.ok(dropPlan.includes('"kind":"dropReference","entity":"Vehicle"'),dropPlan.slice(-3000));
    assert.ok(dropPlan.includes("ALTER TABLE vehicle DROP CONSTRAINT fk_vehicle_billing_customer_code;"),dropPlan.slice(-3000));
    const beforeDrop=snapshot();
    await applyTier(evolveTier());
    assert.deepEqual(snapshot(),beforeDrop,"Dropping a reference must leave every stored value as it was");
    assert.equal(sql("SELECT count(*) FROM pg_constraint WHERE conname='fk_vehicle_billing_customer_code'"),"0");
    const rated=(plate,billingCustomerCode)=>({...tiered(plate,"basic"),hourlyRate:"40.00",serviceHours:"1.00",billingCustomerCode});
    await status("/api/vehicles",201,{method:"POST",body:rated("EVO-PLATE-25","EVOLUTION-ORPHAN")});
    await status("/api/customers",201,{method:"POST",body:{customerCode:"EVOLUTION-BILLING-2",
      name:"Synthetic billing",contactNote:"Disposable CI"}});
    await status("/api/vehicles",201,{method:"POST",body:rated("EVO-PLATE-26","EVOLUTION-BILLING-2")});
    await status("/api/customers/EVOLUTION-BILLING-2",204,{method:"DELETE"});
    assert.equal((await status("/api/vehicles/EVO-PLATE-26",200)).billingCustomerCode,"EVOLUTION-BILLING-2");
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    // The reference again: two stored rows name no customer, so the rehearsal fails.
    writeFileSync(sourceFile,referencedText);
    const addPlan=cli("plan",evolutionSource,root);
    assert.ok(addPlan.includes('"kind":"addReference","entity":"Vehicle"'),addPlan.slice(-3000));
    assert.ok(addPlan.includes("ALTER TABLE vehicle ADD CONSTRAINT fk_vehicle_billing_customer_code FOREIGN KEY (billing_customer_code) REFERENCES customer (customer_code) ON DELETE RESTRICT;"),addPlan.slice(-3000));
    const orphanArchive=join(scratch,"workshop-reference-orphans.dump");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",orphanArchive);
    const refusedReference=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",orphanArchive,"--report",join(scratch,"preflight-reference-orphans.json")],{encoding:"utf8"});
    assert.notEqual(refusedReference.status,0,"Adding a reference that stored rows break must fail the rehearsal");
    assert.equal(sql("SELECT count(*) FROM pg_constraint WHERE conname='fk_vehicle_billing_customer_code'"),"0");
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE plate IN ('EVO-PLATE-25','EVO-PLATE-26')"),"2");
    for(const plate of ["EVO-PLATE-25","EVO-PLATE-26"])await status("/api/vehicles/"+plate,204,{method:"DELETE"});
    const beforeAdd=snapshot();
    await applyTier(evolveTier());
    assert.deepEqual(snapshot(),beforeAdd,"Adding a reference must leave every stored value as it was");
    assert.equal(sql("SELECT count(*) FROM pg_constraint WHERE conname='fk_vehicle_billing_customer_code' AND contype='f'"),"1");
    const unknownAgain=await request("/api/vehicles",{method:"POST",body:rated("EVO-PLATE-27","EVOLUTION-NOBODY")});
    assert.ok([400,409].includes(unknownAgain.status),"Unknown billing customer must be refused, got "+unknownAgain.status);
    // Only the billing reference names this customer, so the refused delete is the new key.
    await status("/api/customers",201,{method:"POST",body:{customerCode:"EVOLUTION-BILLING-3",
      name:"Synthetic billing",contactNote:"Disposable CI"}});
    await status("/api/vehicles",201,{method:"POST",body:rated("EVO-PLATE-27","EVOLUTION-BILLING-3")});
    await status("/api/customers/EVOLUTION-BILLING-3",409,{method:"DELETE"});
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    await status("/api/vehicles/EVO-PLATE-27",204,{method:"DELETE"});
    await status("/api/customers/EVOLUTION-BILLING-3",204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS reference-change "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_REFERENCE_CHANGE_EVOLUTION_PASS "+build.target);

    // I16: the rule of an existing computed field. A billed-hours field is added
    // first with a declared backfill; then the labour value reads it in place of the
    // service hours. The database recomputes the value for every stored row from
    // fields the row already has, and every other stored value stays as it was.
    const billedText=readFileSync(sourceFile,"utf8");
    const withBilled=addFuel(addFuel(billedText,"Vehicle",
      '\n    // @protocolia-evolution backfill Vehicle.billedHours with 2.00\n    @encode(string) @exactDecimal(6,2,"0")\n    billedHours: decimal;'),
      "VehicleRequest",'\n    @encode(string) @exactDecimal(6,2,"0") billedHours: decimal;');
    writeFileSync(sourceFile,withBilled);
    await applyTier(evolveTier());
    await status("/api/customers",201,{method:"POST",body:{customerCode:"EVOLUTION-BILLING-4",
      name:"Synthetic billing",contactNote:"Disposable CI"}});
    await status("/api/vehicles",201,{method:"POST",body:{...rated("EVO-PLATE-28","EVOLUTION-BILLING-4"),serviceHours:"1.50",billedHours:"3.00"}});
    assert.equal(Number((await status("/api/vehicles/EVO-PLATE-28",200)).laborValue),60);
    const laborRule='@computedProduct("hourlyRate","serviceHours")';
    assert.equal(withBilled.split(laborRule).length,2,"one labour value rule");
    writeFileSync(sourceFile,withBilled.replace(laborRule,'@computedProduct("hourlyRate","billedHours")'));
    const rulePlan=cli("plan",evolutionSource,root);
    assert.ok(rulePlan.includes('"kind":"changeComputedRule","entity":"Vehicle"'),rulePlan.slice(-3000));
    assert.ok(rulePlan.includes("ALTER TABLE vehicle DROP COLUMN labor_value;"),rulePlan.slice(-3000));
    assert.match(rulePlan,/ALTER TABLE vehicle ADD COLUMN labor_value NUMERIC\(16,4\) GENERATED ALWAYS AS \(hourly_rate \* billed_hours\) STORED NOT NULL/);
    const laborless=withoutLabor(snapshot());
    const ruleVehicles=sql("SELECT count(*) FROM vehicle");
    const ruleStep=evolveTier();
    assert.equal(JSON.parse(readFileSync(ruleStep.report,"utf8")).status,"pass");
    await applyTier(ruleStep,"computed-rule");
    assert.deepEqual(withoutLabor(snapshot()),laborless,"A computed rule change must leave every other stored value as it was");
    assert.equal(sql("SELECT count(*) FROM vehicle"),ruleVehicles);
    assert.equal(sql("SELECT count(*) FROM vehicle WHERE labor_value IS DISTINCT FROM hourly_rate * billed_hours"),"0");
    assert.equal(sql("SELECT is_generated FROM information_schema.columns WHERE table_name='vehicle' AND column_name='labor_value'"),"ALWAYS");
    assert.equal(Number((await status("/api/vehicles/EVO-PLATE-28",200)).laborValue),120);
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    await status("/api/vehicles/EVO-PLATE-28",204,{method:"DELETE"});
    await status("/api/customers/EVOLUTION-BILLING-4",204,{method:"DELETE"});
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS computed-rule "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_COMPUTED_RULE_EVOLUTION_PASS "+build.target);

    // I17: the maximum of a money rule's amount. Payment.amount is the amount that the
    // debit, reversal and reconciliation rules move. Its maximum narrows only when every
    // stored payment fits, and widens again; its minimum stays. The database functions
    // that check provider receipts carry that maximum and are replaced as generated.
    const moneyText=readFileSync(sourceFile,"utf8");
    const paymentMax=max=>'@exactDecimal(14,2,"0.01","'+max+'")';
    assert.equal(moneyText.split(paymentMax("999999999999.99")).length-1,2,"Payment and PaymentRequest amount");
    const moneyStep=(max,name)=>{
      writeFileSync(sourceFile,moneyText.replaceAll(paymentMax("999999999999.99"),paymentMax(max)));
      const plan=cli("plan",evolutionSource,root);
      assert.ok(plan.includes('"kind":"changeDecimalRange","entity":"Payment","field":"amount"'),plan.slice(-3000));
      assert.match(plan,/"moneyAmount":true/);
      const archive=join(scratch,"workshop-money-"+name+".dump"),report=join(scratch,"preflight-money-"+name+".json");
      cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",archive);
      return {archive,report,plan};
    };
    const providerChecks=max=>sql("SELECT count(*) FROM pg_proc WHERE proname IN ('protocolia_record_provider_receipt_candidate',"+
      "'protocolia_record_provider_lifecycle_observation') AND prosrc LIKE '%v_amount>"+max+"::NUMERIC%'");
    const moneyAvailable=async()=>cents((await status("/api/work-orders/OT-EVO-MONEY",200)).available);
    await status("/api/work-orders",201,{method:"POST",body:order("OT-EVO-MONEY",[charge("EVO-MONEY-1","60000.00")])});
    await status("/api/payments",201,{method:"POST",body:pay("P-EVO-MONEY-1","OT-EVO-MONEY","500.00")});
    assert.ok(Number(sql("SELECT max(amount) FROM payment"))<=50000,"Stored payments must fit the narrower maximum");
    const moneyTooLow=moneyStep("400.00","too-low");
    const refusedMoney=spawnSync(process.execPath,["packages/cli/protocolia.mjs","db:preflight",evolutionSource,root,
      "--checkpoint",moneyTooLow.archive,"--report",moneyTooLow.report],{encoding:"utf8",timeout:600000,maxBuffer:8*1024*1024});
    assert.notEqual(refusedMoney.status,0,"A money maximum that a stored payment exceeds must not pass the rehearsal");
    assert.match(refusedMoney.stdout+refusedMoney.stderr,/is violated by some row/);
    assert.equal(existsSync(moneyTooLow.report),false,"A refused rehearsal must not leave an approval report");
    await ready(base);
    const moneyNarrowed=moneyStep("50000.00","narrow");
    assert.ok(moneyNarrowed.plan.includes("ALTER TABLE payment ADD CHECK (amount<=50000.00);"),moneyNarrowed.plan.slice(-3000));
    for(const name of ["protocolia_record_provider_receipt_candidate(","protocolia_record_provider_lifecycle_observation("])
      assert.ok(moneyNarrowed.plan.includes("CREATE OR REPLACE FUNCTION "+name),name);
    cli("db:preflight",evolutionSource,root,"--checkpoint",moneyNarrowed.archive,"--report",moneyNarrowed.report);
    const moneyRows=snapshot();
    await applyTier(moneyNarrowed,"money-narrow");
    assert.deepEqual(snapshot(),moneyRows,"A money maximum change must not touch stored rows");
    assert.equal(providerChecks("50000.00"),"2");
    assert.equal(providerChecks("999999999999.99"),"0");
    await status("/api/payments",400,{method:"POST",body:pay("P-EVO-MONEY-2","OT-EVO-MONEY","50000.01")});
    await status("/api/payments/P-EVO-MONEY-2",404);
    await status("/api/payments",201,{method:"POST",body:pay("P-EVO-MONEY-3","OT-EVO-MONEY","50000.00")});
    assert.equal(await moneyAvailable(),950000n);
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS money-narrow "+build.target);
    writeFileSync(sourceFile,moneyText);
    const widenPlan=cli("plan",evolutionSource,root);
    assert.ok(widenPlan.includes('"to":{"min":"0.01","max":"999999999999.99"}'),widenPlan.slice(-3000));
    const widenArchive=join(scratch,"workshop-money-widen.dump"),widenReport=join(scratch,"preflight-money-widen.json");
    cli("db:checkpoint",root,"--project",project,"--env-file",join(scratch,"env"),"--out",widenArchive);
    cli("db:preflight",evolutionSource,root,"--checkpoint",widenArchive,"--report",widenReport);
    const widenRows=snapshot();
    await applyTier({archive:widenArchive,report:widenReport},"money-widen");
    assert.deepEqual(snapshot(),widenRows,"A money maximum change must not touch stored rows");
    assert.equal(providerChecks("999999999999.99"),"2");
    await status("/api/payments/P-EVO-MONEY-3/reverse",200,{method:"POST"});
    await status("/api/payments",201,{method:"POST",body:pay("P-EVO-MONEY-4","OT-EVO-MONEY","50000.01")});
    assert.equal(await moneyAvailable(),949999n);
    assert.deepEqual(await freshSchemaDiff(),[],"Evolved schema must equal a fresh build of the new contract");
    assert.match(cli("plan",evolutionSource,root),/"changes":\[\]/);
    console.log("PROTOCOLIA_EVOLVED_SCHEMA_EQUALS_FRESH_PASS money-widen "+build.target);
    console.log("PROTOCOLIA_WORKSHOP_VERIFIED_MONEY_MAXIMUM_EVOLUTION_PASS "+build.target);
    ownedIntact();
    assert.deepEqual(readdirSync(join(root,"extensions"),{recursive:true}).sort(),
      ["README.md","labor","labor/notes","labor/notes/handover.txt","labor/rates.mjs"]);
    console.log("PROTOCOLIA_WORKSHOP_HUMAN_EXTENSIONS_PRESERVED_PASS "+build.target);
    runHandoff();
    console.log("PROTOCOLIA_WORKSHOP_DELIVERY_AFTER_EVOLUTION_PASS "+build.target);
  }finally{rmSync(evolutionSource,{recursive:true,force:true});}

}catch(error){
  // Keep the generated app's last log lines with the failure.
  if(started)try{
    console.error("PROTOCOLIA_PROBE_APP_STATE "+docker("ps","--all","--format","{{.Service}} {{.State}} {{.Status}}"));
    console.error("PROTOCOLIA_PROBE_APP_LOGS\n"+docker("logs","--no-color","--tail","150","app"));
  }catch(logError){console.error("PROTOCOLIA_PROBE_APP_LOGS_UNAVAILABLE "+logError.message);}
  throw error;
}finally{
  if(started)try{docker("down","--volumes","--remove-orphans");}
    catch(e){console.error("PROTOCOLIA_S2B_CLEANUP_FAILED "+e.message);process.exitCode=1;}
  rmSync(scratch,{recursive:true,force:true});
}

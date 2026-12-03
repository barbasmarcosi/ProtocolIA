import React,{useEffect,useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";

const validId=v=>typeof v==="string"&&v.length>=1&&v.length<=40&&!/[^A-Za-z0-9_-]/.test(v);
const validInt=v=>typeof v==="string"&&v.length<=32&&/^(0|-?[1-9][0-9]*)$/.test(v)&&BigInt(v).toString()===v;
const exactKeys=(v,names)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===names.length&&names.every(n=>Object.hasOwn(v,n));
const label=n=>n.replaceAll("_"," ").replace(/^./,s=>s.toUpperCase());
const newId=()=>globalThis.crypto?.randomUUID?.()??"";
export default function AtomicCommandPanel({resource,resources,auth,capabilities,onCommitted,streamKind}){
 const stream=!!streamKind;
 const op=resource.operations[streamKind??"atomicCommand"];
 const anchor=stream?resources.find(r=>r.operations.atomicCommand?.behavior?.atomicCommand?.spec?.version==="atomic-command/v3")?.operations.atomicCommand:op;
 const spec=anchor?.behavior?.atomicCommand?.spec;
 const flat=streamKind==="streamClose"?["command","actor","day","next_day","cash","outstanding"]:["command","actor","day","sequence","cash","outstanding","received"];
 const parameters=stream?[{name:"day",type:"int"},...(streamKind==="streamClose"?[]:[{name:"stream",type:"id"},streamKind==="streamPayment"?{name:"amount",type:"int"}:{name:"target",type:"id"}])]:spec?.parameters??[];
 const prefix=stream?streamKind:"atomic";
 const participants=spec?[spec.scopeEntity,...spec.resources.map(r=>r.entity)]:[];
 const permitted=Boolean(["atomic-command/v1","atomic-command/v2","atomic-command/v3"].includes(spec?.version)&&op&&capabilities.includes(op.capability)&&participants.every(name=>{
  const r=resources.find(x=>x.entity.name===name);
  return r?.operations.get&&capabilities.includes(r.operations.get.capability)&&r.operations.listPage&&capabilities.includes(r.operations.listPage.capability);
 }));
 const [command,setCommand]=useState(newId),[values,setValues]=useState({}),[attempt,setAttempt]=useState(null);
 const [result,setResult]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[unknown,setUnknown]=useState(false);
 const running=useRef(null);
 useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
 if(!permitted)return null;
 const reset=()=>{setCommand(newId());setValues({});setAttempt(null);setResult(null);setError("");setUnknown(false);};
 async function execute(){
  if(running.current||result)return;
  const payload=attempt??{command,...Object.fromEntries(parameters.map(p=>[p.name,values[p.name]??""]))};
  if(!validId(payload.command)||!parameters.every(p=>(p.type==="id"?validId:validInt)(payload[p.name]))){
   setError("Revisá los identificadores y valores del comando.");return;
  }
  setAttempt(payload);setBusy(true);setError("");setUnknown(false);
  const c=new AbortController();running.current=c;
  try{
   const response=await authenticatedFetch(op.path,{method:"POST",headers:{Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)])});
   if([400,401,403,404,409].includes(response.status)){
    const messages={400:"Datos inválidos.",401:"Identidad no verificada.",403:"No tenés autorización.",404:"Registro no disponible.",409:"El comando no cumple las condiciones o entra en conflicto con una operación existente."};
    setError(messages[response.status]+" Verificá los registros antes de iniciar otro comando.");return;
   }
   if(!response.ok)throw Error("Respuesta no confirmada.");
   const value=await response.json();
   if(stream){
    if(!exactKeys(value,flat)||value.command!==payload.command||value.day!==payload.day||!validId(value.actor)||flat.filter(n=>n!=="command"&&n!=="actor").some(n=>!validInt(value[n])||BigInt(value[n])<0n))throw Error("Resultado no verificable.");
   }else{
   const aliases=[...new Set(spec.effects.map(e=>e.row))];
   if(!exactKeys(value,["command","actor","effects",...(spec.appends?["collections"]:[])])||value.command!==payload.command||!validId(value.actor)||!exactKeys(value.effects,aliases))
    throw Error("Resultado no verificable.");
   for(const alias of aliases){
    const fields=spec.effects.filter(e=>e.row===alias).map(e=>e.field);
    if(!exactKeys(value.effects[alias],fields)||fields.some(f=>typeof value.effects[alias][f]!=="string"||value.effects[alias][f].length<1||value.effects[alias][f].length>40))
     throw Error("Resultado no verificable.");
   }
   if(spec.appends){
    if(!exactKeys(value.collections,spec.appends.map(a=>a.collection)))throw Error("Colecciones no verificables.");
    for(const a of spec.appends){
     const rows=value.collections[a.collection],max=Number(a.projection.parameters.find(p=>p.name===a.projection.count).max);
     if(!Array.isArray(rows)||rows.length<1||rows.length>max||rows.some(row=>!exactKeys(row,a.projection.columns.map(c=>c.name))||
        a.projection.columns.some(c=>!validInt(row[c.name])||BigInt(row[c.name])<BigInt(c.min)||BigInt(row[c.name])>BigInt(c.max))))
      throw Error("Filas no verificables.");
    }
   }
   }
   if(!c.signal.aborted){setResult(value);onCommitted?.();}
  }catch{
   if(!c.signal.aborted){setUnknown(true);setError("No pudimos confirmar el resultado. Conservá el identificador y los datos. Reintentá exactamente el mismo comando; no generes otro.");}
  }finally{if(running.current===c){running.current=null;setBusy(false);}}
 }
 return <section className="panel priced-panel" aria-label="Comando transaccional" data-testid={prefix+"-command-panel"}>
   <h2>{label(stream?op.name:spec.name)}</h2>
   <p className="muted">Esta operación modifica registros. La identidad y la sucursal se obtienen de tu sesión; no se ingresan en el formulario. Conservá el identificador si necesitás reintentar.</p>
   <form className="fields" onSubmit={e=>{e.preventDefault();execute();}}>
    <label className="field"><span>Identificador del comando</span>
      <input data-testid={prefix+"-command-id"} type="text" maxLength={40} required disabled={!!attempt||busy} value={command} onChange={e=>setCommand(e.target.value)}/>
    </label>
    {parameters.map(p=><label key={p.name} className="field"><span>{label(p.name)}</span>
     <input data-testid={prefix+"-input-"+p.name} type="text" maxLength={p.type==="id"?40:32} required disabled={!!attempt||busy}
       value={values[p.name]??""} onChange={e=>setValues(old=>({...old,[p.name]:e.target.value}))}/>
    </label>)}
    {!result&&<button type="submit" data-testid={prefix+"-execute"} disabled={busy}>{busy?"Ejecutando…":attempt?"Reintentar mismo comando":"Ejecutar comando"}</button>}
    {attempt&&!busy&&!unknown&&<button type="button" className="ghost" data-testid={prefix+"-new"} onClick={reset}>Nueva operación</button>}
   </form>
   {busy&&<p role="status">Ejecutando…</p>}
   {error&&<p role="alert" data-testid={prefix+"-error"}>{error}</p>}
   {result&&<section data-testid={prefix+"-result"} aria-label="Resultado confirmado"><h3>Comando confirmado</h3>
      <p>Identificador: {result.command} · Actor: {result.actor}</p>
      {stream?<dl>{flat.filter(n=>n!=="command"&&n!=="actor").map(n=><React.Fragment key={n}><dt>{label(n)}</dt><dd data-testid={prefix+"-result-"+n}>{result[n]}</dd></React.Fragment>)}</dl>:<>
      {Object.entries(result.effects).map(([alias,fields])=><div key={alias}><h4>{label(alias)}</h4>
       <dl>{Object.entries(fields).map(([name,value])=><React.Fragment key={name}><dt>{label(name)}</dt><dd data-testid={"atomic-result-"+alias+"-"+name}>{value}</dd></React.Fragment>)}</dl>
      </div>)}
      {(spec.appends??[]).map(a=><div key={a.collection} className="scroll" tabIndex={0} role="region" aria-label={label(a.collection)} data-testid={"atomic-collection-"+a.collection}>
       <h4>{label(a.collection)}</h4>
       <table><thead><tr>{a.projection.columns.map(c=><th key={c.name} scope="col">{label(c.name)}</th>)}</tr></thead>
        <tbody>{result.collections[a.collection].map((row,i)=><tr key={i}>{a.projection.columns.map(c=><td key={c.name} data-testid={"atomic-collection-"+a.collection+"-"+i+"-"+c.name}>{row[c.name]}</td>)}</tr>)}</tbody>
       </table>
      </div>)}
      </>}
   </section>}
 </section>;
}

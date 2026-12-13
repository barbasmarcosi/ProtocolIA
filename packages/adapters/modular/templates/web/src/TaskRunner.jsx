import React,{useEffect,useMemo,useRef,useState} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {authenticatedFetch} from "./AuthSession.js";

// S29: generic runner for a contract operation declared as a main-menu task
// (@uiTask) that has no dedicated screen. Everything it shows comes from the
// published operation: path parameters, declared selection criteria and the
// JSON response. The server stays the only authority; the runner never builds
// SQL, never invents fields and never retries a write on its own.
const READ_KINDS=new Set(["get","listPage","queryPage","view","selectOne"]);
const PARAM=/\{([A-Za-z][A-Za-z0-9_]*)\}/g;
const STATUS={
  400:"La operación fue rechazada. Revisá los datos ingresados y sus límites.",
  401:"Sesión inválida. Volvé a iniciar sesión.",
  403:"No tenés permiso para esta operación.",
  404:"No existe un registro con esos datos.",
  409:"Conflicto: el estado actual no permite completar la operación.",
  412:"El documento cambió desde que lo leíste. Volvé a intentarlo para usar la versión actual.",
  428:"Falta la revisión del documento. Volvé a intentarlo."
};

export function isReadTask(task){return READ_KINDS.has(task.kind);}

// Resolve "ref.field" through declared references to the leaf field definition.
function resolveField(resources,entityName,path){
  let entity=resources.find(r=>r.entity.name===entityName)?.entity;
  const parts=path.split(".");
  for(let i=0;entity&&i<parts.length;i++){
    const field=entity.fields.find(f=>f.name===parts[i]);
    if(!field)return null;
    if(i===parts.length-1)return field;
    entity=resources.find(r=>r.entity.name===field.reference?.target)?.entity;
  }
  return null;
}

export function taskInputs(task,resources){
  const resource=resources.find(r=>r.entity.name===task.entity);
  const identity=resource?.entity.fields.find(f=>f.name===resource.entity.publicIdentity);
  const inputs=[...task.path.matchAll(PARAM)].map(([,name])=>({
    name,place:"path",field:identity??{name,type:"string"},records:Boolean(identity)
  }));
  // One selection, or alternatives (S27): every criterion once; those not
  // shared by all alternatives are optional and sent only when filled.
  const alternatives=task.behavior?.alternatives??(task.behavior?.select?[task.behavior.select]:[]);
  for(const select of alternatives)for(const criterion of select.criteria){
    if(inputs.some(i=>i.name===criterion.parameter))continue;
    inputs.push({name:criterion.parameter,place:select.source==="body"?"body":"query",
      optional:!alternatives.every(a=>a.criteria.some(c=>c.parameter===criterion.parameter)),
      field:resolveField(resources,task.entity,criterion.field)??{name:criterion.parameter,type:"string"},records:false});
  }
  return inputs;
}

function invalid(input,value){
  const text=String(value??"").trim();
  if(!text)return input.optional?"":"Completá este dato.";
  const f=input.field;
  if(f.type==="int32"){
    if(!/^-?(0|[1-9][0-9]*)$/.test(text))return "Ingresá un número entero.";
    const n=Number(text);
    if(f.min!==undefined&&n<f.min||f.max!==undefined&&n>f.max)return "El valor está fuera de los límites permitidos.";
    return "";
  }
  if(f.maxLength!==undefined&&text.length>f.maxLength)return "Máximo "+f.maxLength+" caracteres.";
  return "";
}

function wireValue(input,value){
  const text=String(value).trim();
  return input.field.type==="int32"?Number(text):text;
}

function isRecordList(value){
  return Array.isArray(value)&&value.every(row=>row&&typeof row==="object"&&!Array.isArray(row));
}

export function ResultView({value,caption,label,format,depth=0}){
  const Heading=depth===0?"h3":"h4";
  if(value===null||value===undefined||typeof value!=="object")
    return <p className="task-result-scalar">{format(value)}</p>;
  if(isRecordList(value)){
    const columns=[...new Set(value.flatMap(row=>Object.keys(row)))];
    return <section className="task-result-section">
      {caption&&<Heading>{caption} <span className="muted">({value.length})</span></Heading>}
      {value.length===0?<p className="muted">Sin elementos.</p>:
        <div className="scroll" tabIndex={0} role="region" aria-label={caption||"Resultado"}>
          <table><thead><tr>{columns.map(c=><th key={c} scope="col">{label(c)}</th>)}</tr></thead>
            <tbody>{value.map((row,i)=><tr key={i}>{columns.map(c=><td key={c}>
              {row[c]!==null&&typeof row[c]==="object"?<ResultView value={row[c]} label={label} format={format} depth={depth+2}/>:format(row[c])}
            </td>)}</tr>)}</tbody></table>
        </div>}
    </section>;
  }
  if(Array.isArray(value))
    return <section className="task-result-section">
      {caption&&<Heading>{caption}</Heading>}
      <ul>{value.map((item,i)=><li key={i}>{format(item)}</li>)}</ul>
    </section>;
  const entries=Object.entries(value);
  // A single wrapping object ({"schedule":{...}}) is presented as its content.
  if(entries.length===1&&entries[0][1]&&typeof entries[0][1]==="object"&&!Array.isArray(entries[0][1]))
    return <ResultView value={entries[0][1]} caption={caption??label(entries[0][0])} label={label} format={format} depth={depth}/>;
  const scalars=entries.filter(([,v])=>v===null||typeof v!=="object");
  const nested=entries.filter(([,v])=>v!==null&&typeof v==="object");
  return <section className="task-result-section">
    {caption&&<Heading>{caption}</Heading>}
    {scalars.length>0&&<dl className="task-result-fields">{scalars.map(([k,v])=><div key={k}>
      <dt>{label(k)}</dt><dd>{format(v)}</dd></div>)}</dl>}
    {nested.map(([k,v])=><ResultView key={k} value={v} caption={label(k)} label={label} format={format} depth={depth+1}/>)}
  </section>;
}

export default function TaskRunner({task,resources,auth,label,format,onClose,onDone}){
  const inputs=useMemo(()=>taskInputs(task,resources),[task,resources]);
  const read=isReadTask(task);
  const resource=resources.find(r=>r.entity.name===task.entity);
  const [values,setValues]=useState({}),[errors,setErrors]=useState({});
  const [review,setReview]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState({text:"",ok:false}),[result,setResult]=useState(undefined);
  const [done,setDone]=useState(false),[suggestions,setSuggestions]=useState([]);
  const pending=useRef(false),firstInput=useRef(null);
  useEffect(()=>{
    // Offer existing records for a path key, when the user may list them.
    const list=resource?.operations?.listPage;
    if(!inputs.some(i=>i.records)||!list)return;
    let live=true;
    authenticatedFetch(list.path+"?limit=50&offset=0",{headers:{Authorization:auth},cache:"no-store"})
      .then(r=>r.ok?r.json():null).then(page=>{
        if(live&&Array.isArray(page?.items))setSuggestions(page.items);
      }).catch(()=>{});
    return ()=>{live=false;};
  },[inputs,resource,auth]);
  const identity=resource?.entity.publicIdentity;
  const caption=row=>{
    const other=resource.entity.fields.find(f=>f.name!==identity&&f.type==="string"&&!f.reference);
    return other&&row[other.name]?row[identity]+" · "+row[other.name]:String(row[identity]);
  };
  async function documentRevision(key){
    const get=resource?.operations?.get;
    if(!get)throw Error("No se puede leer la revisión del documento.");
    const response=await authenticatedFetch(get.path.replace(PARAM,encodeURIComponent(key)),{headers:{Authorization:auth},cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!Number.isSafeInteger(data?.documentVersion))throw Error("No se pudo leer la revisión del documento.");
    return data.documentVersion;
  }
  async function submit(event){
    event.preventDefault();
    if(pending.current||done)return;
    const found=Object.fromEntries(inputs.map(i=>[i.name,invalid(i,values[i.name])]).filter(([,e])=>e));
    setErrors(found);
    if(Object.keys(found).length){
      setMessage({text:"Revisá los datos marcados.",ok:false});
      requestAnimationFrame(()=>document.querySelector('[data-testid="task-input-'+Object.keys(found)[0]+'"]')?.focus());
      return;
    }
    // With alternatives, the filled criteria must be exactly one of them.
    const alternatives=task.behavior?.alternatives;
    if(alternatives){
      const filled=new Set(inputs.filter(i=>String(values[i.name]??"").trim()).map(i=>i.name));
      if(!alternatives.some(a=>a.criteria.length===filled.size&&a.criteria.every(c=>filled.has(c.parameter)))){
        const options=inputs.filter(i=>i.optional).map(i=>label(i.name));
        setMessage({text:"Completá exactamente una de estas opciones: "+options.join(", ")+".",ok:false});return;
      }
    }
    if(!read&&!review){setReview(true);setMessage({text:"",ok:false});return;}
    pending.current=true;setBusy(true);setMessage({text:"",ok:false});
    try{
      let url=task.path.replace(PARAM,(_,name)=>encodeURIComponent(wireValue(inputs.find(i=>i.name===name),values[name])));
      const filled=i=>String(values[i.name]??"").trim()!=="";
      const query=inputs.filter(i=>i.place==="query"&&filled(i));
      if(query.length)url+="?"+new URLSearchParams(query.map(i=>[i.name,String(values[i.name]).trim()]));
      const body=inputs.filter(i=>i.place==="body"&&filled(i));
      const headers={Authorization:auth,...(body.length?{"Content-Type":"application/json"}:{})};
      if(task.precondition==="ifMatch"){
        const key=inputs.find(i=>i.place==="path");
        headers["If-Match"]='"'+await documentRevision(wireValue(key,values[key.name]))+'"';
      }
      const response=await authenticatedFetch(url,{method:task.method,headers,cache:"no-store",
        ...(body.length?{body:JSON.stringify(Object.fromEntries(body.map(i=>[i.name,wireValue(i,values[i.name])])))}:{})});
      const text=await response.text();
      let data=null;try{data=text?JSON.parse(text):null;}catch{data=null;}
      if(!response.ok){
        const failure=Error(STATUS[response.status]??"Error HTTP "+response.status+".");
        failure.status=response.status;throw failure;
      }
      setResult(data);setDone(true);
      setMessage({text:read?"Consulta realizada.":"Operación realizada correctamente.",ok:true});
    }catch(error){
      if(!read&&(!error.status||error.status>=500)){
        // A write may have committed: never offer a blind repeat.
        setDone(true);setMessage({text:"No se pudo confirmar el resultado. Revisá los datos antes de volver a intentarlo.",ok:false});
      }else{setReview(false);setMessage({text:error.message,ok:false});}
    }finally{pending.current=false;setBusy(false);}
  }
  function close(){
    if(pending.current)return;
    if(done&&result!==undefined)onDone(read?"":"Operación realizada correctamente.");
    else onClose();
  }
  return <Dialog.Root open onOpenChange={open=>{if(!open)close();}}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay"/>
      <Dialog.Content className="modal-content" data-testid={"task-dialog-"+task.name}
        onOpenAutoFocus={event=>{if(firstInput.current){event.preventDefault();firstInput.current.focus();}}}
        onInteractOutside={event=>{if(!done)event.preventDefault();}}>
        <div className="modal-header"><div>
          <Dialog.Title className="modal-title">{task.label}</Dialog.Title>
          <Dialog.Description className="modal-description">
            {done?"Resultado de la solicitud.":review?"Revisá los datos. Al confirmar se aplica el cambio en el servidor.":
              inputs.length?"Completá los datos para continuar.":read?"Consultá la información.":"Confirmá para continuar."}
          </Dialog.Description>
        </div></div>
        <div className="modal-scroll"><form onSubmit={submit} noValidate>
          {message.text&&<p role={message.ok?"status":"alert"}
            className={message.ok?"message":"message error"} data-testid="task-message">{message.text}</p>}
          {!done&&<div className="fields">{inputs.map((input,index)=>{
            const id="task-"+task.name+"-"+input.name,error=errors[input.name];
            const listId=input.records&&suggestions.length?id+"-records":undefined;
            return <label className="field" key={input.name}>
              <span>{input.records&&resource?(resource.view||resource.entity.name):label(input.field.name===input.name?input.name:input.field.name)}{input.optional&&" (opcional)"}</span>
              <input id={id} data-testid={"task-input-"+input.name} ref={index===0?firstInput:undefined}
                value={values[input.name]??""} disabled={review||busy} list={listId}
                inputMode={input.field.type==="int32"?"numeric":undefined}
                aria-invalid={error?"true":undefined} aria-describedby={error?id+"-error":undefined}
                onChange={e=>{const v=e.target.value;setValues(old=>({...old,[input.name]:v}));setErrors(old=>({...old,[input.name]:""}));}}/>
              {listId&&<datalist id={listId}>{suggestions.map(row=><option key={row[identity]} value={row[identity]}>{caption(row)}</option>)}</datalist>}
              {error&&<span className="field-error" id={id+"-error"}>{error}</span>}
            </label>;
          })}</div>}
          {review&&!done&&<dl className="task-result-fields" data-testid="task-review">{inputs.filter(i=>String(values[i.name]??"").trim()).map(i=><div key={i.name}>
            <dt>{label(i.name)}</dt><dd>{String(values[i.name]).trim()}</dd></div>)}</dl>}
          {done&&result!==undefined&&result!==null&&<div className="task-result" data-testid="task-result">
            <ResultView value={result} label={name=>label(name)} format={format}/>
          </div>}
          <div className="modal-actions">
            <button type="button" className="ghost" disabled={busy} onClick={close}>{done?"Cerrar":"Cancelar"}</button>
            {review&&!done&&<button type="button" className="ghost" disabled={busy} onClick={()=>setReview(false)}>Volver</button>}
            {!done&&<button type="submit" data-testid="task-submit" disabled={busy}>
              {busy?"Procesando…":review?"Confirmar":read?"Consultar":"Revisar"}</button>}
          </div>
        </form></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

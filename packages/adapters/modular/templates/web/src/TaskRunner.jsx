import React,{useEffect,useMemo,useRef,useState} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {authenticatedFetch} from "./AuthSession.js";

// S29: generic runner for a contract operation declared as a main-menu task
// (@uiTask) that has no dedicated screen. Everything it shows comes from the
// published operation: path parameters, declared selection criteria and the
// JSON response. The server stays the only authority; the runner never builds
// SQL, never invents fields and never retries a write on its own.
const READ_KINDS=new Set(["get","listPage","queryPage","view","selectOne","exportRecords"]);
// S29b: related toggles name the related row in the path, not the junction.
const RELATION_KINDS=new Set(["relate","unrelate"]);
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
  // S29b: a relation task's only path key is the related row's identity.
  const relation=RELATION_KINDS.has(task.behavior?.kind)?
    resource?.entity.fields.find(f=>f.name===task.behavior.field):undefined;
  const target=relation?resources.find(r=>r.entity.name===relation.reference?.target):undefined;
  const targetIdentity=target?.entity.fields.find(f=>f.name===target.entity.publicIdentity);
  const pathField=targetIdentity??identity;
  const inputs=[...task.path.matchAll(PARAM)].map(([,name])=>({
    name,place:"path",
    entity:(target??resource)?.entity.name,
    field:targetIdentity?{...targetIdentity,name}:pathField??{name,type:"string"},
    records:Boolean(targetIdentity??identity)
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

export function ResultView({value,caption,label,format,depth=0,path=""}){
  const childPath=key=>path?path+"."+key:key;
  const Heading=depth===0?"h3":"h4";
  if(value===null||value===undefined||typeof value!=="object")
    return <p className="task-result-scalar">{format(value,path)}</p>;
  if(isRecordList(value)){
    const columns=[...new Set(value.flatMap(row=>Object.keys(row)))];
    return <section className="task-result-section">
      {caption&&<Heading>{caption} <span className="muted">({value.length})</span></Heading>}
      {value.length===0?<p className="muted">Sin elementos.</p>:
        <div className="scroll" tabIndex={0} role="region" aria-label={caption||"Resultado"}>
          <table><thead><tr>{columns.map(c=><th key={c} scope="col">{label(c)}</th>)}</tr></thead>
            <tbody>{value.map((row,i)=><tr key={i}>{columns.map(c=><td key={c}>
              {row[c]!==null&&typeof row[c]==="object"?<ResultView value={row[c]} label={label} format={format} depth={depth+2} path={childPath(c)}/>:format(row[c],childPath(c))}
            </td>)}</tr>)}</tbody></table>
        </div>}
    </section>;
  }
  if(Array.isArray(value))
    return <section className="task-result-section">
      {caption&&<Heading>{caption}</Heading>}
      <ul>{value.map((item,i)=><li key={i}>{format(item,path)}</li>)}</ul>
    </section>;
  const entries=Object.entries(value);
  // A single wrapping object ({"schedule":{...}}) is presented as its content.
  if(entries.length===1&&entries[0][1]&&typeof entries[0][1]==="object"&&!Array.isArray(entries[0][1]))
    return <ResultView value={entries[0][1]} caption={caption??label(entries[0][0])} label={label} format={format} depth={depth} path={childPath(entries[0][0])}/>;
  const scalars=entries.filter(([,v])=>v===null||typeof v!=="object");
  const nested=entries.filter(([,v])=>v!==null&&typeof v==="object");
  return <section className="task-result-section">
    {caption&&<Heading>{caption}</Heading>}
    {scalars.length>0&&<dl className="task-result-fields">{scalars.map(([k,v])=><div key={k}>
      <dt>{label(k)}</dt><dd>{format(v,childPath(k))}</dd></div>)}</dl>}
    {nested.map(([k,v])=><ResultView key={k} value={v} caption={label(k)} label={label} format={format} depth={depth+1} path={childPath(k)}/>)}
  </section>;
}

export default function TaskRunner({task,resources,auth,label,format,onClose,onDone}){
  const inputs=useMemo(()=>taskInputs(task,resources),[task,resources]);
  const read=isReadTask(task);
  const importing=task.kind==="importRecords";
  const exporting=task.kind==="exportRecords";
  const resource=resources.find(r=>r.entity.name===task.entity);
  const [values,setValues]=useState({}),[errors,setErrors]=useState({});
  const [review,setReview]=useState(false),[busy,setBusy]=useState(false);
  const [message,setMessage]=useState({text:"",ok:false}),[result,setResult]=useState(undefined);
  const [done,setDone]=useState(false),[suggestions,setSuggestions]=useState([]);
  const [text,setText]=useState(""),[imported,setImported]=useState(null),[downloaded,setDownloaded]=useState("");
  const [prepared,setPrepared]=useState(null);
  const [savedDirectly,setSavedDirectly]=useState(false);
  // A path key lists the rows of the operation's own entity, or of the related
  // entity for a relation task.
  const suggestion=useMemo(()=>{
    const input=inputs.find(i=>i.records);
    const source=input?resources.find(r=>r.entity.name===input.entity):undefined;
    const list=source?.operations?.listPage;
    return input&&source&&list?{input,source,list}:null;
  },[inputs,resources]);
  const pending=useRef(false),firstInput=useRef(null),fileEpoch=useRef(0);
  const [fileReading,setFileReading]=useState(false);
  useEffect(()=>()=>{fileEpoch.current++;},[]);
  useEffect(()=>{
    if(!suggestion)return;
    let live=true;
    authenticatedFetch(suggestion.list.path+"?limit=50&offset=0",{headers:{Authorization:auth},cache:"no-store"})
      .then(r=>r.ok?r.json():null).then(page=>{
        if(live&&Array.isArray(page?.items))setSuggestions(page.items);
      }).catch(()=>{});
    return ()=>{live=false;};
  },[suggestion,auth]);
  const caption=row=>{
    const source=suggestion?.source;
    if(!source)return String(row?.code??"");
    const identity=source.entity.publicIdentity;
    const other=source.entity.fields.find(f=>f.name!==identity&&f.type==="string"&&!f.reference);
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
  // S29b: delimited text export is a text/plain file, not a rendered result.
  async function prepareFile(url,headers){
    const response=await authenticatedFetch(url,{headers,cache:"no-store"});
    if(!response.ok){
      const failure=Error(STATUS[response.status]??"Error HTTP "+response.status+".");
      failure.status=response.status;throw failure;
    }
    const blob=await response.blob();
    const key=inputs.find(i=>i.place==="path");
    const suffix=key&&String(values[key.name]??"").trim()?"-"+encodeURIComponent(String(values[key.name]).trim()):"";
    const name=encodeURIComponent(task.name)+suffix+"-"+new Date().toISOString().slice(0,10)+".txt";
    return {name,blob};
  }
  function browserDownload(file){
    const href=URL.createObjectURL(file.blob);
    const link=document.createElement("a");
    link.href=href;link.download=file.name;link.rel="noopener";
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(href),0);
  }
  // Invoke the native picker directly from a user's click, after fetching the
  // immutable export bytes. No file is opened for a failed server response.
  async function savePrepared(){
    if(!prepared||pending.current||done)return;
    pending.current=true;setBusy(true);setMessage({text:"",ok:false});
    let stream;
    try{
      if(typeof window.showSaveFilePicker==="function"){
        const handle=await window.showSaveFilePicker({suggestedName:prepared.name,types:[{description:"Archivo de texto",accept:{"text/plain":[".txt",".csv"]}}]});
        stream=await handle.createWritable();
        await stream.write(prepared.blob);
        await stream.close();stream=undefined;
        setDownloaded(handle.name);setSavedDirectly(true);
        setMessage({text:"Archivo guardado.",ok:true});setDone(true);
      }else{
        browserDownload(prepared);
        setDownloaded(prepared.name);
        setMessage({text:"Descarga iniciada. El navegador gestiona el guardado.",ok:true});setDone(true);
      }
    }catch(error){
      if(stream)try{await stream.abort();}catch{}
      setMessage({text:error?.name==="AbortError"?"Guardado cancelado. Podés elegir otro destino o cerrar.":"No se pudo guardar el archivo. Volvé a elegir el destino o cancelá.",ok:false});
    }finally{pending.current=false;setBusy(false);}
  }
  function readImportFile(event){
    const file=event.target.files?.[0];
    if(!file)return;
    const epoch=++fileEpoch.current;
    event.target.value="";
    setText("");setFileReading(false);setMessage({text:"",ok:false});
    if(file.size>1024*1024){setMessage({text:"El archivo supera 1 MB. Elegí otro archivo.",ok:false});return;}
    setFileReading(true);
    const reader=new FileReader();
    const failed=()=>{
      if(fileEpoch.current!==epoch)return;
      setFileReading(false);setMessage({text:reader.error?.name==="NotFoundError"?"No se encuentra el archivo. Elegí otro archivo o cancelá.":"No se pudo leer el archivo. Elegí otro archivo o cancelá.",ok:false});
    };
    reader.onload=()=>{if(fileEpoch.current===epoch){setText(String(reader.result??""));setFileReading(false);setMessage({text:"",ok:false});}};
    reader.onerror=failed;reader.onabort=failed;
    try{reader.readAsText(file);}catch{failed();}
  }
  async function submit(event){
    event.preventDefault();
    if(pending.current||done||fileReading)return;
    if(importing&&!String(text).trim()){
      setMessage({text:"Pegá los registros o elegí un archivo de texto.",ok:false});
      requestAnimationFrame(()=>document.querySelector('[data-testid="task-import"]')?.focus());
      return;
    }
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
      const payload=importing?
        {[task.textRecords?.request??"text"]:String(text)}:
        (body.length?Object.fromEntries(body.map(i=>[i.name,wireValue(i,values[i.name])])):undefined);
      // S29b: a text import carries a JSON body even without body inputs.
      const headers={Authorization:auth,...(payload!==undefined?{"Content-Type":"application/json"}:{})};
      if(task.precondition==="ifMatch"){
        const key=inputs.find(i=>i.place==="path");
        headers["If-Match"]='"'+await documentRevision(wireValue(key,values[key.name]))+'"';
      }
      if(exporting){
        const file=await prepareFile(url,headers);
        if(task.mode==="saveFile"){setPrepared(file);setMessage({text:"Archivo preparado. Elegí dónde guardarlo.",ok:true});}
        else{browserDownload(file);setDownloaded(file.name);setMessage({text:"Descarga iniciada.",ok:true});setDone(true);}
        return;
      }
      const response=await authenticatedFetch(url,{method:task.method,headers,cache:"no-store",
        ...(payload!==undefined?{body:JSON.stringify(payload)}:{})});
      const raw=await response.text();
      let data=null;try{data=raw?JSON.parse(raw):null;}catch{data=null;}
      if(!response.ok){
        const failure=Error(STATUS[response.status]??"Error HTTP "+response.status+".");
        failure.status=response.status;throw failure;
      }
      if(importing){
        const list=data?.[task.textRecords?.list];
        const skipped=data?.[task.textRecords?.skipped];
        setImported({created:Array.isArray(list)?list.length:null,skipped:Number.isInteger(skipped)?skipped:null});
        if(task.startupRequired&&Array.isArray(list)&&list.length===0){
          setReview(false);setMessage({text:"No se encontraron registros válidos. Elegí otro archivo o salí.",ok:false});return;
        }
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
    if(done&&(result!==undefined||downloaded))onDone(read?(downloaded?(savedDirectly?"Archivo guardado.":"Descarga iniciada."):""):"Operación realizada correctamente.");
    else onClose();
  }
  const description=done?"Resultado de la solicitud.":
    review?"Revisá los datos. Al confirmar se aplica el cambio en el servidor.":
    prepared?"Elegí la ubicación y el nombre del archivo, o cancelá.":
    exporting?(inputs.length?"Indicá el registro y descargá el archivo de texto.":"Se descargará un archivo de texto con los registros."):
    importing?(inputs.length?"Indicá el registro y pegá o elegí el archivo de texto.":"Pegá los registros o elegí un archivo de texto."):
    inputs.length?"Completá los datos para continuar.":read?"Consultá la información.":"Confirmá para continuar.";
  return <Dialog.Root open onOpenChange={open=>{if(!open)close();}}>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay"/>
      <Dialog.Content className="modal-content" data-testid={"task-dialog-"+task.name}
        onOpenAutoFocus={event=>{if(firstInput.current){event.preventDefault();firstInput.current.focus();}}}
        onInteractOutside={event=>{if(!done)event.preventDefault();}}>
        <div className="modal-header"><div>
          <Dialog.Title className="modal-title">{task.label}</Dialog.Title>
          <Dialog.Description className="modal-description">{description}</Dialog.Description>
        </div></div>
        <div className="modal-scroll"><form onSubmit={submit} noValidate>
          {message.text&&<p role={message.ok?"status":"alert"}
            className={message.ok?"message":"message error"} data-testid="task-message">{message.text}</p>}
          {!done&&!prepared&&<div className="fields">{inputs.map((input,index)=>{
            const id="task-"+task.name+"-"+input.name,error=errors[input.name];
            const listId=input.records&&suggestions.length?id+"-records":undefined;
            const identityKey=suggestion?.source.entity.publicIdentity??input.field.name;
            return <label className="field" key={input.name}>
              <span>{input.records&&suggestion?.source?(suggestion.source.view||suggestion.source.entity.name):label(input.field.name===input.name?input.name:input.field.name)}{input.optional&&" (opcional)"}</span>
              <input id={id} data-testid={"task-input-"+input.name} ref={index===0?firstInput:undefined}
                value={values[input.name]??""} disabled={review||busy} list={listId}
                inputMode={input.field.type==="int32"?"numeric":undefined}
                aria-invalid={error?"true":undefined} aria-describedby={error?id+"-error":undefined}
                onChange={e=>{const v=e.target.value;setValues(old=>({...old,[input.name]:v}));setErrors(old=>({...old,[input.name]:""}));}}/>
              {listId&&<datalist id={listId}>{suggestions.map(row=><option key={row[identityKey]} value={row[identityKey]}>{caption(row)}</option>)}</datalist>}
              {error&&<span className="field-error" id={id+"-error"}>{error}</span>}
            </label>;
          })}
          {importing&&<div className="field">
            <label htmlFor={"task-"+task.name+"-text"} className="field"><span>Registros (una línea por registro)</span>
              <textarea id={"task-"+task.name+"-text"} data-testid="task-import" ref={inputs.length?undefined:firstInput}
                rows={8} value={text} disabled={review||busy} spellCheck={false}
                onChange={e=>{fileEpoch.current++;setFileReading(false);setText(e.target.value);setMessage({text:"",ok:false});}}/></label>
            <label htmlFor={"task-"+task.name+"-file"} className="field"><span>O elegí un archivo de texto</span>
              <input id={"task-"+task.name+"-file"} data-testid="task-import-file" type="file"
                accept="text/plain,.txt,.csv" disabled={review||busy} onChange={readImportFile}/></label>
          </div>}
          </div>}
          {review&&!done&&<dl className="task-result-fields" data-testid="task-review">{inputs.filter(i=>String(values[i.name]??"").trim()).map(i=><div key={i.name}>
            <dt>{label(i.name)}</dt><dd>{String(values[i.name]).trim()}</dd></div>)}
            {importing&&<div><dt>Registros</dt><dd>{String(text).split(/\r?\n/).filter(line=>line.trim()).length} línea(s)</dd></div>}</dl>}
          {downloaded&&<p className="message" role="status" data-testid="task-download">{downloaded}</p>}
          {imported&&<p className="message" role="status" data-testid="task-import-summary">
            {imported.created!==null&&"Creados: "+imported.created+"."}{imported.skipped!==null&&" Salteados: "+imported.skipped+"."}
          </p>}
          {done&&result!==undefined&&result!==null&&<div className="task-result" data-testid="task-result">
            <ResultView value={result} label={name=>label(name)} format={format}/>
          </div>}
          <div className="modal-actions">
            <button type="button" className="ghost" disabled={busy} onClick={close}>{done?"Cerrar":task.startupRequired?"Salir":"Cancelar"}</button>
            {review&&!done&&<button type="button" className="ghost" disabled={busy} onClick={()=>setReview(false)}>Volver</button>}
            {!done&&!exporting&&<button type="submit" data-testid="task-submit" disabled={busy||fileReading}>
              {busy?"Procesando…":review?"Confirmar":read?"Consultar":"Revisar"}</button>}
            {!done&&exporting&&!prepared&&<button type="submit" data-testid="task-submit" disabled={busy}>
              {busy?"Procesando…":task.mode==="saveFile"?"Preparar archivo":"Descargar"}</button>}
            {!done&&exporting&&prepared&&<button type="button" data-testid="task-save-file" disabled={busy} onClick={savePrepared}>
              {busy?"Guardando…":typeof window.showSaveFilePicker==="function"?"Guardar archivo":"Descargar archivo"}</button>}
          </div>
        </form></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

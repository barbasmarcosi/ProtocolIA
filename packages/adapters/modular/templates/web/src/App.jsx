import {relatedNavigation} from "./RelatedNavigation.js";
import NotificationInbox from "./NotificationInbox.jsx";
import PricedDocumentPanel from "./PricedDocumentPanel.jsx";
import FrozenReceiptPanel from "./FrozenReceiptPanel.jsx";
import GroupedStockPanel from "./GroupedStockPanel.jsx";
import CompletedOrderDurationPanel from "./CompletedOrderDurationPanel.jsx";
import ExactTablePreviewPanel from "./ExactTablePreviewPanel.jsx";
import AtomicCommandPanel from "./AtomicCommandPanel.jsx";
import AtomicHistoryPanel from "./AtomicHistoryPanel.jsx";
import GroupedPlacementPanel from "./GroupedPlacementPanel.jsx";
import TaskRunner from "./TaskRunner.jsx";
import React,{useEffect,useMemo,useRef,useState} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Select from "@radix-ui/react-select";
import PagedReferencePicker from "./PagedReferencePicker.jsx";
import {beginPkce,finishPkce,hasPkceResponse} from "./OAuthPkce.js";
import {authenticatedFetch,AUTH_REJECTED_EVENT,jwtExpiresAt,setBffCsrf,getBffCsrf} from "./AuthSession.js";

// GEN-3: a list declared with a page/size transport is read through the
// canonical page. The screens keep asking for {limit,offset} and reading
// {items,total,limit,offset}; only the wire of that operation differs.
function pageLimit(operation,limit){
  const p=operation?.wirePage;
  return p?Math.min(Math.max(limit,p.sizeMin),p.sizeMax):limit;
}
function pageQuery(operation,query){
  const p=operation?.wirePage;
  if(!p||!query)return query;
  const {limit,offset,...rest}=query;
  const size=pageLimit(operation,Number(limit??p.sizeDefault)),from=Number(offset??0);
  if(!Number.isSafeInteger(from)||from<0||from%size!==0)throw Error("La página pedida no coincide con el tamaño de página del contrato.");
  return {...rest,[p.index]:String(from/size+p.base),[p.size]:String(size)};
}
function pageUrl(operation,query){
  return operation.path+"?"+new URLSearchParams(pageQuery(operation,query));
}
// GEN-3: a declared response envelope ({"<name>":{...}}) wraps the payload.
function unwrapResponse(operation,data){
  if(!operation?.responseEnvelope)return data;
  const inner=data&&typeof data==="object"?data[operation.responseEnvelope]:undefined;
  return inner&&typeof inner==="object"&&!Array.isArray(inner)?inner:{};
}
function canonicalPage(operation,data,query){
  const p=operation?.wirePage;
  if(!p||!data||typeof data!=="object")return data;
  const size=pageLimit(operation,Number(query?.limit??p.sizeDefault));
  return {items:data[p.items],total:data[p.total],limit:size,offset:Number(query?.offset??0)};
}
// GEN-4: an operation addressed under its parent fills the parent's path
// parameter from the record's foreign key, remembered from the records the
// screen has read, or from the value given (a create's body, a scoped list's
// parent). It never guesses: an unknown parent stops the request.
const recordParents=new Map();
function rememberParents(resource,data){
  const fields=new Set([...Object.values(resource?.operations??{}),...(resource?.transitions??[]),...(resource?.patchFieldsOptions??[])]
    .map(op=>op?.parent?.field).filter(Boolean));
  if(!fields.size||!data||typeof data!=="object")return;
  const id=resource.entity.publicIdentity;
  for(const record of Array.isArray(data.items)?data.items:[data])
    if(record&&typeof record==="object"&&record[id]!==undefined&&record[id]!==null)for(const field of fields)
      if(record[field]!==undefined&&record[field]!==null)recordParents.set(resource.entity.name+"\u0000"+record[id]+"\u0000"+field,record[field]);
}
function route(operation, code, parentKey) {
  const p=operation.parent;
  return operation.path.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(_,name)=>{
    if(!p||name!==p.parameter)return encodeURIComponent(code);
    const value=parentKey??(p.field?recordParents.get(p.child+"\u0000"+code+"\u0000"+p.field):code);
    if(value===undefined||value===null||value==="")throw Error("No se pudo identificar el registro principal de esta operación.");
    return encodeURIComponent(value);
  });
}
function adjustmentOutcomeRoute(operation,identity,adjustmentId){
  return operation.path.replace(/\{([A-Za-z][A-Za-z0-9_]*)\}/g,(_,key)=>
    encodeURIComponent(key==="adjustmentId"?adjustmentId:identity));
}
const fieldWords={price:"precio",payment:"pago",change:"vuelto",badge:"legajo",volunteer:"personal",period:"período",incident:"emergencias",mandatory:"asistencia",guard:"guardia",internal:"orden interno",other:"adicionales",base:"base",points:"puntos",status:"estado",number:"número",name:"nombre",code:"código",section:"sección",rank:"rango",leave:"licencia",kind:"tipo",days:"días",units:"unidades",available:"disponible",sku:"SKU",notes:"observaciones",evaluation:"evaluación",monthly:"mensual",created:"creado",updated:"actualizado"};
function label(field){
  if(field.uiLabel)return field.uiLabel;
  if(field.label)return field.label;
  return field.name.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ")
    .split(/\s+/).map(s=>fieldWords[s.toLowerCase()]??s.toLowerCase()).join(" ")
    .replace(/^./,c=>c.toUpperCase());
}
function fieldLabel(field){
  const caption=label(field);
  return field.reference?caption.replace(/ (código|legajo|id)$/i,""):caption;
}
function visibleColumns(entity){
  // Presentation is intentionally separate from domain schema. The full record stays in Detail.
  const fields=entity.fields;
  const identity=fields.find(f=>f.name===entity.publicIdentity);
  const named=fields.find(f=>f.name==="name"&&f!==identity);
  const relations=fields.filter(f=>f.reference);
  const preferred=fields.filter(f=>f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal);
  const others=fields.filter(f=>f!==identity&&f!==named&&!f.reference&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&
    (f.name==="period"||f.name==="status"||f.type==="utcDateTime"));
  const candidates=[identity,named,...relations,...others,...preferred].filter(Boolean);
  return [...new Map(candidates.map(f=>[f.name,f])).values()].slice(0,5);
}
// GEN-2: a persisted boolean is shown and chosen as Sí/No; the wire value stays a JSON boolean.
const BOOLEAN_CHOICES=[{value:"true",label:"Sí"},{value:"false",label:"No"}];
const withBooleanChoices=field=>field.type==="boolean"?{...field,choices:BOOLEAN_CHOICES}:field;
// GEN-6: an embedded value is edited as a fieldset and a bounded list as
// comma-separated text; the wire value stays typed JSON in declared order.
const isStructuredField=field=>field?.type==="object"||field?.type==="list";
function itemText(item,value){
  if(item?.type==="boolean")return value?"Sí":"No";
  const choice=item?.choices?.find(option=>option.value===value);
  return choice?choice.label:String(value);
}
function structuredText(field,value){
  if(value===null||value===undefined||value==="")return "Sin dato";
  if(field.type==="list")return Array.isArray(value)?(value.length?value.map(v=>itemText(field.items,v)).join(", "):"Sin elementos"):String(value);
  const parts=(shape,record)=>shape.filter(s=>record?.[s.name]!==undefined&&record?.[s.name]!==null)
    .map(s=>label(s)+": "+(s.type==="object"?"{"+parts(s.shape,record[s.name])+"}":itemText(s,record[s.name]))).join("; ");
  return typeof value==="object"?parts(field.shape,value):String(value);
}
function emptyShape(shape){
  return Object.fromEntries(shape.filter(s=>s.required&&!s.nullable||s.type!=="object"&&s.required)
    .map(s=>[s.name,s.type==="object"?emptyShape(s.shape):s.type==="boolean"?false:""]));
}
function structuredEmpty(field){
  if(field.type==="list")return "";
  return field.required&&!field.nullable?emptyShape(field.shape):null;
}
function structuredWire(field,value){
  if(field.type==="list"){
    const parts=Array.isArray(value)?value:String(value??"").split(",").map(part=>part.trim()).filter(Boolean);
    return parts.map(part=>field.items.type==="int32"&&/^[-+]?\d+$/.test(String(part).trim())?Number(String(part).trim()):part);
  }
  if(value===null||value===undefined||value==="")return null;
  const record=(shape,current)=>{
    const out={};
    for(const s of shape){
      const x=current?.[s.name];
      if(s.type==="object"){
        if(x&&typeof x==="object")out[s.name]=record(s.shape,x);
        else if(x===null&&s.nullable)out[s.name]=null;
        continue;
      }
      if(s.type==="boolean"){if(typeof x==="boolean")out[s.name]=x;continue;}
      if(x===undefined||x===null||String(x).trim()==="")continue;
      out[s.name]=s.type==="int32"&&/^[-+]?\d+$/.test(String(x).trim())?Number(String(x).trim()):x;
    }
    return out;
  };
  return typeof value==="object"?record(field.shape,value):value;
}
function structuredIssue(field,value,required){
  const wire=structuredWire(field,value);
  if(field.type==="list"){
    if(field.items.type==="int32"&&wire.some(x=>!Number.isInteger(x)))return "Ingresá números enteros separados por comas.";
    if(field.items.choices&&wire.some(x=>!field.items.choices.some(choice=>choice.value===x)))
      return "Elegí opciones válidas: "+field.items.choices.map(choice=>choice.label).join(", ")+".";
    if(field.minItems!==undefined&&wire.length<field.minItems)return "Ingresá al menos "+field.minItems+(field.minItems===1?" elemento.":" elementos.");
    if(field.maxItems!==undefined&&wire.length>field.maxItems)return "Se permiten como máximo "+field.maxItems+" elementos.";
    if(field.distinctItems&&new Set(wire.map(String)).size!==wire.length)return "No repitas elementos.";
    return null;
  }
  if(wire===null)return required&&!field.nullable?"Este campo es obligatorio.":null;
  const missing=(shape,current,prefix)=>{
    for(const s of shape){
      const x=current?.[s.name],name=prefix+label(s);
      if(s.type==="object"){
        if(x&&typeof x==="object"){const inner=missing(s.shape,x,name+" › ");if(inner)return inner;}
        else if(s.required&&!s.nullable)return name;
        continue;
      }
      if(x===undefined&&s.required)return name;
      if(s.type==="int32"&&x!==undefined&&!Number.isInteger(x))return name;
    }
    return null;
  };
  const problem=missing(field.shape,wire,"");
  return problem?"Revisá "+problem+".":null;
}
const sameValue=(a,b)=>a===b||(a!==null&&b!==null&&typeof a==="object"&&typeof b==="object"&&JSON.stringify(a)===JSON.stringify(b));
// F4.B: a moment typed as local date and time ("2026-12-19 10:30") is sent as
// an exact UTC instant; a full RFC 3339 instant is sent as typed.
function momentValue(value){
  const text=String(value??"").trim();
  const m=/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?$/.exec(text);
  if(!m)return text;
  const local=new Date(m[1]+"T"+m[2]+(m[3]??":00"));
  return Number.isNaN(local.getTime())?text:local.toISOString();
}
function cellText(value){
  if(value===null||value===undefined||value==="")return "Sin dato";
  const states={draft:"Borrador",closed:"Cerrado",active:"Activo",cancelled:"Cancelado"};
  return states[String(value)]??String(value);
}
const isClockControl=control=>control==="clockMinute"||control==="clockInclusiveEnd";
function clockMinute(control,value){
  if(!isClockControl(control)||value===null||value===undefined||value==="")return null;
  const n=Number(value)-(control==="clockInclusiveEnd"?1:0);
  return Number.isInteger(n)&&n>=0&&n<=1439?n:null;
}
function clockInput(control,value){
  const n=clockMinute(control,value);
  return n===null?"":String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
}
function clockWire(control,value){
  if(!value)return "";
  const [h,m]=value.split(":").map(Number);
  if(!Number.isInteger(h)||!Number.isInteger(m)||h<0||h>23||m<0||m>59)return "";
  return String(h*60+m+(control==="clockInclusiveEnd"?1:0));
}
function clockDisplay(control,value){
  const n=clockMinute(control,value);
  if(n===null)return null;
  const h=Math.floor(n/60);
  return (h%12||12)+":"+String(n%60).padStart(2,"0")+(h<12?"AM":"PM");
}
function relationshipName(field,value,referenceOptions){
  const ref=referenceOptions[field.name]?.find(item=>String(item.key)===String(value));
  return ref?.displayName??cellText(value);
}
function displayCell(field,value,referenceOptions){
  if(isStructuredField(field))return structuredText(field,value);
  if(field.type==="boolean")return typeof value==="boolean"?(value?"Sí":"No"):cellText(value);
  if(!field.reference){
    const choice=field.choices?.find(option=>option.value===value);
    if(!choice&&field.type==="utcDateTime"&&typeof value==="string"&&!Number.isNaN(Date.parse(value)))
      // Shown in the reader's own time zone; the stored moment stays UTC.
      return <time dateTime={value}>{new Date(value).toLocaleString("es-AR",{dateStyle:"short",timeStyle:"short"})}</time>;
    return choice?choice.label:(clockDisplay(field.uiControl,value)??cellText(value));
  }
  const name=relationshipName(field,value,referenceOptions);
  if(name===cellText(value))return name;
  return <span className="entity-reference"><span>{name}</span><span className="entity-reference-code">{value}</span></span>;
}
function transitionLabel(op){
  const verb=String(op.name??"").split(/(?=[A-Z])/)[0].toLowerCase();
  const verbs={close:"Cerrar",reopen:"Reabrir",approve:"Aprobar",reject:"Rechazar",
    publish:"Publicar",archive:"Archivar",cancel:"Cancelar",submit:"Enviar",
    activate:"Activar",deactivate:"Desactivar",complete:"Completar"};
  return (verbs[verb]??"Cambiar estado")+" registro";
}
function isMonthField(field){
  // Prefer authoritative format; legacy month hints remain a presentation fallback.
  if(field.pattern==="^[0-9]{4}-(0[1-9]|1[0-2])$")return true;
  if(field.uiControl!==undefined)return field.uiControl==="month";
  return field.name.toLowerCase()==="period"&&field.type==="string"&&field.minLength===7&&field.maxLength===7;
}
function groupCreateFields(fields){
  const visible=fields.filter(field=>!field.ownerManaged&&!field.computedSum&&!field.computedProduct&&!field.computedRoundedProduct&&!field.computedDiscountedTotal&&!field.serverDerived&&field.initial===undefined);
  if(!visible.some(field=>field.uiSection))return [{title:null,fields:visible}];
  const grouped=new Map();
  for(const field of visible){
    const title=field.uiSection??"Datos generales";
    if(!grouped.has(title))grouped.set(title,[]);
    grouped.get(title).push(field);
  }
  return [...grouped].map(([title,fields])=>({title,fields}));
}
function isRequiredInForm(field,values){
  return field.required||Boolean(field.requiredWhen&&
    values[field.requiredWhen.field]===field.requiredWhen.equals);
}
function decimalIssue(value,field){
  const d=field.decimal,raw=String(value??"");
  if(!d||raw.length>d.precision+d.scale+4||
     !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(raw))
    return "Ingresá un decimal válido usando punto, sin exponentes.";
  const neg=raw.startsWith("-");
  const [whole,fraction=""]=(neg?raw.slice(1):raw).split(".");
  if(whole.replace(/^0+/,"").length>d.precision-d.scale)
    return "El valor excede la precisión permitida.";
  if(fraction.length>d.scale)
    return "Se permiten como máximo "+d.scale+" decimales.";
  const units=s=>{
    const sign=s.startsWith("-"),[left,right=""]=(sign?s.slice(1):s).split(".");
    return BigInt((sign?"-":"")+left+right.padEnd(d.scale,"0"));
  };
  const actual=units(raw);
  if(d.min!==undefined&&actual<units(d.min))return "El mínimo permitido es "+d.min+".";
  if(d.max!==undefined&&actual>units(d.max))return "El máximo permitido es "+d.max+".";
  return null;
}
function validateCreate(fields,values,reconciliation,moveUnits,moveBatch){
  const errors={};
  for(const field of fields){
    if(field.ownerManaged||field.serverDerived||field.computedSum||field.computedProduct||field.computedRoundedProduct||field.computedDiscountedTotal||field.initial!==undefined)continue;
    const value=values[field.name];
    if(isStructuredField(field)){
      const problem=structuredIssue(field,value,isRequiredInForm(field,values));
      if(problem)errors[field.name]=problem;
      continue;
    }
    let text=String(value??"").trim();
    if(isRequiredInForm(field,values)&&!text){errors[field.name]="Este campo es obligatorio.";continue;}
    if(!text)continue;
    if(withBooleanChoices(field).choices?.length&&!withBooleanChoices(field).choices.some(choice=>choice.value===text)){
      errors[field.name]="Elegí una opción válida.";continue;
    }
    if(field.type==="utcDateTime"&&
       (field.afterField||fields.some(other=>other.afterField===field.name))){
      text=momentValue(text);
      if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(text)||
         !Number.isFinite(Date.parse(text))){
        errors[field.name]="Ingresá una fecha y hora ISO válida.";continue;
      }
      if(field.afterField&&values[field.afterField]){
        const previous=Date.parse(momentValue(values[field.afterField]));
        if(Number.isFinite(previous)&&Date.parse(text)<=previous){
          errors[field.name]="La fecha debe ser posterior a "+fieldLabel(fields.find(f=>f.name===field.afterField))+".";
          continue;
        }
      }
    }else if(field.type==="decimal"){
      const problem=decimalIssue(value,field);if(problem){errors[field.name]=problem;continue;}
    }else if(field.type==="int32"){
      const n=Number(text);
      if(!Number.isInteger(n)){errors[field.name]="Ingresá un número entero válido.";continue;}
      if(field.min!==undefined&&n<field.min){errors[field.name]="El mínimo permitido es "+field.min+".";continue;}
      if(field.max!==undefined&&n>field.max){errors[field.name]="El máximo permitido es "+field.max+".";continue;}
    }else if(field.type==="string"){
      if(field.minLength!==undefined&&text.length<field.minLength){
        errors[field.name]="Ingresá al menos "+field.minLength+" caracteres.";continue;
      }
      if(field.maxLength!==undefined&&text.length>field.maxLength){
        errors[field.name]="Se permiten como máximo "+field.maxLength+" caracteres.";continue;
      }
      if(field.pattern!==undefined&&new RegExp(field.pattern).exec(String(value))?.[0]!==String(value)){
        errors[field.name]="El formato ingresado no es válido.";continue;
      }
      if(isMonthField(field)&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(text)){
        errors[field.name]="Elegí un período válido (año y mes).";continue;
      }
    }
  }
  for(const field of fields.filter(f=>f.forbidWhen&&!errors[f.name])){
    if(values[field.forbidWhen.field]===field.forbidWhen.equals&&
       String(values[field.name]??"").trim())
      errors[field.name]="Este campo no se admite con el estado seleccionado.";
  }
  for(const field of fields.filter(f=>f.greaterThanField!==undefined&&!errors[f.name])){
    const input=String(values[field.name]??"").trim();
    const source=fields.find(f=>f.name===field.greaterThanField);
    if(!input||!source||errors[source.name])continue;
    const sourceRaw=String(values[source.name]??"").trim();
    let invalidComparison=false;
    if(field.type==="decimal"&&source.type==="decimal"){
      if(!decimalIssue(input,field)&&!decimalIssue(sourceRaw,source)){
        const units=(value,precision)=>{
          const negative=value.startsWith("-"),[whole,part=""]=(negative?value.slice(1):value).split(".");
          return BigInt((negative?"-":"")+whole+part.padEnd(precision,"0"));
        };
        const scale=Math.max(field.decimal.scale,source.decimal.scale);
        invalidComparison=units(input,field.decimal.scale)*10n**BigInt(scale-field.decimal.scale)<=
          units(sourceRaw,source.decimal.scale)*10n**BigInt(scale-source.decimal.scale);
      }
    }else if(field.type==="int32"&&source.type==="int32"&&
      /^[-+]?\d+$/.test(input)&&/^[-+]?\d+$/.test(sourceRaw)){
      invalidComparison=Number(input)<=Number(sourceRaw);
    }
    if(invalidComparison)errors[field.name]="El valor debe ser mayor que "+fieldLabel(source)+".";
  }
  if(reconciliation&&!reconciliation.serverOnly){
    const opening=fields.find(f=>f.name===reconciliation.openingField);
    const available=fields.find(f=>f.name===reconciliation.availableField);
    if(opening&&available&&!errors[opening.name]&&!errors[available.name]){
      const scaled=(raw,scale)=>{
        const negative=raw.startsWith("-"),[whole,fraction=""]=(negative?raw.slice(1):raw).split(".");
        return BigInt((negative?"-":"")+whole+fraction.padEnd(scale,"0"));
      };
      if(scaled(String(values[opening.name]),opening.decimal.scale)!==
         scaled(String(values[available.name]),available.decimal.scale))
        errors[available.name]="El saldo disponible debe coincidir con el saldo inicial al crear la cuenta.";
    }
  }
  if(moveBatch){
    for(const leg of moveBatch.legs??[]){
      const from=String(values[leg.sourceField]??"");
      const to=String(values[leg.targetField]??"");
      if(from&&to&&from===to)
        errors[leg.targetField]="Cada partida debe tener un origen y destino distintos.";
    }
  }
  if(moveUnits){
    const from=String(values[moveUnits.sourceField]??"");
    const to=String(values[moveUnits.targetField]??"");
    if(from&&to&&from===to)
      errors[moveUnits.targetField]="El destino debe ser distinto del origen.";
  }
  return errors;
}
function createEmpty(fields){
  return Object.fromEntries(fields.filter(f=>!f.ownerManaged&&!f.serverDerived&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal).map(field=>[field.name,
    isStructuredField(field)?structuredEmpty(field):field.initial??(field.type==="boolean"?(field.default===undefined?"":String(field.default)):field.type==="int32"&&field.required&&!isClockControl(field.uiControl)?0:"")]));
}
function normalizePayload(fields,values){
  const result={};
  for(const field of fields){
    if(field.serverDerived||field.computedSum||field.computedProduct||field.computedRoundedProduct||field.computedDiscountedTotal)continue;
    const value=values[field.name];
    if(isStructuredField(field)){
      const wire=structuredWire(field,value);
      if(wire!==null)result[field.name]=wire;
      else if(field.nullable)result[field.name]=null;
      continue;
    }
    if(field.type==="boolean"){
      // Absence lets the server store the declared default (or null when nullable).
      if(value===undefined||value===null||value==="")continue;
      result[field.name]=value===true||value==="true";continue;
    }
    if(field.type==="int32"){
      if(!field.required&&(value===undefined||value===null||String(value).trim()===""))continue;
      result[field.name]=Number(value);continue;
    }
    if(field.type==="utcDateTime"&&!value){continue;}
    if(field.type==="utcDateTime"){result[field.name]=momentValue(value);continue;}
    if(!field.required&&!value){continue;}
    result[field.name]=value;
  }
  return result;
}
function LoadingIndicator({message,compact=false}){
  return <span className={compact?"loading-indicator compact":"loading-indicator"} role="status" aria-live="polite">
    <span className="loading-spinner" aria-hidden="true"/>
    <span>{message}</span>
  </span>;
}
// One contract-generated read-only metric, not a hand-authored page or client-side sum.
function RelatedSumPanel({operation,identity,auth,child,revision=0}){
  const [revisionLocal,setRevisionLocal]=useState(0);
  const [state,setState]=useState({loading:true,value:null,error:""});
  const childName=child.view||label({name:child.entity.name});
  const aggregate=operation.behavior.detailSum??operation.behavior.relatedSum;
  const quantity=child.entity.fields.find(f=>f.name===aggregate.quantityField);
  const full=Boolean(operation.behavior.detailSum);
  const title=(full?"Total de todos los renglones · ":"Total activo · ")+childName;
  useEffect(()=>{
    const controller=new AbortController();
    setState({loading:true,value:null,error:""});
    authenticatedFetch(route(operation,identity),{
      headers:{Authorization:auth},signal:controller.signal
    }).then(async res=>{
      if(!res.ok)throw Error(res.status===403?"Sin permiso para consultar el resumen.":
        res.status===404?"El registro ya no existe.":"No se pudo cargar el resumen.");
      const payload=await res.json();
      if(!payload||typeof payload.totalUnits!=="string"||
        !/^\d{1,19}$/.test(payload.totalUnits))
        throw Error("El servicio devolvió un total inválido.");
      return BigInt(payload.totalUnits).toLocaleString("es-AR");
    }).then(value=>{if(!controller.signal.aborted)setState({loading:false,value,error:""});})
      .catch(error=>{
        if(!controller.signal.aborted)setState({loading:false,value:null,error:error.message});
      });
    return ()=>controller.abort();
  },[operation,identity,auth,revision,revisionLocal]);
  return <section className="related-summary" data-testid="related-sum-panel"
    aria-label={title}>
    <div className="related-summary-head">
      <div><h3>{title}</h3>
        <p className="related-summary-hint">{full?
          "Suma de todas las "+(quantity?fieldLabel(quantity).toLowerCase():"cantidades")+
          " de esta cabecera, calculada en el servidor.":
          "Suma de "+(quantity?fieldLabel(quantity).toLowerCase():"cantidades")+
          " con estado "+cellText(aggregate.activeState).toLowerCase()+"."}</p>
      </div>
      <button type="button" className="ghost" data-testid="related-sum-refresh"
        disabled={state.loading} onClick={()=>setRevisionLocal(x=>x+1)}>Actualizar total</button>
    </div>
    {state.loading?<div className="related-summary-loading"><LoadingIndicator compact message="Calculando total…"/></div>:
      state.error?<p role="alert" className="message error" data-testid="related-sum-error">{state.error}</p>:
      <div className="related-summary-value" role="status" aria-live="polite"
        data-testid="related-sum-value">{state.value}</div>}
  </section>;
}
// B13: generated read-side of a typed header/detail aggregate, using the existing
// child queryPage filter and explicit child read authority. Never fetch unscoped rows.
function DetailLinesPanel({child,operation,filter,identity,auth,editOps=[],parentGet,
  parentWrite=false,createOp,deleteOp,replaceOp,rowsField,maxRows=20,closeField,closeState,revision=0,
  onSaved,onParentLoaded}){
  const [offset,setOffset]=useState(0);
  const [retry,setRetry]=useState(0);
  const [editing,setEditing]=useState(null);
  const [draft,setDraft]=useState("");
  const [editError,setEditError]=useState("");
  const [saving,setSaving]=useState(false);
  const [appendOpen,setAppendOpen]=useState(false);
  const [appendValues,setAppendValues]=useState({});
  const [appendErrors,setAppendErrors]=useState({});
  const [deleteConfirm,setDeleteConfirm]=useState(null);
  const [conflict,setConflict]=useState(false);
  const [bulkDraft,setBulkDraft]=useState(null);
  const [bulkVersion,setBulkVersion]=useState(null);
  const [bulkConfirm,setBulkConfirm]=useState(false);
  const [bulkLoading,setBulkLoading]=useState(false);
  const [bulkErrors,setBulkErrors]=useState({});
  const [bulkError,setBulkError]=useState("");
  const versioned=Boolean(parentGet);
  const canAppend=versioned&&parentWrite&&Boolean(createOp);
  const canDelete=versioned&&parentWrite&&Boolean(deleteOp);
  const canReplace=versioned&&parentWrite&&Boolean(replaceOp)&&canAppend&&canDelete&&
    typeof rowsField==="string"&&rowsField.length>0;
  const createFields=child.entity.fields.filter(f=>f.name!==filter.field&&!f.ownerManaged&&
    !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&
    f.initial===undefined);
  const mutationHeaders=()=>versioned?{"If-Match":'"'+state.version+'"'}:{};
  const isVersionReady=()=>!versioned||!state.closed&&
    Number.isSafeInteger(state.version)&&state.version>=1;
  const [state,setState]=useState({busy:true,items:[],total:0,error:"",offset:0});
  const limit=7;
  const columns=child.entity.fields.filter(f=>!f.readCapability).filter(f=>
    f.name!==filter.field).slice(0,5);
  const quantity=columns.find(f=>f.type==="int32"&&f.min!==undefined&&f.min>=0);
  const writableEdits=editOps.filter(op=>op.behavior?.audit?.length===1&&
    child.entity.fields.some(f=>f.name===op.behavior.field&&
      (f.type==="string"||
        (f.type==="int32"&&(f.min??0)>=1&&f.max!==undefined))&&
      !f.reference&&!f.initial));
  const editOp=editing?.op;
  const editField=editOp?child.entity.fields.find(f=>f.name===editOp.behavior.field):null;
  async function saveLine(item){
    if(!editField||saving||conflict||!isVersionReady())return;
    const value=editField.type==="int32"?Number(draft):draft.trim();
    const valid=editField.type==="int32"?
      draft.trim()!==""&&/^(?:0|[1-9][0-9]*)$/.test(draft.trim())&&
      Number.isSafeInteger(value)&&value>=(editField.min??1)&&
      value<=(editField.max??1000000000):
      value.length>=(editField.minLength??1)&&
      value.length<=(editField.maxLength??255);
    if(!valid){
      setEditError("El valor no cumple los límites del contrato.");return;
    }
    setSaving(true);setEditError("");
    try{
      const response=await authenticatedFetch(route(editOp,item[child.entity.publicIdentity]),{
        method:"PATCH",headers:{Authorization:auth,"Content-Type":"application/json",...mutationHeaders()},
        body:JSON.stringify({[editField.name]:value,expected:item[editField.name]})
      });
      if(response.status===409){
        if(versioned)setConflict(true);
        throw Error(versioned?
          "La orden cambió desde tu última lectura. Actualizá antes de guardar.":
          "Otro usuario modificó el renglón. Actualizá antes de volver a editar.");
      }
      if(!response.ok)throw Error(
        response.status===403?"No tenés permiso para modificar este renglón.":
        "No se pudo actualizar el renglón.");
      setEditing(null);setDraft("");setRetry(n=>n+1);onSaved?.();
    }catch(error){setEditError(error.message);}
    finally{setSaving(false);}
  }
  async function appendLine(event){
    event.preventDefault();
    if(!canAppend||saving||conflict||!isVersionReady()||state.total>=maxRows)return;
    const errors=validateCreate(createFields,appendValues);
    setAppendErrors(errors);
    if(Object.keys(errors).length)return;
    setSaving(true);setEditError("");
    try{
      const response=await authenticatedFetch(createOp.path,{
        method:"POST",headers:{Authorization:auth,"Content-Type":"application/json",...mutationHeaders()},
        body:JSON.stringify({...normalizePayload(createFields,appendValues),[filter.field]:identity})
      });
      if(response.status===409){
        setConflict(true);throw Error("La orden cambió. Actualizá antes de agregar el renglón.");
      }
      if(!response.ok)throw Error(response.status===403?
        "No tenés permisos para agregar renglones.":"No se pudo agregar el renglón.");
      setAppendValues({});setAppendErrors({});setAppendOpen(false);
      setRetry(n=>n+1);onSaved?.();
    }catch(error){setEditError(error.message);}
    finally{setSaving(false);}
  }
  async function removeLine(item){
    if(!canDelete||saving||conflict||!isVersionReady()||state.total<=1)return;
    const key=item[child.entity.publicIdentity];
    setSaving(true);setEditError("");
    try{
      const response=await authenticatedFetch(route(deleteOp,key),{
        method:"DELETE",headers:{Authorization:auth,...mutationHeaders()}
      });
      if(response.status===409){
        setConflict(true);throw Error("La orden cambió o es su último renglón. Actualizá y revisá.");
      }
      if(!response.ok)throw Error(response.status===403?
        "No tenés permisos para eliminar el renglón.":"No se pudo eliminar el renglón.");
      setDeleteConfirm(null);setEditing(null);
      if(offset>0&&state.items.length===1)setOffset(n=>Math.max(0,n-limit));
      setRetry(n=>n+1);onSaved?.();
    }catch(error){setEditError(error.message);}
    finally{setSaving(false);}
  }
  const bulkIsStale=bulkDraft!==null&&bulkVersion!==state.version;
  async function loadBulkDraft(){
    if(!canReplace||saving||bulkLoading||state.busy||conflict||!isVersionReady())return;
    setBulkLoading(true);setBulkError("");setBulkErrors({});setBulkConfirm(false);
    const getDocument=async()=>{
      const response=await authenticatedFetch(route(parentGet,identity),{
        headers:{Authorization:auth}
      });
      if(!response.ok)throw Error("No se pudo comprobar la versión de la cabecera.");
      const data=await response.json();
      const etag=response.headers.get("ETag");
      if(!Number.isSafeInteger(data?.documentVersion)||data.documentVersion<1||
        etag!=='"'+data.documentVersion+'"')
        throw Error("El servidor devolvió una versión inconsistente.");
      if(closeField&&closeState&&data[closeField]===closeState)
        throw Error("El documento ya está cerrado.");
      return data.documentVersion;
    };
    try{
      const before=await getDocument();
      if(before!==state.version)throw Error("La orden cambió. Actualizá antes de editar en lote.");
      const q={limit:maxRows,offset:0,[filter.parameter]:String(identity)};
      const response=await authenticatedFetch(pageUrl(operation,q),{
        headers:{Authorization:auth}
      });
      if(!response.ok)throw Error("No se pudo cargar la colección completa.");
      const page=canonicalPage(operation,await response.json(),q);
      if(!page||!Number.isSafeInteger(page.total)||page.total<1||
        page.total>maxRows||!Array.isArray(page.items)||
        page.items.length!==page.total||
        page.items.some(item=>!item||item[filter.field]!==identity))
        throw Error("La consulta no devolvió la colección completa y acotada.");
      const after=await getDocument();
      if(after!==before)throw Error("La orden cambió durante la lectura. Actualizá antes de editar.");
      setBulkVersion(before);
      setBulkDraft(page.items.map(item=>Object.fromEntries(
        createFields.map(field=>[field.name,item[field.name]??""]))));
      setEditing(null);setAppendOpen(false);setDeleteConfirm(null);
    }catch(error){setBulkError(error.message);}
    finally{setBulkLoading(false);}
  }
  function bulkChange(index,name,value){
    setBulkDraft(old=>old.map((row,i)=>i===index?{...row,[name]:value}:row));
    setBulkConfirm(false);setBulkError("");
    setBulkErrors(old=>{
      const next={...old};delete next[index+"."+name];return next;
    });
  }
  function validateBulkDraft(){
    const errors={},ids=new Set();
    for(let i=0;i<bulkDraft.length;i++){
      const row=bulkDraft[i];
      const rowErrors=validateCreate(createFields,row);
      for(const [name,message] of Object.entries(rowErrors))errors[i+"."+name]=message;
      const key=String(row[child.entity.publicIdentity]??"").trim();
      if(key&&ids.has(key))errors[i+"."+child.entity.publicIdentity]="Identificador repetido.";
      ids.add(key);
    }
    setBulkErrors(errors);
    if(bulkDraft.length<1||bulkDraft.length>maxRows){
      setBulkError("La colección requiere entre 1 y "+maxRows+" renglones.");
      return false;
    }
    if(Object.keys(errors).length){
      setBulkError("Corregí los campos marcados antes de continuar.");return false;
    }
    setBulkError("");
    return true;
  }
  function previewBulkReplacement(event){
    event.preventDefault();
    if(!canReplace||saving||bulkLoading||conflict||bulkIsStale||!isVersionReady())return;
    if(validateBulkDraft())setBulkConfirm(true);
  }
  async function confirmBulkReplacement(){
    if(!bulkConfirm||!canReplace||saving||conflict||bulkIsStale||!isVersionReady())return;
    setSaving(true);setBulkError("");
    try{
      const payload={[rowsField]:bulkDraft.map(row=>normalizePayload(createFields,row))};
      const response=await authenticatedFetch(route(replaceOp,identity),{
        method:"PUT",headers:{Authorization:auth,"Content-Type":"application/json",
          "If-Match":'"'+bulkVersion+'"'},
        body:JSON.stringify(payload)
      });
      if(response.status===409){
        setConflict(true);
        throw Error("Otro usuario modificó la orden. Se conservó tu borrador, pero no se aplicó.");
      }
      if(!response.ok)throw Error(response.status===403?
        "No tenés permisos para reemplazar los renglones.":
        "No se aplicó el reemplazo. Revisá los datos y volvé a confirmar.");
      setBulkDraft(null);setBulkVersion(null);setBulkConfirm(false);setBulkErrors({});
      setOffset(0);setRetry(n=>n+1);onSaved?.();
    }catch(error){setBulkError(error.message);}
    finally{setSaving(false);}
  }
  useEffect(()=>{
    const controller=new AbortController();
    setState(old=>({...old,busy:true,error:""}));
    const query={limit,offset,[filter.parameter]:String(identity)};
    Promise.all([
      authenticatedFetch(pageUrl(operation,query),{
        headers:{Authorization:auth},signal:controller.signal
      }).then(async response=>{
        if(!response.ok)throw Error(response.status===403?
          "No tenés permiso para ver los renglones.":"No se pudieron consultar los renglones.");
        const result=canonicalPage(operation,await response.json(),query);
        if(!result||!Array.isArray(result.items)||
          !Number.isSafeInteger(result.total)||result.total<0||
          result.items.length>limit||
          result.items.some(item=>!item||item[filter.field]!==identity))
          throw Error("El servicio devolvió renglones fuera de la cabecera o de la página solicitada.");
        return result;
      }),
      versioned?authenticatedFetch(route(parentGet,identity),{
        headers:{Authorization:auth},signal:controller.signal
      }).then(async response=>{
        if(!response.ok)throw Error("No se pudo obtener la versión actual de la orden.");
        const data=await response.json();
        const etag=response.headers.get("ETag");
        if(!Number.isSafeInteger(data?.documentVersion)||data.documentVersion<1||
          etag!=='"'+data.documentVersion+'"')
          throw Error("El servicio devolvió una versión del documento inconsistente.");
        return data;
      }):Promise.resolve(null)
    ]).then(([result,parent])=>{
      if(!controller.signal.aborted){
        const version=parent?.documentVersion??null;
        const closed=Boolean(closeField&&closeState&&parent?.[closeField]===closeState);
        setState({busy:false,items:result.items,total:result.total,error:"",offset,version,closed});
        setConflict(false);
        if(parent)onParentLoaded?.(parent);
      }
    }).catch(error=>{
      if(!controller.signal.aborted)setState({
        busy:false,items:[],total:0,error:error.message,offset,version:null
      });
    });
    return ()=>controller.abort();
  },[child,operation,filter,identity,auth,offset,retry,parentGet,revision,closeField,closeState]);
  const pending=state.busy||state.offset!==offset;
  const subtotal=quantity?state.items.reduce((sum,item)=>sum+item[quantity.name],0):null;
  return <section className="details-section" aria-label="Renglones relacionados"
    data-testid="detail-lines-panel">
    <div className="related-summary-head">
      <div><h3>Renglones relacionados</h3>
        <p className="field-help">Consulta paginada de la cabecera seleccionada.</p>
      </div>
      <button type="button" className="ghost" disabled={pending||saving}
        onClick={()=>setRetry(n=>n+1)} data-testid="detail-lines-refresh">Actualizar</button>
    </div>
    {pending?<LoadingIndicator compact message="Cargando renglones…"/>:
      state.error?<p className="message error" role="alert" data-testid="detail-lines-error">{state.error}</p>:
      <>
        {versioned&&<p className="document-version" data-testid="detail-document-version"
          role="status">Versión del documento: <strong>{state.version}</strong></p>}
        {state.closed&&<p className="document-closed" data-testid="detail-document-closed"
          role="status">Documento cerrado · Solo consulta</p>}
        {conflict&&<div className="document-conflict" role="alert" data-testid="detail-version-conflict">
          <strong>Hay cambios de otra sesión.</strong>
          <p>Actualizá la orden, revisá los valores y volvé a confirmar tu operación.</p>
          <button type="button" className="ghost" data-testid="detail-conflict-refresh"
            disabled={saving} onClick={()=>setRetry(n=>n+1)}>Actualizar orden</button>
        </div>}
        {editError&&(!editing||conflict)&&<p role="alert" className="message error">{editError}</p>}
        <p data-testid="detail-lines-count" role="status">{state.total} renglones en total</p>
        {subtotal!==null&&<p data-testid="detail-lines-subtotal" className="field-help">
          Suma de {fieldLabel(quantity).toLowerCase()} en esta página: {subtotal.toLocaleString("es-AR")}
        </p>}
        <div className="scroll data-table-scroll" tabIndex={0} role="region" aria-label="Renglones relacionados">
          <table className="data-table"><thead><tr>{columns.map(field=>
            <th scope="col" key={field.name}>{fieldLabel(field)}</th>)}
            {(writableEdits.length>0||canDelete)&&<th scope="col">Acciones</th>}</tr></thead>
            <tbody>{state.items.map((item,index)=><tr key={String(item[child.entity.publicIdentity]??index)}>
              {columns.map(field=><td key={field.name}>{cellText(item[field.name])}</td>)}
              {(writableEdits.length>0||canDelete)&&<td>{editing?.key===item[child.entity.publicIdentity]?<>
                <label className="field"><span>{fieldLabel(editField)}</span>
                  <input data-testid="detail-inline-edit" value={draft}
                    type={editField.type==="int32"?"number":"text"}
                    min={editField.type==="int32"?editField.min:undefined}
                    max={editField.type==="int32"?editField.max:undefined}
                    step={editField.type==="int32"?1:undefined}
                    maxLength={editField.type==="string"?(editField.maxLength??255):undefined}
                    disabled={saving}
                    onChange={event=>setDraft(event.target.value)}/></label>
                {editError&&<p role="alert" className="message error">{editError}</p>}
                <button type="button" disabled={saving||conflict||!isVersionReady()} onClick={()=>saveLine(item)}>Guardar</button>
                <button type="button" className="ghost" disabled={saving}
                  onClick={()=>{setEditing(null);setEditError("");}}>Cancelar</button>
              </>:<div className="detail-edit-actions">{writableEdits.map(op=>{
                const field=child.entity.fields.find(f=>f.name===op.behavior.field);
                return <button type="button" className="ghost" key={op.name??op.path}
                  data-testid={"edit-detail-"+item[child.entity.publicIdentity]+
                    (writableEdits.length>1?"-"+field.name:"")}
                  disabled={saving||conflict||!isVersionReady()}
                  onClick={()=>{setEditing({key:item[child.entity.publicIdentity],op});
                    setDraft(String(item[field.name]??""));setEditError("");}}>
                  Editar {fieldLabel(field)}</button>;
              })}  {canDelete&&(deleteConfirm===item[child.entity.publicIdentity]?
                <span className="detail-delete-confirm">
                  <span>¿Eliminar este renglón?</span>
                  <button type="button" className="danger-button"
                    data-testid={"confirm-delete-detail-"+item[child.entity.publicIdentity]}
                    disabled={saving||conflict||state.total<=1||!isVersionReady()}
                    onClick={()=>removeLine(item)}>Eliminar</button>
                  <button type="button" className="ghost" disabled={saving}
                    onClick={()=>setDeleteConfirm(null)}>Cancelar</button>
                </span>:
                <button type="button" className="ghost"
                  data-testid={"delete-detail-"+item[child.entity.publicIdentity]}
                  disabled={saving||conflict||state.total<=1||!isVersionReady()}
                  onClick={()=>{setDeleteConfirm(item[child.entity.publicIdentity]);setEditError("");}}>
                  Eliminar</button>)}
                </div>}</td>}</tr>)}</tbody>
          </table>
        </div>
        {canReplace&&<div className="detail-bulk" data-testid="detail-bulk-panel">
          {bulkDraft===null?<div className="detail-bulk-intro">
            <div><h4>Edición completa de renglones</h4>
              <p className="field-help">Permite modificar varios renglones en una única operación.
                Se reemplaza la colección completa, no solamente esta página.</p></div>
            <button type="button" className="ghost" data-testid="bulk-open"
              disabled={saving||bulkLoading||pending||conflict||!isVersionReady()}
              onClick={loadBulkDraft}>
              {bulkLoading?"Cargando colección…":"Editar colección completa"}</button>
          </div>:<form noValidate data-testid="bulk-edit-form"
              onSubmit={previewBulkReplacement}>
            <h4>Reemplazo completo · versión {bulkVersion}</h4>
            <p className="field-help">Editá los renglones, agregá o quitá los necesarios y revisá
              todo antes de confirmar. Ningún cambio se guardará hasta la confirmación final.</p>
            {bulkIsStale&&<p className="message error" role="alert"
              data-testid="bulk-stale-warning">Este borrador pertenece a una versión anterior.
              Guardá los datos que necesites y descartá el borrador para volver a cargar.
              Nunca se fusionará automáticamente con los cambios de otra sesión.</p>}
            {bulkDraft.map((row,index)=><section key={index}
              className="detail-bulk-row" data-testid={"bulk-row-"+index}>
              <div className="detail-bulk-row-head"><strong>Renglón {index+1}</strong>
                <button type="button" className="ghost" data-testid={"bulk-remove-"+index}
                  disabled={saving||bulkLoading||bulkDraft.length===1}
                  onClick={()=>{
                    setBulkDraft(old=>old.filter((_,i)=>i!==index));
                    setBulkConfirm(false);setBulkErrors({});setBulkError("");
                  }}>Quitar</button></div>
              <div className="fields">{createFields.map(field=><FormField key={field.name}
                field={field} auth={auth}
                value={row[field.name]??(field.type==="int32"&&field.required?0:"")}
                validationError={bulkErrors[index+"."+field.name]}
                onChange={(name,value)=>bulkChange(index,name,value)}
              />)}</div>
            </section>)}
            <button type="button" className="ghost" data-testid="bulk-add"
              disabled={saving||bulkLoading||bulkDraft.length>=maxRows}
              onClick={()=>{
                setBulkDraft(old=>[...old,Object.fromEntries(createFields.map(field=>[
                  field.name,field.type==="int32"&&field.required?0:""]))]);
                setBulkConfirm(false);setBulkError("");setBulkErrors({});
              }}>Agregar renglón</button>
            <p className="field-help">{bulkDraft.length} de {maxRows} renglones.</p>
            <div className="modal-actions">
              <button type="button" className="ghost" data-testid="bulk-discard"
                disabled={saving} onClick={()=>{
                  setBulkDraft(null);setBulkVersion(null);setBulkConfirm(false);
                  setBulkErrors({});setBulkError("");
                }}>Descartar borrador</button>
              {!bulkConfirm&&<button type="submit" data-testid="bulk-review"
                disabled={saving||bulkLoading||conflict||bulkIsStale||!isVersionReady()}>
                Revisar reemplazo</button>}
            </div>
            {bulkConfirm&&<div className="detail-bulk-confirm" role="group"
                aria-label="Confirmación del reemplazo" data-testid="bulk-confirm-panel">
              <strong>Confirmar reemplazo de toda la colección</strong>
              <p>Se eliminarán los renglones anteriores y se guardarán exactamente
                {bulkDraft.length} renglones nuevos. La operación es atómica y auditada.
                La versión {bulkVersion} debe seguir vigente.</p>
              <div className="modal-actions">
                <button type="button" className="ghost" disabled={saving}
                  onClick={()=>setBulkConfirm(false)}>Volver a editar</button>
                <button type="button" className="danger-button" data-testid="bulk-confirm"
                  disabled={saving||conflict||bulkIsStale||!isVersionReady()}
                  onClick={confirmBulkReplacement}>
                  {saving?"Reemplazando…":"Confirmar reemplazo"}</button>
              </div>
            </div>}
          </form>}
          {bulkError&&<p role="alert" className="message error" data-testid="bulk-error">
            {bulkError}</p>}
        </div>}
        {state.total===0&&<p className="field-help">Esta cabecera todavía no tiene renglones.</p>}
        {canAppend&&<div className="detail-append">
          {!appendOpen?<button type="button" className="ghost" data-testid="detail-append-open"
            disabled={saving||conflict||state.total>=maxRows||!isVersionReady()}
            onClick={()=>{setAppendOpen(true);setEditError("");}}>
            Agregar renglón</button>:
            <form noValidate data-testid="detail-append-form" onSubmit={appendLine}>
              <h4>Nuevo renglón</h4>
              <div className="fields">{createFields.map(field=><FormField key={field.name}
                field={field} auth={auth} value={appendValues[field.name]??(
                  field.type==="int32"&&field.required?0:"")}
                validationError={appendErrors[field.name]}
                onChange={(name,value)=>{
                  setAppendValues(old=>({...old,[name]:value}));
                  setAppendErrors(old=>{const next={...old};delete next[name];return next;});
                }}/>)}</div>
              <div className="modal-actions">
                <button type="button" className="ghost" disabled={saving}
                  onClick={()=>{setAppendOpen(false);setAppendErrors({});setEditError("");}}>Cancelar</button>
                <button type="submit" data-testid="detail-append-submit"
                  disabled={saving||conflict||!isVersionReady()||state.total>=maxRows}>
                  {saving?"Guardando…":"Guardar renglón"}</button>
              </div>
            </form>}
          <p className="field-help">{state.total} de {maxRows} renglones permitidos.</p>
        </div>}
        <div className="modal-actions">
          <button type="button" className="ghost" data-testid="detail-lines-prev"
            disabled={saving||offset===0} onClick={()=>{setEditing(null);setOffset(n=>Math.max(0,n-limit));}}>Anterior</button>
          <span role="status">{state.total?offset+1:0}–{Math.min(offset+state.items.length,state.total)} de {state.total}</span>
          <button type="button" className="ghost" data-testid="detail-lines-next"
            disabled={saving||offset+limit>=state.total} onClick={()=>{setEditing(null);setOffset(n=>n+limit);}}>Siguiente</button>
        </div>
      </>}
  </section>;
}
// All money math in this UX stays base-10 BigInt. Never use Number/parseFloat
// for a financial preview, even in a read-only display.
function signedAdjustmentUnits(raw,scale){
  if(typeof raw!=="string"||!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(raw))return null;
  const [whole,fraction=""]=raw.split(".");
  if(fraction.length>scale)return null;
  return BigInt(whole+fraction.padEnd(scale,"0"));
}
function signedAdjustmentString(units,scale){
  const neg=units<0n?"-":"",digits=(units<0n?-units:units).toString();
  if(scale===0)return neg+digits;
  const padded=digits.padStart(scale+1,"0");
  return neg+padded.slice(0,-scale)+"."+padded.slice(-scale);
}
// S2c-1b2: intentionally no generic PATCH, no client-supplied actor or parent
// balance, no auto-submit after a preview read. Every write is an explicit
// confirmation, while PostgreSQL still rechecks balance inside its transaction.
function ExactAdjustmentComposer({operation,reconciliation,lookupOperation,identity,auth,report,amountField,onApplied,onRefresh,adjustmentId,onNewAdjustmentId}){
  const [open,setOpen]=useState(false);
  const [direction,setDirection]=useState("decrease");
  const [amount,setAmount]=useState("");
  const [reason,setReason]=useState("");
  const [confirmed,setConfirmed]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [needsRefresh,setNeedsRefresh]=useState(false);
  const [lastAttempt,setLastAttempt]=useState(null);
  const [resolved,setResolved]=useState(false);
  const scale=amountField?.decimal?.scale;
  const precision=amountField?.decimal?.precision;
  const current=Number.isInteger(scale)?signedAdjustmentUnits(report?.openingBalance,scale):null;
  const available=Number.isInteger(scale)?signedAdjustmentUnits(report?.available,scale):null;
  const limit=Number.isInteger(scale)?signedAdjustmentUnits(
    direction==="decrease"?report?.maxSafeDecrease:report?.maxSafeIncrease,scale):null;
  const magnitude=Number.isInteger(scale)?signedAdjustmentUnits(amount.trim(),scale):null;
  const delta=direction==="decrease"?-(magnitude??0n):(magnitude??0n);
  const candidate=current!==null?current+delta:null;
  const nextAvailable=available!==null?available+delta:null;
  const wellFormed=Number.isInteger(scale)&&scale>=0&&Number.isInteger(precision)&&
    magnitude!==null&&magnitude>0n&&limit!==null&&magnitude<=limit&&
    magnitude.toString().length<=precision&&
    reason.trim().length>=12&&reason.trim().length<=240&&
    report?.balanced===true&&report?.adjustmentPreviewEligible===true;
  function change(updater){if(needsRefresh)return;updater();setConfirmed(null);setError("");setNotice("");}
  async function preview(event){
    event.preventDefault();
    if(busy||needsRefresh)return;
    if(!wellFormed){setError("Revisá el importe, el motivo y el límite disponible.");return;}
    setBusy(true);setError("");
    try{
      const response=await authenticatedFetch(route(reconciliation,identity),{
        headers:{Authorization:auth}
      });
      if(!response.ok)throw Error("No se pudo verificar la conciliación actual.");
      const latest=await response.json();
      if(!latest.balanced||!latest.adjustmentPreviewEligible||
        ["openingBalance","available","postedTotal","reversedTotal","postingCount","adjustmentCount","maxSafeDecrease","maxSafeIncrease"]
          .some(k=>latest[k]!==report[k]))
        throw Error("Los cargos o cobros cambiaron. Actualizá la conciliación antes de continuar.");
      const freshLimit=signedAdjustmentUnits(direction==="decrease"?
        latest.maxSafeDecrease:latest.maxSafeIncrease,scale);
      if(freshLimit===null||magnitude>freshLimit)
        throw Error("El importe supera el máximo permitido actualmente.");
      setConfirmed({expectedOpening:latest.openingBalance,
        expectedAvailable:latest.available,expectedPostingCount:latest.postingCount,
        expectedReversedTotal:latest.reversedTotal,expectedAdjustmentCount:latest.adjustmentCount,
        delta:signedAdjustmentString(delta,scale),
        before:latest.openingBalance,after:signedAdjustmentString(candidate,scale),
        available:latest.available,afterAvailable:signedAdjustmentString(nextAvailable,scale),
        reason:reason.trim(),adjustmentId});
    }catch(e){setError(e.message);setConfirmed(null);}
    finally{setBusy(false);}
  }
  async function apply(){
    if(!confirmed||busy||needsRefresh)return;
    setLastAttempt({...confirmed});setResolved(false);
    setBusy(true);setError("");
    try{
      const response=await authenticatedFetch(route(operation,identity),{
        method:"POST",headers:{Authorization:auth,"Content-Type":"application/json"},
        body:JSON.stringify({adjustmentId:confirmed.adjustmentId,
          delta:confirmed.delta,reason:confirmed.reason,
          expectedOpening:confirmed.expectedOpening,expectedAvailable:confirmed.expectedAvailable,
          expectedPostingCount:confirmed.expectedPostingCount,
          expectedReversedTotal:confirmed.expectedReversedTotal,
          expectedAdjustmentCount:confirmed.expectedAdjustmentCount})
      });
      if(!response.ok){
        if(response.status===409)throw Error(
          "Conflicto: la orden cambió o este identificador ya se utilizó. "+
          "Actualizá la conciliación; no se reintentó automáticamente.");
        if(response.status===403)throw Error("No tenés permiso para ajustar este importe.");
        if(response.status===401)throw Error("La sesión caducó. Volvé a iniciar sesión.");
        if(response.status===400)throw Error("El servidor rechazó el importe o el motivo.");
        throw Error("No se pudo confirmar el ajuste. Verificá la orden antes de reintentar.");
      }
      const saved=await response.json();
      setNotice("Ajuste aplicado y auditado.");
      setAmount("");setReason("");setConfirmed(null);setOpen(false);
      setLastAttempt(null);onNewAdjustmentId?.();
      onApplied?.(saved);
    }catch(e){setNeedsRefresh(true);setError(e.message);setConfirmed(null);}
    finally{setBusy(false);}
  }
  async function checkCommittedOutcome(){
    if(!lookupOperation||!lastAttempt||busy)return;
    setBusy(true);setError("");
    try{
      const response=await authenticatedFetch(
        adjustmentOutcomeRoute(lookupOperation,identity,lastAttempt.adjustmentId),
        {headers:{Authorization:auth},cache:"no-store"});
      if(response.status===404)throw Error(
        "No se observó un ajuste confirmado con este identificador. "+
        "Eso no prueba que sea seguro reenviarlo; verificá el estado antes de otra revisión.");
      if(response.status===403)throw Error("No tenés permiso para consultar esta corrección.");
      if(response.status===401)throw Error("La sesión caducó. Volvé a iniciar sesión.");
      if(!response.ok)throw Error("No se pudo consultar el resultado. No reintentes automáticamente.");
      const found=await response.json();
      if(found.status!=="committed"||found.adjustmentId!==lastAttempt.adjustmentId||
        found.reason!==lastAttempt.reason||
        signedAdjustmentUnits(found.delta,scale)!==
          signedAdjustmentUnits(lastAttempt.delta,scale))
        throw Error("El movimiento encontrado no coincide con el ajuste revisado. "+
          "Se requiere investigación manual antes de continuar.");
      setResolved(true);
      setNotice("Movimiento confirmado en el registro inmutable. No se volvió a enviar el ajuste.");
      onNewAdjustmentId?.();
    }catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <section className="exact-adjustment-composer" data-testid="exact-adjustment-composer"
    aria-label="Corrección autorizada de importe">
    <div className="related-summary-head"><div><h4>Corrección autorizada</h4>
      <p className="related-summary-hint">Se registra un movimiento nuevo, sin cambiar los cargos originales.</p>
    </div><button type="button" className="ghost" data-testid="exact-adjustment-toggle"
      disabled={busy} aria-expanded={open} onClick={()=>change(()=>setOpen(v=>!v))}>
      {open?"Cerrar":"Crear ajuste"}</button></div>
    {notice&&<p role="status" className="message">{notice}</p>}
    {error&&<p role="alert" className="message error" data-testid="exact-adjustment-error">{error}</p>}
    {needsRefresh&&<div data-testid="exact-adjustment-refresh-required">
      <p className="related-summary-hint">La confirmación anterior ya no es válida.
        No se reintentará el ajuste automáticamente.</p>
      {lookupOperation&&lastAttempt&&!resolved&&
        <button type="button" className="ghost" data-testid="exact-adjustment-check-outcome"
          disabled={busy} onClick={checkCommittedOutcome}>
          {busy?"Consultando…":"Consultar si el ajuste quedó registrado"}
        </button>}
      {resolved&&<p role="status" data-testid="exact-adjustment-outcome-committed">
        Ajuste confirmado en el registro; no se realizó otro POST.
      </p>}
      <button type="button" className="ghost" data-testid="exact-adjustment-recover"
        disabled={busy} onClick={()=>onRefresh?.()}>Actualizar conciliación y revisar de nuevo</button>
    </div>}
    {open&&(!report?.balanced||!report?.adjustmentPreviewEligible)?
      <p className="message error" role="alert" data-testid="exact-adjustment-locked">
        No se puede ajustar: revisá la conciliación o los límites de la orden.
      </p>:null}
    {open&&!needsRefresh&&report?.balanced&&report?.adjustmentPreviewEligible&&
      <form className="exact-adjustment-form" data-testid="exact-adjustment-form" onSubmit={preview}>
        <div className="field">
          <label htmlFor="exact-adjustment-direction">Tipo de corrección</label>
          <select id="exact-adjustment-direction" data-testid="exact-adjustment-direction"
            disabled={busy} value={direction}
            onChange={e=>change(()=>setDirection(e.target.value))}>
            <option value="decrease">Reducir el cargo</option>
            <option value="increase">Aumentar el cargo</option>
          </select>
        </div>
        <div className="field"><label htmlFor="exact-adjustment-amount">Importe positivo (exacto)</label>
          <input id="exact-adjustment-amount" data-testid="exact-adjustment-amount"
            type="text" inputMode="decimal" autoComplete="off" disabled={busy}
            value={amount} placeholder={scale===2?"0.00":"Importe"}
            onChange={e=>change(()=>setAmount(e.target.value))}/>
          <small className="related-summary-hint">Máximo disponible: {direction==="decrease"?
            report.maxSafeDecrease:report.maxSafeIncrease}. No se aceptan redondeos.</small>
        </div>
        <div className="field"><label htmlFor="exact-adjustment-reason">Motivo auditable</label>
          <textarea id="exact-adjustment-reason" data-testid="exact-adjustment-reason"
            minLength={12} maxLength={240} rows={3} disabled={busy} value={reason}
            onChange={e=>change(()=>setReason(e.target.value))}
            placeholder="Describí por qué se modifica el cargo original."/>
        </div>
        {!confirmed?
          <button type="submit" data-testid="exact-adjustment-review" disabled={busy||!wellFormed}>
            {busy?"Verificando…":"Revisar impacto y confirmar"}</button>:
          <section className="exact-adjustment-confirmation" data-testid="exact-adjustment-confirmation"
            role="group" aria-label="Confirmar impacto financiero">
            <p>Esta operación agregará un movimiento firmado e inmutable.</p>
            <dl className="ledger-values">
              <dt>Ajuste</dt><dd data-testid="exact-adjustment-delta">{confirmed.delta}</dd>
              <dt>Total anterior</dt><dd>{confirmed.before}</dd>
              <dt>Nuevo total</dt><dd data-testid="exact-adjustment-after">{confirmed.after}</dd>
              <dt>Saldo anterior</dt><dd>{confirmed.available}</dd>
              <dt>Nuevo saldo disponible</dt><dd>{confirmed.afterAvailable}</dd>
              <dt>Motivo</dt><dd>{confirmed.reason}</dd>
            </dl>
            <div className="exact-adjustment-actions">
              <button type="button" className="ghost" disabled={busy}
                data-testid="exact-adjustment-cancel" onClick={()=>setConfirmed(null)}>Volver</button>
              <button type="button" disabled={busy} data-testid="exact-adjustment-confirm"
                onClick={apply}>{busy?"Aplicando…":"Aplicar ajuste definitivo"}</button>
            </div>
          </section>}
        <p className="related-summary-hint">La verificación es preliminar: el servidor comprueba
          otra vez los cobros y el saldo antes de registrar el movimiento. No constituye una
          devolución, nota de crédito fiscal ni liquidación bancaria.</p>
      </form>}
  </section>;
}
function LedgerReconciliationPanel({operation,identity,auth,child,revision=0,adjustmentOperation,lookupOperation,adjustmentField,onApplied}){
  const [local,setLocal]=useState(0);
  const [adjustmentId,setAdjustmentId]=useState(()=>crypto.randomUUID());
  const [state,setState]=useState({loading:true,data:null,error:""});
  useEffect(()=>{
    const controller=new AbortController();
    setState({loading:true,data:null,error:""});
    authenticatedFetch(route(operation,identity),{headers:{Authorization:auth},signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error(response.status===403?"Sin permisos para conciliar.":
          response.status===404?"El registro ya no existe.":"No se pudo conciliar el saldo.");
        const data=await response.json();
        if(!data||typeof data.balanced!=="boolean"||
          !["openingBalance","available","postedTotal","reversedTotal","expectedAvailable","difference","postingCount",
            ...(operation.behavior?.reconcileExact?.adjustmentJournal?["adjustmentCount"]:[]),
            ...(operation.behavior?.reconcileExact?.unverifiedProofField?
              ["unverifiedPostedTotal","unverifiedPostingCount"]:[])].every(key=>
            typeof data[key]==="string"&&/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(data[key])))
          throw Error("El servidor devolvió una conciliación inválida.");
        if(operation.behavior?.reconcileExact?.adjustmentPreview&&
          (typeof data.adjustmentPreviewEligible!=="boolean"||
           !["maxSafeDecrease","maxSafeIncrease"].every(name=>
             typeof data[name]==="string"&&/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(data[name]))))
          throw Error("La vista previa de ajustes no es válida.");
        return data;
      }).then(data=>{if(!controller.signal.aborted)setState({loading:false,data,error:""});})
        .catch(error=>{if(!controller.signal.aborted)setState({loading:false,data:null,error:error.message});});
    return ()=>controller.abort();
  },[operation,identity,auth,revision,local]);
  const report=state.data;
  return <section className="related-summary" data-testid="ledger-reconciliation" aria-label="Conciliación de saldo">
    <div className="related-summary-head"><div><h3>Conciliación del saldo</h3>
      <p className="related-summary-hint">Comparación exacta con los movimientos de {child.view||child.entity.name}.</p>
    </div><button type="button" className="ghost" data-testid="ledger-reconciliation-refresh"
      disabled={state.loading} onClick={()=>setLocal(x=>x+1)}>Actualizar</button></div>
    {state.loading?<LoadingIndicator compact message="Conciliando saldo…"/>:
      state.error?<p role="alert" className="message error" data-testid="ledger-reconciliation-error">{state.error}</p>:
      <div><p role={report.balanced?"status":"alert"} data-testid="ledger-reconciliation-status"
        className={report.balanced?"message":"message error"}>
        {report.balanced?"Saldo conciliado.":"Desvío detectado. Revisá los movimientos y el saldo."}</p>
        <dl className="ledger-values">{[
          ["Saldo inicial",report.openingBalance],["Saldo registrado",report.available],
          ["Cargos vigentes",report.postedTotal],["Cargos revertidos",report.reversedTotal],
          ["Saldo esperado",report.expectedAvailable],["Diferencia",report.difference],
          ["Movimientos",report.postingCount]
        ].map(([name,value])=><React.Fragment key={name}><dt>{name}</dt><dd>{value}</dd></React.Fragment>)}</dl>
        {operation.behavior?.reconcileExact?.unverifiedProofField&&
          <section data-testid="external-proof-boundary" aria-label="Cobros sin verificación externa">
            <h4>Verificación externa pendiente</h4>
            <dl className="ledger-values">
              <dt>Cobros internos sin constancia externa</dt>
              <dd data-testid="unverified-posted-total">{report.unverifiedPostedTotal}</dd>
              <dt>Movimientos sin constancia externa</dt>
              <dd data-testid="unverified-posting-count">{report.unverifiedPostingCount}</dd>
            </dl>
            <p className="related-summary-hint">
              La cobertura de la orden es interna. No acredita liquidación de tarjeta,
              transferencia bancaria ni devolución de un proveedor.
            </p>
          </section>}
        {operation.behavior?.reconcileExact?.adjustmentPreview&&
          <section data-testid="exact-adjustment-preview" aria-label="Vista previa de ajustes" className="related-summary">
            <h4>Vista previa de ajustes</h4>
            {report.adjustmentPreviewEligible?
              <dl className="ledger-values">
                <dt>Máxima reducción aritmética</dt><dd data-testid="max-safe-decrease">{report.maxSafeDecrease}</dd>
                <dt>Máximo aumento aritmético</dt><dd data-testid="max-safe-increase">{report.maxSafeIncrease}</dd>
              </dl>:
              <p data-testid="adjustment-preview-unavailable" role="status">
                No disponible: conciliación inconsistente o límite de renglones alcanzado.
              </p>}
            <p className="related-summary-hint">
              Solo cálculo informativo. No autoriza ni aplica cambios de precios.
              Cualquier ajuste deberá volver a validar cobros, permisos y saldo.
            </p>
          </section>}
        {adjustmentOperation&&report.balanced&&<ExactAdjustmentComposer
          operation={adjustmentOperation} reconciliation={operation} lookupOperation={lookupOperation} identity={identity}
          auth={auth} report={report} amountField={adjustmentField} onApplied={onApplied}
          onRefresh={()=>setLocal(x=>x+1)} adjustmentId={adjustmentId}
          onNewAdjustmentId={()=>setAdjustmentId(crypto.randomUUID())}/>}
      </div>}
  </section>;
}
function ShapeInputs({shape,value,path,onChange}){
  const put=(name,next)=>onChange({...(value??{}),[name]:next});
  return <div className="fields structured-fields">{shape.map(s=>{
    const id=path+"."+s.name,current=value?.[s.name],fixed=s.required&&!s.nullable;
    if(s.type==="object"){
      const included=current!==null&&current!==undefined;
      return <fieldset key={s.name} className="field structured-field" data-testid={"create-"+id} tabIndex={-1}>
        <legend>{label(s)}{fixed?" *":""}</legend>
        {!fixed&&<label className="structured-include"><input type="checkbox" data-testid={"include-"+id} checked={included}
          onChange={event=>put(s.name,event.target.checked?emptyShape(s.shape):s.nullable?null:undefined)}/>Incluir {label(s).toLowerCase()}</label>}
        {(included||fixed)&&<ShapeInputs shape={s.shape} value={current??{}} path={id} onChange={next=>put(s.name,next)}/>}
      </fieldset>;
    }
    if(s.type==="boolean")return <label key={s.name} className="field structured-include">
      <input type="checkbox" data-testid={"create-"+id} checked={current===true} onChange={event=>put(s.name,event.target.checked)}/>{label(s)}</label>;
    if(s.choices?.length)return <label key={s.name} className="field"><span>{label(s)}{s.required?" *":""}</span>
      <select data-testid={"create-"+id} value={current??""} onChange={event=>put(s.name,event.target.value)}>
        <option value="">Seleccionar</option>
        {s.choices.map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select></label>;
    return <label key={s.name} className="field"><span>{label(s)}{s.required?" *":""}</span>
      <input data-testid={"create-"+id} type={s.type==="int32"?"number":"text"} maxLength={s.maxLength??undefined}
        min={s.min??undefined} max={s.max??undefined} value={current??""} onChange={event=>put(s.name,event.target.value)}/></label>;
  })}</div>;
}
function StructuredInput({field,value,onChange,required,validationError,fieldId,descriptionIds}){
  const errorNode=validationError&&<span id={fieldId+"-error"} className="field-hint error" role="alert">{validationError}</span>;
  const help=field.uiHelp&&<span id={fieldId+"-hint"} className="field-hint field-help-copy">{field.uiHelp}</span>;
  if(field.type==="list"){
    const hint=(field.items.choices?.length?"Opciones: "+field.items.choices.map(choice=>choice.label).join(", ")+". ":"")+
      "Separá los elementos con comas"+(field.maxItems!==undefined?" (máximo "+field.maxItems+")":"")+".";
    return <label className="field">
      <span id={fieldId}>{fieldLabel(field)}{required?" *":""}</span>
      <input data-testid={"create-"+field.name} type="text" aria-labelledby={fieldId} aria-invalid={Boolean(validationError)}
        aria-describedby={[fieldId+"-items",descriptionIds].filter(Boolean).join(" ")}
        value={Array.isArray(value)?value.join(", "):value??""} onChange={event=>onChange(field.name,event.target.value)}/>
      <span id={fieldId+"-items"} className="field-hint field-help-copy">{hint}</span>
      {help}{errorNode}
    </label>;
  }
  const fixed=required&&!field.nullable,included=value!==null&&value!==undefined&&value!=="";
  return <fieldset className="field structured-field" data-testid={"create-"+field.name} tabIndex={-1}
    aria-invalid={Boolean(validationError)} aria-describedby={descriptionIds}>
    <legend>{fieldLabel(field)}{fixed?" *":""}</legend>
    {!fixed&&<label className="structured-include"><input type="checkbox" data-testid={"include-"+field.name} checked={included}
      onChange={event=>onChange(field.name,event.target.checked?emptyShape(field.shape):field.nullable?null:"")}/>Incluir {fieldLabel(field).toLowerCase()}</label>}
    {(included||fixed)&&<ShapeInputs shape={field.shape} value={included?value:{}} path={field.name} onChange={next=>onChange(field.name,next)}/>}
    {help}{errorNode}
  </fieldset>;
}
function FormField({field:declaredField,value:rawValue,onChange,choices,referenceState,pickerOpen=false,onPickerOpenChange,validationError,auth,onReferenceResolve,required=declaredField.required,conditionallyRequired=false}){
  const field=withBooleanChoices(declaredField);
  const value=declaredField.type==="boolean"&&typeof rawValue==="boolean"?String(rawValue):rawValue;
  const fieldId=React.useId();
  const descriptionIds=[field.uiHelp?fieldId+"-hint":null,validationError?fieldId+"-error":null].filter(Boolean).join(" ")||undefined;
  if(isStructuredField(declaredField))return <StructuredInput field={declaredField} value={rawValue} onChange={onChange} required={required}
    validationError={validationError} fieldId={fieldId} descriptionIds={descriptionIds}/>;
  if(field.reference){
    const state=referenceState?.state??"loading";
    const blocked=state!=="ready"&&state!=="paged";
    const title=fieldLabel(field);
    const targetLabel=referenceState?.resourceLabel??label({name:field.reference.target});
    if(state==="typed")return <label className="field">
      <span id={fieldId}>{title}{required?" *":""}</span>
      <input data-testid={"create-"+field.name} type="text" value={value??""} required={required}
        autoComplete="off" spellCheck={false} maxLength={field.maxLength} aria-invalid={Boolean(validationError)}
        aria-describedby={[fieldId+"-typed",descriptionIds].filter(Boolean).join(" ")}
        onChange={e=>onChange(field.name,e.target.value)}/>
      <span id={fieldId+"-typed"} className="field-hint">Escribilo tal cual; se comprueba al guardar.</span>
      {field.uiHelp&&<span id={fieldId+"-hint"} className="field-hint field-help-copy">{field.uiHelp}</span>}
      {validationError&&<span id={fieldId+"-error"} className="field-hint error" role="alert">{validationError}</span>}
    </label>;
    if(state==="paged")return <div className="field relation-field">
      <span className="field-label" id={fieldId}>{title}{required?" *":""}</span>
      <PagedReferencePicker field={field} value={value} onChange={onChange} onResolve={onReferenceResolve}
        target={referenceState.target} auth={auth} choices={choices??[]}
        pickerOpen={pickerOpen} onPickerOpenChange={onPickerOpenChange}
        validationError={validationError} title={title} labelId={fieldId} descriptionIds={descriptionIds}/>
      {field.uiHelp&&<span id={fieldId+"-hint"} className="field-hint field-help-copy">{field.uiHelp}</span>}
      {validationError&&<span id={fieldId+"-error"} className="field-hint error" role="alert">{validationError}</span>}
    </div>;
    return <div className="field relation-field">
      <span className="field-label" id={fieldId}>{title}{required?" *":""}</span>
      <Select.Root name={field.name} value={value??""} open={pickerOpen}
        onOpenChange={onPickerOpenChange} onValueChange={next=>onChange(field.name,next)}
        required={required} disabled={blocked}>
        <Select.Trigger data-testid={"create-"+field.name} data-selected-key={value??""}
          className="relation-trigger" aria-labelledby={fieldId} aria-busy={state==="loading"} aria-invalid={Boolean(validationError)} aria-describedby={descriptionIds}>
          <Select.Value placeholder={state==="loading"?"Preparando opciones…":"Seleccionar "+title.toLowerCase()}/>
          <Select.Icon className="relation-chevron" aria-hidden="true">⌄</Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content className="relation-dropdown" position="popper" sideOffset={5} collisionPadding={12}>
            <Select.ScrollUpButton className="relation-scroll-button" aria-label="Desplazar opciones hacia arriba">⌃</Select.ScrollUpButton>
            <Select.Viewport className="relation-options">
              {(choices??[]).map(item=>
                <Select.Item className="relation-option" key={item.key} value={String(item.key)}>
                  <div className="relation-option-main">
                    <Select.ItemText>{item.displayName??String(item.key)}</Select.ItemText>
                    {item.displayName&&String(item.displayName)!==String(item.key)&&
                      <span className="relation-option-code" aria-hidden="true">{item.key}</span>}
                  </div>
                  <Select.ItemIndicator className="relation-option-check" aria-hidden="true">✓</Select.ItemIndicator>
                </Select.Item>
              )}
            </Select.Viewport>
            <Select.ScrollDownButton className="relation-scroll-button" aria-label="Desplazar opciones hacia abajo">⌄</Select.ScrollDownButton>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
      {state==="loading"&&<LoadingIndicator message={"Cargando "+targetLabel.toLowerCase()+"…"} compact/>}
      {state==="empty"&&<span className="field-hint" role="status">
        Primero creá un registro de {targetLabel}.
      </span>}
      {field.uiHelp&&<span id={fieldId+"-hint"} className="field-hint field-help-copy">{field.uiHelp}</span>}
      {validationError&&<span id={fieldId+"-error"} className="field-hint error" role="alert">{validationError}</span>}
      {state==="error"&&<span className="field-hint error" role="alert">
        {referenceState?.message??"No se pudieron cargar las opciones relacionadas."}
      </span>}
    </div>;
  }
  if(field.choices?.length)return <div className="field relation-field">
    <span className="field-label" id={fieldId}>{fieldLabel(field)}{required?" *":""}</span>
    <Select.Root value={value??""} onValueChange={next=>onChange(field.name,next)}
      open={pickerOpen} onOpenChange={onPickerOpenChange} required={required}>
      <Select.Trigger className="relation-trigger" data-testid={"create-"+field.name}
        aria-labelledby={fieldId} aria-describedby={descriptionIds} aria-invalid={Boolean(validationError)}>
        <Select.Value placeholder={"Seleccionar "+fieldLabel(field).toLowerCase()}/>
        <Select.Icon className="relation-chevron" aria-hidden="true">⌄</Select.Icon>
      </Select.Trigger>
      <Select.Portal><Select.Content className="relation-dropdown" position="popper" sideOffset={5}
        collisionPadding={12}><Select.Viewport className="relation-options">
        {field.choices.map(choice=><Select.Item className="relation-option"
          key={choice.value} value={choice.value}>
          <Select.ItemText>{choice.label}</Select.ItemText>
          <Select.ItemIndicator className="relation-option-check" aria-hidden="true">✓</Select.ItemIndicator>
        </Select.Item>)}
      </Select.Viewport></Select.Content></Select.Portal>
    </Select.Root>
    {field.uiHelp&&<span id={fieldId+"-hint"} className="field-hint field-help-copy">{field.uiHelp}</span>}
    {validationError&&<span id={fieldId+"-error"} className="field-hint error" role="alert">{validationError}</span>}
  </div>;
  return <label className={"field"+(field.uiControl==="textarea"?" field-multiline":"")}>
    <span id={fieldId}>{label(field)}{required?" *":""}</span>
    {field.uiControl==="textarea"?
      <textarea data-testid={"create-"+field.name} rows={3} required={required}
        placeholder={field.uiPlaceholder??undefined} maxLength={field.maxLength??undefined}
        aria-labelledby={fieldId} aria-invalid={Boolean(validationError)} aria-describedby={descriptionIds}
        value={value??""} onChange={event=>onChange(field.name,event.target.value)}/>:
      <input data-testid={"create-"+field.name} type={isClockControl(field.uiControl)?"time":field.type==="int32"?"number":isMonthField(field)?"month":"text"}
        inputMode={field.type==="decimal"?"decimal":undefined} autoComplete={field.type==="decimal"?"off":undefined} required={required}
        aria-labelledby={fieldId} aria-invalid={Boolean(validationError)} aria-describedby={descriptionIds}
        placeholder={field.uiPlaceholder??(field.type==="utcDateTime"?"AAAA-MM-DD HH:MM":undefined)}
        min={isClockControl(field.uiControl)?clockInput(field.uiControl,field.min):field.min??undefined}
        max={isClockControl(field.uiControl)?clockInput(field.uiControl,field.max):field.max??undefined}
        maxLength={field.maxLength??undefined}
        value={isClockControl(field.uiControl)?clockInput(field.uiControl,value):value??""} readOnly={field.initial!==undefined}
        onChange={event=>onChange(field.name,isClockControl(field.uiControl)?clockWire(field.uiControl,event.target.value):event.target.value)}/>}
    {field.uiHelp&&<span id={fieldId+"-hint"} className="field-hint field-help-copy">{field.uiHelp}</span>}
    {conditionallyRequired&&<span className="field-hint" role="note">Este campo es obligatorio por el estado seleccionado.</span>}
    {validationError&&<span id={fieldId+"-error"} className="field-hint error" role="alert">{validationError}</span>}
  </label>;
}
// Route state is bound to the generated manifest, never arbitrary URL paths.
// A list's route filters: the search's own, and the parent of a scoped list.
function routeFilters(resource){
  const sortable=resource?.operations?.queryPage?.behavior?.sortable;
  return [...new Set([...(resource?.operations?.queryPage?.behavior?.filters??[]).map(f=>f.parameter),
    ...(sortable?[sortable.parameter]:[]),...(resource?.scopedQueries??[]).map(q=>q.parent.parameter)])];
}
function readWorkspaceRoute(config){
  const resources=config.resources?.length?config.resources:[config],p=new URLSearchParams(window.location.search);
  const matched=resources.findIndex(r=>r.entity.name===p.get("resource"));
  const resourceIndex=matched<0?0:matched,raw=p.get("offset");
  const offset=raw&&/^\d+$/.test(raw)&&Number(raw)<=250000&&Number(raw)%25===0?Number(raw):0;
  const appliedFilters={};
  for(const parameter of routeFilters(resources[resourceIndex])){
    const value=p.get("filter."+parameter);
    if(value!==null&&value.length<=200)appliedFilters[parameter]=value;
  }
  return {resourceIndex,offset,appliedFilters,draftFilters:{...appliedFilters}};
}
function workspaceUrl(resource,view){
  const url=new URL(window.location.href);
  url.searchParams.set("resource",resource.entity.name);url.searchParams.delete("offset");
  if(view.offset>0)url.searchParams.set("offset",String(view.offset));
  for(const key of [...url.searchParams.keys()])if(key.startsWith("filter."))url.searchParams.delete(key);
  for(const parameter of routeFilters(resource)){
    const value=view.appliedFilters?.[parameter];
    if(value!==undefined&&value!==""&&String(value).length<=200)
      url.searchParams.set("filter."+parameter,String(value));
  }
  return url.pathname+url.search+url.hash;
}
const workspaceHref=()=>window.location.pathname+window.location.search+window.location.hash;
// These operations use the identities of the visible page. The server
// revalidates every selection and commits the whole request atomically.
function CollectionAction({operation,items,identity,request,onCommit,disabled,autoOpen,onDismiss}){
  const b=operation.behavior, batch=b.batchIncrement, effect=b.relatedEffect;
  const diff=effect?.difference, deleting=b.kind==="ownedCollectionDelete";
  const title=deleting?"Eliminar registros":batch?"Incrementar cantidades":"Pagar consumo (simulación)";
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const [values,setValues]=useState(()=>new Map()),[review,setReview]=useState(false);
  const [message,setMessage]=useState(""),[finished,setFinished]=useState(false);
  const [stale,setStale]=useState(false);
  const pending=useRef(false),autoOpened=useRef(false);
  const ids=items.map(row=>row[identity]);
  useEffect(()=>{
    // S29: a main-menu task opens this action once its page is available.
    if(!autoOpen||autoOpened.current||!ids.length||disabled)return;
    autoOpened.current=true;
    setValues(new Map());setReview(false);setMessage("");setFinished(false);setStale(false);setOpen(true);
  },[autoOpen,ids.length,disabled]);
  const selected=ids.filter(id=>values.has(id));
  const maximum=batch?.maxRows??(deleting?operation.maxRows:1);
  const amount=id=>values.get(id);
  const valid=n=>/^(0|[1-9][0-9]*)$/.test(n)&&Number(n)>=(batch?1:0)&&Number(n)<=(batch?.amountMax??2147483647);
  function change(id,value){
    setMessage("");
    setValues(prev=>{
      const next=diff?new Map():new Map(prev);
      if(value===null)next.delete(id);else next.set(id,value);
      return next;
    });
  }
  async function submit(event){
    event.preventDefault();
    if(pending.current||finished)return;
    if(!Number.isInteger(maximum)||!selected.length||selected.length>maximum){
      setMessage("Elegí entre 1 y "+maximum+" registros de esta página.");return;
    }
    if(!deleting&&selected.some(id=>!valid(amount(id)))){
      setMessage(batch?"Ingresá cantidades enteras de 1 a "+batch.amountMax+".":"Ingresá un entero entre 0 y 2147483647.");return;
    }
    if(!review){setReview(true);setMessage("");return;}
    pending.current=true;setBusy(true);setMessage("");
    const body=deleting?{[b.input]:selected}:batch?
      {[b.input]:selected.map(id=>({[batch.key]:id,[batch.amount]:Number(amount(id))}))}:
      {[effect.input]:selected[0],[diff.suppliedField]:Number(amount(selected[0]))};
    try{
      const result=await request(b.kind,{body});
      setFinished(true);
      const outcome=diff?result?.[diff.resultField]:result?.updated;
      setMessage(deleting?"Registros eliminados: "+selected.length:
        !Number.isInteger(outcome)?"Respuesta inesperada. Revisá los registros antes de repetir la operación.":
        diff?label({name:diff.resultField})+" · "+outcome:"Registros actualizados: "+outcome);
    }catch(error){
      if(deleting&&[404,409].includes(error.status)){
        // The reviewed selection may no longer exist. Never retry it blindly.
        setStale(true);setFinished(true);
        setMessage(error.message+" Cerrá para actualizar la lista y revisar qué registros quedan.");
      }else if(!error.status||error.status>=500){
        setFinished(true);
        setMessage("No se pudo confirmar el resultado. Revisá los registros antes de volver a intentarlo.");
      }else{
        setReview(false);
        setMessage(error.message+(Number.isFinite(error.refund)?" Devolución: "+error.refund:""));
      }
    }finally{pending.current=false;setBusy(false);}
  }
  return <Dialog.Root open={open} onOpenChange={next=>{
    if(pending.current)return;
    setOpen(next);
    if(next){setValues(new Map());setReview(false);setMessage("");setFinished(false);setStale(false);}
    else if(finished)onCommit({stale,message});
    else onDismiss?.();
  }}>
    <Dialog.Trigger asChild><button type="button" className="ghost" disabled={disabled||!ids.length}
      data-testid={"open-"+b.kind}>{title}</button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="modal-overlay"/>
      <Dialog.Content className="modal-content" data-testid={"dialog-"+b.kind}
        onInteractOutside={event=>{if(!finished)event.preventDefault();}}>
        <div className="modal-header"><div>
          <Dialog.Title className="modal-title">{title}</Dialog.Title>
          <Dialog.Description className="modal-description">
            {finished?"Resultado de la solicitud":review?(deleting?
              "Se eliminarán los registros indicados y sus renglones. Esta acción no se puede deshacer.":"Revisá los datos antes de confirmar."):
              batch?"Completá solo las cantidades que querés sumar.":deleting?"Elegí los registros de esta página que querés eliminar.":"Elegí un registro e ingresá el importe."}
            {diff&&!finished&&" Se descuenta inventario al confirmar. El pago es simulado y no se transfiere dinero."}
          </Dialog.Description>
        </div></div>
        <div className="modal-scroll"><form onSubmit={submit} noValidate>
          {message&&<p role={finished&&!stale?"status":"alert"} className={finished&&!stale?"message":"message error"}>{message}</p>}
          {!finished&&<div className="fields">{items.map(row=>{
            const id=row[identity],checked=values.has(id);
            if(review)return checked?<p key={id}>{id}
              {batch&&" · +"+amount(id)}
              {diff&&" · "+label({name:diff.compareField})+" "+row[diff.compareField]+" · "+label({name:diff.suppliedField})+" "+amount(id)}
            </p>:null;
            if(batch)return <label key={id} className="field">
              <span>{id} · {label({name:b.field})} · {row[b.field]}</span>
              <input inputMode="numeric" aria-label={"Sumar a "+id} placeholder="Sin cambios" value={amount(id)??""}
                onChange={e=>change(id,e.target.value||null)}/>
            </label>;
            return <div key={id}>
              <label><input type={deleting?"checkbox":"radio"} name="selected" checked={checked}
                onChange={e=>change(id,e.target.checked?"":null)}/> {id}{diff&&" · "+label({name:diff.compareField})+" "+row[diff.compareField]}</label>
              {diff&&checked&&<label className="field"><span>{label({name:diff.suppliedField})}</span>
                <input inputMode="numeric" data-testid="supplied-amount" value={amount(id)} onChange={e=>change(id,e.target.value)}/></label>}
            </div>;
          })}</div>}
          <div className="modal-actions">
            <Dialog.Close asChild><button type="button" className="ghost" disabled={busy}>{finished?"Cerrar":"Cancelar"}</button></Dialog.Close>
            {review&&!finished&&<button type="button" className="ghost" disabled={busy} onClick={()=>setReview(false)}>Volver</button>}
            {!finished&&<button type="submit" disabled={busy}>{busy?"Guardando…":review?(deleting?"Confirmar eliminación":"Confirmar"):"Revisar"}</button>}
          </div>
        </form></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export default function App(){
  const [config,setConfig]=useState(null);
  const [resourceIndex,setResourceIndex]=useState(0);
  const [referenceOptions,setReferenceOptions]=useState({});
  const [referenceStatus,setReferenceStatus]=useState({});
  const [startupError,setStartupError]=useState("");
  const [subject,setSubject]=useState("");
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [auth,setAuth]=useState("");
  const [authConfig,setAuthConfig]=useState(null);
  const callbackOnce=useRef(false);
  const [capabilities,setCapabilities]=useState([]);
  const [loginError,setLoginError]=useState("");
  const [loginBusy,setLoginBusy]=useState(false);
  // S29b: local accounts declared by the contract (sign in and sign up).
  const [accountMode,setAccountMode]=useState("login");
  const [accountValues,setAccountValues]=useState({});
  const [accountErrors,setAccountErrors]=useState({});
  const [items,setItems]=useState([]);
  const [total,setTotal]=useState(0);
  const [offset,setOffset]=useState(0);
  const [limit]=useState(25);
  const [draftFilters,setDraftFilters]=useState({});
  const [appliedFilters,setAppliedFilters]=useState({});
  const [selected,setSelected]=useState(null);
  // S24b: last observed revision of each versioned document ("Entity:key").
  const documentRevisions=useRef(new Map());
  const [detailOpen,setDetailOpen]=useState(false);
  const [replacement,setReplacement]=useState(null);
  const [creating,setCreating]=useState(false);
  const [confirmDiscard,setConfirmDiscard]=useState(false);
  const [pendingNavigation,setPendingNavigation]=useState(null);
  const navSession=useRef(null),navPosition=useRef(0),navHref=useRef(null),navRestoring=useRef(false);
  const resourceViews=useRef({}),navigationSnapshot=useRef(null),listRequestEpoch=useRef(0);
  const [activePicker,setActivePicker]=useState("");
  const detailOpener=useRef(null);
  const createOpener=useRef(null),createSaving=useRef(false);
  const discardReturnFocus=useRef(null);
  const continueDraftButton=useRef(null);
  const listHeading=useRef(null);
  const [summaryRevision,setSummaryRevision]=useState(0);
  const [auditItems,setAuditItems]=useState([]);
  const [auditTotal,setAuditTotal]=useState(0);
  const [auditOffset,setAuditOffset]=useState(0);
  const [auditBusy,setAuditBusy]=useState(false);
  const [auditError,setAuditError]=useState("");
  const [form,setForm]=useState({});
  const [detailRows,setDetailRows]=useState([{}]);
  const [detailErrors,setDetailErrors]=useState({});
  const [rename,setRename]=useState("");
  const [rootEditName,setRootEditName]=useState("");
  // GEN-5: a contract edit of several fields at once (PUT replaces them all, PATCH sends what changed).
  const [genericEdit,setGenericEdit]=useState({});
  const [clearRootValue,setClearRootValue]=useState(false);
  const [compoundEdit,setCompoundEdit]=useState({});
  const [reassigned,setReassigned]=useState("");
  const [increment,setIncrement]=useState(1);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [fieldErrors,setFieldErrors]=useState({});
  const [notice,setNotice]=useState("");
  // S29: task-oriented home. Tasks are declared in the contract (@uiTask);
  // the server still authorizes every request they make.
  const [taskHome,setTaskHome]=useState(true);
  const [taskIntent,setTaskIntent]=useState(null);
  const [taskRunner,setTaskRunner]=useState(null);
  const [taskNotice,setTaskNotice]=useState("");
  const [startupChecked,setStartupChecked]=useState(null);
  const homeHeading=useRef(null),returnedHome=useRef(false);
  // Generated session boundary: reject only the credential whose request failed.
  // Expiration decoded from JWT is an early UX hint, never proof of identity.
  useEffect(()=>{
    if(!auth)return;
    let disposed=false,timer;
    function endSession(){
      if(disposed)return;
      clearSession();
      setLoginError("Tu sesión expiró o ya no es válida. Iniciá sesión nuevamente.");
    }
    function onRejected(event){
      if(event.detail?.authorization===auth)endSession();
    }
    window.addEventListener(AUTH_REJECTED_EVENT,onRejected);
    const expiration=jwtExpiresAt(auth);
    if(expiration!==null){
      const checkExpiration=()=>{
        if(disposed)return;
        const remaining=expiration-Date.now();
        if(remaining<=0)endSession();
        else timer=setTimeout(checkExpiration,Math.min(remaining,2147483647));
      };
      checkExpiration();
    }
    return ()=>{
      disposed=true;
      window.removeEventListener(AUTH_REJECTED_EVENT,onRejected);
      clearTimeout(timer);
    };
  },[auth]);
  useEffect(()=>{
    fetch("/api/_protocolia/auth/config",{cache:"no-store"}).then(async response=>{
      if(!response.ok)throw Error("No se pudo consultar la configuración de autenticación.");
      const value=await response.json();
      if(!["demo","jwt","bff"].includes(value.mode)||typeof value.enabled!=="boolean")
        throw Error("Configuración de autenticación inválida.");
      setAuthConfig(value);
    }).catch(error=>setStartupError(error.message));
  },[]);
  useEffect(()=>{
    if(authConfig?.mode!=="bff")return;
    let disposed=false;
    fetch("/api/_protocolia/bff/session",{cache:"no-store"}).then(async response=>{
      if(!response.ok)throw Error("No se pudo consultar la sesión BFF.");
      return response.json();
    }).then(session=>{
      if(disposed||!session.authenticated)return;
      if(!Array.isArray(session.capabilities)||!/^[A-Za-z0-9_-]{43}$/.test(session.csrf??""))
        throw Error("El servidor devolvió una sesión inválida.");
      setBffCsrf(session.csrf);setSubject(session.username??'');setCapabilities(session.capabilities);setAuth("BFF");
    }).catch(error=>{if(!disposed)setLoginError(error.message);});
    return ()=>{disposed=true;};
  },[authConfig]);
  useEffect(()=>{
    if(authConfig?.mode!=="jwt"||!authConfig.enabled||!hasPkceResponse()||callbackOnce.current)return;
    callbackOnce.current=true;
    setLoginBusy(true);setLoginError("");
    finishPkce(authConfig).then(async result=>{
      if(!result)throw Error("No se recibió una autorización.");
      const authorization=typeof result==="string"?result:result.authorization;
      const proof=typeof result==="string"?null:result.proof;
      const response=await fetch("/api/_protocolia/me",{
        headers:{Authorization:authorization,...(proof?{
          "X-ProtocolIA-ID-Token":proof.idToken,
          "X-ProtocolIA-OIDC-Nonce":proof.nonce
        }:{})},cache:"no-store"});
      if(!response.ok)throw Error("El servidor no aceptó la identidad del proveedor.");
      const session=await response.json();
      if(!Array.isArray(session.capabilities))throw Error("Permisos de sesión inválidos.");
      setSubject(session.username??'');setCapabilities(session.capabilities);setAuth(authorization);
    }).catch(error=>{
      setAuth("");setCapabilities([]);setLoginError(error.message);
    }).finally(()=>setLoginBusy(false));
  },[authConfig]);
  useEffect(()=>{fetch("/protocolia-ui.json").then(async r=>{
    if(!r.ok)throw Error("Missing generated UI manifest");
    return r.json();
  }).then(c=>{
    if(c.apiOnly===true){setStartupError("Este contrato expone una API con respuestas declarativas; no incluye interfaz CRUD genérica.");return;}
    const view=readWorkspaceRoute(c),resource=(c.resources?.length?c.resources:[c])[view.resourceIndex];
    navSession.current=Math.random().toString(36).slice(2)+Date.now().toString(36);
    navPosition.current=0;
    const url=workspaceUrl(resource,view);
    if(!hasPkceResponse())window.history.replaceState({...window.history.state,
      __protocoliaNavigation:{session:navSession.current,position:0}},"",url);
    navHref.current=url;resourceViews.current[resource.entity.name]=view;
    setResourceIndex(view.resourceIndex);setOffset(view.offset);
    setAppliedFilters(view.appliedFilters);setDraftFilters(view.draftFilters);
    setConfig(c);setForm(createEmpty(c.entity.fields));
  }).catch(e=>setStartupError(e.message));},[]);
  const active=config?.resources?.[resourceIndex]??config;
  const account=config?.account??null;
  const relatedLinks=active?relatedNavigation(config?.resources??[],active.entity,capabilities):[];
  const rootEdits=(active?.patchFieldsOptions??[]).filter(op=>op.behavior?.field&&capabilities.includes(op.capability));
  const genericEdits=(active?.patchFieldsOptions??[]).filter(op=>!op.behavior?.field&&Array.isArray(op.editFields)&&capabilities.includes(op.capability));
  const operations=useMemo(()=>{
    const base=active?.operations??{};
    const edits=(active?.patchFieldsOptions??[]).filter(op=>op.behavior?.field&&capabilities.includes(op.capability));
    const chosen=edits.find(op=>op.name===rootEditName)??edits[0];
    if(chosen)return {...base,patchFields:chosen};
    // An entity edited only through operations with editFields has no single
    // field form: those operations are offered as generic edits.
    if(base.patchFields&&!base.patchFields.behavior?.field&&
       (active?.patchFieldsOptions??[]).some(op=>Array.isArray(op.editFields))){
      const {patchFields,...rest}=base;return rest;
    }
    return base;
  },[active,rootEditName,capabilities]);
  const transitions=active?.transitions??[];
  const assignedField=active?.entity.fields.find(f=>f.assignedReviewer);
  const ownerField=active?.entity.fields.find(f=>f.ownerManaged);
  // GEN-5: rows shared for reading are changed only by their owner or a holder of the override grant;
  // the server decides, the screen only hides what it would refuse.
  const sharedOwner=ownerField&&ownerField.ownerScope==="writes"&&!ownerField.ownerReference?ownerField:null;
  // F2/R10: a shared row answers the caller's own level; a reader gets no
  // edit, transition or removal controls (the server refuses them anyway).
  const callerLevel=active?.entity?.callerLevel;
  const mayChange=(row,removing=false)=>callerLevel&&row&&typeof row[callerLevel]==="string"?row[callerLevel]!=="read":
    !sharedOwner||!row||row[sharedOwner.name]===subject||
    Boolean(sharedOwner.ownerOverride&&capabilities.includes(sharedOwner.ownerOverride.capability))||
    (removing&&sharedOwner.ownerOverride?.parentOwner==="delete");
  const can=(kind)=>Boolean(operations[kind]&&capabilities.includes(operations[kind].capability)&&
    (operations[kind].requiredCapabilities??[]).every(c=>capabilities.includes(c)));
  const searchFilters=operations.queryPage?.behavior?.filters??[];
  const shownLimit=pageLimit(operations[can("queryPage")?"queryPage":"listPage"],limit);
  const allResources=config?.resources?.length?config.resources:(config?.entity?[config]:[]);
  // A task uses the generated screen for its kind when its resource publishes
  // exactly that operation; otherwise path-only operations use the runner.
  // S29b: related toggles, delimited text import and export have their own
  // runner forms and never open an entity screen.
  const RUNNER_ONLY=new Set(["get","view","reset","selectOne","relate","unrelate","importRecords","exportRecords"]);
  function taskScreen(t){
    const r=allResources.find(x=>x.entity.name===t.entity);
    if(!r)return null;
    if(t.kind==="transition")return r.transitions?.some(x=>x.name===t.name)?r:null;
    if(t.kind==="patchFields")return r.patchFieldsOptions?.some(x=>x.name===t.name)?r:null;
    const op=r.operations?.[t.kind];
    return op&&op.path===t.path&&op.method===t.method&&!RUNNER_ONLY.has(t.kind)?r:null;
  }
  const RUNNER_KINDS=new Set([...RUNNER_ONLY,"delete","transition"]);
  // A task is offered only when its screen would be usable too: the
  // operation's grant and any extra read grants its screen needs.
  const tasks=(config?.tasks??[]).filter(t=>{
    if(!capabilities.includes(t.capability))return false;
    const r=taskScreen(t);
    if(!r)return RUNNER_KINDS.has(t.kind);
    const op=r.operations?.[t.kind];
    return (op?.requiredCapabilities??[]).every(c=>capabilities.includes(c));
  });
  // A startup import is an explicitly declared presentation task, never
  // an authorization check. Only users holding both grants see it. Failed
  // list requests do not get interpreted as an empty catalog.
  const startupTask=tasks.find(t=>t.mode==="startupWhenEmpty");
  const startupList=allResources.find(r=>r.entity.name===startupTask?.entity)?.operations?.listPage;
  const startupEligible=Boolean(startupTask&&startupList&&capabilities.includes(startupList.capability));
  const startupPending=Boolean(auth&&startupEligible&&startupChecked!==auth);
  useEffect(()=>{
    if(!startupPending)return;
    let active=true;
    const abort=new AbortController();
    async function check(){
      try{
        const response=await authenticatedFetch(pageUrl(startupList,{limit:1,offset:0}),{headers:{Authorization:auth},cache:"no-store",signal:abort.signal});
        const data=canonicalPage(startupList,await response.json(),{limit:1,offset:0});
        if(!response.ok||!Array.isArray(data.items)||!Number.isSafeInteger(data.total))throw Error("No se pudo consultar el catálogo.");
        if(active&&data.total===0)setTaskRunner({...startupTask,startupRequired:true});
      }catch(error){
        if(active)setTaskNotice("No se pudo verificar si hay registros iniciales. Podés abrir la importación manualmente.");
      }finally{if(active)setStartupChecked(auth);}
    }
    check();
    return ()=>{active=false;abort.abort();};
  },[startupPending,auth,startupTask?.name,startupList?.path]);
  const showHome=tasks.length>0&&taskHome;
  function startTask(t){
    setNotice("");setError("");setTaskNotice("");
    const r=taskScreen(t);
    if(!r){setTaskRunner(t);return;}
    const index=(config.resources??[]).indexOf(r);
    if(t.kind==="patchFields")setRootEditName(t.name);
    replaceRequested.current=false;
    setTaskHome(false);setTaskIntent({...t,opened:false});
    // A task that picks records starts from current data: switching section
    // reloads it; staying in the same section refreshes it. A create form
    // needs no reload (and must stay closable while nothing is saving).
    if(index>=0&&index!==resourceIndex)selectResource(index);else if(t.kind!=="create")refresh();
  }
  function finishTask(message){
    const t=taskIntent;
    if(!t)return;
    setTaskIntent(null);setDetailOpen(false);setSelected(null);setTaskHome(true);returnedHome.current=true;
    setTaskNotice(t.label+": listo."+(message?" "+message:""));
  }
  function leaveTask(){
    setTaskIntent(null);setDetailOpen(false);setSelected(null);setCreating(false);setTaskHome(true);returnedHome.current=true;
  }
  function taskMatches(kind){
    return Boolean(taskIntent&&(taskIntent.kind==="transition"?kind===taskIntent.name:kind===taskIntent.kind));
  }
  const detailPlan=operations.create?.behavior?.createDetails;
  const detailResource=detailPlan?config?.resources?.find(r=>
    r.entity.name===detailPlan.childEntity):null;
  // A row offers only what the document's row schema carries (serverDerived
  // marks the rest: the row's identity, amounts derived by the server).
  const detailFields=detailResource?.entity.fields.filter(f=>
    f.name!==detailPlan?.parentField&&!f.serverDerived&&!f.computedSum&&!f.computedProduct&&
    !f.computedRoundedProduct&&!f.computedDiscountedTotal)??[];
  const detailQuery=detailResource?.operations?.queryPage;
  // Only use an explicit local FK equality filter, never unfiltered listPage.
  const detailFilter=detailQuery?.behavior?.filters?.find(f=>
    f.field===detailPlan?.parentField&&f.operator==="eq"&&
    !f.via&&f.type==="string");
  const canReadDetails=Boolean(detailPlan&&detailResource&&detailQuery&&detailFilter&&
    capabilities.includes(detailQuery.capability)&&(detailQuery.requiredCapabilities??[]).every(c=>capabilities.includes(c))&&
    capabilities.includes(detailResource.operations.get?.capability));
  const canReplace=canReadDetails&&can("get")&&can("ownedCollectionReplace")&&
    operations.ownedCollectionReplace.requiredCapabilities?.every(c=>capabilities.includes(c));
  const formFields=replacement?active.entity.fields.filter(f=>f.name!==active.entity.publicIdentity):active?.entity.fields;
  async function loadCollection(code){
    const query={limit:detailPlan.maxRows,offset:0,[detailFilter.parameter]:code};
    const [parent,response]=await Promise.all([request("get",{code}),
      authenticatedFetch(pageUrl(detailQuery,query),{headers:{Authorization:auth}})]);
    if(!response.ok)throw Error("No se pudieron leer los renglones.");
    const page=canonicalPage(detailQuery,await response.json(),query),rows=page?.items,key=detailResource.entity.publicIdentity;
    if(parent?.[active.entity.publicIdentity]!==code||!Array.isArray(rows)||page.offset!==0||
       rows.length!==page.total||!rows.length||rows.length>detailPlan.maxRows||
       new Set(rows.map(row=>row?.[key])).size!==rows.length||
       rows.some(row=>row?.[detailPlan.parentField]!==code))
      throw Error("No se pudo verificar la colección completa. Volvé a abrir el registro.");
    const project=(fields,row)=>Object.fromEntries(fields.map(f=>{
      const value=row[f.name];
      if(f.type==="int32"?!Number.isInteger(value):typeof value!=="string"||!value.trim())
        throw Error("El registro está incompleto.");
      return [f.name,value];
    }));
    return {code,parent:project(active.entity.fields,parent),rows:rows.map(row=>project(detailFields,row))};
  }
  async function editCollection(){
    const epoch=listRequestEpoch.current;
    setLoading(true);setError("");setNotice("");
    try{
      const snapshot=await loadCollection(selected[active.entity.publicIdentity]);
      if(epoch!==listRequestEpoch.current)return;
      setReplacement(snapshot);setForm(snapshot.parent);setDetailRows(snapshot.rows);
      setDetailErrors({});setFieldErrors({});setConfirmDiscard(false);
      createOpener.current=detailOpener.current;setDetailOpen(false);setCreating(true);
    }catch(e){if(epoch===listRequestEpoch.current)setError(e.message);}
    finally{if(epoch===listRequestEpoch.current)setLoading(false);}
  }
  async function saveCollection(body){
    const epoch=listRequestEpoch.current;
    setLoading(true);setError("");
    try{
      const current=await loadCollection(replacement.code);
      if(epoch!==listRequestEpoch.current)return;
      if(JSON.stringify(current)!==JSON.stringify(replacement))
        throw Error("El registro cambió. Cerrá el borrador y volvé a abrirlo para revisar los cambios.");
      await request("ownedCollectionReplace",{code:replacement.code,body});
      if(epoch!==listRequestEpoch.current)return;
      commitCreateClose();setItems([]);
      setNotice("Cambios guardados correctamente.");
      const finishing=taskMatches("ownedCollectionReplace");
      try{await refresh();}finally{if(finishing)finishTask("Cambios guardados correctamente.");}
    }catch(e){if(epoch===listRequestEpoch.current)setError(e.message);}
    finally{if(epoch===listRequestEpoch.current)setLoading(false);}
  }
  const tableColumns=useMemo(()=>{
    if(!active?.entity)return [];
    const fields=active.entity.fields.filter(f=>!f.readCapability||capabilities.includes(f.readCapability));
    const catalogPlan=config?.resources?.map(r=>r.operations?.commitPricedDocument?.behavior?.pricedDocument)
      .find(p=>["local-int32-scoped-v1","local-int32-normalized-v2"].includes(p?.profile)&&p.catalogEntity===active.entity.name);
    // The reviewed scoped catalog is itself a bounded stock report; include
    // all of its visible contract fields rather than hiding its quantities.
    return catalogPlan?fields:visibleColumns({...active.entity,fields});
  },[active?.entity,capabilities,config]);
  const ledgerReconciliation=operations.reconcileExact;
  const ledgerChild=ledgerReconciliation?.behavior?.reconcileExact?
    config?.resources?.find(r=>r.entity.name===ledgerReconciliation.behavior.reconcileExact.childEntity):null;
  const exactAdjustmentOp=operations.adjustExact;
  const exactAdjustmentField=active?.entity.fields.find(f=>
    f.name===ledgerReconciliation?.behavior?.reconcileExact?.chargeSource);
  const canAdjustExact=Boolean(exactAdjustmentOp&&can("adjustExact")&&
    ledgerReconciliation?.behavior?.reconcileExact?.adjustmentJournal===true&&
    exactAdjustmentField?.decimal&&
    capabilities.includes(ledgerReconciliation.capability));
  const canReconcile=Boolean(ledgerReconciliation&&ledgerChild&&
    capabilities.includes(ledgerReconciliation.capability)&&
    capabilities.includes(ledgerChild.operations?.get?.capability));
  const detailSum=operations.sumDetails;
  const canReadDetailSum=Boolean(detailSum&&detailResource&&
    capabilities.includes(detailSum.capability)&&
    capabilities.includes(detailResource.operations.get?.capability));
  const detailVersioned=detailPlan?.versioned===true;
  const detailCanWrite=Boolean(detailPlan&&capabilities.includes(operations.create?.capability));
  const detailCreate=detailVersioned&&detailCanWrite&&
    capabilities.includes(detailResource?.operations?.create?.capability)?
      detailResource.operations.create:null;
  const detailDelete=detailVersioned&&detailCanWrite&&
    capabilities.includes(detailResource?.operations?.delete?.capability)?
      detailResource.operations.delete:null;
  const detailReplace=detailVersioned&&detailCanWrite&&detailCreate&&detailDelete&&
    capabilities.includes(operations.replaceDetails?.capability)?
      operations.replaceDetails:null;
  const detailEdits=(detailResource?.patchFieldsOptions??
    (detailResource?.operations?.patchFields?[detailResource.operations.patchFields]:[]))
    .filter(op=>op.behavior?.audit?.length===1&&
      capabilities.includes(op.capability));
  const relatedSum=operations.sumRelated;
  const relatedSumChild=relatedSum?.behavior?.relatedSum?
    config?.resources?.find(r=>r.entity.name===relatedSum.behavior.relatedSum.childEntity):null;
  const canReadRelatedSum=Boolean(relatedSum&&relatedSumChild&&
    capabilities.includes(relatedSum.capability)&&
    capabilities.includes(relatedSumChild.operations?.get?.capability));
  // Generic draft baseline is built from the formal field manifest.
  const createDirty=Boolean(creating&&(detailPlan&&(detailRows.length!==1||
    // A new row starts as {}: an untouched row is not a change to discard.
    detailRows.some(row=>detailFields.some(field=>{
      const value=String(row[field.name]??"");
      return value!==""&&value!==String(field.type==="int32"&&field.required?0:"");
    })))||
    active?.entity?.fields.some(field=>{
    if(field.ownerManaged||field.serverDerived||field.computedSum||field.computedProduct||field.computedRoundedProduct||field.computedDiscountedTotal||field.initial!==undefined)return false;
    // The same starting value createEmpty gives: a declared boolean default is not a change.
    if(isStructuredField(field))return JSON.stringify(form[field.name]??"")!==JSON.stringify(structuredEmpty(field)??"");
    const initial=field.type==="boolean"&&field.default!==undefined?String(field.default):field.type==="int32"&&field.required?0:"";
    return String(form[field.name]??"")!==String(initial);
  })));
  navigationSnapshot.current={resourceIndex,createDirty,saving:creating&&loading};
  function applyWorkspaceRoute(view){
    setResourceIndex(view.resourceIndex);setOffset(view.offset);
    setAppliedFilters(view.appliedFilters);setDraftFilters(view.draftFilters??view.appliedFilters);
    if(view.resourceIndex!==navigationSnapshot.current.resourceIndex){
      setCreating(false);setConfirmDiscard(false);setActivePicker("");
    }
  }
  function pushWorkspaceRoute(view){
    const target=(config.resources?.length?config.resources:[config])[view.resourceIndex];
    const url=workspaceUrl(target,view);
    if(url!==navHref.current){
      const position=navPosition.current+1;
      window.history.pushState({...window.history.state,
        __protocoliaNavigation:{session:navSession.current,position}},"",url);
      navPosition.current=position;navHref.current=url;
    }
    applyWorkspaceRoute(view);
  }
  function selectResource(index){
    if(index===resourceIndex||creating&&loading)return;
    const saved=resourceViews.current[config.resources[index].entity.name];
    const view={resourceIndex:index,offset:saved?.offset??0,
      appliedFilters:{...(saved?.appliedFilters??{})},
      draftFilters:{...(saved?.draftFilters??saved?.appliedFilters??{})}};
    if(createDirty){setPendingNavigation({kind:"push",view});setConfirmDiscard(true);return;}
    pushWorkspaceRoute(view);
  }
  useEffect(()=>{
    if(!config)return;
    const onPopState=()=>{
      if(navRestoring.current){
        navRestoring.current=false;
        const marker=window.history.state?.__protocoliaNavigation;
        if(marker?.session===navSession.current)navPosition.current=marker.position;
        navHref.current=workspaceHref();return;
      }
      const view=readWorkspaceRoute(config);
      const marker=window.history.state?.__protocoliaNavigation;
      const nextPosition=marker?.session===navSession.current?marker.position:null;
      if(navigationSnapshot.current?.saving&&
        view.resourceIndex!==navigationSnapshot.current.resourceIndex){
        // Never offer to "discard" a write that may already be committing.
        if(nextPosition!==null&&nextPosition!==navPosition.current){
          navRestoring.current=true;
          window.history.go(navPosition.current-nextPosition);
        }else if(navHref.current){
          window.history.replaceState({...window.history.state,
            __protocoliaNavigation:{session:navSession.current,position:navPosition.current}},
            "",navHref.current);
        }
        return;
      }
      if(navigationSnapshot.current?.createDirty&&
        view.resourceIndex!==navigationSnapshot.current.resourceIndex){
        setPendingNavigation({kind:"pop",view,previousPosition:navPosition.current,
          nextPosition,previousHref:navHref.current});
        setConfirmDiscard(true);return;
      }
      if(nextPosition!==null)navPosition.current=nextPosition;
      navHref.current=workspaceHref();applyWorkspaceRoute(view);
    };
    window.addEventListener("popstate",onPopState);
    return ()=>window.removeEventListener("popstate",onPopState);
  },[config]);
  useEffect(()=>{
    if(!active?.entity||pendingNavigation)return;
    resourceViews.current[active.entity.name]={offset,appliedFilters,draftFilters};
  },[active?.entity.name,offset,JSON.stringify(appliedFilters),JSON.stringify(draftFilters),pendingNavigation]);
  useEffect(()=>{
    if(!config||!active||pendingNavigation||navRestoring.current)return;
    const url=workspaceUrl(active,{offset,appliedFilters});
    if(url!==navHref.current){
      window.history.replaceState({...window.history.state,
        __protocoliaNavigation:{session:navSession.current,position:navPosition.current}},"",url);
      navHref.current=url;
    }
  },[config,active?.entity.name,offset,JSON.stringify(appliedFilters),pendingNavigation]);
  function commitCreateClose(){
    setReplacement(null);setConfirmDiscard(false);setActivePicker("");setCreating(false);
  }
  function discardAndNavigate(){
    const pending=pendingNavigation;
    if(replacement&&!pending){setItems([]);refresh();}
    commitCreateClose();setPendingNavigation(null);
    if(!pending)return;
    if(pending.kind==="push")pushWorkspaceRoute(pending.view);
    else{
      if(pending.nextPosition!==null)navPosition.current=pending.nextPosition;
      navHref.current=workspaceHref();applyWorkspaceRoute(pending.view);
    }
  }
  function closeCreate(){
    if(createSaving.current)return;
    if(confirmDiscard){returnToDraft();return;}
    if(createDirty){
      discardReturnFocus.current=document.activeElement;
      setConfirmDiscard(true);
      return;
    }
    setActivePicker("");setCreating(false);
  }
  function returnToDraft(){
    if(pendingNavigation?.kind==="pop"){
      const {previousPosition,nextPosition,previousHref}=pendingNavigation;
      if(nextPosition!==null&&previousPosition!==nextPosition){
        navRestoring.current=true;
        window.history.go(previousPosition-nextPosition);
      }else{
        // Unknown history is restored without guessing a browser-history delta.
        window.history.replaceState({...window.history.state,
          __protocoliaNavigation:{session:navSession.current,position:previousPosition}},
          "",previousHref);
        navPosition.current=previousPosition;navHref.current=previousHref;
      }
    }
    setPendingNavigation(null);setConfirmDiscard(false);
    requestAnimationFrame(()=>{
      const origin=discardReturnFocus.current;
      const fallback=document.querySelector('[data-testid^="create-form-"] [data-testid^="create-"]');
      (origin?.isConnected&&origin.closest('[data-testid="create-dialog"]')?origin:fallback)?.focus();
    });
  }
  useEffect(()=>{if(confirmDiscard&&creating)continueDraftButton.current?.focus();},[confirmDiscard,creating]);
  useEffect(()=>{
    if(!createDirty)return;
    const warn=event=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[createDirty]);
  // Compact, simple create tasks should not waste an entire mobile viewport.
  // Relationship selectors and longer workflows retain full-height dialogs.
  const compactCreate=Boolean(active?.entity?.fields&&
    active.entity.fields.filter(f=>!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&f.initial===undefined).length<=4&&
    !active.entity.fields.some(f=>!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&f.initial===undefined&&f.reference));
  // Options belong to the field, but each detail row owns its selection.
  // Keep child names separate from identically named header fields.
  const detailReferenceKey=name=>"detail."+name;
  const referenceReady=key=>["ready","paged","typed"].includes(referenceStatus[key]?.state);
  // An optional reference with no rows yet (a first project, with no parent
  // to choose) leaves the form usable: only a required one must have choices.
  const referencesReady=(active?.entity?.fields.filter(f=>f.reference)
    .every(f=>referenceReady(f.name)||!f.required&&referenceStatus[f.name]?.state==="empty")??true)&&
    detailFields.filter(f=>f.reference&&f.required).every(f=>referenceReady(detailReferenceKey(f.name)));
  function rememberReference(key,choice){
    setReferenceOptions(prev=>{
      const entries=prev[key]??[];
      if(entries.some(item=>String(item.key)===String(choice.key)&&item.displayName===choice.displayName))return prev;
      return {...prev,[key]:[choice,...entries.filter(x=>String(x.key)!==String(choice.key))].slice(0,60)};
    });
  }
  // A list under a parent (e.g. a course's students through enrollments)
  // is used when its parent is the active filter and the search has no
  // filter of that name.
  function scopedListing(){
    for(const q of active?.scopedQueries??[]){
      const value=appliedFilters[q.parent.parameter];
      if(value===undefined||value==="")continue;
      if(can("queryPage")&&searchFilters.some(f=>f.parameter===q.parent.parameter))continue;
      if(capabilities.includes(q.capability)&&(q.requiredCapabilities??[]).every(c=>capabilities.includes(c)))return q;
    }
    return null;
  }
  function listing(){
    const scoped=scopedListing();
    if(scoped)return {kind:scoped.name,query:{limit:pageLimit(scoped,limit),offset},parent:appliedFilters[scoped.parent.parameter]};
    const kind=can("queryPage")?"queryPage":"listPage";
    const query={limit:pageLimit(operations[kind],limit),offset};
    if(kind==="queryPage")for(const filter of searchFilters){
      const value=appliedFilters[filter.parameter];
      if(value===undefined||value==="")continue;
      query[filter.parameter]=filter.type==="utcDateTime"&&filter.operator!=="isNull"?new Date(value).toISOString():value;
    }
    const sortable=operations.queryPage?.behavior?.sortable;
    if(kind==="queryPage"&&sortable&&appliedFilters[sortable.parameter])query[sortable.parameter]=appliedFilters[sortable.parameter];
    return {kind,query};
  }

  // The document a versioned write belongs to: the root itself, or the root
  // named by the child's document reference.
  function documentOf(entity,body,code){
    if(entity.versioned)return {entity:entity.name,key:code??body?.[entity.publicIdentity]};
    if(!entity.versionedBy)return null;
    const ref=entity.fields.find(f=>f.name===entity.versionedBy)?.reference?.target;
    const key=body?.[entity.versionedBy]??(selected&&selected[entity.publicIdentity]===code?selected[entity.versionedBy]:undefined);
    return ref&&key!==undefined?{entity:ref,key}:null;
  }
  // The revision the user worked from: the one our last write reached, else
  // the one on screen; only when neither exists is it read now.
  async function documentRevision(entity,body,code){
    const document=documentOf(entity,body,code);
    if(!document||document.key===undefined)throw Error("No se pudo identificar el documento de esta operación.");
    const cacheKey=document.entity+":"+document.key;
    const cached=documentRevisions.current.get(cacheKey);
    const onScreen=[selected,...items].find(r=>r&&entity.versioned&&r[entity.publicIdentity]===document.key&&Number.isSafeInteger(r.documentVersion));
    const known=[cached,onScreen?.documentVersion].filter(Number.isSafeInteger);
    if(known.length)return {cacheKey,revision:Math.max(...known)};
    const resource=config?.resources?.find(r=>r.entity.name===document.entity);
    const get=resource?.operations?.get;
    if(!get)throw Error("No se puede leer la revisión del documento.");
    const response=await authenticatedFetch(route(get,document.key),{headers:{"Authorization":auth},cache:"no-store"});
    const data=unwrapResponse(get,await response.json().catch(()=>({})));
    if(!response.ok||!Number.isSafeInteger(data?.documentVersion))throw Error("No se pudo leer la revisión del documento.");
    return {cacheKey,revision:data.documentVersion};
  }
  async function request(kind,{body,code,query,parent}={}){
    const operation=operations[kind]??transitions.find(x=>x.name===kind)??(active?.scopedQueries??[]).find(x=>x.name===kind)??
      genericEdits.find(x=>x.name===kind);
    // A child created under its parent sends the parent on the path only.
    if(operation?.parent?.field&&operation.behavior?.kind==="create"&&body&&typeof body==="object"){
      const {[operation.parent.field]:chosen,...rest}=body;parent=chosen;body=rest;
    }
    if(!operation)throw Error("Operation is not in the contract: "+kind);
    const versioned=operation.precondition==="ifMatch"?await documentRevision(active.entity,body,code):null;
    const suffix=query?"?"+new URLSearchParams(pageQuery(operation,query)):"";
    const plan=operations.create?.behavior?.createDetails;
    const terminal=plan?.versioned&&plan.closeField&&plan.closeState&&
      operation.behavior?.kind==="transition"&&
      operation.behavior.field===plan.closeField&&
      operation.behavior.to===plan.closeState;
    if(terminal&&(!Number.isSafeInteger(selected?.documentVersion)||
      selected.documentVersion<1||selected[active.entity.publicIdentity]!==code))
      throw Error("Actualizá el documento para obtener una versión antes de cerrarlo.");
    const response=await authenticatedFetch(route(operation,code,parent)+suffix,{
      method:operation.method,
      headers:{"Authorization":auth,...(terminal?{"If-Match":'"'+selected.documentVersion+'"'}:{}),
        ...(versioned?{"If-Match":'"'+versioned.revision+'"'}:{}),
        ...(body===undefined?{}:{"Content-Type":"application/json"})},
      ...(body===undefined?{}:{body:JSON.stringify(operation.requestEnvelope?{[operation.requestEnvelope]:body}:body)})
    });
    const text=await response.text();
    let data;try{data=JSON.parse(text);}catch{data={};}
    if(response.ok){data=canonicalPage(operation,unwrapResponse(operation,data),query);rememberParents(active,data);}
    if(versioned){
      const reached=Number(response.headers.get("X-ProtocolIA-Document-Version"));
      if(response.ok&&Number.isSafeInteger(reached)&&reached>0)documentRevisions.current.set(versioned.cacheKey,reached);
      else documentRevisions.current.delete(versioned.cacheKey);
      if(response.status===412||response.status===428){
        const failure=Error(response.status===412?
          "El documento cambió desde que lo cargaste. Se recargaron los datos: revisá los cambios y volvé a intentar.":
          "Falta la revisión del documento. Recargá los datos y volvé a intentar.");
        failure.status=response.status;
        refresh();
        // The open record is reloaded too, so what is shown is what the next write will be checked against.
        const get=operations.get;
        if(get&&selected&&selected[active.entity.publicIdentity]!==undefined){
          const fresh=await authenticatedFetch(route(get,selected[active.entity.publicIdentity]),{headers:{"Authorization":auth},cache:"no-store"}).catch(()=>null);
          if(fresh?.ok){const record=unwrapResponse(get,await fresh.json().catch(()=>null));if(record)setSelected(record);}
        }
        throw failure;
      }
    }
    if(!response.ok){
      const descriptions={
        400:"La operación fue rechazada. Revisá los campos marcados y sus límites.",
        401:"Sesión inválida. Volvé a iniciar sesión.",
        403:"No tenés permiso para esta operación.",
        404:"El registro ya no existe.",
        409:"Conflicto: no es posible completar la operación."
      };
      const failure=Error(descriptions[response.status]??"Error HTTP "+response.status+" — "+kind);
      failure.status=response.status;
      if(kind==="atomicRelatedDecrement"&&[400,409].includes(response.status)&&Number.isFinite(data?.refund))failure.refund=data.refund;
      if(response.status===400&&Array.isArray(data.issues)){
        // Fail closed: never render arbitrary server-provided properties as field names or messages.
        const fields=new Set(active.entity.fields.map(field=>field.name));
        const allowed=new Set(["required","invalid_initial","invalid_format","invalid_choice","invalid_type","out_of_range","invalid_order","invalid_comparison","duplicate_item","reference","unknown_field"]);
        // A structured value's issue names a path under a declared structured field.
        const structured=new Set(active.entity.fields.filter(isStructuredField).map(field=>field.name));
        const declared=path=>typeof path==="string"&&(fields.has(path)||path.length<=200&&
          /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*|\[\d{1,3}\])+$/.test(path)&&structured.has(path.split(/[.[]/)[0]));
        failure.issues=data.issues.filter(issue=>issue&&typeof issue==="object"&&
          declared(issue.field)&&allowed.has(issue.code)).map(issue=>({
          field:issue.field,code:issue.code
        }));
      }
      throw failure;
    }
    return data;
  }
  async function refresh(){
    if(!config||!auth)return;
    const epoch=++listRequestEpoch.current;
    setLoading(true);setError("");
    try{
      const args=listing();
      const data=await request(args.kind,{query:args.query,parent:args.parent});
      if(!Array.isArray(data.items))throw Error("Invalid paginated response");
      if(epoch===listRequestEpoch.current){setItems(data.items);setTotal(data.total);}
    }catch(e){if(epoch===listRequestEpoch.current)setError(e.message);}
    finally{if(epoch===listRequestEpoch.current)setLoading(false);}
  }
  useEffect(()=>{
    if(!active)return;
    listRequestEpoch.current++;
    setForm(createEmpty(active.entity.fields));setFieldErrors({});
    setReplacement(null);setDetailRows([{}]);setDetailErrors({});
    setSelected(null);setDetailOpen(false);setCreating(false);setActivePicker("");setItems([]);setReferenceOptions({});setReferenceStatus({});
    setAuditItems([]);setAuditTotal(0);setAuditOffset(0);setAuditError("");
    // Page and filters are preserved per resource and restored from route state.
  },[active?.entity.name]);
  // Task effects run after the section-change reset above, so a task that
  // switches section opens its form after that reset, not before it.
  const replaceRequested=useRef(false);
  useEffect(()=>{
    if(!taskIntent||!active?.entity||active.entity.name!==taskIntent.entity)return;
    if(taskIntent.kind==="create"){
      if(!taskIntent.opened){
        createOpener.current=null;setReplacement(null);setDetailRows([{}]);setDetailErrors({});
        setForm(createEmpty(active.entity.fields));setFieldErrors({});setError("");setConfirmDiscard(false);setCreating(true);
        setTaskIntent(t=>t&&({...t,opened:true}));
      }else if(!creating&&!createSaving.current)leaveTask(); // closed by the user, not by a save
    }else if(taskIntent.kind==="ownedCollectionReplace"){
      if(!taskIntent.opened){
        if(creating&&replacement)setTaskIntent(t=>t&&({...t,opened:true}));
        else if(detailOpen&&selected&&canReplace&&!loading&&!replaceRequested.current){
          replaceRequested.current=true;editCollection();
        }
      }else if(!creating&&!createSaving.current)leaveTask();
    }else if(taskIntent.kind==="listPage"||taskIntent.kind==="queryPage")setTaskIntent(null);
  },[taskIntent,active,creating,replacement,detailOpen,selected,canReplace,loading]);
  useEffect(()=>{
    if(showHome&&returnedHome.current){
      returnedHome.current=false;requestAnimationFrame(()=>homeHeading.current?.focus());
    }
  },[showHome]);
  useEffect(()=>{if(active&&auth)refresh();},[active?.entity.name,auth,offset,JSON.stringify(appliedFilters)]);
  useEffect(()=>{
    if(!config||!active||!auth)return;
    let valid=true;
    async function loadReferences(){
      const fields=active.entity.fields.filter(f=>f.reference).map(field=>[field.name,field]);
      if(can("create"))for(const field of detailFields){
        if(field.reference)fields.push([detailReferenceKey(field.name),field]);
      }
      if(!fields.length)return;
      setReferenceStatus(Object.fromEntries(fields.map(([key])=>[key,{state:"loading"}])));
      const found={},statuses={};
      for(const [key,field] of fields){
        const target=config.resources?.find(r=>r.entity.name===field.reference.target);
        // F4.B: a reference to rows the caller cannot list (an account named by its
        // username) is typed; the server checks that it exists and may be named.
        if(!target&&field.type==="string"){
          statuses[key]={state:"typed",resourceLabel:label({name:field.reference.target})};
          continue;
        }
        if(!target||!capabilities.includes(target.operations.listPage?.capability)){
          statuses[key]={state:"error",resourceLabel:target?.view??field.reference.target,message:"No tenés permiso de lectura sobre "+field.reference.target+"."};
          continue;
        }
        try{
          const choices={limit:pageLimit(target.operations.listPage,50),offset:0};
          const response=await authenticatedFetch(pageUrl(target.operations.listPage,choices),{
            headers:{Authorization:auth}
          });
          if(!response.ok)throw Error("No se pudo consultar "+field.reference.target+" (HTTP "+response.status+").");
          const result=canonicalPage(target.operations.listPage,await response.json(),choices);
          if(!Array.isArray(result.items)||!Number.isInteger(result.total)||
             result.total<result.items.length){
            throw Error("La selección de "+field.reference.target+
              " requiere búsqueda paginada (fuera del perfil actual).");
          }
          found[key]=result.items.map(item=>({
            key:item[target.entity.publicIdentity],
            displayName:item.name?String(item.name):String(item[target.entity.publicIdentity])
          }));
          statuses[key]={state:result.total>result.items.length?"paged":found[key].length?"ready":"empty",resourceLabel:target.view??label({name:target.entity.name}),target};
        }catch(e){
          statuses[key]={state:"error",resourceLabel:target.view??label({name:target.entity.name}),message:e.message};
        }
      }
      if(valid){setReferenceOptions(found);setReferenceStatus(statuses);}
    }
    loadReferences().catch(e=>{if(valid)setError(e.message);});
    return ()=>{valid=false;};
  },[active?.entity.name,auth,capabilities.join("|")]);
  useEffect(()=>{
    const audit=active?.operations?.auditPage;
    const code=selected?.[active?.entity?.publicIdentity];
    if(!auth||!audit||!capabilities.includes(audit.capability)||!code){
      setAuditItems([]);setAuditTotal(0);setAuditError("");return;
    }
    let valid=true;
    setAuditBusy(true);setAuditError("");
    request("auditPage",{code,query:{limit:10,offset:auditOffset}}).then(data=>{
      if(!valid)return;
      if(!Array.isArray(data.items)||!Number.isInteger(data.total))throw Error("Invalid audit response");
      setAuditItems(data.items);setAuditTotal(data.total);
    }).catch(e=>{if(valid){setAuditItems([]);setAuditError(e.message);}})
      .finally(()=>{if(valid)setAuditBusy(false);});
    return ()=>{valid=false;};
  },[auth,active?.entity.name,selected,auditOffset,capabilities.join("|")]);
  async function logIn(event){
    event.preventDefault();
    setLoginBusy(true);setLoginError("");setError("");setNotice("");
    const candidate=btoa(username+":"+password);
    try{
      const response=await fetch("/api/_protocolia/me",{headers:{Authorization:"Basic "+candidate}});
      if(!response.ok)throw Error("Authentication HTTP "+response.status);
      const session=await response.json();
      if(!Array.isArray(session.capabilities))throw Error("Invalid server capability response");
      setSubject(session.username??'');setCapabilities(session.capabilities);
      setAuth("Basic "+candidate);
      setPassword("");
    }catch{
      setAuth("");setCapabilities([]);
      setLoginError("Credenciales incorrectas o servicio no disponible");
    }finally{setLoginBusy(false);}
  }
  // S29b: local account sign-in and sign-up, both published by the contract.
  async function sessionFromAccount(op,data){
    const token=op?.token?data?.[op.token]:undefined;
    if(typeof token!=="string"||!token||token.length>4096)
      throw Error("El servidor no devolvió una sesión válida.");
    const authorization=account.scheme+" "+token;
    // The session is only accepted once the server confirms it; capabilities
    // come from the server, not from the presentation manifest.
    const response=await fetch("/api/_protocolia/me",{headers:{Authorization:authorization},cache:"no-store"});
    if(!response.ok)throw Error("El servidor no confirmó la sesión creada.");
    const session=await response.json();
    if(!Array.isArray(session.capabilities))throw Error("El servidor no devolvió los permisos de la sesión.");
    setAuth(authorization);
    setCapabilities(session.capabilities);
    setSubject(String(session.username??data[account.loginField]??""));
    setPassword("");setAccountValues({});setAccountErrors({});setAccountMode("login");
  }
  async function accountCall(op,body){
    const response=await fetch(op.path,{method:op.method??"POST",headers:{"Content-Type":"application/json"},cache:"no-store",
      body:JSON.stringify(op.requestEnvelope?{[op.requestEnvelope]:body}:body)});
    const raw=await response.text();
    let json=null;try{json=raw?JSON.parse(raw):null;}catch{json=null;}
    const data=op.responseEnvelope?json?.[op.responseEnvelope]:json;
    return {response,data:data&&typeof data==="object"?data:null};
  }
  function accountFailure(result){
    const status=result.response.status;
    return status===401?"Credenciales incorrectas.":
      status===409?"Ya existe una cuenta con esos datos.":
      status===403?"La operación de cuenta no está permitida.":
      status===400?"Revisá los datos ingresados.":
      "No se pudo completar la operación (HTTP "+status+").";
  }
  async function logInAccount(event){
    event.preventDefault();
    if(loginBusy)return;
    if(!account?.login){setLoginError("El contrato no declara un inicio de sesión.");return;}
    if(!String(username).trim()||!password){setLoginError("Completá tu usuario y contraseña.");return;}
    setLoginBusy(true);setLoginError("");
    try{
      const result=await accountCall(account.login,{[account.login.loginInput??account.loginField]:String(username).trim(),
        [account.login.password??"password"]:password});
      if(!result.response.ok){setLoginError(accountFailure(result));return;}
      await sessionFromAccount(account.login,result.data);
    }catch(error){setLoginError(error.message||"No se pudo iniciar sesión.");}
    finally{setLoginBusy(false);}
  }
  async function signUpAccount(event){
    event.preventDefault();
    if(loginBusy)return;
    if(!account?.signUp){setLoginError("El contrato no declara un alta de cuenta.");return;}
    const passwordField=account.signUp.password??"password";
    const found=validateCreate(account.fields??[],accountValues,null,null,null);
    const chosen=String(accountValues[passwordField]??"");
    const length=[...chosen].length;
    if(!length)found[passwordField]="Elegí una contraseña.";
    const bounds=account.signUp.passwordBounds??{min:8,max:256};
    if(length&&(length<bounds.min||length>bounds.max))found[passwordField]="Usá entre "+bounds.min+" y "+bounds.max+" caracteres.";
    setAccountErrors(found);
    if(Object.keys(found).length){
      setLoginError("");
      requestAnimationFrame(()=>document.querySelector('[data-testid="signup-'+Object.keys(found)[0]+'"]')?.focus());
      return;
    }
    setLoginBusy(true);setLoginError("");
    try{
      const body=normalizePayload(account.fields??[],accountValues);
      body[passwordField]=chosen;
      const result=await accountCall(account.signUp,body);
      if(!result.response.ok){setLoginError(accountFailure(result));return;}
      // Sign-up normally issues the session directly; otherwise sign in once.
      if(account.signUp.token&&typeof result.data?.[account.signUp.token]==="string")
        await sessionFromAccount(account.signUp,result.data);
      else if(account.login){
        const login=await accountCall(account.login,{[account.login.loginInput??account.loginField]:body[account.loginField],
          [account.login.password??"password"]:chosen});
        if(!login.response.ok){setLoginError("La cuenta se creó. "+accountFailure(login));return;}
        await sessionFromAccount(account.login,login.data);
      }else setLoginError("La cuenta se creó. Ya podés iniciar sesión.");
    }catch(error){setLoginError(error.message||"No se pudo crear la cuenta.");}
    finally{setLoginBusy(false);}
  }
  async function startExternalLogin(){
    setLoginBusy(true);setLoginError("");
    try{
      if(authConfig.mode==="bff"){window.location.assign("/api/_protocolia/bff/login");return;}
      await beginPkce(authConfig);
    }
    catch(error){setLoginError(error.message);setLoginBusy(false);}
  }
  async function logOut(){
    if(auth==="BFF"){
      try{
        const response=await fetch("/api/_protocolia/bff/logout",{
          method:"POST",headers:{"X-ProtocolIA-CSRF":getBffCsrf()},cache:"no-store"
        });
        if(response.status!==204&&response.status!==401)
          throw Error("No se pudo cerrar la sesión en el servidor.");
      }catch(error){setLoginError(error.message);setError(error.message);return;}
    }
    clearSession();
  }
  function clearSession(){
    setBffCsrf("");
    listRequestEpoch.current++;
    setTaskHome(true);setTaskIntent(null);setTaskRunner(null);setTaskNotice("");setStartupChecked(null);
    setAuth("");setCapabilities([]);setPassword("");setSelected(null);setDetailOpen(false);setCreating(false);setActivePicker("");setItems([]);setError("");setNotice("");setAuditItems([]);setAuditOffset(0);setLoginError("");
    setAccountMode("login");setAccountValues({});setAccountErrors({});
  }
  async function act(kind,params){
    setError("");setNotice("");setLoading(true);
    try{
      const data=await request(kind,params);
      setSummaryRevision(x=>x+1);
      if(kind==="delete"||kind==="create"){
        setDetailOpen(false);setSelected(null);
        if(kind==="create"){setCreating(false);setConfirmDiscard(false);setActivePicker("");}
      }
      else if(data?.[active.entity.publicIdentity]){
        setSelected(data);
        if(kind==="reassignReference")setReassigned(data[operations.reassignReference.behavior.field]);
      }
      const messages={create:"Registro creado correctamente.",delete:"Registro eliminado correctamente.",patchFields:"Cambios guardados correctamente.",patchTogether:operations.patchTogether?.behavior.input.split(",").length===2?"Ambos campos se actualizaron correctamente.":"La clave de negocio se actualizó correctamente.",reassignReference:"Asignación actualizada correctamente.",atomicIncrement:"Cantidad actualizada correctamente."};
      setNotice(messages[kind]??(genericEdits.some(x=>x.name===kind)?"Cambios guardados correctamente.":"Operación realizada correctamente."));
      // The task ends after the list reload, so the menu cannot start another
      // task while this one's form cleanup is still pending.
      const finishing=taskMatches(kind)?messages[kind]??"Operación realizada correctamente.":null;
      try{
        const args=listing();
        const pageResult=await request(args.kind,{query:args.query});
        if(!Array.isArray(pageResult.items)||!Number.isInteger(pageResult.total))
          throw Error("Invalid paginated response");
        setItems(pageResult.items);setTotal(pageResult.total);
      }finally{if(finishing!==null)finishTask(finishing);}
      return data;
    }catch(e){
      if(kind==="create"&&Array.isArray(e.issues)&&e.issues.length){
        const messages={
          required:"Este campo es obligatorio.",
          invalid_initial:"El valor inicial no está permitido.",
          invalid_format:"El formato ingresado no es válido.",
          invalid_choice:"La opción seleccionada no está permitida.",
          invalid_type:"El tipo de dato ingresado no es válido.",
          out_of_range:"El valor está fuera de los límites permitidos.",
          invalid_order:"La fecha no respeta el orden temporal requerido.",
          invalid_comparison:"El valor debe ser mayor que el campo de referencia.",
          duplicate_item:"No repitas elementos.",
          reference:"El elemento indicado no existe.",
          unknown_field:"El dato no forma parte del formulario."
        };
        // A structured value reports a path (contact.address.city, tags[2]); it is shown on its field.
        const root=path=>String(path).split(/[.[]/)[0];
        const errors=Object.fromEntries(e.issues.map(issue=>[root(issue.field),(messages[issue.code]??"El valor no es válido.")+
          (root(issue.field)!==issue.field?" ("+issue.field+")":"")]));
        setFieldErrors(errors);
        requestAnimationFrame(()=>{
          const field=document.querySelector('[data-testid="create-'+e.issues[0].field+'"]')??
            document.querySelector('[data-testid="create-'+root(e.issues[0].field)+'"]');
          field?.focus();
        });
      }
      setError(kind==="patchTogether"&&e.status===409?"Ya existe otro registro con esa combinación de campos. Revisá los valores y volvé a intentar.":e.message);return null;
    }finally{setLoading(false);}
  }
  if(startupError)return <main><h1>Error de contrato</h1><p role="alert">{startupError}</p></main>;
  if(!config||!authConfig)return <main className="startup-loading"><LoadingIndicator message="Preparando aplicación…"/></main>;
  return <main className="shell">
    <header className="app-header">
      <div className="app-heading"><div className="app-eyebrow"><span className="brand-mark" aria-hidden="true">P</span>
        <span>ProtocolIA</span><span className="app-eyebrow-separator" aria-hidden="true">/</span><span>Espacio de trabajo</span></div>
        <h1>{showHome?"Inicio":active.view||active.entity.name}</h1>
        {auth&&<p className="app-heading-help">Consultá, organizá y gestioná tus registros.</p>}
      </div>
      {auth&&<button className="ghost logout-button" onClick={logOut}>Cerrar sesión</button>}
    </header>
    {!auth?<section className="panel login">
      {loginError&&<p className="message error" role="alert">{loginError}</p>}
      {account?<>
        {accountMode==="login"&&account.login?<form onSubmit={logInAccount} data-testid="account-login" noValidate>
          <h2>Ingresar</h2>
          <label className="field"><span>{label({name:account.login?.loginInput??account.loginField})}</span>
            <input data-testid="username" autoComplete="username" value={username}
              onChange={e=>setUsername(e.target.value)} required/></label>
          <label className="field"><span>Contraseña</span>
            <input data-testid="password" type="password" autoComplete="current-password" value={password}
              onChange={e=>setPassword(e.target.value)} required/></label>
          <button type="submit" disabled={loginBusy} data-testid="login-submit">
            {loginBusy?<LoadingIndicator message="Verificando… " compact/>:"Ingresar"}</button>
          {account.signUp&&<button type="button" className="ghost" data-testid="account-signup-open" disabled={loginBusy}
            onClick={()=>{setAccountMode("signup");setLoginError("");}}>Crear cuenta</button>}
        </form>:<form onSubmit={signUpAccount} data-testid="account-signup" noValidate>
          <h2>Crear cuenta</h2>
          {(account.fields??[]).map(field=>{
            const id="signup-"+field.name,error=accountErrors[field.name];
            return <label className="field" key={field.name}>
              <span>{fieldLabel(field)}{field.required?" *":""}</span>
              <input id={id} data-testid={id} value={accountValues[field.name]??""} disabled={loginBusy}
                type={field.uiControl==="month"?"month":field.type==="int32"?"number":field.type==="utcDateTime"?"datetime-local":"text"}
                autoComplete={field.name===account.loginField?"username":"off"}
                aria-invalid={error?"true":undefined} aria-describedby={error?id+"-error":undefined}
                onChange={e=>{const value=e.target.value;
                  setAccountValues(old=>({...old,[field.name]:value}));
                  setAccountErrors(old=>({...old,[field.name]:""}));}}/>
              {field.uiHelp&&<span className="field-hint">{field.uiHelp}</span>}
              {error&&<span className="field-error" id={id+"-error"}>{error}</span>}
            </label>;
          })}
          <label className="field"><span>Contraseña *</span>
            <input data-testid="signup-password" type="password" autoComplete="new-password" disabled={loginBusy}
              value={accountValues[account.signUp?.password??"password"]??""}
              aria-invalid={accountErrors[account.signUp?.password??"password"]?"true":undefined}
              aria-describedby={"signup-password-hint"+(accountErrors[account.signUp?.password??"password"]?" signup-password-error":"")}
              onChange={e=>{const name=account.signUp?.password??"password",value=e.target.value;
                setAccountValues(old=>({...old,[name]:value}));
                setAccountErrors(old=>({...old,[name]:""}));}}/>
            <span className="field-hint" id="signup-password-hint">{"Entre "+(account.signUp?.passwordBounds?.min??8)+" y "+(account.signUp?.passwordBounds?.max??256)+" caracteres."}</span>
            {accountErrors[account.signUp?.password??"password"]&&
              <span className="field-error" id="signup-password-error">{accountErrors[account.signUp?.password??"password"]}</span>}
          </label>
          <button type="submit" disabled={loginBusy} data-testid="signup-submit">
            {loginBusy?<LoadingIndicator message="Creando cuenta… " compact/>:"Crear cuenta"}</button>
          {account.login&&<button type="button" className="ghost" data-testid="account-login-open" disabled={loginBusy}
            onClick={()=>{setAccountMode("login");setLoginError("");}}>Ya tengo cuenta</button>}
        </form>}
        {authConfig.mode!=="demo"&&authConfig.enabled&&<div className="login-provider">
          <button type="button" disabled={loginBusy} data-testid="login-provider" onClick={startExternalLogin}>
            {loginBusy?<LoadingIndicator message="Verificando identidad… " compact/>:"Ingresar con proveedor de identidad"}
          </button></div>}
      </>:authConfig.mode==="jwt"||authConfig.mode==="bff"?<>
        <h2>Ingresar</h2>
        {authConfig.enabled?<button type="button" disabled={loginBusy}
          data-testid="login-provider" onClick={startExternalLogin}>
          {loginBusy?<LoadingIndicator message="Verificando identidad… " compact/>:"Ingresar con proveedor de identidad"}
        </button>:<p role="alert" className="message error">El inicio de sesión externo todavía no está configurado para esta aplicación.</p>}
      </>:<><h2>Ingresar</h2><form onSubmit={logIn}><label className="field"><span>Usuario</span><input data-testid="username" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required/></label>
      <label className="field"><span>Contraseña</span><input data-testid="password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>
      <button type="submit" disabled={loginBusy}>{loginBusy?<LoadingIndicator message="Verificando… " compact/>:"Entrar"}</button></form></>}</section>:
      <>
      {(config.resources??[]).filter(r=>r.operations.inboxPage).map(r=><NotificationInbox
        key={auth+":"+r.entity.name} operations={r.operations} auth={auth} capabilities={capabilities}/>)}
      {((config.resources?.length??0)>1||tasks.length>0)&&<nav className="resource-nav" aria-label="Secciones de la aplicación">
        {tasks.length>0&&<button type="button" data-testid="nav-home" className={showHome?"":"ghost"}
          aria-current={showHome?"page":undefined} disabled={startupPending} onClick={leaveTask}>Inicio</button>}
        {(config.resources??[]).map((r,i)=><button key={r.entity.name}
          className={!showHome&&resourceIndex===i?"":"ghost"}
          aria-current={!showHome&&resourceIndex===i?"page":undefined} disabled={startupPending}
          onClick={()=>{setTaskIntent(null);setTaskHome(false);setTaskNotice("");selectResource(i);}}>{r.view||r.entity.name}</button>)}
      </nav>}
      {showHome?<section className="panel task-home" aria-labelledby="task-home-title" data-testid="task-home">
        <h2 id="task-home-title" ref={homeHeading} tabIndex={-1}>¿Qué querés hacer?</h2>
        {taskNotice&&<p className="message" role="status" data-testid="task-notice">{taskNotice}</p>}
        {startupPending&&<p role="status">Verificando registros iniciales…</p>}
        <ul className="task-grid">{tasks.map(t=>{
          const r=allResources.find(x=>x.entity.name===t.entity);
          return <li key={t.name}><button type="button" className="task-card" data-testid={"task-"+t.name} disabled={startupPending} onClick={()=>startTask(t)}>
            <span className="task-card-label">{t.label}</span>
            {r&&<span className="task-card-area">{r.view||r.entity.name}</span>}
          </button></li>;
        })}</ul>
        {taskRunner&&<TaskRunner key={taskRunner.name} task={taskRunner} resources={allResources} auth={auth}
          label={name=>label({name})} format={(value,path)=>clockDisplay(taskRunner.resultFormats?.[path],value)??cellText(value)}
          onClose={()=>{if(taskRunner.startupRequired){logOut();return;}setTaskRunner(null);returnedHome.current=true;requestAnimationFrame(()=>homeHeading.current?.focus());}}
          onDone={message=>{const t=taskRunner;setTaskRunner(null);setTaskNotice(message?t.label+": listo. "+message:"");
            requestAnimationFrame(()=>homeHeading.current?.focus());}}/>}
      </section>:<>
      {taskIntent&&<div className="task-banner" role="status" data-testid="task-banner">
        <span>Tarea: <strong>{taskIntent.label}</strong>. {taskIntent.kind==="create"?"Completá el formulario.":
          ["atomicBatchIncrement","ownedCollectionDelete","atomicRelatedDecrement"].includes(taskIntent.kind)?
            (items.length?"Elegí los registros en la ventana.":"No hay registros disponibles para esta tarea."):
            "Elegí un registro de la lista y usá la acción correspondiente."}</span>
        <button type="button" className="ghost" data-testid="task-leave" onClick={leaveTask}>Volver al inicio</button>
      </div>}
      {error&&!selected&&!creating&&<p className="message error" role="alert">{error}</p>}
      {notice&&!selected&&!creating&&<p className="message" role="status">{notice}</p>}
      {(active.atomicHistories??[]).map(op=><AtomicHistoryPanel key={"history:"+auth+":"+active.entity.name+":"+op.path} operation={op} identityField={active.entity.publicIdentity} auth={auth} capabilities={capabilities}/>)}
      {(active.atomicCommands??(operations.atomicCommand?[operations.atomicCommand]:[])).map(op=><AtomicCommandPanel key={"atomic:"+auth+":"+active.entity.name+":"+op.path} operation={op} resource={active} resources={config.resources??[]} auth={auth} capabilities={capabilities} onCommitted={refresh}/>)}
      {operations.exactTablePreview?.behavior?.exactTable&&<ExactTablePreviewPanel key={"exact:"+auth+":"+active.entity.name} resource={active} auth={auth} capabilities={capabilities}/>}
      {operations.completedOrderDurationPage?.behavior?.durationReport&&<CompletedOrderDurationPanel key={auth+":"+active.entity.name} resource={active} auth={auth} capabilities={capabilities}/>}
       {operations.groupedStockPage?.behavior?.groupedStock&&<GroupedStockPanel key={auth+":"+active.entity.name} resource={active} resources={config.resources??[]} auth={auth} capabilities={capabilities}/>}
      {operations.placeGroupedDocument?.behavior?.groupedPlacement&&<GroupedPlacementPanel key={"placement:"+auth+":"+active.entity.name} resource={active} resources={config.resources??[]} auth={auth} capabilities={capabilities} onCommitted={refresh}/>}
       {operations.receiveFrozenOrder?.behavior?.frozenReceipt&&<FrozenReceiptPanel key={auth+":"+active.entity.name} resource={active} resources={config.resources??[]} auth={auth} capabilities={capabilities} onCommitted={refresh}/>}
      {operations.commitPricedDocument?.behavior?.pricedDocument?.expectedPrice&&<PricedDocumentPanel key={auth+":"+active.entity.name} resource={active} resources={config.resources??[]} auth={auth} capabilities={capabilities} onCommitted={refresh}/>}
      {can("queryPage")&&<details className="panel filters-panel" data-testid="query-filters">
        <summary className="filters-summary"><span className="filters-summary-title">Buscar y filtrar
          {Object.values(appliedFilters).filter(Boolean).length>0&&<span className="filter-counter">{Object.values(appliedFilters).filter(Boolean).length} activos</span>}
        </span><span className="filters-summary-hint">Mostrar filtros <span className="filters-chevron" aria-hidden="true">⌄</span></span></summary>
        <form className="filters-form" onSubmit={event=>{event.preventDefault();setOffset(0);setAppliedFilters({...draftFilters});}}> 
          <div className="fields">{searchFilters.map(filter=>{
            const source=active.entity.fields.find(f=>f.name===filter.parameter||(!filter.via&&f.name===filter.field));
            const caption=source?fieldLabel(source):label({name:filter.parameter});
            const inputType=source&&isMonthField(source)?"month":
              filter.type==="utcDateTime"?"datetime-local":filter.type==="int32"?"number":"text";
            const hintId=source?.uiHelp?"filter-"+filter.parameter+"-help":undefined;
            const set=value=>setDraftFilters(old=>({...old,[filter.parameter]:value}));
            const current=draftFilters[filter.parameter]??"";
            const choices=active.entity.fields.find(f=>f.name===filter.field&&!filter.via)?.choices;
            // F2: yes/no, unset/set, a closed list, or several values of a closed list.
            const control=filter.operator==="isNull"||filter.type==="boolean"?
              <select aria-label={caption} aria-describedby={hintId} value={current} onChange={event=>set(event.target.value)}>
                <option value="">Todos</option>
                <option value="true">{filter.operator==="isNull"?"Sin valor":"Sí"}</option>
                <option value="false">{filter.operator==="isNull"?"Con valor":"No"}</option>
              </select>:
              choices&&filter.operator==="in"?
              <select multiple aria-label={caption} aria-describedby={hintId} value={current?current.split(","):[]}
                onChange={event=>set([...event.target.selectedOptions].map(o=>o.value).join(","))}>
                {choices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}
              </select>:
              choices&&filter.operator!=="contains"?
              <select aria-label={caption} aria-describedby={hintId} value={current} onChange={event=>set(event.target.value)}>
                <option value="">Todos</option>
                {choices.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}
              </select>:
              <input aria-label={caption} aria-describedby={hintId} type={inputType} value={current}
                placeholder={filter.operator==="in"?"valor, valor":undefined} onChange={event=>set(event.target.value)}/>;
            return <label className="field" key={filter.parameter}>
              <span>{caption}</span>
              {control}
              {source?.uiHelp&&<span className="field-hint field-help-copy" id={hintId}>{source.uiHelp}</span>}
            </label>;
          })}
          {operations.queryPage?.behavior?.sortable&&(()=>{
            const sortable=operations.queryPage.behavior.sortable;
            const name=f=>{const x=active.entity.fields.find(y=>y.name===f);return x?fieldLabel(x):label({name:f});};
            return <label className="field" key={sortable.parameter}>
              <span>Ordenar por</span>
              <select aria-label="Ordenar por" value={draftFilters[sortable.parameter]??""}
                onChange={event=>setDraftFilters(old=>({...old,[sortable.parameter]:event.target.value}))}>
                <option value="">Orden predeterminado</option>
                {sortable.fields.flatMap(f=>[<option key={f} value={f}>{name(f)} (ascendente)</option>,
                  <option key={"-"+f} value={"-"+f}>{name(f)} (descendente)</option>])}
              </select>
            </label>;
          })()}
          </div>
          <div className="actions"><button type="submit">Filtrar</button>
            <button type="button" className="ghost" onClick={()=>{
              setDraftFilters({});setOffset(0);setAppliedFilters({});}}>Limpiar filtros</button>
          </div>
        </form>
      </details>}
      <section className="panel records-panel">
        <div className="heading records-heading"><div><h2 ref={listHeading} tabIndex={-1}>Registros <span className="record-count">{total}</span></h2><p className="panel-helper">Toda la información, en un solo lugar.</p></div><div className="toolbar">
          {["atomicBatchIncrement","ownedCollectionDelete","atomicRelatedDecrement"].map(kind=>{
            const op=operations[kind];
            if(!can(kind)||!can("listPage")||kind!=="atomicBatchIncrement"&&
              (!Array.isArray(op.requiredCapabilities)||!op.requiredCapabilities.every(c=>capabilities.includes(c))))return null;
            if(kind==="atomicRelatedDecrement"&&!op.behavior.relatedEffect?.difference)return null;
            return <CollectionAction key={active.entity.name+":"+kind+":"+offset} operation={op}
              identity={active.entity.publicIdentity} items={items} disabled={loading} request={request}
              autoOpen={taskMatches(kind)} onDismiss={()=>{if(taskMatches(kind))leaveTask();}}
              onCommit={({stale,message})=>{
                if(taskMatches(kind)){if(stale)setTaskIntent(null);else finishTask(message);}
                // Invalidate the stale page even if the subsequent refresh fails.
                if(stale)setItems([]);
                if(offset>0&&kind==="ownedCollectionDelete")setOffset(0);else refresh();
              }}/>;
          })}
          {can("create")&&<button data-testid="open-create" onClick={event=>{createOpener.current=event.currentTarget;setReplacement(null);setDetailRows([{}]);setDetailErrors({});setForm(createEmpty(active.entity.fields));setFieldErrors({});setError("");setConfirmDiscard(false);setCreating(true);}}>Nuevo registro</button>}
          <button className="ghost" onClick={refresh}>Actualizar</button></div></div>
        {loading&&<div className="list-loading"><LoadingIndicator message="Actualizando registros…"/></div>}
        <div className="scroll data-table-scroll" tabIndex={0} role="region" aria-label={"Registros de "+(active.view||active.entity.name)}><table className="data-table"><thead><tr>{tableColumns.map(f=><th key={f.name} scope="col">{fieldLabel(f)}</th>)}<th scope="col" className="table-action">Acción</th></tr></thead>
        <tbody>{items.map(item=><tr key={item[active.entity.publicIdentity]}>
          {tableColumns.map(f=><td key={f.name}>{displayCell(f,item[f.name],referenceOptions)}</td>)}
          <td className="table-action"><button className="ghost" data-testid={"open-detail-"+item[active.entity.publicIdentity]} onClick={event=>{detailOpener.current=event.currentTarget;setError("");setNotice("");setAuditOffset(0);setClearRootValue(false);setSelected(item);setGenericEdit({});setDetailOpen(true);setRename(String(operations.patchFields?item[operations.patchFields.behavior.field]??"": ""));setCompoundEdit(Object.fromEntries((operations.patchTogether?.behavior.input??"").split(",").filter(Boolean).map(name=>[name,String(item[name]??"")])));setReassigned(String(operations.reassignReference?item[operations.reassignReference.behavior.field]??"":""));}}>Detalle</button></td>
        </tr>)}</tbody></table></div>
        {items.length===0&&!loading&&<div className="empty-state" role="status">
          <span className="empty-state-illustration" aria-hidden="true">⌕</span>
          <strong>{Object.values(appliedFilters).some(Boolean)?"Sin resultados para estos filtros":"Todavía no hay registros"}</strong>
          <span>{Object.values(appliedFilters).some(Boolean)?"Probá con otros criterios o limpiá los filtros.":"Los registros que crees van a aparecer acá."}</span>
        </div>}
        <div className="paging"><button className="ghost" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-shownLimit))}>Anterior</button>
          <span>{total===0?0:offset+1}–{Math.min(offset+shownLimit,total)} de {total}</span>
          <button className="ghost" disabled={offset+shownLimit>=total} onClick={()=>setOffset(offset+shownLimit)}>Siguiente</button></div>
      </section>
      <Dialog.Root open={creating} onOpenChange={open=>{if(!createSaving.current){setCreating(open);if(!open)setActivePicker("");}}}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay"/>
          <Dialog.Content className={compactCreate?"modal-content modal-content-compact":"modal-content"} aria-modal={true} aria-describedby={undefined} data-testid="create-dialog"
            onEscapeKeyDown={event=>{
              if(activePicker){event.preventDefault();setActivePicker("");}
              else if(createDirty||confirmDiscard){event.preventDefault();closeCreate();}
            }}
            onInteractOutside={event=>{
              if(createDirty||confirmDiscard){event.preventDefault();closeCreate();}
            }}
            onCloseAutoFocus={event=>{if(createOpener.current?.isConnected){event.preventDefault();createOpener.current.focus();}}}>
            <div className="modal-header"><div><Dialog.Title className="modal-title">{confirmDiscard?"¿Descartar los cambios?":replacement?"Editar registro · "+replacement.code:"Nuevo registro"}</Dialog.Title>
              <Dialog.Description className="modal-description">{confirmDiscard?
                pendingNavigation?"Para cambiar de sección, primero tenés que descartar los cambios sin guardar.":"Si descartás el borrador, se perderán los datos que todavía no guardaste.":
                replacement?"Al guardar se reemplazan todos los renglones. Revisá los cambios antes de continuar.":"Completá los datos para agregarlo al listado."}</Dialog.Description></div>
              <Dialog.Close asChild><button type="button" className="icon-button" aria-label="Cerrar creación" disabled={loading}
                onClick={event=>{if(createDirty||confirmDiscard){event.preventDefault();closeCreate();}}}><span aria-hidden="true">×</span></button></Dialog.Close></div>
            <div className="modal-scroll">
              {confirmDiscard?<div className="draft-discard-panel" data-testid="unsaved-changes-confirmation">
                <div className="draft-discard-illustration" aria-hidden="true">!</div>
                <h3>Hay cambios sin guardar</h3>
                <p>{pendingNavigation?"Podés seguir editando, o descartar el borrador y continuar con la navegación.":"Podés seguir editando sin perder nada, o descartar este borrador para volver al listado."}</p>
                <div className="modal-actions">
                  <button type="button" className="ghost" ref={continueDraftButton} onClick={returnToDraft}>Seguir editando</button>
                  <button type="button" className="discard-button" onClick={discardAndNavigate}>Descartar cambios</button>
                </div>
              </div>:<>
              {error&&<p className="message error" role="alert">{error}</p>}
        {operations.create?.behavior?.moveBatch&&<p className="field-help" data-testid="move-batch-guidance">
          Todas las partidas se liquidan juntas: se calcula el saldo neto por existencia y se
          confirma un solo movimiento. Si alguna partida no es válida o falta saldo, no se guarda ninguna.
        </p>}
        {operations.create?.behavior?.moveUnits&&<p className="field-help" data-testid="move-units-guidance">
          Las unidades se descontarán del origen y se acreditarán en el destino al confirmar.
          Si la transferencia no se completa, no se modificarán los saldos.
        </p>}
        <form noValidate data-testid={"create-form-"+active.entity.name} onSubmit={async event=>{event.preventDefault();
          if(!referencesReady){setError("Esperá a que estén disponibles las opciones relacionadas.");return;}
          const errors=validateCreate(formFields,form,
            operations.reconcileExact?.behavior?.reconcileExact,
            operations.create?.behavior?.moveUnits,
            operations.create?.behavior?.moveBatch);
          setFieldErrors(errors);
          if(Object.keys(errors).length){
            setError("Revisá los campos marcados para continuar.");
            const invalid=Object.keys(errors)[0];
            event.currentTarget.querySelector(`[data-testid="create-${invalid}"]`)?.focus();
            return;
          }
          let lines;
          if(detailPlan){
            if(!detailResource||detailRows.length<1||detailRows.length>detailPlan.maxRows){
              setError("La cantidad de renglones debe estar entre 1 y 20.");return;
            }
            const problems={};
            detailRows.forEach((row,i)=>{
              const errs=validateCreate(detailFields,row);
              for(const [name,message] of Object.entries(errs))problems[i+"."+name]=message;
            });
            setDetailErrors(problems);
            if(Object.keys(problems).length){
              setError("Revisá los renglones marcados para continuar.");
              const first=Object.keys(problems)[0].split(".");
              event.currentTarget.querySelector(
                '[data-testid="detail-row-'+first[0]+'"] [data-testid="create-'+first[1]+'"]'
              )?.focus();
              return;
            }
            lines=detailRows.map(row=>normalizePayload(detailFields,row));
          }
          const body={
            ...normalizePayload(formFields,form),
            ...(detailPlan?{[detailPlan.rowsField]:lines}:{})
          };
          // Only an in-flight save locks the dialog; a list reload does not.
          createSaving.current=true;
          let data;
          try{
            if(replacement)return await saveCollection(body);
            data=await act("create",{body});
          }finally{createSaving.current=false;}
          if(data){setForm(createEmpty(active.entity.fields));setDetailRows([{}]);
            setDetailErrors({});setFieldErrors({});commitCreateClose();}
        }}><div className="form-groups">{groupCreateFields(formFields).map((group,index)=>
          <section className="form-section" key={group.title??"ungrouped"} data-testid={"create-section-"+index}
            aria-label={group.title??"Datos del registro"}>
            {group.title&&<h3 className="form-section-title">{group.title}</h3>}
            <div className="fields">{group.fields.map(field=><FormField key={field.name} field={field} value={form[field.name]} choices={referenceOptions[field.name]}
          required={isRequiredInForm(field,form)}
          conditionallyRequired={Boolean(field.requiredWhen&&form[field.requiredWhen.field]===field.requiredWhen.equals)}
          referenceState={referenceStatus[field.name]} validationError={fieldErrors[field.name]}
           auth={auth} onReferenceResolve={rememberReference}
          pickerOpen={activePicker===field.name}
          onPickerOpenChange={open=>setActivePicker(open?field.name:"")}
          onChange={(name,value)=>{setForm(prev=>({...prev,[name]:value}));setFieldErrors(prev=>{const updated={...prev};delete updated[name];for(const f of active.entity.fields)if(f.requiredWhen?.field===name||f.forbidWhen?.field===name||f.greaterThanField===name||f.afterField===name)delete updated[f.name];
            if(operations.create?.behavior?.moveUnits?.sourceField===name)
              delete updated[operations.create.behavior.moveUnits.targetField];
            return updated;});}}/>)}</div>
          </section>)}</div>
          {detailPlan&&<section className="form-section" aria-label="Renglones de la orden"
            data-testid="dynamic-detail-editor">
            <h3 className="form-section-title">Renglones</h3>
            <p className="field-help">Agregá los renglones necesarios. Se guardan todos con la cabecera, o no se guarda ninguno.</p>
            {detailRows.map((row,index)=><div className="form-section" key={index}
              data-testid={"detail-row-"+index} role="group" aria-label={"Renglón "+(index+1)}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12}}>
                <strong>Renglón {index+1}</strong>
                <button type="button" className="ghost" disabled={loading||detailRows.length===1}
                  aria-label={"Quitar renglón "+(index+1)} onClick={()=>{
                    setDetailRows(previous=>previous.filter((_,i)=>i!==index));
                    setDetailErrors({});
                  }}>Quitar</button>
              </div>
              <div className="fields">{detailFields.map(field=><FormField key={field.name}
                field={field} value={row[field.name]??(field.type==="int32"&&field.required?0:"")}
                choices={referenceOptions[detailReferenceKey(field.name)]}
                referenceState={referenceStatus[detailReferenceKey(field.name)]}
                pickerOpen={activePicker===detailReferenceKey(field.name)+"."+index}
                onPickerOpenChange={open=>setActivePicker(open?detailReferenceKey(field.name)+"."+index:"")}
                onReferenceResolve={(name,choice)=>rememberReference(detailReferenceKey(name),choice)}
                validationError={detailErrors[index+"."+field.name]}
                required={field.required} auth={auth}
                onChange={(name,value)=>{
                  setDetailRows(previous=>previous.map((r,i)=>i===index?{...r,[name]:value}:r));
                  setDetailErrors(prev=>{const next={...prev};delete next[index+"."+name];return next;});
                }}
              />)}</div>
            </div>)}
            <button type="button" className="ghost" data-testid="add-detail-row"
              disabled={loading||detailRows.length>=detailPlan.maxRows}
              onClick={()=>setDetailRows(prev=>[...prev,{}])}>Agregar renglón</button>
            <p className="field-help" role="status">{detailRows.length} de {detailPlan.maxRows} renglones</p>
          </section>}
          <div className="modal-actions"><button type="button" className="ghost" onClick={closeCreate} disabled={loading}>Cancelar</button>
          <button type="submit" disabled={loading||!referencesReady}>{loading?"Guardando…":replacement?"Guardar cambios":"Crear"}</button></div></form></>}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={detailOpen} onOpenChange={open=>{if(!loading){setDetailOpen(open);if(!open)setActivePicker("");}}}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay"/>
          {selected&&<Dialog.Content data-testid="detail-dialog" aria-modal={true} className="modal-content"
            aria-describedby={undefined}
            onEscapeKeyDown={event=>{if(activePicker){event.preventDefault();setActivePicker("");}}}
            onCloseAutoFocus={event=>{event.preventDefault();
              const origin=detailOpener.current?.isConnected?detailOpener.current:listHeading.current;
              origin?.focus();setSelected(null);
            }}>
            <div className="modal-header"><div><p className="modal-kicker">Información del registro</p>
              <Dialog.Title className="modal-title">Detalle: {selected[active.entity.publicIdentity]}</Dialog.Title></div>
              <Dialog.Close asChild><button type="button" className="icon-button" aria-label="Cerrar detalle" disabled={loading}><span aria-hidden="true">×</span></button></Dialog.Close></div>
            <div className="modal-scroll">
            {error&&<p className="message error" role="alert">{error}</p>}
            {notice&&<p className="message" role="status">{notice}</p>}
        {canReconcile&&<LedgerReconciliationPanel
          key={active.entity.name+":"+selected[active.entity.publicIdentity]}
          operation={ledgerReconciliation}
          identity={selected[active.entity.publicIdentity]}
          auth={auth} child={ledgerChild} revision={summaryRevision}
          adjustmentOperation={canAdjustExact?exactAdjustmentOp:null}
          lookupOperation={canAdjustExact&&operations.lookupExactAdjustment&&
            capabilities.includes(operations.lookupExactAdjustment.capability)?
              operations.lookupExactAdjustment:null}
          adjustmentField={exactAdjustmentField}
          onApplied={data=>{setSelected(data);setNotice("Ajuste registrado y auditado correctamente.");setSummaryRevision(n=>n+1);refresh();}}/>}
        {canReadDetailSum&&<RelatedSumPanel
          key={"sumDetails:"+active.entity.name+":"+selected[active.entity.publicIdentity]}
          operation={detailSum}
          identity={selected[active.entity.publicIdentity]}
          auth={auth}
          child={detailResource}
          revision={summaryRevision}/>}
        {canReadRelatedSum&&<RelatedSumPanel
          key={active.entity.name+":"+selected[active.entity.publicIdentity]}
          operation={relatedSum}
          identity={selected[active.entity.publicIdentity]}
          auth={auth}
          child={relatedSumChild}
          revision={summaryRevision}/>}
        {canReplace&&<button type="button" data-testid="open-ownedCollectionReplace"
          disabled={loading} onClick={editCollection}>Editar registro</button>}
        {canReadDetails&&<DetailLinesPanel
          key={active.entity.name+":"+selected[active.entity.publicIdentity]}
          child={detailResource}
          operation={detailQuery}
          filter={detailFilter}
          identity={selected[active.entity.publicIdentity]}
          auth={auth}
          editOps={detailEdits}
          parentGet={detailVersioned?operations.get:null}
          parentWrite={detailCanWrite}
          createOp={detailCreate}
          deleteOp={detailDelete}
          replaceOp={detailReplace}
          rowsField={detailPlan?.rowsField}
          maxRows={detailPlan?.maxRows??20}
          closeField={detailPlan?.closeField} closeState={detailPlan?.closeState}
          revision={summaryRevision}
          onParentLoaded={parent=>setSelected(previous=>
            previous&&previous[active.entity.publicIdentity]===parent[active.entity.publicIdentity]&&
            (previous.documentVersion!==parent.documentVersion||
             (detailPlan?.closeField&&previous[detailPlan.closeField]!==parent[detailPlan.closeField]))?
              {...previous,...parent}:previous)}
          onSaved={()=>setSummaryRevision(n=>n+1)}/>} 
        {relatedLinks.length>0&&<section className="details-section" aria-label="Registros relacionados">
          <h3>Registros relacionados</h3>
          {relatedLinks.map(link=><button type="button" className="ghost"
            key={link.entity+":"+link.field} disabled={loading}
            data-testid={"related-"+link.entity+"-"+link.field}
            onClick={()=>{
              const filters={[link.parameter]:String(selected[active.entity.publicIdentity])};
              setDetailOpen(false);setSelected(null);setError("");setNotice("");
              pushWorkspaceRoute({resourceIndex:link.resourceIndex,offset:0,
                appliedFilters:filters,draftFilters:filters});
            }}>Ver {link.label}{relatedLinks.filter(l=>l.entity===link.entity).length>1?" · "+link.field:""}</button>)}
        </section>}
        <div className="details-section"><h3>Datos generales</h3>
          <dl>{active.entity.fields.filter(field=>(!field.readCapability||capabilities.includes(field.readCapability))&&
            // F4: a field above the caller's level is left out by the server; so is its row here.
            !(field.readLevel&&!Object.hasOwn(selected,field.name))).map(field=><React.Fragment key={field.name}><dt>{fieldLabel(field)}</dt><dd>{displayCell(field,selected[field.name],referenceOptions)}</dd></React.Fragment>)}</dl>
        </div>
        <div className="actions record-actions">
          {mayChange(selected)&&genericEdits.map(op=>{
            // A field the create form leaves to the server (serverDerived) is still
            // sent by an edit that lists it in its editFields.
            const fields=op.editFields.map(name=>active.entity.fields.find(f=>f.name===name)).filter(Boolean)
              .map(f=>f.serverDerived?{...f,serverDerived:false}:f);
            const value=field=>genericEdit[op.name]?.[field.name]??(field.type==="boolean"?String(selected[field.name]??""):selected[field.name]??"");
            const replace=(op.canonicalMethod??op.method)==="PUT";
            return <form key={op.name} data-testid={"generic-edit-"+op.name} onSubmit={e=>{e.preventDefault();
              const next=normalizePayload(fields,Object.fromEntries(fields.map(f=>[f.name,value(f)])));
              const body=replace?next:Object.fromEntries(Object.entries(next).filter(([k,v])=>!sameValue(v,selected[k])));
              if(!Object.keys(body).length){setNotice("No hay cambios para guardar.");return;}
              act(op.name,{code:selected[active.entity.publicIdentity],body}).then(data=>{if(data)setGenericEdit(prev=>({...prev,[op.name]:undefined}));});}}>
              <div className="detail-action-block">
                <h3>{replace?"Reemplazar datos":"Modificar datos"}</h3>
                {replace&&<p className="field-help">Se guardan todos los campos juntos.</p>}
                <div className="fields">{fields.map(field=><FormField key={field.name} field={field} value={value(field)}
                  choices={referenceOptions[field.name]} referenceState={referenceStatus[field.name]}
                  required={replace&&field.type!=="boolean"?field.required:false}
                  auth={auth} onReferenceResolve={rememberReference}
                  pickerOpen={activePicker===op.name+"."+field.name}
                  onPickerOpenChange={open=>setActivePicker(open?op.name+"."+field.name:"")}
                  onChange={(name,v)=>setGenericEdit(prev=>({...prev,[op.name]:{...(prev[op.name]??{}),[name]:v}}))}/>)}</div>
                <button type="submit" data-testid={"save-"+op.name} disabled={loading}>{replace?"Reemplazar":"Guardar cambios"}</button>
              </div>
            </form>;})}
          {can("patchFields")&&<form onSubmit={e=>{e.preventDefault();act("patchFields",{code:selected[active.entity.publicIdentity],body:{[operations.patchFields.behavior.input]:clearRootValue&&active.entity.fields.find(f=>f.name===operations.patchFields.behavior.field)?.nullable?null:active.entity.fields.find(f=>f.name===operations.patchFields.behavior.field)?.type==="int32"?Number(rename):active.entity.fields.find(f=>f.name===operations.patchFields.behavior.field)?.type==="boolean"?rename==="true":rename,...(operations.patchFields.behavior.audit?.length?{expected:selected[operations.patchFields.behavior.field]}:{})}});}}>
            {rootEdits.length>1&&<label className="field"><span>Campo a modificar</span>
              <select data-testid="root-edit-field" value={operations.patchFields.name} disabled={loading}
                onChange={event=>{const next=rootEdits.find(op=>op.name===event.target.value);
                  setRootEditName(next.name);setClearRootValue(false);setRename(String(selected[next.behavior.field]??""));}}>
                {rootEdits.map(op=><option key={op.name} value={op.name}>
                  {fieldLabel(active.entity.fields.find(f=>f.name===op.behavior.field))}</option>)}
              </select></label>}
            {active.entity.fields.find(f=>f.name===operations.patchFields.behavior.field)?.type==="boolean"?
              <label className="field"><span>Modificar {fieldLabel(active.entity.fields.find(f=>f.name===operations.patchFields.behavior.field))}</span>
                <select data-testid="rename" value={rename} required onChange={e=>setRename(e.target.value)}>
                  <option value="" disabled>Seleccionar</option>
                  {BOOLEAN_CHOICES.map(choice=><option key={choice.value} value={choice.value}>{choice.label}</option>)}
                </select></label>:
              <label className="field"><span>Modificar {operations.patchFields.behavior.field}</span><input data-testid="rename" value={rename} onChange={e=>setRename(e.target.value)}/></label>}
            {active.entity.fields.find(f=>f.name===operations.patchFields.behavior.field)?.nullable&&
              <label className="field"><span>Borrar valor</span><input type="checkbox" data-testid="clear-root-value"
                checked={clearRootValue} onChange={event=>setClearRootValue(event.target.checked)} disabled={loading}/></label>}
            <button type="submit" disabled={loading}>Guardar cambios</button></form>}
          {can("patchTogether")&&<form data-testid="compound-update-form" onSubmit={e=>{
              e.preventDefault();
              act("patchTogether",{code:selected[active.entity.publicIdentity],
                body:Object.fromEntries(operations.patchTogether.behavior.input.split(",")
                  .map(name=>[name,compoundEdit[name]??""]))});
            }}>
            <div className="detail-action-block">
              <h3>Actualizar clave de negocio</h3>
              <p className="field-help">Todos los campos de la clave se guardan juntos. Si ya existe esa combinación, no se modifica ningún dato.</p>
              {operations.patchTogether.behavior.input.split(",").map(name=>{
                const field=active.entity.fields.find(f=>f.name===name)??{name};
                return <label className="field" key={name}>
                  <span>{fieldLabel(field)}</span>
                  <input data-testid={"compound-"+name} required
                    minLength={field.minLength} maxLength={field.maxLength}
                    value={compoundEdit[name]??""}
                    onChange={event=>setCompoundEdit(prev=>({...prev,[name]:event.target.value}))}/>
                </label>;
              })}
              <button type="submit" data-testid="save-compound" disabled={loading}>Guardar clave de negocio</button>
            </div>
          </form>}
          {can("reassignReference")&&<form data-testid="reassign-reference" onSubmit={e=>{
              e.preventDefault();
              const field=operations.reassignReference.behavior.field;
              act("reassignReference",{code:selected[active.entity.publicIdentity],
                body:{expected:selected[field],[field]:reassigned}});
            }}>
            <div className="detail-action-block">
              <h3>Cambiar {fieldLabel(active.entity.fields.find(f=>f.name===operations.reassignReference.behavior.field)??{name:operations.reassignReference.behavior.field}).toLowerCase()}</h3>
              <p className="field-help">Elegí un destino y confirmá el cambio. La asignación anterior queda registrada.</p>
              <FormField
                field={active.entity.fields.find(f=>f.name===operations.reassignReference.behavior.field)}
                value={reassigned}
                choices={referenceOptions[operations.reassignReference.behavior.field]}
                referenceState={referenceStatus[operations.reassignReference.behavior.field]}
                auth={auth} onReferenceResolve={rememberReference}
                pickerOpen={activePicker===operations.reassignReference.behavior.field}
                onPickerOpenChange={open=>setActivePicker(open?operations.reassignReference.behavior.field:"")}
                onChange={(name,value)=>setReassigned(value)}
              />
              <button data-testid="confirm-reassign" type="submit" disabled={loading||
                !["ready","paged"].includes(referenceStatus[operations.reassignReference.behavior.field]?.state)||
                !reassigned||reassigned===selected[operations.reassignReference.behavior.field]}>
                {loading?"Guardando…":"Confirmar cambio"}
              </button>
            </div>
          </form>}
          {can("atomicIncrement")&&<form onSubmit={e=>{e.preventDefault();act("atomicIncrement",{code:selected[active.entity.publicIdentity],body:{[operations.atomicIncrement.behavior.input]:Number(increment)}});}}>
            <label className="field"><span>Incrementar {label({name:operations.atomicIncrement.behavior.field})}</span><input data-testid="increment" type="number" min={1} value={increment} onChange={e=>setIncrement(e.target.value)}/></label>
            <button type="submit" disabled={loading}>Incrementar</button></form>}
          {/* F4: a declared recomputation derives the row's fields again on the server. */}
          {can("recompute")&&mayChange(selected)&&<button type="button" className="ghost generated-state-action"
            data-testid="recompute" disabled={loading}
            onClick={()=>act("recompute",{code:selected[active.entity.publicIdentity]})}>
            <span>Recalcular</span>
            <span className="generated-state-target">El servidor vuelve a calcular los valores derivados.</span>
          </button>}
          {transitions.filter(op=>capabilities.includes(op.capability) &&
            (!assignedField||(subject&&selected[assignedField.name]===subject&&
              ownerField&&selected[ownerField.name]!==subject&&can("get")))&&
            mayChange(selected)&&String(selected[op.behavior.field])===String(op.behavior.from)).map(op=>
            <button type="button" className="ghost generated-state-action" key={op.name} data-testid={"transition-"+op.name}
              disabled={loading} onClick={()=>act(op.name,{code:selected[active.entity.publicIdentity]})}>
              <span>{transitionLabel(op)}</span>
              <span className="generated-state-target">Estado nuevo: {cellText(op.behavior.to)}</span>
            </button>)}
        </div>
        {can("auditPage")&&<section className="audit-history" data-testid="audit-history">
          <div className="heading"><h3>Historial de cambios <span className="muted">({auditTotal})</span></h3></div>
          {auditBusy&&<div className="list-loading"><LoadingIndicator message="Cargando historial…"/></div>}
          {auditError&&<p role="alert" className="message error">{auditError}</p>}
          {!auditBusy&&!auditError&&<div className="scroll" tabIndex={0} role="region" aria-label="Historial de cambios"><table aria-label="Historial de cambios">
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Operación</th><th>Campo</th><th>Antes</th><th>Después</th></tr></thead>
            <tbody>{auditItems.map(entry=><tr key={entry.id}>
              <td>{entry.occurredAt}</td><td>{entry.actor}</td><td>{entry.operationName}</td>
              <td>{entry.fieldName}</td><td>{entry.beforeValue??"—"}</td><td>{entry.afterValue??"—"}</td>
            </tr>)}</tbody>
          </table></div>}
          {!auditBusy&&!auditError&&auditTotal===0&&<p>No hay cambios registrados.</p>}
          <div className="paging">
            <button className="ghost" data-testid="audit-prev" disabled={auditBusy||auditOffset===0}
              onClick={()=>setAuditOffset(Math.max(0,auditOffset-10))}>Anterior</button>
            <span>{auditTotal===0?0:auditOffset+1}–{Math.min(auditOffset+10,auditTotal)} de {auditTotal}</span>
            <button className="ghost" data-testid="audit-next" disabled={auditBusy||auditOffset+10>=auditTotal}
              onClick={()=>setAuditOffset(auditOffset+10)}>Siguiente</button>
          </div>
        </section>}
        {can("delete")&&mayChange(selected,true)&&<button className="ghost" disabled={loading} onClick={()=>{
          if(!window.confirm("¿Eliminar "+selected[active.entity.publicIdentity]+"?"))return;
          act("delete",{code:selected[active.entity.publicIdentity]});
        }}>Eliminar</button>}
            </div>
          </Dialog.Content>}
        </Dialog.Portal>
      </Dialog.Root>
      </>}
      </>
    }
  </main>;
}

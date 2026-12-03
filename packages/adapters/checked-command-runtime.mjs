// Both generators use the same validated command SQL and routing manifest.
import {atomicCommandRuntime,compileAtomicCommandOperations,streamWire} from "./atomic-command.mjs";
import {compileUnifiedStreamSql} from "./unified-stream-sql.mjs";
export function checkedCommandRuntime(ir,api){
 const base=atomicCommandRuntime(ir,api,true);
 if(!base)return null;
 const bindings=compileAtomicCommandOperations(ir,api),b=bindings.get(base.name);
 if(!b.composition)return base;
 if(ir.entities.some(e=>/^pia_/i.test(e.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2"))))throw Error("Reserved stream storage name");
 const native=compileUnifiedStreamSql(ir,api),routes={};
 for(const [key,kind] of [["payment","streamPayment"],["reversal","streamReversal"],["close","streamClose"]]){
  const route=b.composition.spec.routes[key],wire=streamWire(kind);
  routes[route.operation]={name:route.operation,capability:route.capability,functionName:native.wire[key],parameters:Object.entries(wire.input).filter(([n])=>n!=="command").map(([name,type])=>({name,type})),requiredRead:base.requiredRead,scopeColumns:{}};
 }
 return {...base,functionName:native.wire.activation,ddl:[...base.ddl,native.ddl],routes};
}

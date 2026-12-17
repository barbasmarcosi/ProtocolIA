import type {IrDocument,IrOperation} from "@protocolia/domain/ir";
export function assertTransportWire(ir:IrDocument):void;
export function transportMethod(op:IrOperation,canonical:string):string;
export function transportStatus(op:IrOperation,canonical:number):number;
export function pageBounds(op:IrOperation):{limitMin:number;limitMax:number;limitDefault:number;offsetDefault:number;offsetMax:number}|undefined;
export function bodyEnvelopes(op:IrOperation):{requestEnvelope?:string;responseEnvelope?:string};
export function pathIdentity(ir:IrDocument,op:IrOperation):{parameter:string;key:string}|undefined;

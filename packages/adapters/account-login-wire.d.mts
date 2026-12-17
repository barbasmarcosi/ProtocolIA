import type {IrEntity,IrOperation} from "@protocolia/domain/ir";
export function accountLoginWire(ir:{entities:IrEntity[]},op:IrOperation,api?:unknown): {loginInput?:string;loginColumns?:string[];tokenOnly?:boolean;schemeField?:string}|null;
export function accountLoginKeySql(ir:{entities:IrEntity[];operations:IrOperation[]}): string[];

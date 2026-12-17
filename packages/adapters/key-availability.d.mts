import type {IrEntity,IrOperation} from "@protocolia/domain/ir";
export function keyAvailabilityPlans(ir:{entities:IrEntity[];operations:IrOperation[]}): Map<string,{parameter:string;response:string;minLength:number;maxLength:number;nest:string;spring:string}>;

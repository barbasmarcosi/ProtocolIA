import type {IrDocument} from "../contracts/src/ir.js";
export function accountRelationshipPlans(ir:Pick<IrDocument,"entities"|"operations">,api?:unknown):{plans:Map<string,{table:string;accountTable:string;keyColumn:string;lookupColumn:string;lookup:string;fields:string[];membership:string;envelope:string;select:string}>;schema:string[]};

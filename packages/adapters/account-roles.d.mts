import type {IrEntity,IrOperation} from "@protocolia/domain/ir";
type Ir={entities:IrEntity[];operations:IrOperation[]};
export function accountRolePlan(ir:Ir):{entity:string;field:string;table:string;column:string;idColumn:string;loginColumn:string;initial:string;bootstrap?:string;grants:Record<string,string[]>}|null;
export function plainOwnerTables(ir:Ir):{entity:string;table:string;column:string}[];
export function referencedOwnerTables(ir:Ir,accountName:string):{entity:string;table:string;column:string}[];
export function accountAdminPlans(ir:Ir):Map<string,Record<string,unknown>>;
export function accountRoleSql(ir:Ir):string[];
export function accountAdminSql(ir:Ir,plan:Record<string,unknown>,p:{actor:string;key:string;target:string;value?:string}):Record<string,string>;

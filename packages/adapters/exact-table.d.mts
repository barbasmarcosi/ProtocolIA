export interface ExactTableBound {readonly name:string;readonly min:string;readonly max:string;}
export interface ExactTablePlan {
 readonly sql:string;readonly sqlSpring:string;readonly parameterNames:readonly string[];
 readonly parameters:readonly ExactTableBound[];readonly columns:readonly ExactTableBound[];readonly count:string;
 bind(values:unknown):string[];
}
export function compileExactTable(spec:unknown):ExactTablePlan;
export const INTEGER_WIRE_PATTERN:string;
export const INTEGER_WIRE_MAX:number;

export declare const DERIVATION_LIMIT: Readonly<{length:number;nodes:number;hops:number;derive:number;require:number;sums:number}>;
export declare function unitScale(spec: string): Record<string,{family:number;factor:string}>;
export declare function parseExpression(text: string): unknown;
export declare function compileExpression(ir: unknown, entity: string, tree: unknown, alias?: string, depth?: number): {sql:string;type:string;scale?:unknown};
export declare function derivationModel(ir: unknown, op: unknown): {derive:unknown[];require:unknown[];related:unknown[]};
export declare function documentFunction(op: string): string;
export declare function recomputeFunction(op: string): string;
export declare function documentFunctionSql(ir: unknown, op: unknown, named: {entity:string;field:string;function:string;need:number}[], spec?: unknown): string;
export declare function recomputeFunctionSql(ir: unknown, op: unknown, access: {function:string;need:number;read?:number}): string;
export declare function documentOperation(ir: unknown, op: unknown): boolean;
export declare function derivationPlans(ir: unknown, deps: {sharedPlan:(entity:string)=>any;levelFunction:(entity:string)=>string;levels:Map<string,{level:number}>;spec?:unknown}): {plans:Map<string,{document?:{function:string;rowsField?:string;childEntity?:string;maxRows?:number;derived:string[]};recompute?:{function:string}}>;schema:string[]};

export function derivedFields(ir: unknown, entityName: string, spec?: unknown): string[];

export declare const INVERSE_LINK_KINDS: readonly string[];
export declare function inverseLinkPlans(ir: unknown): Map<string, {entity:string;table:string;source:string;target:string;kind:string;pairs:Record<string,string>;copy:string[];linked:string}>;
export declare function inverseLinkSchema(ir: unknown): string[];

export interface AtomicBinding {plan:{functionName:string;ddl:string;lockOrder:readonly string[];appendCollections:readonly {table:string;columns:readonly {name:string;min:string;max:string}[];countMax:number}[]};participants:string[];parameters:{name:string;type:string}[];resultRows:Record<string,string[]>;}
export function bindAtomicCommand(entities:unknown,spec:unknown,anchor:string):AtomicBinding;
export function validateAtomicCommandBindings(ir:unknown):Map<string,AtomicBinding>;
export const COMMAND_ID_PATTERN:string;
export const COMMAND_INTEGER_PATTERN:string;
export function compileAtomicCommandOperations(ir:unknown,api:unknown):Map<string,AtomicBinding>;

export const STREAM_KINDS:readonly string[];
export function streamWire(kind:string):{input:Record<string,string>;output:Record<string,string>};

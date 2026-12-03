export interface AtomicBinding {plan:{functionName:string;ddl:string;lockOrder:readonly string[]};participants:string[];parameters:{name:string;type:string}[];resultRows:Record<string,string[]>;}
export function bindAtomicCommand(entities:unknown,spec:unknown,anchor:string):AtomicBinding;
export function validateAtomicCommandBindings(ir:unknown):Map<string,AtomicBinding>;
export const COMMAND_ID_PATTERN:string;
export const COMMAND_INTEGER_PATTERN:string;
export function compileAtomicCommandOperations(ir:unknown,api:unknown):Map<string,AtomicBinding>;

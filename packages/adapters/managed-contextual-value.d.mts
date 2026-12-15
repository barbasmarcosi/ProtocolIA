export type ContextualValue={name:string;type:"string";min:number;max:number;pattern?:string}|{name:string;type:"int32";min:number;max:number}|{name:string;type:"enum";values:string[]};
export function contextualValue(field:unknown,textMaximum?:number):ContextualValue|null;
export function contextualValueTyped(v:ContextualValue,path:string):string;
export function contextualValueBounded(v:ContextualValue,path:string):string;
export function contextualValueStored(v:ContextualValue,object:string):string;
export function contextualValueCurrent(v:ContextualValue,column:string):string;
export function contextualValueSchemaMatches(v:ContextualValue,schema:unknown):boolean;

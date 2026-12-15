import type {bindManagedContextualDiscovery} from "./managed-contextual-list.mjs";
export interface ManagedContextualEditField {name:string;type:"string"|"int32"|"enum";min?:number;max?:number;values?:string[]}
export interface ManagedContextualEditPlan {entity:string;key:string;operation:string;gate:string;readGate:string;rules:Array<{capability:string;reference:string}>;fields:ManagedContextualEditField[];when?:{field:string;values:string[]};concurrency:"compareEdited";projection:string[];readiness:string}
export function bindManagedContextualSurface<T extends {operations:unknown[]}>(ir:T):{edits:ManagedContextualEditPlan[];discoveryIr:T;discovery:ReturnType<typeof bindManagedContextualDiscovery<T>>};
export function managedContextualEditSql(ir:unknown,name:string,options?:{withTable?:boolean;auditOperations?:string[]}):ManagedContextualEditPlan&{schema:string[];functionName:string};
export function managedContextualEditsSql(ir:unknown):Array<ManagedContextualEditPlan&{schema:string[];functionName:string}>;
export function assertManagedContextualEditSchema(ir:unknown,name:string,api:unknown):ManagedContextualEditPlan;

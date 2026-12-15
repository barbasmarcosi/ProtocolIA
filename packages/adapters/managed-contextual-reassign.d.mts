import type {bindManagedContextualSurface} from "./managed-contextual-edit.mjs";
export interface ManagedContextualReassignPlan {entity:string;key:string;operation:string;gate:string;readGate:string;reference:string;grant:{capability:string;reference:string};rules:Array<{capability:string;reference:string}>;eligible:string[];when?:{field:string;values:string[]};concurrency:"compareReference";readiness:string}
export function bindManagedContextualRelations<T extends {operations:unknown[]}>(ir:T):{reassigns:ManagedContextualReassignPlan[];surfaceIr:T;surface:ReturnType<typeof bindManagedContextualSurface<T>>};
export function managedContextualReassignSql(ir:unknown,name:string,options?:{withTable?:boolean;auditOperations?:string[]}):ManagedContextualReassignPlan&{schema:string[];functionName:string};
export function managedContextualReassignsSql(ir:unknown):Array<ManagedContextualReassignPlan&{schema:string[];functionName:string}>;
export function assertManagedContextualReassignSchema(ir:unknown,name:string,api:unknown):ManagedContextualReassignPlan;

export interface ManagedContextualPlan {entity:string;key:string;operation:string;gate:string;rules:Array<{capability:string;reference:string}>;fields:string[];readiness:string}
export function bindManagedContextualRead(ir:unknown,spec:unknown):ManagedContextualPlan;
export function bindManagedContextualReads(ir:unknown):ManagedContextualPlan[];
export function assertManagedContextualReadSchema(ir:unknown,name:string,api:unknown):ManagedContextualPlan;

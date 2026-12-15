import type {ManagedContextualPlan} from "./managed-contextual-read.mjs";
export interface ManagedContextualTransitionPlan {entity:string;key:string;operation:string;gate:string;readGate:string;field:string;from:string;to:string;rules:Array<{capability:string;reference:string}>;readiness:string}
export function bindManagedContextualProfile<T extends {operations:unknown[]}>(ir:T):{reads:ManagedContextualPlan[];transitions:ManagedContextualTransitionPlan[];readIr:T};
export function bindManagedContextualTransition(ir:unknown,spec:unknown):ManagedContextualTransitionPlan;
export function assertManagedContextualTransitionSchema(ir:unknown,name:string,api:unknown):ManagedContextualTransitionPlan;

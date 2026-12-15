import type {bindManagedContextualLifecycle} from "./managed-contextual-create.mjs";
export interface ManagedContextualListPlan {entity:string;key:string;operation:string;gate:string;rules:Array<{capability:string;reference:string}>;fields:string[];maximum:number;readiness:string}
export function bindManagedContextualDiscovery<T extends {operations:unknown[]}>(ir:T):{lists:ManagedContextualListPlan[];lifecycleIr:T;lifecycle:ReturnType<typeof bindManagedContextualLifecycle<T>>};
export function bindManagedContextualList(ir:unknown,spec:unknown):ManagedContextualListPlan;
export function assertManagedContextualListSchema(ir:unknown,name:string,api:unknown):ManagedContextualListPlan;

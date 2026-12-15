import type {ContextualValue} from "./managed-contextual-value.mjs";
import type {ManagedContextualPlan} from "./managed-contextual-read.mjs";
import type {ManagedContextualTransitionPlan} from "./managed-contextual-transition.mjs";
export interface ManagedContextualCreatePlan {entity:string;key:string;operation:string;gate:string;readGate:string;actor:{capability:string;reference:string};assignee:{capability:string;reference:string};initial:{field:string;value:string};inputs:ContextualValue[];eligible:string[];readiness:string}
export function bindManagedContextualLifecycle<T extends {operations:unknown[]}>(ir:T):{creates:ManagedContextualCreatePlan[];transitionIr:T;profile:{reads:ManagedContextualPlan[];transitions:ManagedContextualTransitionPlan[];readIr:T}};
export function bindManagedContextualCreate(ir:unknown,spec:unknown):ManagedContextualCreatePlan;
export function assertManagedContextualCreateSchema(ir:unknown,name:string,api:unknown):ManagedContextualCreatePlan;

import type {bindManagedContextualRelations} from "./managed-contextual-reassign.mjs";
export type ManagedContextualFamilyName="read"|"transition"|"create"|"list"|"edit"|"reassign"|"profile"|"upsert";
export interface ManagedContextualFamily {readonly family:ManagedContextualFamilyName;readonly kind:string;readonly key:string;readonly effect:string;readonly success:number;readonly body:boolean;readonly statuses:readonly number[];readonly maximum:number;
 assert(ir:unknown,name:string,api:unknown):unknown;sql(ir:unknown,name:string,first:boolean,audit?:ManagedContextualAudit):{schema:string[];functionName:string}}
/** Shared audit scope when one identity governs several resources: every operation of the family across resources. */
export interface ManagedContextualAudit {operations:string[];edges:Array<{operation:string;from?:string;to?:string}>;maximum:number;firstOfEntity:boolean}
export const MANAGED_CONTEXTUAL_RESOURCE_MAXIMUM:number;
export const MANAGED_CONTEXTUAL_FAMILIES:readonly ManagedContextualFamily[];
export interface ManagedContextualPolicyEntry<T> {family:ManagedContextualFamilyName;operation:string;plan:{operation:string;entity:string;gate:string};scopeIr:T}
export function bindManagedContextualPolicy<T extends {operations:unknown[]}>(ir:T):{operations:ManagedContextualPolicyEntry<T>[];bound:ReturnType<typeof bindManagedContextualRelations<T>>;resources:string[]};
export function managedContextualPolicySql(ir:unknown,api:unknown):{policy:{operations:ManagedContextualPolicyEntry<unknown>[]};plans:Record<ManagedContextualFamilyName,Array<{schema:string[];functionName:string}>>;read:unknown;reads:unknown[];resources:string[];count:number};
export function managedContextualWireResponses(family:ManagedContextualFamilyName,successSchema:unknown):Record<string,unknown>;
export interface ManagedContextualPolicyModel {version:"managed-contextual-policy/v1";families:ManagedContextualFamilyName[];operations:Array<{operation:string;family:ManagedContextualFamilyName;entity:string;effect:string;
 authority:{gate:string;readGate?:string;scope?:Array<{capability:string;reference:string}>};roles:string[];when?:{field:string;values:string[]};concurrency?:string;change:Record<string,unknown>;statuses:number[];success:number}>}
export function managedContextualPolicyModel(ir:unknown):ManagedContextualPolicyModel|null;

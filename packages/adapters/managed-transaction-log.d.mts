export interface ManagedTransactionLogEntry {operation:string;family:string;entity:string;key:string;code:number;secondary?:string[];secondaryViewable:boolean}
export interface ManagedTransactionLogIdentityEvent {event:string;source:"auth"|"identity"|"credential";subject:string;kind:string;code:number;primary:"required"|"optional"|"none";secondary:boolean;secondaryViewable:boolean}
export interface ManagedNotificationRule {name:string;code:number;on:string[];recipient:"primary"|"secondary";subject:string}
export interface ManagedNotifications {mailbox:{entity:string;owner:string;address:string};rules:ManagedNotificationRule[]}
export interface ManagedTransactionLogPlan {profile:string;operation:string;gate:string;code:number;maximum:number;identity:{entity:string;key:string;role:string};entries:ManagedTransactionLogEntry[];identityEvents:ManagedTransactionLogIdentityEvent[];notifications?:ManagedNotifications;readiness:string}
export const TRANSACTION_LOG_FUNCTION:string;
export function withoutTransactionLog<T extends {operations:unknown[]}>(ir:T):T;
export function bindManagedTransactionLog(ir:unknown):ManagedTransactionLogPlan|null;
export function managedTransactionLogSql(ir:unknown):(ManagedTransactionLogPlan&{schema:string[];functionName:string;operations:string[]})|null;
export function assertManagedTransactionLogSchema(ir:unknown,api:unknown):ManagedTransactionLogPlan|null;
export function managedTransactionLogModel(ir:unknown):unknown;

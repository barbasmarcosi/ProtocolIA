export const PASSWORD_CHANGE_FIELDS:readonly ["currentPassword","newPassword","confirmPassword"];
export const PASSWORD_RESET:{readonly ttlSeconds:number;readonly attempts:number;readonly secretLength:number};
export function bindManagedIdentity(ir:unknown):null|{entity:string;loginOperation:string;provisionOperation?:string;logoutOperation?:string;passwordChangeOperation?:string;passwordResetRequestOperation?:string;passwordResetCompleteOperation?:string;passwordReset?:{ttlSeconds:number;attempts:number;secretLength:number};adminOperations?:Record<string,string>};
export function assertManagedIdentityLoginSchema(ir:unknown,api:unknown):unknown;

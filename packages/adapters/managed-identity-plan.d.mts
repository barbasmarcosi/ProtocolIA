export const PASSWORD_CHANGE_FIELDS:readonly ["currentPassword","newPassword","confirmPassword"];
export function bindManagedIdentity(ir:unknown):null|{entity:string;loginOperation:string;provisionOperation?:string;logoutOperation?:string;passwordChangeOperation?:string;adminOperations?:Record<string,string>};
export function assertManagedIdentityLoginSchema(ir:unknown,api:unknown):unknown;

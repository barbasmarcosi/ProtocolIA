export type BatchPlan={of:string;mode:"edit"|"transition"|"delete";ids:string;changes?:string;max:number;identityType:"string"|"int32"};
export function batchPlans(ir:unknown):Map<string,BatchPlan>;

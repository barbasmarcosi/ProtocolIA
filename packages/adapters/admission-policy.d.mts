import type {IrDocument, IrEntity} from '@protocolia/jhipster';
export interface AdmissionPlan {
  ddl:string;admitSql:string;withdrawSql:string;membershipTable:string;eventTable:string;
}
export function compileAdmissionPolicy(ir:IrDocument,policy:NonNullable<IrEntity['admissionPolicy']>):AdmissionPlan;

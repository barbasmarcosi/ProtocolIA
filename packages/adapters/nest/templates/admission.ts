export class AdmissionFailure extends Error {
  constructor(public readonly status:number, message:string){super(message);}
}
export async function executeAdmission(subject:string, capabilities:string[], capability:string,
  sql:string, withdraw:boolean, input:unknown,
  query:(sql:string,args:string[])=>Promise<{rows:Array<{state?:string}>}>):Promise<unknown> {
  if(typeof subject!=="string"||!subject.trim()||subject.length>128)
    throw new AdmissionFailure(401,"unauthenticated");
  if(!capability||!capabilities.includes(capability))throw new AdmissionFailure(403,"forbidden");
  if(!input||typeof input!=="object"||Array.isArray(input))throw new AdmissionFailure(400,"invalid_input");
  const data=input as Record<string,unknown>;
  if(Object.keys(data).sort().join(",")!=="name,section"||typeof data.name!=="string"||
    !/^[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?$/.test(data.name)||typeof data.section!=="string"||
    !/^[0-9]{3}$/.test(data.section))throw new AdmissionFailure(400,"invalid_input");
  try {
    const result=await query(sql,[subject,data.name,data.section]);
    if(withdraw)return null;
    const state=result.rows[0]?.state;
    if(state!=="enrolled"&&state!=="waitlisted")throw new Error("Unexpected admission state");
    return {course:{name:data.name,section:data.section},state};
  }catch(error){
    const e=error as {code?:string;message?:string};
    if(e.code==="P0001"&&["duplicate_course","credits_exceeded","schedule_conflict","capacity_exhausted"].includes(e.message??""))
      throw new AdmissionFailure(409,e.message!);
    if(e.code==="P0002"&&["participant_not_found","resource_not_found","membership_not_found"].includes(e.message??""))
      throw new AdmissionFailure(404,"not_found");
    throw new AdmissionFailure(500,"internal_error");
  }
}

// Transport validation shared by generated adapter plans. No authentication is
// performed here: subject must already be verified by the server's auth layer.
export function admissionArguments(subject, input) {
  if(typeof subject!=='string'||!subject.trim()||subject.length>128)
    throw Object.assign(new Error('Authenticated participant required'),{status:401});
  if(!input||typeof input!=='object'||Array.isArray(input)||
    Object.keys(input).length!==2||!Object.hasOwn(input,'name')||!Object.hasOwn(input,'section')||
    typeof input.name!=='string'||!/^[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?$/.test(input.name)||
    typeof input.section!=='string'||!/^[0-9]{3}$/.test(input.section))
    throw Object.assign(new Error('Expected course name and three-digit section only'),{status:400});
  return [subject,input.name,input.section];
}

export function admissionError(error) {
  const conflicts=new Set(['duplicate_course','credits_exceeded','schedule_conflict','capacity_exhausted']);
  const missing=new Set(['participant_not_found','resource_not_found','membership_not_found']);
  if(error?.code==='P0001'&&conflicts.has(error.message))
    return {status:409,code:error.message};
  if(error?.code==='P0002'&&missing.has(error.message))
    return {status:404,code:'not_found'};
  // Lock corruption, unexpected SQL failures and unsupported isolation are not
  // user conflicts. Do not leak database text through the HTTP response.
  return {status:500,code:'internal_error'};
}

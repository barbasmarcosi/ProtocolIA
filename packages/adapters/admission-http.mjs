// Fail closed on IR/OpenAPI disagreement before emitting self-service handlers.
export function assertAdmissionOpenApi(ir, api, op) {
  if(!['admitSelf','withdrawSelf'].includes(op.behavior?.kind))return;
  const entity=ir.entities.find(e=>e.name===op.entity);
  if(!entity?.admissionPolicy)throw Error('Self-admission requires a bound policy');
  const resolve=s=>{
    if(s?.$ref){
      if(!s.$ref.startsWith('#/components/schemas/'))throw Error('Unsupported admission schema reference');
      return api.components?.schemas?.[s.$ref.slice('#/components/schemas/'.length)];
    }
    return s;
  };
  const exact=(s,keys)=>{
    s=resolve(s);
    return s?.type==='object'&&!s.allOf&&!s.oneOf&&!s.anyOf&&
      JSON.stringify(Object.keys(s.properties??{}).sort())===JSON.stringify([...keys].sort())&&
      JSON.stringify([...(s.required??[])].sort())===JSON.stringify([...keys].sort());
  };
  const selectors=s=>{
    s=resolve(s);
    return exact(s,['name','section'])&&['name','section'].every(k=>{
      const f=resolve(s.properties[k]);
      return f?.type==='string'&&!f.nullable&&f.pattern===(k==='name'?'^[A-Za-z]{1,4}[0-9]{3}[A-Za-z]?$':'^[0-9]{3}$');
    });
  };
  const admit=op.behavior.kind==='admitSelf';
  const path=api.paths?.[op.path],http=path?.[op.method.toLowerCase()];
  if(!http||path.parameters?.length)throw Error('Missing admission HTTP binding');
  if(admit){
    const response=resolve(http.responses?.['201']?.content?.['application/json']?.schema);
    const state=resolve(response?.properties?.state);
    if(http.parameters?.length||!http.requestBody?.required||
       !selectors(http.requestBody.content?.['application/json']?.schema)||
       !exact(response,['course','state'])||!selectors(response.properties.course)||
       state?.type!=='string'||JSON.stringify([...(state.enum??[])].sort())!==JSON.stringify(['enrolled','waitlisted']))
      throw Error('Invalid admission request/response schema');
  }else{
    const params=http.parameters??[];
    if(http.requestBody||params.length!==2||params.some(p=>p.in!=='path'||!p.required)||
       !selectors({type:'object',properties:Object.fromEntries(params.map(p=>[p.name,p.schema])),required:params.map(p=>p.name)})||
       !http.responses?.['204']||http.responses['204'].content)
      throw Error('Invalid withdrawal request/response schema');
  }
}

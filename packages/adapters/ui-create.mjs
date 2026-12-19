// F2/R10: the generated create form offers exactly the fields the contract's
// create request carries. A field the request does not carry (a
// server-stamped moment, a write lock changed by its own operation,
// a list written by its own operation) is answered by the server, never
// typed by the user; the form would otherwise send a field the server refuses.
const schemaOf=(openapi,schema)=>{
  for(let i=0;i<8&&schema?.$ref;i++){
    const m=/^#\/components\/schemas\/(.+)$/.exec(schema.$ref);
    schema=m?openapi.components?.schemas?.[decodeURIComponent(m[1])]:undefined;
  }
  return schema;
};
// The rows of a document created with its header (createDetails) are typed by
// the row schema of the header's create request: a row field it does not carry
// (the row's identity, a derived amount) is answered by the server too.
function documentRowFields(ir,openapi,entity){
  const op=(ir.operations??[]).find(o=>o.behavior?.kind==="create"&&o.behavior.createDetails?.childEntity===entity.name);
  if(!op)return null;
  const method=String(op.wire?.method??op.method).toLowerCase();
  let schema=schemaOf(openapi,openapi?.paths?.[op.path]?.[method]?.requestBody?.content?.["application/json"]?.schema);
  if(op.requestEnvelope)schema=schemaOf(openapi,schema?.properties?.[op.requestEnvelope]);
  const rows=schemaOf(openapi,schema?.properties?.[op.behavior.createDetails.rowsField]);
  const row=schemaOf(openapi,rows?.type==="array"?rows.items:undefined);
  if(!row||row.type!=="object"||!row.properties)return null;
  return new Set([...Object.keys(row.properties),op.behavior.createDetails.parentField]);
}
export function createRequestFields(ir,openapi,entity){
  const op=(ir.operations??[]).find(o=>o.entity===entity.name&&o.behavior?.kind==="create"&&!o.password);
  if(!op)return documentRowFields(ir,openapi,entity);
  const method=String(op.wire?.method??op.method).toLowerCase();
  let schema=schemaOf(openapi,openapi?.paths?.[op.path]?.[method]?.requestBody?.content?.["application/json"]?.schema);
  if(op.requestEnvelope)schema=schemaOf(openapi,schema?.properties?.[op.requestEnvelope]);
  if(!schema||schema.type!=="object"||!schema.properties)return null;
  const names=new Set(Object.keys(schema.properties));
  // A parent named on the create path (/courses/{course}/lessons) is still
  // chosen in the form; the screen sends it on the path, not in the body.
  if(op.wire?.parent?.field)names.add(op.wire.parent.field);
  return names;
}
// Fields of an entity the create form must not offer.
export function serverAnswered(ir,openapi,entity){
  const names=createRequestFields(ir,openapi,entity);
  return entity.fields.filter(f=>f.stampedWhen||(names&&!names.has(f.name)&&!f.ownerManaged&&!f.serverIdentity)).map(f=>f.name);
}

// Only expose navigation supported by a declared reference and query capability.
export function relatedNavigation(resources,parent,capabilities){
  return resources.flatMap((resource,resourceIndex)=>{
    const query=resource.operations?.queryPage;
    if(!query||!capabilities.includes(query.capability))return [];
    return resource.entity.fields.flatMap(field=>{
      if(field.reference?.target!==parent.name||
        (field.readCapability&&!capabilities.includes(field.readCapability)))return [];
      const filter=query.behavior.filters?.find(f=>!f.via&&f.field===field.name&&f.operator==="eq");
      return filter?[{resourceIndex,entity:resource.entity.name,
        label:resource.view||resource.entity.name,field:field.name,parameter:filter.parameter}]:[];
    });
  });
}

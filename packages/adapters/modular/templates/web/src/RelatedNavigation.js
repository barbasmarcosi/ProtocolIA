// Only expose navigation supported by a declared reference and query capability,
// or by a list the contract scopes to the parent (GEN-4).
export function relatedNavigation(resources,parent,capabilities){
  return resources.flatMap((resource,resourceIndex)=>{
    const links=[];
    const query=resource.operations?.queryPage;
    if(query&&capabilities.includes(query.capability))for(const field of resource.entity.fields){
      if(field.reference?.target!==parent.name||
        (field.readCapability&&!capabilities.includes(field.readCapability)))continue;
      const filter=query.behavior.filters?.find(f=>!f.via&&f.field===field.name&&f.operator==="eq");
      if(filter)links.push({resourceIndex,entity:resource.entity.name,
        label:resource.view||resource.entity.name,field:field.name,parameter:filter.parameter});
    }
    for(const scoped of resource.scopedQueries??[]){
      if(scoped.parent.entity!==parent.name||!capabilities.includes(scoped.capability)||
        !(scoped.requiredCapabilities??[]).every(c=>capabilities.includes(c))||
        links.some(l=>l.parameter===scoped.parent.parameter))continue;
      links.push({resourceIndex,entity:resource.entity.name,label:resource.view||resource.entity.name,
        field:scoped.parent.field??scoped.parent.link,parameter:scoped.parent.parameter});
    }
    return links;
  });
}

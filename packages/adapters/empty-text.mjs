// Explicit zero-length free text is different from missing input or an identity.
// Keep all existing nonblank guards for keys, references and special fields.
export function allowsEmptyText(entity,field){
 return field.type==="string"&&field.required===true&&!field.nullable&&field.minLength===0&&
  field.name!==entity.publicIdentity&&!field.unique&&!field.reference&&!field.ownerManaged&&
  !field.pattern&&!field.choices&&!field.requiredWhen&&!field.forbidWhen&&field.initial===undefined&&
  !entity.uniqueTogether?.includes(field.name)&&!entity.uniqueWhen;
}

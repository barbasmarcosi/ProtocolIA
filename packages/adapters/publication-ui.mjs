// Closed, opt-in public publication UI. Presentation is not authorization.
// Resolve every operation from the reviewed IR; no API path or business
// field is inferred from an example name or implemented in the browser.
import {accountSignUpShape} from "./account-profile.mjs";
import {uiMethod} from "./transport-wire.mjs";
const roles=["login","register","settings","editor","edit","detail","profile","favorites","tag"];
const validName=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(s);
const pagePath=s=>typeof s==="string"&&/^\/[a-z][a-z0-9-]*(?:\/\{key\})?(?:\/[a-z][a-z0-9-]*)?$/.test(s)&&!/^\/(api|assets|health|oauth2|index|protocolia)(?:\/|$)/.test(s);
const fail=message=>{throw Error("Invalid publication UI: "+message);};
const wire=o=>({name:o.name,path:o.path,...uiMethod(o),capability:o.capability,...(o.requestEnvelope?{requestEnvelope:o.requestEnvelope}:{}),...(o.responseEnvelope?{responseEnvelope:o.responseEnvelope}:{}),...(o.password?{password:o.password}:{}),...(o.issueToken?{token:o.issueToken}:{}),...(o.errorBodies?{errors:o.errorBodies}:{})});
export function publicationUiManifest(ir,api){
 const annotated=ir.operations.filter(o=>o.uiPublication!==undefined);
 if(!annotated.length)return null;
 if(annotated.length!==1)fail("one publication root required");
 const list=annotated[0],m=list.uiPublication;
 if(!m||Object.keys(m).sort().join(",")!=="brand,debug,fields,pageSize,profileFields,routes,tokenStorage"||
  typeof m.brand!=="string"||!m.brand.trim()||m.brand.length>48||/[<>\x00-\x1f]/.test(m.brand)||
  !Array.isArray(m.routes)||m.routes.length!==roles.length||!m.routes.every(pagePath)||new Set(m.routes).size!==roles.length||
  !Array.isArray(m.fields)||m.fields.length!==4||!m.fields.every(validName)||new Set(m.fields).size!==4||
  !Array.isArray(m.profileFields)||m.profileFields.length!==3||!m.profileFields.every(validName)||new Set(m.profileFields).size!==3||
  !Number.isInteger(m.pageSize)||m.pageSize<1||m.pageSize>50||!validName(m.tokenStorage)||typeof m.debug!=="string"||!(m.debug===""||/^__[A-Za-z][A-Za-z0-9_]{0,63}__$/.test(m.debug)))fail("invalid explicit presentation bindings");
 const routes=Object.fromEntries(roles.map((r,i)=>[r,m.routes[i]]));
 if(["login","register","settings","editor"].some(k=>routes[k].includes("{key}"))||
    ["edit","detail","profile","favorites","tag"].some(k=>!routes[k].includes("{key}"))||
    routes.edit!==routes.editor+"/{key}"||!routes.favorites.startsWith(routes.profile+"/")||
    m.routes.some((a,i)=>m.routes.slice(i+1).some(b=>a.split("/").length===b.split("/").length&&a.split("/").every((p,j)=>p===b.split("/")[j]||p==="{key}"||b.split("/")[j]==="{key}"))))fail("ambiguous page routes");
 const entity=ir.entities.find(e=>e.name===list.entity),account=ir.entities.find(e=>e.account);
 if(!entity?.resourceAlias||!entity.resourceTags||!entity.resourceMembership||!entity.resourceChildren||!account||account.account.identityMode!=="generated"||
    list.behavior.kind!=="listPage"||list.capability!=="public"||!list.responseMapping?.count||!list.responseMapping.related)fail("closed public publication graph required");
 const one=(kind,e)=>{const ops=ir.operations.filter(o=>o.entity===e.name&&o.behavior.kind===kind);if(ops.length!==1)fail("requires one "+kind);return ops[0];};
 const detail=one("get",entity),create=one("create",entity),edit=one("patchFields",entity),remove=one("delete",entity),
 feed=one("resourceFeed",entity),tags=one("resourceTagList",entity),favorite=one("resourceRelate",entity),unfavorite=one("resourceUnrelate",entity),
 comments=one("resourceChildList",entity),comment=one("resourceChildCreate",entity),deleteComment=one("resourceChildDelete",entity);
 const login=one("login",account),register=one("create",account),current=one("currentAccount",account),settings=one("updateAccount",account),
 profile=one("accountProfile",account),follow=one("accountRelate",account),unfollow=one("accountUnrelate",account);
 const [title,summary,body,created]=m.fields,[display,bio,avatar]=m.profileFields;
 const related=list.responseMapping.related,projection=profile.accountProjection,alias=entity.resourceAlias.field;
 if(!projection||projection.lookup!==display||![display,bio,avatar].every(f=>projection.fields.includes(f)&&related.fields.includes(f))||
   !list.responseMapping.fields.includes(alias)||![title,summary,created].every(f=>list.responseMapping.fields.includes(f))||
   ![alias,title,summary,body,created].every(f=>detail.responseMapping?.fields.includes(f))||
   ![title,summary,body].every(f=>entity.fields.some(x=>x.name===f&&x.type==="string")&&edit.editFields?.includes(f))||
   !edit.editFields?.includes(entity.resourceTags.name)||!entity.fields.some(x=>x.name===created&&x.type==="utcDateTime")||
   ![create,edit,favorite,unfavorite].every(o=>o.respondWith===detail.name)||
   login.loginLookup!==undefined||login.tokenResponse!==undefined||
   ![login,register,current,settings].every(o=>o.issueToken===current.issueToken&&o.issueToken&&o.responseEnvelope)||
   ![login,register].every(o=>o.capability==="public")||
   ![detail,profile,tags,comments].every(o=>o.capability==="public")||
   [create,edit,remove,feed,favorite,unfavorite,comment,deleteComment,current,settings,follow,unfollow].some(o=>!account.account.capabilities.includes(o.capability))||
   !login.password||!register.password||!settings.password||!create.requestEnvelope||!edit.requestEnvelope||
   !related.principalField||!entity.resourceChildren.single)fail("incompatible operation or field binding");
 const filters=list.responseMapping.filters??[],tag=filters.find(f=>f.path===entity.resourceTags.name),author=filters.find(f=>f.path===related.name+"."+display),favorited=filters.find(f=>f.path===entity.resourceMembership.relation+"."+display);
 if(!tag||!author||!favorited)fail("tag, author and membership filters required");
 const fields=account.fields.filter(f=>f.name!==account.publicIdentity).map(f=>({name:f.name,required:f.required,nullable:f.nullable}));
 const signupShape=api?accountSignUpShape(ir,register,api):null,settingsShape=api?accountSignUpShape(ir,settings,api):null;
 return {brand:m.brand,pageSize:m.pageSize,routes:{home:"/",...routes},tokenStorage:m.tokenStorage,debug:m.debug,scheme:account.account.scheme,loginField:account.account.login,
  accountFields:fields,signupFields:signupShape?.fields??[...fields.filter(f=>f.required).map(f=>f.name),register.password],
  settingsFields:settingsShape?.fields??[...fields.map(f=>f.name),settings.password],
  alias,title,summary,body,created,display,bio,avatar,author:related.name,following:related.principalField,profileEnvelope:projection.envelope,
  listEnvelope:list.responseMapping.envelope,countEnvelope:list.responseMapping.count,detailEnvelope:detail.responseMapping.envelope,
  tagField:entity.resourceTags.name,tagEnvelope:tags.behavior.field,tagMaximum:entity.resourceTags.maximum,
  membership:entity.resourceMembership.member,count:entity.resourceMembership.count,
  child:{...entity.resourceChildren},filters:{tag:tag.parameter,author:author.parameter,favorited:favorited.parameter},
  operations:Object.fromEntries(Object.entries({list,detail,create,edit,remove,feed,tags,favorite,unfavorite,comments,comment,deleteComment,login,register,current,settings,profile,follow,unfollow}).map(([k,o])=>[k,wire(o)]))};
}
export const publicationPagePaths=plan=>plan?Object.values(plan.routes).filter(p=>p!=="/"):[];

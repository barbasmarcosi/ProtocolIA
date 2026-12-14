import React,{useState,useEffect,useRef} from "react";
import "./Publication.css";
// Shared opt-in public publication renderer. The manifest names every API,
// projection and field. All writes go to the authoritative server.
const defaultAvatar="/assets/default-avatar.svg";
const fill=(path,key)=>path.replace("{key}",encodeURIComponent(key));
function apiPath(path,values){let i=0;return path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,()=>{if(i>=values.length)throw Error("Missing route parameter");return encodeURIComponent(values[i++]);});}
const routeAt=(routes,path)=>{for(const [name,p] of Object.entries(routes)){const a=p.split("/"),b=path.split("/");if(a.length!==b.length)continue;let key;try{if(a.every((x,i)=>x==="{key}"?(key=decodeURIComponent(b[i]),!!key):x===b[i]))return {name,key};}catch{}}return {name:"missing"};};
const unpack=(json,key)=>key?json?.[key]:json;
function loadToken(key){try{return localStorage.getItem(key);}catch{return null;}}
function persist(key,token){try{if(token)localStorage.setItem(key,token);else localStorage.removeItem(key);}catch{}}
function avatarSrc(v){if(typeof v!=="string"||!v)return defaultAvatar;try{const u=new URL(v,location.origin);return ["http:","https:"].includes(u.protocol)?u.href:defaultAvatar;}catch{return defaultAvatar;}}
function ErrorList({error}){return error&&<ul className="error-messages" role="alert">{(error.issues??[error.message??"Request failed"]).map((x,i)=><li key={i}>{x}</li>)}</ul>;}
export default function PublicationApp({plan:p}){
 const [href,setHref]=useState(location.pathname+location.search),[token,setToken]=useState(()=>loadToken(p.tokenStorage)),[user,setUser]=useState(null),[authState,setAuthState]=useState(token?"loading":"unauthenticated"),[revision,setRevision]=useState(0);
 const credential=useRef(token);credential.current=token;
 const url=new URL(href,location.origin),route=routeAt(p.routes,url.pathname),page=Math.max(1,Math.min(50000,Number(url.searchParams.get("page"))||1)),following=url.searchParams.get("feed")==="following";
 const [data,setData]=useState(null),[tags,setTags]=useState([]),[error,setError]=useState(null),[form,setForm]=useState({}),[tagDraft,setTagDraft]=useState(""),[commentText,setCommentText]=useState(""),[busy,setBusy]=useState(false);
 const go=(to,replace=false)=>{if(replace)history.replaceState(null,"",to);else history.pushState(null,"",to);setHref(location.pathname+location.search);};
 useEffect(()=>{const onPop=()=>setHref(location.pathname+location.search);addEventListener("popstate",onPop);return()=>removeEventListener("popstate",onPop);},[]);
 function session(next){const t=next?.[p.operations.current.token];if(typeof t!=="string"||!t||t.length>4096)throw Error("Invalid server session");credential.current=t;persist(p.tokenStorage,t);setToken(t);setUser(next);setAuthState("authenticated");}
 function clear(expected){if(expected!==undefined&&credential.current!==expected)return;credential.current=null;persist(p.tokenStorage,null);setToken(null);setUser(null);setAuthState("unauthenticated");}
 async function call(name,{keys=[],query,body,signal,auth=credential.current}={}){
  const op=p.operations[name],q=query?new URLSearchParams(Object.entries(query).filter(([,v])=>v!==undefined)).toString():"";
  const response=await fetch(apiPath(op.path,keys)+(q?"?"+q:""),{method:op.method,cache:"no-store",signal,headers:{...(auth?{Authorization:p.scheme+" "+auth}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},...(body!==undefined?{body:JSON.stringify(op.requestEnvelope?{[op.requestEnvelope]:body}:body)}:{})});
  const raw=await response.text();let json;try{json=raw?JSON.parse(raw):null;}catch{throw Error("Invalid server response");}
  if(!response.ok){const e=Error("HTTP "+response.status);e.status=response.status;const envelope=op.errors?.find(x=>x.status===response.status)?.envelope,issues=json?.[envelope];if(issues&&typeof issues==="object")e.issues=Object.entries(issues).flatMap(([key,m])=>Array.isArray(m)?m.map(x=>key+" "+String(x)):[]);throw e;}
  return unpack(json,op.responseEnvelope);
 }
 useEffect(()=>{if(!token)return;const controller=new AbortController();const expected=token;setAuthState("loading");call("current",{signal:controller.signal,auth:expected}).then(next=>{if(!controller.signal.aborted&&credential.current===expected){setUser(next);setAuthState("authenticated");}}).catch(e=>{if(controller.signal.aborted||credential.current!==expected)return;if(e.status===401)clear(expected);else{setUser(null);setAuthState("unavailable");}});return()=>controller.abort();},[token]);
 useEffect(()=>{if(!p.debug)return;const debug={getToken:()=>credential.current,getAuthState:()=>authState,getCurrentUser:()=>user};window[p.debug]=debug;return()=>{if(window[p.debug]===debug)delete window[p.debug];};},[p,authState,user]);
 const link=(to,text,className="nav-link")=><a className={className} href={to} onClick={e=>{if(e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();go(to);}}}>{text}</a>;
 const me=user?.[p.display],logged=authState==="authenticated",isFeed=["home","tag","profile","favorites"].includes(route.name);
 const pageUrl=n=>{const u=new URL(href,location.origin);if(n===1)u.searchParams.delete("page");else u.searchParams.set("page",String(n));return u.pathname+u.search;};
 useEffect(()=>{const abort=new AbortController(),opts={signal:abort.signal};setData(null);setError(null);setForm({});setTagDraft("");setCommentText("");
  (async()=>{
   try{
    if(route.name==="home"||route.name==="tag"){const [result,t]=await Promise.all([call(route.name==="home"&&following&&token?"feed":"list",{...opts,query:{limit:20,offset:(page-1)*20,...(route.name==="tag"?{[p.filters.tag]:route.key}:{})}}),call("tags",opts)]);if(!abort.signal.aborted){setData({list:result});setTags(t?.[p.tagEnvelope]??[]);}}
    else if(route.name==="profile"||route.name==="favorites"){const [profile,list]=await Promise.all([call("profile",{...opts,keys:[route.key]}),call("list",{...opts,query:{limit:20,offset:(page-1)*20,[route.name==="favorites"?p.filters.favorited:p.filters.author]:route.key}})]);if(!abort.signal.aborted)setData({profile:profile?.[p.profileEnvelope],list});}
    else if(route.name==="detail"||route.name==="edit"){const result=await call("detail",{...opts,keys:[route.key]});const item=result?.[p.detailEnvelope];if(route.name==="edit"){if(!abort.signal.aborted){setData({item});setForm({[p.title]:item?.[p.title]??"",[p.summary]:item?.[p.summary]??"",[p.body]:item?.[p.body]??"",[p.tagField]:item?.[p.tagField]??[]});}}else{const c=await call("comments",{...opts,keys:[route.key]});if(!abort.signal.aborted)setData({item,comments:c?.[p.child.many]??[]});}}
   }catch(e){if(!abort.signal.aborted)setError(e);}
  })();return()=>abort.abort();},[href,token,revision]);
 useEffect(()=>{if(route.name==="settings"&&logged)setForm(Object.fromEntries(p.settingsFields.filter(k=>k!==p.operations.settings.password).map(k=>[k,user?.[k]??""])));},[href,user,logged]);
 const update=(k,v)=>setForm(old=>({...old,[k]:v}));
 async function perform(fn){if(busy)return;setBusy(true);setError(null);try{await fn();}catch(e){setError(e);}finally{setBusy(false);}}
 const guarded=fn=>{if(!logged){go(p.routes.login);return;}perform(fn);};
 const refresh=()=>setRevision(n=>n+1);
 async function authenticate(e){e.preventDefault();const kind=route.name==="login"?"login":"register";await perform(async()=>{const next=await call(kind,{body:form,auth:null});session(next);go("/");});}
 const input=(k,placeholder=k,textarea=false,type="text")=>textarea?<textarea name={k} placeholder={placeholder} value={form[k]??""} onChange={e=>update(k,e.target.value)}/>:<input name={k} placeholder={placeholder} type={type} value={form[k]??""} onChange={e=>update(k,e.target.value)}/>;
 const profileLink=(name)=>link(fill(p.routes.profile,name),name,"author");
 const img=(v,cls)=> <img className={cls} src={avatarSrc(v)} alt=""/>;
 const followButton=(item)=>item&&item[p.display]!==me&&<button onClick={()=>guarded(async()=>{await call(item[p.following]?"unfollow":"follow",{keys:[item[p.display]]});refresh();})}>{item[p.following]?"Unfollow ":"Follow "}{item[p.display]}</button>;
 const favButton=(item,word=false)=><button className={item[p.membership]?"btn-primary":"btn-outline-primary"} onClick={()=>guarded(async()=>{await call(item[p.membership]?"unfavorite":"favorite",{keys:[item[p.alias]]});refresh();})}>{word?(item[p.membership]?"Unfavorite":"Favorite")+" Article ":"♥ "}{item[p.count]}</button>;
 const meta=(item)=><div className="article-meta">{img(item?.[p.author]?.[p.avatar])}<div>{profileLink(item?.[p.author]?.[p.display]??"")}<small>{item?.[p.created]?new Date(item[p.created]).toLocaleDateString():""}</small></div></div>;
 const pills=(items)=> <div className="tag-list">{(items??[]).map(t=><span key={t} className="tag-default tag-pill">{t}</span>)}</div>;
 const list=data?.list?.[p.listEnvelope]??[],total=data?.list?.[p.countEnvelope]??0;
 const previews=()=> <>{data&&!list.length&&<div className="empty-feed-message">No articles here… yet.</div>}{list.map(item=><div className="article-preview" key={item[p.alias]}>{meta(item)}{favButton(item)}{link(fill(p.routes.detail,item[p.alias]),<><h2>{item[p.title]}</h2><p>{item[p.summary]}</p><small>Read more…</small>{pills(item[p.tagField])}</>,"preview-link")}</div>)}{total>20&&<nav className="pagination">{Array.from({length:Math.min(100,Math.ceil(total/20))},(_,i)=><div key={i} className={"page-item"+(page===i+1?" active":"")}>{link(pageUrl(i+1),i+1,"page-link")}</div>)}</nav>}</>;
 const item=data?.item,owner=logged&&item?.[p.author]?.[p.display]===me;
 const tagAdd=e=>{if(e.key==="Enter"){e.preventDefault();const t=tagDraft.trim(),current=form[p.tagField]??[];if(t&&!current.includes(t)&&current.length<p.tagMaximum)update(p.tagField,[...current,t]);setTagDraft("");}};
 return <main className="publication">
  <nav className="navbar"><div className="container">{link("/",p.brand.toLowerCase(),"navbar-brand")}<div className="nav-items">{link("/","Home")}{logged?<>{link(p.routes.editor,"New Article")}{link(p.routes.settings,"Settings")}{link(fill(p.routes.profile,me),<>{img(user?.[p.avatar],"user-pic")}{me}</>)}</>:<>{link(p.routes.login,"Sign in")}{link(p.routes.register,"Sign up")}</>}</div></div></nav>
  {(route.name==="home"||route.name==="tag")&&!logged&&<div className="banner"><h1>{p.brand.toLowerCase()}</h1><p>A place to share your knowledge.</p></div>}
  <div className="container content"><ErrorList error={error}/>
  {["login","register"].includes(route.name)&&<form className="publication-form" onSubmit={authenticate} noValidate><h1>{route.name==="login"?"Sign in":"Sign up"}</h1>{link(route.name==="login"?p.routes.register:p.routes.login,route.name==="login"?"Need an account?":"Have an account?")}
   {(route.name==="login"?[p.loginField,p.operations.login.password]:p.signupFields).map(k=><React.Fragment key={k}>{input(k,k===p.display?"Username":k===p.loginField?"Email":k,k===p.bio,k===p.operations.login.password?"password":"text")}</React.Fragment>)}<button disabled={busy}>{route.name==="login"?"Sign in":"Sign up"}</button></form>}
  {isFeed&&<>{data?.profile&&<div className="profile-page"><div className="user-info">{img(data.profile[p.avatar],"user-img")}<h1>{data.profile[p.display]}</h1><p>{data.profile[p.bio]}</p>{route.key===me?link(p.routes.settings,"Edit Profile Settings"):followButton(data.profile)}</div></div>}
   <div className="feed-layout"><section><div className="feed-toggle">{["profile","favorites"].includes(route.name)?<>{link(fill(p.routes.profile,route.key),"My Articles")}{link(fill(p.routes.favorites,route.key),"Favorited")}</>:<>{logged&&link("/?feed=following","Your Feed")}{link("/","Global Feed")}{route.name==="tag"&&link(fill(p.routes.tag,route.key),"# "+route.key)}</>}</div>{previews()}</section>
   {["home","tag"].includes(route.name)&&<aside className="sidebar"><p>Popular Tags</p><div className="tag-list">{tags.map(t=><span key={t} className="tag-default tag-pill">{link(fill(p.routes.tag,t),t,"tag-link")}</span>)}</div></aside>}</div></>}
  {route.name==="detail"&&item&&<div className="article-page"><h1>{item[p.title]}</h1>{meta(item)}{owner?<>{link(fill(p.routes.edit,item[p.alias]),"Edit Article")}<button onClick={()=>guarded(async()=>{await call("remove",{keys:[item[p.alias]]});go("/");})}>Delete Article</button></>:<>{followButton(item[p.author])}{favButton(item,true)}</>}<div className="article-content">{item[p.body]}</div>{pills(item[p.tagField])}
   {logged?<form className="card comment-form" onSubmit={e=>{e.preventDefault();guarded(async()=>{await call("comment",{keys:[item[p.alias]],body:{[p.child.body]:commentText}});refresh();});}}><textarea placeholder="Write a comment..." value={commentText} onChange={e=>setCommentText(e.target.value)}/><button disabled={busy}>Post Comment</button></form>:<p>{link(p.routes.login,"Sign in")} or {link(p.routes.register,"sign up")} to add comments.</p>}
   {(data.comments??[]).map(c=><div className="card" key={c[p.child.identity]}><div className="card-block">{c[p.child.body]}</div>{img(c[p.child.author]?.[p.avatar],"comment-author-img")}{profileLink(c[p.child.author]?.[p.display]??"")}{logged&&c[p.child.author]?.[p.display]===me&&<span className="mod-options"><button aria-label="Delete comment" onClick={()=>guarded(async()=>{await call("deleteComment",{keys:[item[p.alias],c[p.child.identity]]});refresh();})}><i className="ion-trash-a">×</i></button></span>}</div>)}</div>}
  {["editor","edit"].includes(route.name)&&logged&&<form className="publication-form" onSubmit={e=>{e.preventDefault();guarded(async()=>{const payload={[p.title]:form[p.title]??"",[p.summary]:form[p.summary]??"",[p.body]:form[p.body]??"",[p.tagField]:form[p.tagField]??[]};const result=await call(route.name==="edit"?"edit":"create",{keys:route.name==="edit"?[route.key]:[],body:payload});go(fill(p.routes.detail,result[p.detailEnvelope][p.alias]));});}}>{input(p.title,"Article Title")}{input(p.summary,"What's this article about?")}{input(p.body,"Write your article (in markdown)",true)}<input placeholder="Enter tags" value={tagDraft} onChange={e=>setTagDraft(e.target.value)} onKeyDown={tagAdd}/><div className="tag-list">{(form[p.tagField]??[]).map(t=><span className="tag-default tag-pill" key={t}><button type="button" onClick={()=>update(p.tagField,form[p.tagField].filter(x=>x!==t))}>×</button>{t}</span>)}</div><button disabled={busy}>Publish Article</button></form>}
  {route.name==="settings"&&logged&&<form className="publication-form" onSubmit={e=>{e.preventDefault();guarded(async()=>{const payload={...form},pw=p.operations.settings.password;if(payload[pw]==="")delete payload[pw];const next=await call("settings",{body:payload});session(next);go(fill(p.routes.profile,next[p.display]));});}}><h1>Your Settings</h1>{p.settingsFields.map(k=><React.Fragment key={k}>{input(k,k,k===p.bio,k===p.operations.settings.password?"password":"text")}</React.Fragment>)}<button disabled={busy}>Update Settings</button><button type="button" className="btn-outline-danger" onClick={()=>{clear();go("/");}}>Or click here to logout</button></form>}
  {["editor","edit","settings"].includes(route.name)&&authState==="unauthenticated"&&<p>{link(p.routes.login,"Sign in")} to continue.</p>}
  {route.name==="missing"&&<h1>Page not found</h1>}
  </div></main>;
}

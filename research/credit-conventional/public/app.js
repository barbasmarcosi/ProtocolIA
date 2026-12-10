// Hand-authored operator UI. Test IDs are the shared browser acceptance
// interface, not generated UI imports. Demo credentials only in memory.
const root=document.querySelector('#app');let auth,session;
const node=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==null)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const tid=(tag,text,id)=>node(tag,text,{'data-testid':id});
const paths={CashPool:'cash-pools',CreditCase:'credit-cases',Customer:'customers',ProductVersion:'product-versions'};
const commands=[
 ['CashPool','Create cash pool','create-cash-pool',['pool_id','business_day']],
 ['CashPool','Open cash','open-cash',['pool_id','effective_day','amount']],
 ['CashPool','Close period','close-period',['pool_id','through_day']],
 ['Customer','Create customer','create-customer',['customer_id','label']],
 ['ProductVersion','Create product version','create-product-version',['product_id','family','version','count','period','rate','fee','priority']],
 ['CreditCase','Create application','create-application',['case_id','pool_id','customer_id','product_id','amount']],
 ['CreditCase','Submit credit','submit-credit',['case_id','pool_id']],
 ['CreditCase','Approve credit','approve-credit',['case_id','pool_id']],
 ['CreditCase','Reject credit','reject-credit',['case_id','pool_id']],
 ['CreditCase','Disburse credit','disburse-credit',['case_id','pool_id']],
 ['CreditCase','Repay credit','repay-credit',['case_id','pool_id','payment','effective_day']],
 ['CreditCase','Reverse credit','reverse-credit',['case_id','pool_id','target','effective_day']]
];
const history={CreditCase:[['creditSchedule','schedule']],CashPool:[['cashJournal','journal'],['cashClosures','closures']]};
async function request(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',headers:{authorization:auth,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const value=await r.json();if(!r.ok)throw Error(r.status+' '+(value.message??'Error'));return value;
}
function labeled(parent,label,id,type='text'){
 const l=node('label',label),i=tid('input',null,id);i.type=type;i.required=true;l.append(i);parent.append(l);return i;
}
function error(parent,e,testId){const p=tid('p',e.message,testId);p.setAttribute('role','alert');parent.append(p);}
function table(rows,prefix){
 const wrap=node('div',null,{class:'scroll'}),t=node('table',null),head=node('thead',null),hr=node('tr',null),body=node('tbody',null);
 const cols=Object.keys(rows[0]??{});for(const k of cols)hr.append(node('th',k,{scope:'col'}));head.append(hr);
 rows.forEach((r,i)=>{const tr=node('tr',null);for(const k of cols)tr.append(tid('td',String(r[k]??''),prefix+'-'+i+'-'+k));body.append(tr);});
 t.append(head,body);wrap.append(t);return wrap;
}
function login(){
 root.replaceChildren(node('h1','Acceso de operador'));const form=node('form',null),u=labeled(form,'Usuario','username'),p=labeled(form,'Contraseña','password','password');
 form.append(node('button','Entrar',{type:'submit'}));root.append(form);
 form.addEventListener('submit',async e=>{e.preventDefault();form.querySelector('[role=alert]')?.remove();try{auth='Basic '+btoa(u.value+':'+p.value);session=await request('/control/session');render('CashPool');}catch(e){auth=null;error(form,e,'login-error');}});
}
function resultPanel(r){
 const out=tid('section',null,'atomic-result');out.append(node('p','Actor: '+r.actor));
 for(const [group,fields] of Object.entries(r.effects??{})){const dl=node('dl',null);for(const [key,v] of Object.entries(fields)){dl.append(node('dt',key),tid('dd',String(v),'atomic-result-'+group+'-'+key));}out.append(dl);}
 for(const [group,rows] of Object.entries(r.collections??{}))out.append(table(rows,'atomic-collection-'+group));
 return out;
}
function commandPanel(spec){
 const [,label,route,fields]=spec,panel=tid('section',null,'atomic-command-panel');
 panel.append(node('h2',label));const form=node('form',null),key=labeled(form,'Comando','atomic-command-id'),values={};
 for(const k of fields)values[k]=labeled(form,k,'atomic-input-'+k);
 const submit=tid('button','Ejecutar','atomic-execute');submit.type='submit';form.append(submit);panel.append(form);
 form.addEventListener('submit',async e=>{e.preventDefault();panel.querySelector('[data-testid=atomic-result]')?.remove();panel.querySelector('[data-testid=atomic-error]')?.remove();submit.disabled=true;try{const body={command:key.value,...Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.value]))};panel.append(resultPanel(await request('/api/'+route,body)));}catch(e){error(panel,e,'atomic-error');}finally{submit.disabled=false;}});
 return panel;
}
function historyPanel(resource,name,path){
 const panel=tid('section',null,'atomic-history-'+name),form=node('form',null);panel.append(node('h2',name));
 const key=labeled(form,'Registro','history-id'),submit=tid('button','Consultar','history-query');submit.type='submit';form.append(submit);panel.append(form);
 let offset=0;const limit=50;
 async function load(){panel.querySelector('[data-testid=history-result]')?.remove();panel.querySelector('[role=alert]')?.remove();try{const page=await request('/api/'+paths[resource]+'/'+encodeURIComponent(key.value)+'/'+path+'?limit='+limit+'&offset='+offset);const out=tid('div',null,'history-result');out.append(table(page.items,'history'));if(offset>0){const b=node('button','Anterior');b.onclick=()=>{offset-=limit;load();};out.append(b);}if(page.hasMore){const b=node('button','Siguiente');b.onclick=()=>{offset+=limit;load();};out.append(b);}panel.append(out);}catch(e){error(panel,e,'history-error');}}
 form.addEventListener('submit',e=>{e.preventDefault();offset=0;load();});return panel;
}
async function records(resource,section){
 try{const items=await request('/api/'+paths[resource]);for(const item of items){const b=tid('button',item.id,'open-detail-'+item.id);b.onclick=async()=>{try{const detail=await request('/api/'+paths[resource]+'/'+encodeURIComponent(item.id));const d=tid('dialog',null,'detail-dialog');d.append(node('h2',item.id));const dl=node('dl',null);for(const [k,v] of Object.entries(detail))dl.append(node('dt',k),node('dd',String(v??'')));d.append(dl);const close=node('button','Cerrar');close.onclick=()=>d.close();d.append(close);d.addEventListener('close',()=>d.remove());root.append(d);d.showModal();}catch(e){error(section,e,'detail-error');}};section.append(b);}}catch(e){error(section,e,'records-error');}
}
function render(resource){
 root.replaceChildren();const nav=node('nav',null);for(const name of Object.keys(paths)){const b=node('button',name);b.onclick=()=>render(name);nav.append(b);}const exit=node('button','Salir');exit.onclick=()=>{auth=null;session=null;login();};nav.append(exit);root.append(nav,node('h1','Registros · '+resource),node('p',session.username+' · '+session.branch));
 const section=node('section',null);root.append(section);records(resource,section);
 for(const spec of commands.filter(c=>c[0]===resource&&session.role!=='reader'&&(session.role!=='maker'||['create-application','submit-credit'].includes(c[2]))))root.append(commandPanel(spec));
 for(const [name,path] of history[resource]??[])root.append(historyPanel(resource,name,path));
}
login();

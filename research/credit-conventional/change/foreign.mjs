// Establish an actual branch-b2 credit and show its owner can read the new endpoint.
import assert from 'node:assert/strict';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.CREDIT_FOREIGN_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(path,body){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{authorization:auth,connection:'close',...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
 const raw=await r.text();assert.equal(r.status,200,path+' '+raw.slice(0,300));return JSON.parse(raw);
}
await req('/api/create-cash-pool',{command:'X-P',pool_id:'X',business_day:'100'});
await req('/api/open-cash',{command:'X-O',pool_id:'X',effective_day:'100',amount:'100000'});
await req('/api/create-customer',{command:'X-C',customer_id:'X',label:'BetaClient'});
await req('/api/create-product-version',{command:'X-V',product_id:'X',family:'BetaProduct',version:'1',count:'3',period:'30',rate:'100',fee:'50',priority:'0'});
await req('/api/create-application',{command:'X-A',case_id:'X',pool_id:'X',customer_id:'X',product_id:'X',amount:'10001'});
assert.equal((await req('/api/credit-cases/X')).branch,'b2');
assert.deepEqual(await req('/api/credit-cases/X/repayment-postings?limit=1&offset=0'),{items:[],hasMore:false});
console.log('CREDIT_PROSPECTIVE_ACTUAL_FOREIGN_FIXTURE_PASS');

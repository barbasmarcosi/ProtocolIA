import {Pool} from 'pg';
import {fail,id,integer,installments,allocate,delta,strings} from './finance.mjs';
const db=new Pool({host:'db',database:'protocolia',user:'protocolia',password:process.env.PROTOCOLIA_DB_PASSWORD,max:10});
db.on('error',()=>console.error('idle database connection lost'));
const money=(s,min=0,max=1000000000000000n)=>integer(s,min,max);
const bounds={business_day:[0,100000],effective_day:[0,100000],through_day:[0,99999],version:[1,100000],count:[1,60],period:[1,90],rate:[0,1000],fee:[0,100000000],priority:[0,1],amount:[1,1000000000000000n],payment:[1,1000000000000000n]};
const inputs={
 create_cash_pool:['pool_id','business_day'],open_cash:['pool_id','effective_day','amount'],
 create_customer:['customer_id','label'],create_product_version:['product_id','family','version','count','period','rate','fee','priority'],
 create_application:['case_id','pool_id','customer_id','product_id','amount'],
 submit_credit:['case_id','pool_id'],approve_credit:['case_id','pool_id'],reject_credit:['case_id','pool_id'],
 disburse_credit:['case_id','pool_id'],repay_credit:['case_id','pool_id','payment','effective_day'],
 reverse_credit:['case_id','pool_id','target','effective_day'],close_period:['pool_id','through_day']
};
export const operations=Object.keys(inputs);
const makers=new Set(['create_application','submit_credit']);
const fields=(body,op)=>{
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!==['command',...inputs[op]].sort().join(','))fail('invalid shape',400);
 for(const [k,v] of Object.entries(body))bounds[k]?integer(v,...bounds[k]):id(v);
 if(op==='create_application')money(body.amount,1,1000000000000n);
};
const one=async(c,sql,args)=>{const r=(await c.query(sql,args)).rows[0];if(!r)fail('missing',404);return r;};
const resultFields=(o,keys)=>strings(Object.fromEntries(keys.map(k=>[k,o[k]])));
async function lockedPool(c,s,p){return one(c,'SELECT * FROM cash_pool WHERE branch=$1 AND id=$2 FOR UPDATE',[s,p]);}
async function lockedLoan(c,s,p,l){return one(c,'SELECT * FROM credit_case WHERE branch=$1 AND pool=$2 AND id=$3 FOR UPDATE',[s,p,l]);}
async function journal(c,s,b,actor,op,day,accounts,amounts){
 if(amounts.reduce((a,v)=>a+BigInt(v),0n)!==0n)throw Error('unbalanced posting');
 for(let i=0;i<accounts.length;i++)await c.query('INSERT INTO journal VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[s,b.command,actor,op,b.pool_id,day,accounts[i],String(amounts[i]),i+1]);
}
async function history(c,s,loan){
 const rows=(await c.query("SELECT command_key,payload,result,operation FROM pia_atomic_command_outcome WHERE scope_key=$1 AND payload->>'case_id'=$2 AND operation IN ('repay_credit','reverse_credit')",[s,loan])).rows;
 return rows.map(r=>({id:r.command_key,seq:Number(r.result.effects.credit.event_seq),day:Number(r.payload.effective_day),kind:r.operation==='repay_credit'?'pay':'reverse',amount:r.payload.payment,target:r.payload.target}));
}
export async function command(op,b,identity){
 fields(b,op);if(identity.role==='reader'||(identity.role==='maker'&&!makers.has(op)))fail('forbidden',403);
 const s=identity.branch,actor=identity.username,c=await db.connect();
 try{
  await c.query('BEGIN');
  // Serialize an exact scoped command key first, then pool, then loan.
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[s,b.command]);
  const payload={...b};delete payload.command;
  const existing=(await c.query('SELECT *,payload=$3::jsonb AS same FROM pia_atomic_command_outcome WHERE scope_key=$1 AND command_key=$2',[s,b.command,JSON.stringify(payload)])).rows[0];
  if(existing){
   if(existing.actor_key!==actor||existing.operation!==op||!existing.same)fail('command conflict');
   await c.query('COMMIT');return existing.result;
  }
  let effects,collections;
  if(op==='create_cash_pool'){
   const p=await one(c,'INSERT INTO cash_pool(id,branch,business_day) VALUES($1,$2,$3) RETURNING *',[b.pool_id,s,b.business_day]);
   effects={pool:resultFields(p,['available','business_day','closed_through','arrears','outstanding','delinquent','active_count'])};
  }else if(op==='create_customer'){
   await c.query('INSERT INTO customer VALUES($1,$2,$3)',[b.customer_id,s,b.label]);effects={customer:{label:b.label}};
  }else if(op==='create_product_version'){
   const p=await one(c,'INSERT INTO product_version VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[b.product_id,s,b.family,b.version,b.count,b.period,b.rate,b.fee,b.priority]);
   effects={product:resultFields(p,['family','version','count','period','rate','fee','priority'])};
  }else{
   const p=await lockedPool(c,s,b.pool_id),cash=BigInt(p.available),day=p.business_day,closed=p.closed_through;
   if(op==='open_cash'){
    if(cash!==0n||Number(b.effective_day)!==day||day<=closed||(await c.query("SELECT 1 FROM pia_atomic_command_outcome WHERE scope_key=$1 AND payload->>'pool_id'=$2 AND operation IN ('open_cash','disburse_credit','repay_credit','reverse_credit') LIMIT 1",[s,p.id])).rowCount)fail('opening conflict');
    await c.query('UPDATE cash_pool SET available=$1 WHERE id=$2',[b.amount,p.id]);effects={pool:{available:b.amount}};
    await journal(c,s,b,actor,op,day,[1,5],[BigInt(b.amount),-BigInt(b.amount)]);
    collections={opening_posting:[{account_code:'1',signed_amount:b.amount},{account_code:'2',signed_amount:String(-BigInt(b.amount))}]};
   }else if(op==='create_application'){
    if(day<=closed)fail('closed');
    await one(c,'SELECT id FROM customer WHERE branch=$1 AND id=$2',[s,b.customer_id]);
    const product=await one(c,'SELECT * FROM product_version WHERE branch=$1 AND id=$2',[s,b.product_id]);
    const l=await one(c,"INSERT INTO credit_case(id,branch,pool,customer,product,state,amount,priority,count,period,rate,fee,day) VALUES($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10,$11,$12) RETURNING *",[b.case_id,s,p.id,b.customer_id,product.id,b.amount,product.priority,product.count,product.period,product.rate,product.fee,day]);
    effects={credit:resultFields(l,['pool','customer','product','state','amount','allocated','received','priority','event_seq','last_day','count','period','rate','fee','day'])};
   }else if(op==='close_period'){
    if(Number(b.through_day)!==day||day<=closed)fail('invalid close');
    const loans=(await c.query("SELECT * FROM credit_case WHERE branch=$1 AND pool=$2 AND state IN ('active','closed')",[s,p.id])).rows;
    const totals={arrears:0n,outstanding:0n,delinquent:0n,active_count:0n};
    for(const l of loans){
     const a=allocate(l,installments(l),await history(c,s,l.id),day);
     totals.arrears+=a.arrears;totals.outstanding+=a.outstanding;totals.delinquent+=a.arrears>0n?1n:0n;totals.active_count+=a.state==='active'?1n:0n;
    }
    effects={pool:strings({closed_through:day,business_day:day+1,...totals})};
    await c.query('UPDATE cash_pool SET closed_through=$1,business_day=$2,arrears=$3,outstanding=$4,delinquent=$5,active_count=$6 WHERE id=$7',[day,day+1,...Object.values(totals).map(String),p.id]);
   }else{
    const l=await lockedLoan(c,s,p.id,b.case_id);
    if(['submit_credit','approve_credit','reject_credit'].includes(op)){
     const submit=op==='submit_credit';
     if(l.state!==(submit?'draft':'submitted'))fail('invalid transition');
     if(!submit){
      const origin=await one(c,"SELECT actor_key FROM pia_atomic_command_outcome WHERE scope_key=$1 AND payload->>'case_id'=$2 AND operation='submit_credit'",[s,l.id]);
      if(origin.actor_key===actor)fail('maker checker');
     }
     const state=submit?'submitted':op==='approve_credit'?'approved':'rejected';
     await c.query('UPDATE credit_case SET state=$1 WHERE id=$2',[state,l.id]);effects={credit:{state}};
    }else if(op==='disburse_credit'){
     if(l.state!=='approved'||BigInt(l.allocated)!==0n||BigInt(l.received)!==0n||l.event_seq!==0||cash<BigInt(l.amount)||day<=closed)fail('invalid draw');
     const rows=installments({...l,day}),amount=BigInt(l.amount),available=cash-amount;
     await c.query("UPDATE credit_case SET state='active',allocated=amount,last_day=$1,day=$1 WHERE id=$2",[day,l.id]);
     await c.query('UPDATE cash_pool SET available=$1 WHERE id=$2',[String(available),p.id]);
     for(const r of rows)await c.query('INSERT INTO pia_append_installment VALUES($1,$2,$3,$4,$4,$5,$6,$7,$8)',[s,b.command,actor,r.number,r.day,String(r.principal),String(r.interest),String(r.fee)]);
     await journal(c,s,b,actor,op,day,[2,1],[amount,-amount]);
     effects={credit:strings({state:'active',allocated:amount,last_day:day,day}),pool:{available:String(available)}};
     collections={installment:rows.map(strings),posting:[{account_code:'1',signed_amount:String(amount)},{account_code:'2',signed_amount:String(-amount)}]};
    }else{
     const date=Number(b.effective_day),seq=l.event_seq+1;
     if(!['active','closed'].includes(l.state)||seq>256||date<=closed||date>day||date<l.day)fail('invalid event');
     const events=await history(c,s,l.id),rows=installments(l);
     const before=allocate(l,rows,events,day);
     if(before.received!==BigInt(l.received)||events.length!==l.event_seq)throw Error('persisted replay drift');
     if(op==='reverse_credit'){
      const target=events.find(e=>e.id===b.target);if(!target||target.day<=closed)fail('sealed or missing target');
     }
     const after=allocate(l,rows,[...events,{id:b.command,seq,day:date,kind:op==='repay_credit'?'pay':'reverse',amount:b.payment,target:b.target}],day);
     const amounts=delta(before,after),available=cash+amounts[0];
     if(available<0n||available>1000000000000000n)fail('cash constraint');
     await c.query('UPDATE credit_case SET received=$1,event_seq=$2,state=$3 WHERE id=$4',[String(after.received),seq,after.state,l.id]);
     await c.query('UPDATE cash_pool SET available=$1 WHERE id=$2',[String(available),p.id]);
     await journal(c,s,b,actor,op,date,[1,2,3,4],amounts);
     effects={credit:strings({received:after.received,event_seq:seq,state:after.state}),pool:{available:String(available)}};
     collections={[op==='repay_credit'?'payment_posting':'reversal_posting']:amounts.map((n,i)=>({account_code:String(i+1),signed_amount:String(n)}))};
    }
   }
  }
  const result={command:b.command,actor,effects,...(collections?{collections}:{})};
  await c.query('INSERT INTO pia_atomic_command_outcome VALUES($1,$2,$3,$4,$5,$6)',[s,b.command,actor,op,JSON.stringify(payload),JSON.stringify(result)]);
  await c.query('COMMIT');return result;
 }catch(e){
  await c.query('ROLLBACK').catch(()=>{});
  if(['23505','23503','23514','22003'].includes(e.code))fail('constraint conflict');
  throw e;
 }finally{c.release();}
}
export async function health(){await db.query('SELECT 1');return {status:'ok'};}

const historyQueries={
 repaymentEvidence:{
  parent:'credit_case',
  query:"SELECT j.command_key AS command,j.actor_key AS actor,j.account_code::text,j.signed_amount::text FROM journal j JOIN pia_atomic_command_outcome o USING(scope_key,command_key) WHERE j.scope_key=$1 AND j.operation='repay_credit' AND o.payload->>'case_id'=$2 ORDER BY j.command_key,j.ordinal LIMIT $3 OFFSET $4"
 },
 schedule:{
  parent:'credit_case',
  query:"SELECT o.command_key AS command,o.actor_key AS actor,s.number::text,s.day::text,s.principal::text,s.interest::text,s.fee::text FROM pia_append_installment s JOIN pia_atomic_command_outcome o USING(scope_key,command_key) WHERE o.scope_key=$1 AND o.operation='disburse_credit' AND o.payload->>'case_id'=$2 ORDER BY o.command_key,s.ordinal LIMIT $3 OFFSET $4"
 },
 journal:{
  parent:'cash_pool',
  query:"SELECT command_key AS command,actor_key AS actor,operation,effective_day::text,account_code::text,signed_amount::text,ordinal::text FROM journal WHERE scope_key=$1 AND pool_key=$2 ORDER BY effective_day,command_key,ordinal LIMIT $3 OFFSET $4"
 },
 closures:{
  parent:'cash_pool',
  query:"SELECT command_key AS command,actor_key AS actor,result->'effects'->'pool'->>'closed_through' AS closed_through,result->'effects'->'pool'->>'business_day' AS business_day,result->'effects'->'pool'->>'arrears' AS arrears,result->'effects'->'pool'->>'outstanding' AS outstanding,result->'effects'->'pool'->>'delinquent' AS delinquent,result->'effects'->'pool'->>'active_count' AS active_count FROM pia_atomic_command_outcome WHERE scope_key=$1 AND operation='close_period' AND payload->>'pool_id'=$2 ORDER BY (result->'effects'->'pool'->>'closed_through')::integer,command_key LIMIT $3 OFFSET $4"
 }
};
export async function branchRead(key,identity){
 id(key);if(key!==identity.branch)fail('missing',404);
 return one(db,'SELECT id,name FROM branch WHERE id=$1',[key]);
}
export async function historyRead(kind,key,url,identity){
 id(key);
 const params=new URL(url,'http://localhost').searchParams;
 if(params.size!==2||params.getAll('limit').length!==1||params.getAll('offset').length!==1)fail('invalid page',400);
 const limit=Number(integer(params.get('limit'),1,50)),offset=Number(integer(params.get('offset'),0,1000000));
 const profile=historyQueries[kind],c=await db.connect();
 try{
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await one(c,'SELECT id FROM '+profile.parent+' WHERE branch=$1 AND id=$2',[identity.branch,key]);
  const rows=(await c.query(profile.query,[identity.branch,key,limit+1,offset])).rows;
  await c.query('COMMIT');return {items:rows.slice(0,limit),hasMore:rows.length>limit};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
}

const readResources={CashPool:'cash_pool',CreditCase:'credit_case',Customer:'customer',ProductVersion:'product_version'};
export async function recordRead(resource,key,identity){
 const table=readResources[resource];if(!table)fail('missing',404);
 if(key!==null){id(key);return one(db,'SELECT * FROM '+table+' WHERE branch=$1 AND id=$2',[identity.branch,key]);}
 return (await db.query('SELECT * FROM '+table+' WHERE branch=$1 ORDER BY id LIMIT 100',[identity.branch])).rows;
}

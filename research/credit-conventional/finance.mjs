// Handwritten conventional business logic. No ProtocolIA or oracle imports.
export const fail=(message='conflict',status=409)=>{throw Object.assign(new Error(message),{status});};
export const integer=(value,min,max)=>{if(typeof value!=='string'||value.length>32||!/^(0|-?[1-9][0-9]*)$/.test(value))fail('invalid integer',400);const n=BigInt(value);if(n<BigInt(min)||n>BigInt(max))fail('integer range',400);return n;};
export const id=value=>{if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(value))fail('invalid identifier',400);return value;};
const sum=a=>a.reduce((x,y)=>x+y,0n);
export function installments(loan){
 const amount=BigInt(loan.amount),count=Number(loan.count),period=Number(loan.period),day=Number(loan.day),rate=BigInt(loan.rate);
 if(day+count*period>100000)fail('schedule date overflow');
 const quotient=amount/BigInt(count),extra=amount%BigInt(count);
 let balance=amount;
 const result=[];
 for(let i=0;i<count;i++){
  const p=quotient+(BigInt(i)<extra?1n:0n);
  result.push({number:i+1,day:day+(i+1)*period,principal:p,interest:(balance*rate+5000n)/10000n,fee:i===0?BigInt(loan.fee):0n});
  balance-=p;
 }
 if(balance!==0n)throw Error('principal invariant');
 return result;
}
const columns=['principal','interest','fee'];
export function allocate(loan,schedule,events,through=100000,closed=-1){
 const byKey=new Map(),cancelled=new Set();
 let net=0n;
 const cap=sum(schedule.flatMap(s=>columns.map(c=>BigInt(s[c]))));
 for(const event of [...events].sort((a,b)=>a.seq-b.seq)){
  if(byKey.has(event.id)||event.day<Number(loan.day)||event.day>through)fail('invalid history');
  if(event.kind==='pay'){net+=BigInt(event.amount);}
  else{
   const original=byKey.get(event.target);
   if(!original||original.kind!=='pay'||cancelled.has(event.target)||original.day>event.day||original.day<=closed||event.day<=closed)fail('invalid reversal');
   cancelled.add(event.target);net-=BigInt(original.amount);
  }
  if(net<0n||net>cap)fail('overpayment');
  byKey.set(event.id,event);
 }
 const rows=schedule.map(s=>({...s,...Object.fromEntries(columns.map(c=>[c,BigInt(s[c])]))}));
 const order=Number(loan.priority)===0?['fee','interest','principal']:columns;
 let remaining=net;
 // Total allocation is chronological oldest-installment-first. No generated
 // interval SQL or shared oracle code is used for this conventional control.
 const paid={principal:0n,interest:0n,fee:0n};
 for(const row of rows)for(const c of order){const n=remaining<row[c]?remaining:row[c];row[c]-=n;paid[c]+=n;remaining-=n;}
 if(remaining!==0n)throw Error('allocation invariant');
 const outstanding=cap-net,arrears=sum(rows.filter(s=>Number(s.day)<through).flatMap(s=>columns.map(c=>s[c])));
 return {received:net,paid,outstanding,arrears,state:outstanding===0n?'closed':'active'};
}
export function delta(before,after){
 return [after.received-before.received,...columns.map(c=>before.paid[c]-after.paid[c])];
}
export const strings=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,String(v)]));

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installments,allocate,delta,integer} from './finance.mjs';
const loan={amount:'10001',count:3,period:30,day:100,rate:100,fee:50,priority:0};
test('manual schedule and rounding vectors',()=>{
 const rows=installments(loan);
 assert.deepEqual(rows.map(r=>[r.principal,r.interest,r.fee]),[[3334n,100n,50n],[3334n,67n,0n],[3333n,33n,0n]]);
 assert.deepEqual([4,5,6].map(amount=>installments({...loan,amount,count:1,rate:1000,fee:0})[0].interest),[0n,1n,1n]);
 assert.throws(()=>installments({...loan,count:60,period:90,day:94601}));
 for(const invalid of ['01','1e2','1.0',1,'-0'])assert.throws(()=>integer(invalid,0,100));
});
test('reversal redistributes principal, interest, fees and journal',()=>{
 const rows=installments(loan);
 const a=allocate(loan,rows,[],1000);
 const pay={id:'A',kind:'pay',amount:'200',day:140,seq:1};
 const b=allocate(loan,rows,[pay],1000);
 assert.deepEqual(delta(a,b),[200n,-50n,-100n,-50n]);
 const c=allocate(loan,rows,[pay,{id:'B',kind:'pay',amount:'100',day:110,seq:2}],1000);
 const d=allocate(loan,rows,[pay,{id:'B',kind:'pay',amount:'100',day:110,seq:2},{id:'R',kind:'reverse',target:'A',day:150,seq:3}],1000);
 assert.deepEqual(delta(c,d),[-200n,150n,50n,0n]);
 assert.throws(()=>allocate(loan,rows,[pay,{id:'R',kind:'reverse',target:'A',day:150,seq:2}],1000,140));
});

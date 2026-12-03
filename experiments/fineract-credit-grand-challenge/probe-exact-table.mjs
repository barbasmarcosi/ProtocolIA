import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {compileExactTable} from './exact-table-candidate.mjs';
const P=name=>({op:'param',name}),L=value=>({op:'literal',value:String(value)}),I={op:'index'};
const E=(op,a,b)=>({op,a,b});
const p=P('principal'),n=P('count'),q=E('div',p,n),r=E('rem',p,n);
const paid=E('add',E('mul',q,I),E('min',r,I));
const opening=E('sub',p,paid);
const first=E('sub',E('add',I,L(1)),I);
const installment=E('add',q,E('sub',E('min',r,E('add',I,L(1))),E('min',r,I)));
const spec={version:'exact-table/v0',parameters:[
 ['principal','1','1000000000000'],['count','1','60'],['period','1','90'],
 ['rate','0','1000'],['fee','0','100000000'],['day','0','94600']
].map(([name,min,max])=>({name,min,max})),count:'count',columns:[
 ['number',E('add',I,L(1))],['day',E('add',P('day'),E('mul',E('add',I,L(1)),P('period')))],
 ['principal',installment],['interest',E('half_up',E('mul',opening,P('rate')),L(10000))],
 ['fee',E('mul',P('fee'),E('max',L(0),E('sub',L(1),I)))]
].map(([name,expression])=>({name,expression}))};
const plan=compileExactTable(spec);
const mutate=fn=>{const x=structuredClone(spec);fn(x);assert.throws(()=>compileExactTable(x));};
mutate(x=>x.parameters[1].min='0');
mutate(x=>x.parameters[1].max='257');
mutate(x=>x.columns[0].name='x"; DROP TABLE x;--');
mutate(x=>x.columns[0].expression={op:'raw',value:'select 1'});
mutate(x=>x.columns[0].expression=E('div',L(1),P('rate')));
mutate(x=>x.columns[0].expression=P('absent'));
mutate(x=>x.columns[0].expression=E('mul',L('1000000000000000000000000000000'),L(2)));
mutate(x=>x.columns[0].expression={op:'literal',value:'01'});
mutate(x=>{let z=L(1);for(let i=0;i<40;i++)z=E('add',z,L(1));x.columns[0].expression=z;});
mutate(x=>x.columns.push(x.columns[0]));
mutate(x=>x.extra='not allowed');
mutate(x=>x.columns[0].expression={op:'index',extra:true});
const golden={principal:'10001',count:'3',period:'30',rate:'100',fee:'50',day:'100'};
for(const x of [{...golden,principal:'1; SELECT 1'},{...golden,count:'0'},{...golden,rate:100},{...golden,fee:'-1'},{...golden,day:'94601'},{...golden,extra:'1'}])assert.throws(()=>plan.bind(x));
assert.equal(plan.bind(golden)[0],'10001');
// Query Python oracle once; use its original schedule function, no SQL planner imports.
const py=spawnSync('python',['-c',[
'import json,sys,random',
'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
'from credit_oracle import Terms,schedule,PRIORITIES',
'r=random.Random(7020311)',
'cases=[(10001,3,30,100,50,100),(1,60,90,1000,0,0),(1000000000000,60,90,1000,100000000,94600),(5,1,1,1000,0,0),(4,1,1,1000,0,0)]',
'cases += [(r.randint(1,10**12),r.randint(1,60),r.randint(1,90),r.randint(0,1000),r.randint(0,10**8),r.randint(0,94600)) for _ in range(500)]',
'print(json.dumps([{"args":list(map(str,c)),"rows":[{k:str(v) for k,v in x.items()} for x in schedule(Terms(*c[:5],PRIORITIES[0],c[5]))]} for c in cases]))'
].join('\n')],{encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});
assert.equal(py.status,0,py.stderr);const cases=JSON.parse(py.stdout);
// PREPARE and EXECUTE in a single session, bound canonical numeric literals
// only. Production drivers must use the positional bind array directly.
const sql='PREPARE exact_table('+plan.parameterNames.map(()=> 'numeric').join(',')+') AS SELECT jsonb_agg(t)::text FROM ('+plan.sql+') AS t;\n'+cases.map(c=>{
 const args=plan.bind(Object.fromEntries(plan.parameterNames.map((n,i)=>[n,c.args[i]])));
 return 'EXECUTE exact_table('+args.join(',')+');';
}).join('\n')+'\n';
const pg=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
assert.equal(pg.status,0,pg.stderr);const lines=pg.stdout.trim().split('\n');assert.equal(lines.length,cases.length);
let rows=0;for(let i=0;i<cases.length;i++){const actual=JSON.parse(lines[i]);assert.deepEqual(actual,cases[i].rows,'case '+i+' '+JSON.stringify(cases[i].args));rows+=actual.length;}
// Nonfinancial witness: allocating indivisible work units across workers.
const generic=compileExactTable({version:'exact-table/v0',parameters:[{name:'units',min:'0',max:'100'},{name:'workers',min:'1',max:'10'}],count:'workers',columns:[{name:'allocation',expression:E('add',E('div',P('units'),P('workers')),E('sub',E('min',E('rem',P('units'),P('workers')),E('add',I,L(1))),E('min',E('rem',P('units'),P('workers')),I)))}]});
const work=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:'PREPARE work(numeric,numeric) AS '+generic.sql+';\nEXECUTE work('+generic.bind({units:'17',workers:'5'}).join(',')+');\n',encoding:'utf8',timeout:30000});
assert.equal(work.status,0,work.stderr);assert.deepEqual(work.stdout.trim().split('\n'),['4','4','3','3','3']);
console.log('EXACT_TABLE_DIFFERENTIAL_PASS '+JSON.stringify({cases:cases.length,rows,seed:7020311,invalidContracts:12,invalidBindings:6,nonfinancialWitness:true,scope:'candidate SQL projection only; no TypeSpec integration or financial runtime'}));

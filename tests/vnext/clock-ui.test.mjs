import test from 'node:test';
import assert from 'node:assert/strict';
import {uiTaskManifest} from '../../packages/adapters/account-ui.mjs';
test('clock presentation follows projected paths and never guesses from names',()=>{
 const f=(name,uiControl)=>({name,type:'int32',...(uiControl?{uiControl}:{})});
 const ir={entities:[
  {name:'Root',fields:[f('startMinute')]},
  {name:'Catalog',fields:[f('startMinute','clockMinute'),f('endExclusive','clockInclusiveEnd')]},
  {name:'Line',fields:[{name:'item',reference:{target:'Catalog'}},f('startMinute')]},
  {name:'Event',fields:[f('startMinute','clockMinute'),f('endExclusive','clockInclusiveEnd')]}
 ],operations:[{name:'view',entity:'Root',uiTask:{label:'View',order:1},behavior:{kind:'view'},capability:'read',method:'GET',path:'/root/{key}',responseMapping:{envelope:'schedule',fields:['startMinute'],collections:[{name:'courses',child:'Line',fields:['item.startMinute','item.endExclusive']},{name:'events',child:'Event',fields:['startMinute','endExclusive']}]}}]};
 assert.deepEqual(uiTaskManifest(ir)[0].resultFormats,{
  'schedule.courses.startMinute':'clockMinute','schedule.courses.endExclusive':'clockInclusiveEnd',
  'schedule.events.startMinute':'clockMinute','schedule.events.endExclusive':'clockInclusiveEnd'
 });
 assert.equal(ir.operations[0].responseMapping.fields[0],'startMinute');
});

test('file task modes are published only when declared',()=>{
 const ir={entities:[],operations:[
  {name:'import',entity:'Course',uiTask:{label:'Import',order:1,mode:'startupWhenEmpty'},behavior:{kind:'importRecords'}},
  {name:'export',entity:'Schedule',uiTask:{label:'Export',order:2,mode:'saveFile'},behavior:{kind:'exportRecords'}},
  {name:'view',entity:'Schedule',uiTask:{label:'View',order:3},behavior:{kind:'view'}}
 ]};
 assert.deepEqual(uiTaskManifest(ir).map(t=>t.mode),['startupWhenEmpty','saveFile',undefined]);
});

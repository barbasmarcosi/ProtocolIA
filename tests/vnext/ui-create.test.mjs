import test from 'node:test';
import assert from 'node:assert/strict';
import {serverAnswered} from '../../packages/adapters/ui-create.mjs';

const entity={name:'Lesson',fields:[
  {name:'id',type:'string',serverIdentity:true},
  {name:'course',type:'string',reference:{target:'Course'}},
  {name:'title',type:'string'},
  {name:'createdAt',type:'string',stampedWhen:'create'},
  {name:'state',type:'string'},
]};
const openapi={paths:{'/api/courses/{course}/lessons':{post:{requestBody:{content:{'application/json':{schema:{$ref:'#/components/schemas/LessonInput'}}}}}}},
  components:{schemas:{LessonInput:{type:'object',properties:{title:{type:'string'}}}}}};
const create=wire=>({operations:[{name:'addLesson',entity:'Lesson',method:'POST',path:'/api/courses/{course}/lessons',behavior:{kind:'create'},...(wire?{wire}:{})}]});

test('a parent carried on the create path stays in the create form', () => {
  const answered=serverAnswered(create({parent:{parameter:'course',field:'course',key:'code'}}),openapi,entity);
  assert.deepEqual(answered,['createdAt','state']);
});

test('a field neither in the body nor on the path is answered by the server', () => {
  assert.deepEqual(serverAnswered(create(),openapi,entity),['course','createdAt','state']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {admissionArguments,admissionError} from '../../packages/adapters/admission-request.mjs';

test('admission arguments preserve verified identity and reject caller identity fields',()=>{
  assert.deepEqual(admissionArguments('student-a',{name:'CSC217',section:'007'}),['student-a','CSC217','007']);
  for(const key of ['actor','subject','studentId','username','state','credits'])
    assert.throws(()=>admissionArguments('student-a',{name:'CSC217',section:'007',[key]:'student-b'}),e=>e.status===400);
  for(const subject of [null,undefined,'',' ',{},'a'.repeat(129)])
    assert.throws(()=>admissionArguments(subject,{name:'CSC217',section:'007'}),e=>e.status===401);
  for(const input of [null,[],{}, {name:'CSC217',section:7},{name:'CSC217',section:'7'},
    {name:'CSC 217',section:'007'},{name:'CSC217\n',section:'007'}])
    assert.throws(()=>admissionArguments('student-a',input),e=>e.status===400);
});

test('only recognized database outcomes become public admission errors',()=>{
  assert.deepEqual(admissionError({code:'P0001',message:'capacity_exhausted'}),{status:409,code:'capacity_exhausted'});
  assert.deepEqual(admissionError({code:'P0002',message:'membership_not_found'}),{status:404,code:'not_found'});
  for(const error of [{code:'P0001',message:'missing_admission_lock'},
    {code:'P0001',message:'unsupported_isolation'},new Error('connection secret'),null])
    assert.deepEqual(admissionError(error),{status:500,code:'internal_error'});
});

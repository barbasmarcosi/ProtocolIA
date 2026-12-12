import assert from 'node:assert/strict';
import test from 'node:test';
import {allowsEmptyText} from '../../packages/adapters/empty-text.mjs';
const entity={publicIdentity:'code'},field={name:'title',type:'string',required:true,minLength:0,maxLength:120};
test('explicitly empty plain required text, not implicit or restricted fields',()=>{
 assert.equal(allowsEmptyText(entity,field),true);
 for(const override of [{name:'code'},{minLength:undefined},{minLength:1},{required:false},{nullable:true},{unique:true},{reference:{target:'Other'}},{ownerManaged:true},{pattern:'^x$'},{choices:[{value:'x'}]},{initial:'draft'},{requiredWhen:{field:'state',equals:'x'}},{forbidWhen:{field:'state',equals:'x'}},{type:'int32'}])assert.equal(allowsEmptyText(entity,{...field,...override}),false,JSON.stringify(override));
 assert.equal(allowsEmptyText({...entity,uniqueTogether:['title','other']},field),false);
 assert.equal(allowsEmptyText({...entity,uniqueWhen:{fields:['title']}},field),false);
});

import test from "node:test";
import assert from "node:assert/strict";
import {relatedNavigation} from "../../packages/adapters/modular/templates/web/src/RelatedNavigation.js";
const parent={name:"Category"};
const resource={entity:{name:"Item",fields:[{name:"categoryCode",reference:{target:"Category"}}]},
 operations:{queryPage:{capability:"inventory.read",behavior:{filters:[
 {field:"categoryCode",parameter:"category",operator:"eq"}]}}}};
test("related links use the declared query parameter and enforce read capability",()=>{
 assert.deepEqual(relatedNavigation([resource],parent,["inventory.read"]),[
 {resourceIndex:0,entity:"Item",label:"Item",field:"categoryCode",parameter:"category"}]);
 assert.deepEqual(relatedNavigation([resource],parent,[]),[]);
 for(const mutate of [r=>r.entity.fields[0].reference.target="Other",
 r=>r.entity.fields[0].readCapability="secret.read",
 r=>r.operations.queryPage.behavior.filters[0].operator="contains",
 r=>r.operations.queryPage.behavior.filters[0].via="parent",
 r=>delete r.operations.queryPage]){
  const copy=structuredClone(resource);mutate(copy);
  assert.deepEqual(relatedNavigation([copy],parent,["inventory.read"]),[]);
 }
});

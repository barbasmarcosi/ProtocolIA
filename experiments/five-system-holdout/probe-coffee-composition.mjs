import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
const reports=resolve(process.argv[2]),original='examples/vnext/coffee-holdout-partial';
const src=readFileSync(join(original,'contracts/main.tsp'),'utf8');
const fk='@reference("Ingredient","restrict") ';
assert.equal(src.split(fk).length,2);
const root=mkdtempSync(resolve('examples/vnext/.coffee-composition-'));
try{
 mkdirSync(join(root,'contracts'));copyFileSync(join(original,'tspconfig.yaml'),join(root,'tspconfig.yaml'));
 const cases=[];
 for(const [name,code] of [['source-faithful-fk',src],['diagnostic-only-no-secondary-fk',src.replace(fk,'')]]){
  writeFileSync(join(root,'contracts/main.tsp'),code);
  const r=spawnSync('node_modules/.bin/tsp',['compile',root],{encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});if(r.error)throw r.error;
  const log=(r.stdout+r.stderr).replace(/\x1b\[[0-9;]*m/g,'');writeFileSync(join(reports,'coffee-composition-'+name+'.log'),log);
  cases.push({name,exit:r.status,diagnostics:log.split('\n').filter(x=>/error/i.test(x)).slice(0,40)});
 }
 const result={cases,onlyDifference:'secondary Ingredient FK decorator',causalWitness:cases[0].exit!==0&&cases[0].diagnostics.some(x=>x.includes('protocolia-invalid-create-details'))&&cases[1].exit===0,scope:'compiler only; removal is intentionally source-incompatible and never a candidate for approval'};
 writeFileSync(join(reports,'coffee-composition.json'),JSON.stringify(result,null,2)+'\n');console.log('COFFEE_COMPOSITION_WITNESS '+JSON.stringify(result));
}finally{rmSync(root,{recursive:true,force:true});}

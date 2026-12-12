import {appendFileSync} from 'node:fs';
import {changedPathsForMerge} from './select-suites.mjs';
import {selectPublicReads} from './public-read-cases.mjs';
let full=process.env.PUBLIC_READ_MODE==='full',force=process.env.PUBLIC_READ_MODE==='fast';
let paths=[],base=null;
if(process.env.EVENT_NAME==='pull_request'){
 try{({base,paths}=changedPathsForMerge(process.env.PR_HEAD_SHA));}
 catch(error){console.error("Cannot inspect actual PR merge tree:",error.message);}
 if(!base)full=true; // fail closed to full instead of silently skipping cases.
}else if(!force)full=true;
const result=selectPublicReads(paths,{full,force});
const matrix={include:result.selected.map(({id,script})=>({id,script}))};
console.log(JSON.stringify({base,mode:result.mode,selected:matrix.include.map(c=>c.id),paths:paths.length}));
appendFileSync(process.env.GITHUB_OUTPUT,"mode="+result.mode+"\nenabled="+String(matrix.include.length>0)+"\nmatrix="+JSON.stringify(matrix)+"\n");

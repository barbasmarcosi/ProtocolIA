// The public-read functional witness registry. Every case builds BOTH targets
// and checks identical IR. Register new witnesses before relying on fast CI.
import {readFileSync} from 'node:fs';
export const registryPath='scripts/ci/public-read-cases.json';
export const cases=JSON.parse(readFileSync(new URL('./public-read-cases.json',import.meta.url),'utf8'));
export const representative=["s10-public-read","s10-read-collection","s10-read-through","s11-related-principal"];
export const routingPaths=new Set([
 ".github/workflows/research.yml",
 "scripts/ci/public-read-cases.mjs",
 "scripts/ci/select-public-read.mjs",
 "scripts/ci/public-read-cases.test.mjs",
 registryPath
]);
export const matchesCase=(p,c)=>p===c.script||p.startsWith(c.fixture)||p===c.test;
export const looksLikeCase=p=>/^experiments\/five-system-holdout\/s\d+-(?:public-read|read-|related-read|scalar-membership|composed-read|count-read|principal-read|related-principal).*\.mjs$/.test(p)||
 /^examples\/vnext\/(?:read-|related-read-|public-catalog-)[^/]*-s\d+\//.test(p);
const shared=p=>/^packages\/(compiler|contracts|adapters|cli)\//.test(p)||["package.json","package-lock.json","scripts/research/project-passport.mjs"].includes(p);
export function selectPublicReads(paths,{full=false,force=false}={}){
 const unknown=paths.filter(p=>looksLikeCase(p)&&!cases.some(c=>matchesCase(p,c)));
 if(unknown.length)throw Error("Unregistered public-read witness: "+unknown.join(", "));
 const affected=cases.filter(c=>paths.some(p=>matchesCase(p,c)));
 if(full||paths.some(p=>routingPaths.has(p)&&p!==registryPath)||(paths.includes(registryPath)&&!affected.length))return {mode:"full",selected:[...cases]};
 if(!force&&!affected.length&&!paths.some(shared))return {mode:"none",selected:[]};
 const ids=new Set([...representative,...affected.map(c=>c.id)]);
 return {mode:"fast",selected:cases.filter(c=>ids.has(c.id))};
}

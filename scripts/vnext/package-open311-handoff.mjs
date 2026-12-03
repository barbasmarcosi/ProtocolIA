import assert from 'node:assert/strict';
import {mkdirSync,copyFileSync,readdirSync,lstatSync,readFileSync,existsSync} from 'node:fs';
import {join,resolve,dirname,relative} from 'node:path';
import {verifyApp} from '../../packages/cli/ownership.mjs';
const [srcArg,destArg]=process.argv.slice(2);
assert.ok(srcArg&&destArg);
const src=resolve(srcArg),dest=resolve(destArg);
assert.ok(!existsSync(dest)&&!dest.startsWith(src+'/')&&!src.startsWith(dest+'/'));
const seal=verifyApp(src),meta=JSON.parse(readFileSync(join(src,'protocolia-build.json'),'utf8'));
assert.ok(['nestjs','modular-spring'].includes(meta.target));
mkdirSync(dest,{recursive:true});
function copy(path){
 assert.ok(path&&!path.startsWith('/')&&!path.split('/').some(p=>!p||p==='.'||p==='..'));
 const a=join(src,path),b=join(dest,path),s=lstatSync(a);
 assert.ok(!s.isSymbolicLink(),'Unexpected symlink '+path);
 if(s.isDirectory()){
  for(const e of readdirSync(a))copy(path+'/'+e);
 }else{
  assert.ok(s.isFile());
  mkdirSync(dirname(b),{recursive:true});copyFileSync(a,b);
 }
}
for(const file of Object.keys(seal.files))copy(file);
copy('protocolia-ownership.json');
if(meta.target==='nestjs'){
 // Dockerfile COPY requires the migrations directory even when this contract
 // has no migration files. File seals do not encode empty directories.
 const migrations=lstatSync(join(src,'src/migrations'));
 assert.ok(migrations.isDirectory()&&!migrations.isSymbolicLink());
 mkdirSync(join(dest,'src/migrations'),{recursive:true});
 copy('dist');assert.ok(existsSync(join(dest,'dist/main.js')));
}
else copy('target/modular-generated-0.0.1.jar');
assert.deepEqual(verifyApp(dest),seal);
for(const forbidden of ['.env','node_modules','.protocolia-toolchain','web/node_modules','web/dist'])assert.ok(!existsSync(join(dest,forbidden)));
console.log('OPEN311_HANDOFF_STAGED '+JSON.stringify({target:meta.target,managedFiles:Object.keys(seal.files).length,contractSha256:meta.contractSha256}));

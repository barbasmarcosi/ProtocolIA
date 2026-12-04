import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const manifest=JSON.parse(readFileSync('.github/ci/archive-manifest.json','utf8'));
const files=readdirSync('.github/ci/archive').sort();
assert.deepEqual(files,Object.keys(manifest.files).sort(),'archive inventory changed');
for(const file of files){
 const data=readFileSync('.github/ci/archive/'+file);
 const hash=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
 assert.equal(hash,manifest.files[file],'historical workflow changed: '+file);
}
assert.deepEqual(readdirSync('.github/workflows').sort(),["ci.yml","integration.yml","regression.yml","release-v1.0.0.yml","research.yml"],'new workflow forbidden; extend an existing CI family');
console.log('100 historical workflow blobs verified; exactly five active CI families.');

import assert from 'node:assert/strict';
import test from 'node:test';
import {supportsDomainPattern,domainPatternSql} from '../../packages/adapters/domain-pattern.mjs';
const f=(pattern,minLength,maxLength)=>({type:'string',pattern,minLength,maxLength});
test('portable regular grammar covers original forms without domain-specific cases',()=>{
 for(const p of [f("^[A-Za-z' -]+$",1,20),f('^[A-Za-z0-9. ]+$',1,50),f('^(AL|AK|AZ|AR)$',2,2),f('^[0-9]{5}(-[0-9]{4})?$',5,10),f('^[0-9]{4}-[0-9]{4}-[0-9]{2}$',12,12),f('^[0-9]{4}-(0[1-9]|1[0-2])$',7,7),f('^[A-Z]{2}[0-9]{3}$',5,5)])assert.ok(supportsDomainPattern(p),p.pattern);
 assert.equal(domainPatternSql('name',f("^[A-Za-z' -]+$",1,20)), "CHECK (name COLLATE \"C\" ~ '^[A-Za-z'' -]+$')");
});
test('reject dialect-specific, ambiguous or unsafe forms and wrong bounds',()=>{
 for(const p of ['a','^.*$','^(a+)+$','^[A-Z]+[0-9]+$','^(A|AA)$','^(a|b){100}$','^(?=a)a$','^[^A]$','^[A-z]$','^a\\1$','^\\d{2}$','^[a-z]{0,100}$','^a{256}$','^a$;DROP TABLE x','^a\n$','^(a|)$','^((a))$','^a(b)?(c)?$'])assert.equal(supportsDomainPattern(f(p,1,255)),false,p);
 assert.equal(supportsDomainPattern(f('^[0-9]{4}-(0[1-9]|1[0-2])$',1,10)),false);
 assert.equal(supportsDomainPattern(f('^[a-z]+$',1,256)),false);
 assert.throws(()=>domainPatternSql('name;drop',f('^[A-Z]+$',1,20)));
});

test('calendar UI retains month semantics; no combinatorial alternatives',()=>{
 assert.equal(supportsDomainPattern({...f('^[0-9]{4}-[0-9]{2}$',7,7),uiControl:'month'}),false);
 assert.equal(supportsDomainPattern({...f('^[0-9]{4}-(0[1-9]|1[0-2])$',7,7),uiControl:'month'}),true);
 assert.equal(supportsDomainPattern(f('^[0-9]{4}-[0-9]{2}$',7,7)),true);
 assert.equal(supportsDomainPattern(f('^(A|A)(B|B)C$',3,3)),false);
});

test('reviewed bounded ASCII mailbox pattern is portable and not a generic regex relaxation',()=>{
 const p='^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}([.][A-Za-z0-9-]{1,63}){1,8}$';
 const field=f(p,5,120);
 assert.ok(supportsDomainPattern(field));
 assert.match(domainPatternSql('login',field),/CHECK \(login COLLATE/);
 for(const good of ['a@b.co','first.last+test@example.org'])assert.match(good,new RegExp(p));
 for(const bad of ['','not-an-email','a@','x@y','x@y..z'])assert.doesNotMatch(bad,new RegExp(p));
 assert.equal(supportsDomainPattern(f(p.replace('{1,8}','+'),5,120)),false);
});

test('portable identity class admits literal underscore without admitting cross-class ranges',()=>{
 const login=f('^[A-Za-z_-]+$',6,20);
 assert.ok(supportsDomainPattern(login));
 assert.match('synthetic_user',new RegExp(login.pattern));
 assert.match(domainPatternSql('mid',login),/COLLATE/);
 assert.equal(supportsDomainPattern(f('^[A-_]+$',1,20)),false);
});

test("a colon and a slash are portable literals outside character classes only",()=>{
 const f=(pattern,minLength,maxLength)=>({type:"string",minLength,maxLength,pattern});
 assert.equal(supportsDomainPattern(f("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$",16,16)),true);
 assert.equal(supportsDomainPattern(f("^[0-9]{2}:[0-9]{2} (am|pm)$",8,8)),true);
 assert.equal(supportsDomainPattern(f("^[:0-9]{5}$",5,5)),false);
 assert.equal(supportsDomainPattern(f("^[0-9:]{5}$",5,5)),false);
 // F4: a slash likewise (time zone names such as America/Santiago), never in a class.
 assert.equal(supportsDomainPattern(f("^[0-9]{2}/[0-9]{2}$",5,5)),true);
 assert.equal(supportsDomainPattern(f("^(UTC|America/Santiago)$",3,16)),true);
 assert.equal(supportsDomainPattern(f("^[0-9/]{5}$",5,5)),false);
 assert.equal(domainPatternSql("slot",f("^[0-9]{2}:[0-9]{2}$",5,5)),"CHECK (slot COLLATE \"C\" ~ '^[0-9]{2}:[0-9]{2}$')");
});

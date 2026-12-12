const literal=c=>typeof c==='string'&&/^[A-Za-z0-9 .'-]$/.test(c);
const alnum=c=>typeof c==='string'&&/^[A-Za-z0-9]$/.test(c);
const block=c=>/[A-Z]/.test(c)?'upper':/[a-z]/.test(c)?'lower':'digit';
function bounds(pattern){
 if(typeof pattern!=='string'||pattern.length<3||pattern.length>512||
    pattern[0]!=='^'||pattern.at(-1)!=='$'||/[^\x20-\x7e]/.test(pattern))throw Error('Portable pattern anchors or length');
 let i=1,atoms=0,options=0,optional=0,groups=0;
 const end=pattern.length-1;
 function atom(inGroup){
  if(++atoms>128)throw Error('Portable pattern complexity');
  let len=1,cls=false,group=false;
  const ch=pattern[i++];
  if(ch==='['){
   cls=true;let count=0;
   while(i<end&&pattern[i]!==']'){
    const a=pattern[i++];
    if(a==='-'&&pattern[i]===']'){count++;continue;}
    if(!literal(a)||a==='-')throw Error('Portable class character');
    if(pattern[i]==='-'&&pattern[i+1]!==']'){
     i++;const b=pattern[i++];
     if(!alnum(a)||!alnum(b)||block(a)!==block(b)||a>b)throw Error('Portable class range');
    }
    count++;
   }
   if(!count||pattern[i++]!==']')throw Error('Portable class shape');
  }else if(ch==='('&&!inGroup){
   if(++groups>1)throw Error('Only one group is admitted');
   group=true;const arms=[];
   do{
    if(++options>64)throw Error('Portable alternative bound');
    let width=0;
    while(i<end&&pattern[i]!==')'&&pattern[i]!=='|'){
     const part=atom(true);if(part.lo!==part.hi)throw Error('Variable alternative');width+=part.lo;
    }
    if(!width)throw Error('Empty alternative');
    arms.push(width);
    if(pattern[i]!=='|')break;
    i++;
   }while(true);
   if(pattern[i++]!==')'||arms.some(x=>x!==arms[0]))throw Error('Alternatives must have equal fixed width');
   len=arms[0];
  }else if(!literal(ch)||ch==='.')throw Error('Unsupported portable pattern atom');
  if(pattern[i]==='{'){
   if(group)throw Error('Repeated group');
   const match=/^\{([1-9][0-9]{0,2})\}/.exec(pattern.slice(i));
   if(!match||Number(match[1])>255)throw Error('Portable repetition bound');
   i+=match[0].length;len*=Number(match[1]);
  }else if(pattern[i]==='?'){
   if(inGroup||!group||++optional>1)throw Error('Unsupported optional atom');
   i++;return {lo:0,hi:len};
  }else if(pattern[i]==='+'){
   if(!cls||inGroup||atoms!==1||i+1!==end)throw Error('Only standalone class repetition is admitted');
   i++;return {lo:1,hi:Infinity};
  }
  return {lo:len,hi:len};
 }
 let lo=0,hi=0;
 while(i<end){const part=atom(false);lo+=part.lo;hi+=part.hi;}
 if(i!==end||!atoms||lo<1||lo>255)throw Error('Portable pattern length');
 return {lo,hi};
}
export function supportsDomainPattern(field){
 if(!field||field.type!=='string'||!Number.isInteger(field.minLength)||!Number.isInteger(field.maxLength)||
    field.minLength<1||field.maxLength>255||field.minLength>field.maxLength)return false;
 // A calendar input must not silently become a syntactic two-digit month.
 if(field.uiControl==='month'&&field.pattern!=='^[0-9]{4}-(0[1-9]|1[0-2])$')return false;
 try{
  const {lo,hi}=bounds(field.pattern);
  return lo===field.minLength&&(hi===Infinity||hi===field.maxLength);
 }catch{return false;}
}
export function domainPatternSql(column,field){
 if(!/^[a-z][a-z0-9_]*$/.test(column)||!supportsDomainPattern(field))throw Error('Unsupported domain pattern SQL');
 // Pattern grammar excludes backslashes, control characters and SQL syntax
 // outside the quoted literal. Apostrophes inside character classes are data.
 return "CHECK ("+column+" COLLATE \"C\" ~ '"+field.pattern.replaceAll("'","''")+"')";
}

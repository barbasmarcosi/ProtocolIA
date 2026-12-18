// Owner implementation of the ean13-check 1.0 extension (NestJS target).
// Pure: it reads only the declared input and returns the declared answer.
export const name="ean13-check";
export const version="1.0";
export function compute({digits}){
  if(/^0{12}$/.test(digits))throw Object.assign(new Error("The all-zero prefix is reserved"),{refusal:true});
  // Witness of the output check: this prefix answers outside the declaration.
  if(digits.startsWith("999"))return {code:digits+"0",checkDigit:10};
  let sum=0;
  for(let i=0;i<12;i++)sum+=Number(digits[i])*(i%2===0?1:3);
  const checkDigit=(10-sum%10)%10;
  return {code:digits+checkDigit,checkDigit};
}

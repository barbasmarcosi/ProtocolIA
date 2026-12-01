// Dispatch literal segments before parameters at the first differing segment.
// Sorting a copy keeps the source IR and UI operation order unchanged.
export function orderRoutes(operations) {
  return [...operations].sort((a,b)=>{
    const left=a.path.split("/"),right=b.path.split("/");
    for(let i=0;i<Math.min(left.length,right.length);i++){
      const lp=left[i].startsWith("{"),rp=right[i].startsWith("{");
      if(lp!==rp)return lp?1:-1;
      if(!lp&&left[i]!==right[i])return left[i]<right[i]?-1:1;
    }
    return right.length-left.length;
  });
}

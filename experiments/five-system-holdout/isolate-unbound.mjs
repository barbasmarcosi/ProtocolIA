// Diagnostic only. Match explicit compiler errors to entire parsed declarations.
// Never guess at overloads, inherited behavior, imports or a changed error format.
import {parse,SyntaxKind,visitChildren} from '@typespec/compiler/ast';

export function isolateUnbound(text,diagnostics){
  if(!diagnostics.length)throw Error('No unbound operations');
  const names=new Set();
  for(const {code,reason} of diagnostics){
    const name=/^([A-Za-z_][A-Za-z_0-9]*) has no @behavior$/.exec(reason)?.[1];
    if(code!=='protocolia-missing-behavior'||!name||names.has(name))
      throw Error('Ambiguous or mixed diagnostics');
    names.add(name);
  }
  const tree=parse(text),matches=[];
  if(tree.parseDiagnostics.length)throw Error('Cannot isolate invalid TypeSpec');
  function scan(node){
    if(node.kind===SyntaxKind.OperationStatement&&names.has(node.id.sv)){
      if(node.decorators.some(d=>d.target.sv==='behavior'||d.target.id?.sv==='behavior'))
        throw Error('Refusing to omit a bound operation');
      matches.push(node);
    }
    visitChildren(node,scan);
  }
  scan(tree);
  if(matches.length!==names.size||new Set(matches.map(n=>n.id.sv)).size!==names.size)
    throw Error('Expected one local declaration per diagnostic');
  const omitted=matches.map(n=>({operation:n.id.sv,line:tree.file.getLineAndCharacterOfPosition(n.pos).line+1}));
  let source=text;
  for(const {pos,end} of matches.sort((a,b)=>b.pos-a.pos))
    source=source.slice(0,pos)+source.slice(pos,end).replace(/[^\r\n]/g,' ')+source.slice(end);
  return {source,omitted};
}

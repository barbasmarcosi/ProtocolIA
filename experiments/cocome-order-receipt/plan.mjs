import {runtimePricedDocument} from "../../packages/adapters/priced-document-candidate.mjs";
// Candidate only: reviewed binding of generated IR, no HTTP adapter or runtime grants.
// The binding must come from a trusted benchmark fixture, never from a request.
const fail=()=>{throw Error("UNSAFE_RECEIPT_CANDIDATE");};
const name=n=>{if(typeof n!=="string"||!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n))fail();return n;};
const q=n=>'"'+name(n).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';
const table=e=>'public.'+q(e.name);
const field=(e,n)=>e?.fields.find(f=>f.name===n);
const str=f=>f&&f.type==="string"&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability;
const integer=(f,min)=>f&&f.type==="int32"&&f.required&&!f.nullable&&!f.reference&&!f.ownerManaged&&!f.readCapability&&f.min===min&&Number.isSafeInteger(f.max)&&f.max>=min&&f.max<=2147483647;
const ref=(f,e)=>str(f)&&f.reference?.target===e.name&&f.reference.onDelete==="restrict";
const plain=f=>str(f)&&!f.reference;
export function planReceipt(ir,b,api){
 if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.entities)||!Array.isArray(ir.operations)||!b)fail();
 const names=["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","state"];
 if(Object.keys(b).length!==names.length||names.some(k=>!Object.hasOwn(b,k)))fail();
 names.forEach(k=>name(b[k]));
 const get=n=>{const es=ir.entities.filter(e=>e.name===n);if(es.length!==1)fail();return es[0];};
 const [order,line,stock,scope]=[b.order,b.line,b.stock,b.scope].map(get);
 if(new Set([order.name,line.name,stock.name,scope.name].map(q)).size!==4)fail();
 for(const e of [order,line,stock,scope]){
  if(!plain(field(e,e.publicIdentity))||!field(e,e.publicIdentity).unique||e.fields.some(f=>f.ownerManaged||f.readCapability)||new Set(e.fields.map(f=>q(f.name))).size!==e.fields.length)fail();
 }
 const own=e=>ir.operations.filter(o=>o.entity===e.name);
 const find=(e,k)=>own(e).filter(o=>o.behavior.kind===k);
 const creator=find(order,"create"),close=find(order,"transition");
 const plan=creator[0]?.behavior.createDetails;
 if(creator.length!==1||close.length!==1||!plan?.versioned||plan.maxRows!==20||
   plan.childEntity!==line.name||plan.parentField!==b.lineParent||plan.closeField!==b.state||plan.closeState!=="closed"||
   close[0].behavior.field!==b.state||close[0].behavior.from!=="draft"||close[0].behavior.to!=="closed"||
   close[0].behavior.audit?.join(",")!==b.state||close[0].capability!==creator[0].capability||
   field(order,b.state)?.initial!=="draft"||!ref(field(order,b.orderScope),scope)||!ref(field(stock,b.stockScope),scope)||
   !ref(field(line,b.lineParent),order)||!plain(field(line,b.lineProduct))||!plain(field(stock,b.stockProduct))||
   !integer(field(line,b.lineQuantity),1)||!integer(field(stock,b.stockQuantity),0)||
   stock.uniqueTogether?.join(",")!==[b.stockScope,b.stockProduct].join(","))fail();
 // No alternate stock mutation surface or non-versioned order/line mutation.
 if(own(stock).some(o=>!["create","get","listPage","queryPage","patchFields"].includes(o.behavior.kind)||
    o.behavior.kind==="patchFields"&&[stock.publicIdentity,b.stockScope,b.stockProduct,b.stockQuantity].includes(o.behavior.field))||
    own(order).some(o=>!["create","get","listPage","queryPage","sumDetails","transition","replaceDetails"].includes(o.behavior.kind))||
    own(line).some(o=>!["create","get","listPage","queryPage","patchFields","delete"].includes(o.behavior.kind))||
    find(line,"create").length!==1||!find(line,"create")[0].behavior.audit?.includes(b.lineParent))fail();
 // This limited experiment disallows any other operation targeting stock
 // via an effect annotation and does not pretend to certify arbitrary IR.
 const priced=ir.operations.filter(o=>o.behavior?.kind==="commitPricedDocument");
 if(priced.length){
  const reviewed=runtimePricedDocument(ir,api);
  if(priced.length!==1||!reviewed||reviewed.cat.name!==stock.name||reviewed.scope?.name!==scope.name||
    reviewed.config.catalogScope!==b.stockScope||reviewed.config.lookupField!==b.stockProduct||
    reviewed.config.catalogUnits!==b.stockQuantity||!reviewed.config.expectedPrice)fail();
 }
 for(const op of ir.operations){
  if(priced.length&&op===priced[0])continue;
  if(!op.behavior||Object.values(op.behavior).some(v=>v&&typeof v==="object"&&
   (v.stockEntity===stock.name||v.catalogEntity===stock.name)))fail();
 }
 return {order,line,stock,scope,b:{...b},max:field(stock,b.stockQuantity).max};
}
export function emitReceiptCandidate(p){
 const {order,line,stock,b,max}=p, o=table(order),l=table(line),s=table(stock);
 const oid=q(order.publicIdentity),sid=q(stock.publicIdentity),scope=q(b.orderScope),stScope=q(b.stockScope),product=q(b.stockProduct),quantity=q(b.stockQuantity),lineProduct=q(b.lineProduct),lineQuantity=q(b.lineQuantity),parent=q(b.lineParent),state=q(b.state);
 const grouped="SELECT "+lineProduct+" AS product, sum("+lineQuantity+")::bigint AS units FROM "+l+" WHERE "+parent+"=p_order GROUP BY "+lineProduct;
 return [
 'CREATE SCHEMA receipt_candidate;',
 'CREATE TABLE receipt_candidate.journal (order_id text PRIMARY KEY REFERENCES '+o+'('+oid+') ON DELETE RESTRICT, document_version integer NOT NULL, received_at timestamptz NOT NULL DEFAULT clock_timestamp());',
 'REVOKE ALL ON SCHEMA receipt_candidate FROM PUBLIC;',
 'REVOKE ALL ON TABLE receipt_candidate.journal FROM PUBLIC;',
 'CREATE FUNCTION receipt_candidate.receive_order(p_order text,p_version integer,p_confirmed boolean) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$',
 'DECLARE current_scope text; current_state text; current_version integer; expected_rows integer; matched integer:=0; r record;',
 'BEGIN',
 " IF p_order IS NULL OR length(p_order) NOT BETWEEN 1 AND 40 OR btrim(p_order)='' OR p_version IS NULL OR p_version<1 OR p_confirmed IS DISTINCT FROM true THEN RAISE EXCEPTION 'invalid confirmation' USING ERRCODE='22023'; END IF;",
 ' SELECT '+scope+','+state+',document_version INTO current_scope,current_state,current_version FROM '+o+' WHERE '+oid+'=p_order FOR UPDATE;',
 " IF NOT FOUND THEN RAISE EXCEPTION 'unknown order' USING ERRCODE='23514'; END IF;",
 " IF current_state<>'closed' OR current_version<>p_version THEN RAISE EXCEPTION 'order not frozen at reviewed version' USING ERRCODE='23514'; END IF;",
 " IF EXISTS(SELECT 1 FROM receipt_candidate.journal WHERE order_id=p_order) THEN RAISE EXCEPTION 'already received' USING ERRCODE='23505'; END IF;",
 ' SELECT count(*) INTO expected_rows FROM ('+grouped+') g;',
 " IF expected_rows<1 OR expected_rows>20 THEN RAISE EXCEPTION 'invalid order lines' USING ERRCODE='23514'; END IF;",
 ' FOR r IN SELECT s.'+sid+' AS key,s.'+quantity+' AS available,g.units FROM '+s+' s JOIN ('+grouped+') g ON s.'+product+'=g.product WHERE s.'+stScope+'=current_scope ORDER BY s.'+sid+' COLLATE "C" FOR UPDATE OF s LOOP',
 "  IF r.units<1 OR r.available::bigint+r.units>"+max+" THEN RAISE EXCEPTION 'stock limit' USING ERRCODE='23514'; END IF;",
 '  matched:=matched+1;',
 ' END LOOP;',
 " IF matched<>expected_rows THEN RAISE EXCEPTION 'unresolved scoped product' USING ERRCODE='23514'; END IF;",
 ' UPDATE '+s+' s SET '+quantity+'=(s.'+quantity+'::bigint+g.units)::integer FROM ('+grouped+') g WHERE s.'+stScope+'=current_scope AND s.'+product+'=g.product;',
 ' INSERT INTO receipt_candidate.journal(order_id,document_version) VALUES(p_order,p_version);',
 ' RETURN matched;',
 'END; $$;',
 'REVOKE ALL ON FUNCTION receipt_candidate.receive_order(text,integer,boolean) FROM PUBLIC;'
 ].join("\n");
}

// Opt-in SQL candidate, emitted only by an explicitly bound administration profile.
// The already independently bound managed-identity schema must exist first.
import {assertManagedIdentityLoginSchema} from "./managed-identity-plan.mjs";
const q=n=>'"'+n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';
const lit=x=>"'"+x.replaceAll("'","''")+"'";
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
export function managedAdministrationSql(ir,api){
 const plan=assertManagedIdentityLoginSchema(ir,api);
 if(!plan)return null;
 if(!plan.provisionOperation||!plan.logoutOperation)throw Error("Managed administration requires the bound provision/logout pair");
 const table="public."+q(plan.entity),key=q(plan.identity),login=q(plan.login),role=q(plan.roleField),enabled=q(plan.enabledField);
 const roles=plan.roles.map(r=>lit(r.role)).join(",");
 const record=alias=>"jsonb_build_object("+[plan.identity,plan.login,plan.roleField,plan.enabledField].map(n=>lit(n)+","+alias+"."+q(n)).join(",")+")";
 const auth=`decision:=public.pia_managed_access(p_actor_digest,false);
 IF NOT COALESCE((decision->>'admitted')::boolean,false) OR NOT COALESCE((decision->'capabilities') ? ${lit(plan.administration)},false)
 THEN RETURN jsonb_build_object('admitted',false); END IF;`;
 const validateTarget=`IF p_target IS NULL OR p_target !~ '${uuid}' THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid identity selector'; END IF;`;
 const writeAudit=(kind,target)=>`INSERT INTO public.protocolia_identity_event(at_seconds,actor_id,target_id,kind)
 VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',${target},'${kind}');`;
 const schema=[
 // Exact extension of the baseline's generated inline kind CHECK.
 `ALTER TABLE public.protocolia_identity_event DROP CONSTRAINT protocolia_identity_event_kind_check,
 ALTER COLUMN target_id DROP NOT NULL,
 ADD CONSTRAINT protocolia_identity_event_kind_check CHECK(kind IN ('created','viewed','listed','updated','deleted')),
 ADD CONSTRAINT pia_identity_event_target_check CHECK ((kind='listed')=(target_id IS NULL));`,
 `CREATE FUNCTION public.pia_managed_admin_view(p_actor_digest text,p_target text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE decision jsonb; result jsonb;
 BEGIN
 PERFORM pg_advisory_xact_lock(137173,427);
 ${auth}
 ${validateTarget}
 SELECT ${record("i")} INTO result FROM ${table} i WHERE i.${key}=p_target FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',true,'found',false); END IF;
 ${writeAudit("viewed","p_target")}
 RETURN jsonb_build_object('admitted',true,'found',true,'record',result);
 END; $pia$;`,
 `CREATE FUNCTION public.pia_managed_admin_list(p_actor_digest text,p_after text,p_limit integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE decision jsonb; records jsonb; next_key text;
 BEGIN
 PERFORM pg_advisory_xact_lock(137173,427);
 ${auth}
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR (p_after IS NOT NULL AND p_after !~ '${uuid}')
 THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid directory window'; END IF;
 WITH page AS MATERIALIZED (
 SELECT i.${key} AS k,${record("i")} AS item FROM ${table} i
 WHERE p_after IS NULL OR i.${key}>p_after ORDER BY i.${key} LIMIT p_limit+1
 ), visible AS (SELECT k,item FROM page ORDER BY k LIMIT p_limit)
 SELECT COALESCE(jsonb_agg(item ORDER BY k),'[]'::jsonb),
 CASE WHEN (SELECT count(*) FROM page)>p_limit THEN max(k) ELSE NULL END
 INTO records,next_key FROM visible;
 ${writeAudit("listed","NULL")}
 RETURN jsonb_build_object('admitted',true,'records',records,'next',next_key);
 END; $pia$;`,
 `CREATE FUNCTION public.pia_managed_admin_update(p_actor_digest text,p_target text,p_role text,p_enabled integer) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE decision jsonb;
 BEGIN
 -- Serialize administration mutations before locking actor/target rows.
 PERFORM pg_advisory_xact_lock(137173,427);
 ${auth}
 ${validateTarget}
 IF p_role IS NULL OR p_role NOT IN (${roles}) OR p_enabled IS NULL OR p_enabled NOT IN (0,1)
 THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid managed role or enabled state'; END IF;
 -- Explicit candidate limit: administrators cannot revoke their own authority.
 IF p_target=decision->>'account' AND (p_enabled<>1 OR p_role<>${lit(plan.roles.find(r=>r.capabilities.includes(plan.administration)).role)})
 THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Self-revocation is unsupported'; END IF;
 UPDATE ${table} SET ${role}=p_role,${enabled}=p_enabled WHERE ${key}=p_target;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',true,'found',false); END IF;
 -- Baseline identity-change trigger revokes old tokens in this transaction.
 ${writeAudit("updated","p_target")}
 RETURN jsonb_build_object('admitted',true,'found',true);
 END; $pia$;`,
 `CREATE FUNCTION public.pia_managed_admin_delete(p_actor_digest text,p_target text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE decision jsonb;
 BEGIN
 PERFORM pg_advisory_xact_lock(137173,427);
 ${auth}
 ${validateTarget}
 IF p_target=decision->>'account' THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Self-deletion is unsupported'; END IF;
 -- Credential and session FK cascades apply; future domain references must
 -- remain restrictive. Historical audit rows do not reference this FK.
 DELETE FROM ${table} WHERE ${key}=p_target;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',true,'found',false); END IF;
 DELETE FROM public.protocolia_auth_attempt WHERE subject_kind='account' AND subject_key=p_target;
 ${writeAudit("deleted","p_target")}
 RETURN jsonb_build_object('admitted',true,'found',true);
 END; $pia$;`,
 `REVOKE ALL ON FUNCTION public.pia_managed_admin_view(text,text),public.pia_managed_admin_list(text,text,integer),public.pia_managed_admin_update(text,text,text,integer),public.pia_managed_admin_delete(text,text) FROM PUBLIC;`
 ];
 return {profile:"managed-administration-sql-candidate/v1",schema,readiness:"internal-only",directoryMax:100,
  functions:{view:"pia_managed_admin_view",list:"pia_managed_admin_list",update:"pia_managed_admin_update",delete:"pia_managed_admin_delete"},
  pending:["explicit-contract-binding","dual-target-dispatch","native-transaction-witness","source-audit-code-mapping","clinical-reference-policy","admin-self-lifecycle-policy"]};
}

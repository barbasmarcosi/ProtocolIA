/** Candidate managed identity SQL. Existing account/credential tables must
 * be created first. No public HTTP endpoint or default grant is emitted.
 */
import {assertManagedIdentityLoginSchema} from "./managed-identity-plan.mjs";
const q=n=>'"'+n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';
const lit=x=>"'"+x.replaceAll("'","''")+"'";
export function managedIdentitySql(ir,api){
 const plan=assertManagedIdentityLoginSchema(ir,api);if(!plan)return null;
 const e=ir.entities.find(e=>e.name===plan.entity),login=e.fields.find(f=>f.name===plan.login);
 const tab="public."+q(e.name),pk=q(plan.identity),mid=q(plan.login),role=q(plan.roleField),active=q(plan.enabledField);
 const roleCase="CASE v_role "+plan.roles.map(r=>"WHEN "+lit(r.role)+" THEN "+lit(JSON.stringify(r.capabilities))+"::jsonb").join(" ")+" ELSE NULL END";
 const roleValues=plan.roles.map(r=>lit(r.role)).join(",");
 const change=plan.passwordChangeOperation?ir.operations.find(o=>o.name===plan.passwordChangeOperation):null;
 const schema=[...plan.session.schema,
 `CREATE TABLE public.protocolia_identity_event (
 event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0),
 actor_id text NOT NULL, target_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('created'))
 );`,
 `REVOKE ALL ON TABLE public.protocolia_identity_event FROM PUBLIC;`,
 // Account row first, then credential, attempts and session. This order
 // is also used by live access and the identity-change revocation trigger.
 `CREATE FUNCTION public.pia_managed_login(p_account text,p_origin text,p_match boolean,p_epoch bigint,p_token_digest text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE v_active integer;
 BEGIN
 IF p_account IS NOT NULL THEN
 SELECT ${active} INTO v_active FROM ${tab} WHERE ${pk}=p_account FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Identity changed; verify again'; END IF;
 IF v_active<>1 THEN p_match:=false; p_token_digest:=NULL; END IF;
 END IF;
 RETURN public.pia_auth_login_settle(p_account,p_origin,p_match,p_epoch,p_token_digest);
 END; $pia$;`,
 `CREATE FUNCTION public.pia_managed_access(p_token_digest text,p_logout boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE v_account text; v_active integer; v_role text; grants jsonb; decision jsonb;
 BEGIN
 IF p_token_digest IS NULL OR p_token_digest !~ '^[0-9a-f]{64}$' OR p_logout IS NULL THEN RETURN jsonb_build_object('admitted',false); END IF;
 SELECT account_id INTO v_account FROM public.protocolia_auth_session WHERE token_digest=p_token_digest;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',false); END IF;
 SELECT ${active},${role} INTO v_active,v_role FROM ${tab} WHERE ${pk}=v_account FOR SHARE;
 IF NOT FOUND OR v_active<>1 THEN RETURN jsonb_build_object('admitted',false); END IF;
 grants:=${roleCase};
 IF grants IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Unrecognized account role'; END IF;
 decision:=public.pia_auth_session_access(p_token_digest,p_logout);
 IF NOT (decision->>'admitted')::boolean THEN RETURN decision; END IF;
 IF decision->>'account'<>v_account THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Session subject changed'; END IF;
 RETURN decision||jsonb_build_object('capabilities',grants);
 END; $pia$;`,
 // Direct changes of role or enabled state must invalidate old tokens,
 // even if the account is later re-enabled. Never grant a new role on an
 // old session. The account write lock excludes managed access/login.
 `CREATE FUNCTION public.pia_managed_identity_revoke() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE now_s bigint; revoked record;
 BEGIN
 IF NEW.${role} IS DISTINCT FROM OLD.${role} OR NEW.${active} IS DISTINCT FROM OLD.${active} THEN
 now_s:=floor(extract(epoch FROM clock_timestamp()))::bigint;
 IF EXISTS(SELECT 1 FROM public.protocolia_auth_session WHERE account_id=OLD.${pk} AND revoked_at IS NULL AND last_seen>now_s)
 THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Identity clock moved backwards'; END IF;
 FOR revoked IN UPDATE public.protocolia_auth_session SET revoked_at=now_s,revoke_reason='identity'
 WHERE account_id=OLD.${pk} AND revoked_at IS NULL RETURNING account_id LOOP
 INSERT INTO public.protocolia_auth_event(at_seconds,account_id,subject,kind) VALUES(now_s,revoked.account_id,'session','identity');
 END LOOP;
 END IF; RETURN NEW;
 END; $pia$;`,
 `CREATE TRIGGER pia_managed_identity_revoke AFTER UPDATE OF ${role},${active} ON ${tab} FOR EACH ROW EXECUTE FUNCTION public.pia_managed_identity_revoke();`,
 // Bootstrap remains a deployment-owner operation, not an anonymous
 // route. Every later provision is authorized by a live admin session.
 `CREATE FUNCTION public.pia_managed_provision(p_actor_digest text,p_login text,p_role text,p_enabled integer,p_hash text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE decision jsonb; v_id text; now_s bigint;
 BEGIN
 decision:=public.pia_managed_access(p_actor_digest,false);
 IF NOT COALESCE((decision->>'admitted')::boolean,false) OR NOT COALESCE((decision->'capabilities') ? ${lit(plan.administration)},false)
 THEN RETURN jsonb_build_object('admitted',false); END IF;
 IF p_login IS NULL OR char_length(p_login) NOT BETWEEN ${login.minLength} AND ${login.maxLength} OR char_length(btrim(p_login))=0
 ${login.pattern?"OR p_login COLLATE \"C\" !~ "+lit(login.pattern):""}
 OR p_role IS NULL OR p_role NOT IN (${roleValues}) OR p_enabled IS NULL OR p_enabled NOT IN (0,1)
 OR p_hash IS NULL OR p_hash !~ '^pbkdf2-sha256[$]600000[$][A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=$'
 THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid managed identity input'; END IF;
 v_id:=gen_random_uuid()::text; now_s:=floor(extract(epoch FROM clock_timestamp()))::bigint;
 INSERT INTO ${tab}(${pk},${mid},${role},${active}) VALUES(v_id,p_login,p_role,p_enabled);
 INSERT INTO public.protocolia_account_credential(account_id,password_hash) VALUES(v_id,p_hash);
 INSERT INTO public.protocolia_identity_event(at_seconds,actor_id,target_id,kind) VALUES(now_s,decision->>'account',v_id,'created');
 RETURN jsonb_build_object('admitted',true,'created',true);
 END; $pia$;`,
 `REVOKE ALL ON FUNCTION public.pia_managed_login(text,text,boolean,bigint,text),public.pia_managed_access(text,boolean),public.pia_managed_identity_revoke(),public.pia_managed_provision(text,text,text,integer,text) FROM PUBLIC;`,
 ...(change?passwordChangeSql(plan,tab,pk,change.capability):[])
 ];
 return {...plan,schema,loginFunction:"pia_managed_login",accessFunction:"pia_managed_access",provisionFunction:"pia_managed_provision",...(change?{passwordChangeFunction:"pia_managed_password_change"}:{}),
 lockOrder:["identity","credential","attempt-account","attempt-origin","session"],
 pending:["admin-wire-and-password-confirmation","bootstrap","disable-delete-operations","runtime-integration","source-audit-and-outbox","native-acceptance"]};
}
/** A signed-in account changes its own password. The runtime verifies the
 * current password against the credential epoch it read; this function
 * re-checks the session, the gate and that epoch under the identity and
 * credential locks, then writes the new hash (which bumps the epoch and so
 * revokes every session of the account) or records the rejection. A wrong or
 * unchanged password returns normally, so the rejection commits before 400.
 */
function passwordChangeSql(plan,tab,pk,gate){
 return [
 `CREATE TABLE public.protocolia_credential_event (
 event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0),
 account_id text NOT NULL, kind text NOT NULL CHECK(kind IN ('changed','rejected'))
 );`,
 `REVOKE ALL ON TABLE public.protocolia_credential_event FROM PUBLIC;`,
 `CREATE FUNCTION public.pia_managed_password_change(p_digest text,p_epoch bigint,p_match boolean,p_hash text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE v_account text; v_epoch bigint; decision jsonb; now_s bigint;
 BEGIN
 IF p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('admitted',false); END IF;
 IF p_epoch IS NULL OR p_epoch<0 OR p_match IS NULL OR (NOT p_match AND p_hash IS NOT NULL) OR
 (p_match AND (p_hash IS NULL OR p_hash !~ '^pbkdf2-sha256[$]600000[$][A-Za-z0-9+/]{22}==[$][A-Za-z0-9+/]{43}=$'))
 THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid password change'; END IF;
 SELECT account_id INTO v_account FROM public.protocolia_auth_session WHERE token_digest=p_digest;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',false); END IF;
 PERFORM 1 FROM ${tab} WHERE ${pk}=v_account FOR SHARE;
 SELECT auth_epoch INTO v_epoch FROM public.protocolia_account_credential WHERE account_id=v_account FOR UPDATE;
 decision:=public.pia_managed_access(p_digest,false);
 IF NOT COALESCE((decision->>'admitted')::boolean,false) OR NOT COALESCE((decision->'capabilities') ? ${lit(gate)},false)
 THEN RETURN jsonb_build_object('admitted',false); END IF;
 IF decision->>'account'<>v_account THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Session subject changed'; END IF;
 IF v_epoch IS DISTINCT FROM p_epoch THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Credential changed; verify again'; END IF;
 now_s:=floor(extract(epoch FROM clock_timestamp()))::bigint;
 IF p_match THEN UPDATE public.protocolia_account_credential SET password_hash=p_hash WHERE account_id=v_account; END IF;
 INSERT INTO public.protocolia_credential_event(at_seconds,account_id,kind) VALUES(now_s,v_account,CASE WHEN p_match THEN 'changed' ELSE 'rejected' END);
 RETURN jsonb_build_object('admitted',true,'changed',p_match);
 END; $pia$;`,
 `REVOKE ALL ON FUNCTION public.pia_managed_password_change(text,bigint,boolean,text) FROM PUBLIC;`
 ];
}

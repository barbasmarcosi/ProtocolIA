/** Internal persistent authentication-session lowering. Requires the existing
 * protocolia_account_credential table and the checked attempt SQL profile.
 * Caller verifies credentials, derives trusted origin digest, generates a
 * cryptographically random opaque bearer, and commits before publishing it.
 */
import {authenticationAttemptSql} from "./authentication-attempt-sql.mjs";
const fail=m=>{throw Error("Unsupported authentication session policy: "+m);};
const shape=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===k;
const bound=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function authenticationSessionSql(spec){
 if(!shape(spec,"absoluteSeconds,attempt,idleSeconds")||!bound(spec.idleSeconds,60,86400)||!bound(spec.absoluteSeconds,spec.idleSeconds,2592000))fail("session bounds");
 const attempts=authenticationAttemptSql(spec.attempt),idle=spec.idleSeconds,absolute=spec.absoluteSeconds;
 const schema=[...attempts.schema,
 `ALTER TABLE public.protocolia_account_credential ADD COLUMN auth_epoch bigint NOT NULL DEFAULT 0 CHECK (auth_epoch>=0);`,
 `CREATE FUNCTION public.pia_auth_credential_epoch() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 BEGIN
 IF NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN NEW.auth_epoch:=OLD.auth_epoch+1;
 ELSE NEW.auth_epoch:=OLD.auth_epoch; END IF;
 RETURN NEW;
 END; $pia$;`,
 `CREATE TRIGGER pia_auth_credential_epoch BEFORE UPDATE ON public.protocolia_account_credential FOR EACH ROW EXECUTE FUNCTION public.pia_auth_credential_epoch();`,
 `CREATE TABLE public.protocolia_auth_session (
 token_digest text PRIMARY KEY CHECK (token_digest ~ '^[0-9a-f]{64}$'),
 account_id text NOT NULL REFERENCES public.protocolia_account_credential(account_id) ON DELETE CASCADE,
 credential_epoch bigint NOT NULL CHECK (credential_epoch>=0),
 issued_at bigint NOT NULL CHECK (issued_at>=0), last_seen bigint NOT NULL,
 absolute_until bigint NOT NULL,
 revoked_at bigint, revoke_reason text,
 CHECK (last_seen>=issued_at AND last_seen<=absolute_until),
 CHECK (absolute_until=issued_at+${absolute}),
 CHECK ((revoked_at IS NULL AND revoke_reason IS NULL) OR
 (revoked_at IS NOT NULL AND revoked_at>=last_seen AND revoke_reason IN ('idle','absolute','credential','logout','identity')))
 );`,
 `CREATE INDEX pia_auth_session_account ON public.protocolia_auth_session(account_id);`,
 `CREATE INDEX pia_auth_session_expiry ON public.protocolia_auth_session(absolute_until);`,
 // Append-only internal event representation; public reads and source event code
 // mapping belong to a separate access-audit policy, not this table's raw keys.
 `CREATE TABLE public.protocolia_auth_event (
 event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 at_seconds bigint NOT NULL CHECK (at_seconds>=0),
 account_id text CHECK (account_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 origin_digest text CHECK (origin_digest ~ '^[0-9a-f]{64}$'),
 subject text NOT NULL CHECK (subject IN ('authentication','account','origin','session')),
 kind text NOT NULL CHECK (
 (subject='authentication' AND kind IN ('success','failure','blocked')) OR
 (subject IN ('account','origin') AND kind IN ('locked','banned','released')) OR
 (subject='session' AND kind IN ('idle','absolute','credential','logout','identity'))),
 CHECK (account_id IS NOT NULL OR origin_digest IS NOT NULL)
 );`,
 `REVOKE ALL ON TABLE public.protocolia_auth_session,public.protocolia_auth_event FROM PUBLIC;`,
 // All attempts (including denied decisions) return normally, so a caller can
 // commit before sending 401. Never throw an application HTTP denial inside
 // that transaction, which would undo the failure counters.
 `CREATE FUNCTION public.pia_auth_login_settle(p_account text,p_origin text,p_match boolean,p_epoch bigint,p_token_digest text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE current_epoch bigint; decision jsonb; evt jsonb; now_s bigint;
 BEGIN
 IF p_match IS NULL OR (p_account IS NULL AND (p_match OR p_epoch IS NOT NULL)) OR
 (p_account IS NOT NULL AND (p_epoch IS NULL OR p_epoch<0)) OR
 (p_match AND (p_token_digest IS NULL OR p_token_digest !~ '^[0-9a-f]{64}$')) OR
 (NOT p_match AND p_token_digest IS NOT NULL)
 THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid internal session issuance'; END IF;
 IF p_account IS NOT NULL THEN
 SELECT auth_epoch INTO current_epoch FROM public.protocolia_account_credential WHERE account_id=p_account FOR UPDATE;
 IF NOT FOUND OR current_epoch<>p_epoch THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Credential changed; verify again'; END IF;
 END IF;
 decision:=public.pia_auth_attempt_decide(p_account,p_origin,p_match);
 now_s:=(decision->>'at')::bigint;
 FOR evt IN SELECT value FROM jsonb_array_elements(decision->'events') LOOP
 INSERT INTO public.protocolia_auth_event(at_seconds,account_id,origin_digest,subject,kind)
 VALUES(now_s,p_account,p_origin,evt->>'subject',evt->>'kind');
 END LOOP;
 IF jsonb_array_length(decision->'blocked')>0 THEN
 INSERT INTO public.protocolia_auth_event(at_seconds,account_id,origin_digest,subject,kind)
 VALUES(now_s,p_account,p_origin,'authentication','blocked');
 END IF;
 IF (decision->>'admitted')::boolean THEN
 INSERT INTO public.protocolia_auth_session(token_digest,account_id,credential_epoch,issued_at,last_seen,absolute_until)
 VALUES(p_token_digest,p_account,current_epoch,now_s,now_s,now_s+${absolute});
 END IF;
 RETURN decision;
 END; $pia$;`,
 // Read the session's account first without a lock, then lock the credential
 // before the session row. Re-check after acquiring locks. Credential changes
 // invalidate existing sessions by epoch, including across processes.
 `CREATE FUNCTION public.pia_auth_session_access(p_token_digest text,p_logout boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE v_account text; v_epoch bigint; s public.protocolia_auth_session%ROWTYPE; now_s bigint; reason text;
 BEGIN
 IF p_token_digest IS NULL OR p_token_digest !~ '^[0-9a-f]{64}$' OR p_logout IS NULL
 THEN RETURN jsonb_build_object('admitted',false); END IF;
 SELECT account_id INTO v_account FROM public.protocolia_auth_session WHERE token_digest=p_token_digest;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',false); END IF;
 -- FOR SHARE conflicts with password UPDATE's NO KEY UPDATE lock.
 SELECT auth_epoch INTO v_epoch FROM public.protocolia_account_credential WHERE account_id=v_account FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('admitted',false); END IF;
 SELECT * INTO s FROM public.protocolia_auth_session WHERE token_digest=p_token_digest AND account_id=v_account FOR UPDATE;
 IF NOT FOUND OR s.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('admitted',false); END IF;
 now_s:=floor(extract(epoch FROM clock_timestamp()))::bigint;
 IF now_s<s.last_seen THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Session clock moved backwards'; END IF;
 reason:=CASE WHEN v_epoch<>s.credential_epoch THEN 'credential'
 WHEN now_s>=s.absolute_until THEN 'absolute'
 WHEN now_s-s.last_seen>=${idle} THEN 'idle'
 WHEN p_logout THEN 'logout' ELSE NULL END;
 IF reason IS NOT NULL THEN
 UPDATE public.protocolia_auth_session SET revoked_at=now_s,revoke_reason=reason WHERE token_digest=p_token_digest;
 INSERT INTO public.protocolia_auth_event(at_seconds,account_id,subject,kind) VALUES(now_s,v_account,'session',reason);
 RETURN jsonb_build_object('admitted',false,'loggedOut',reason='logout');
 END IF;
 UPDATE public.protocolia_auth_session SET last_seen=now_s WHERE token_digest=p_token_digest;
 RETURN jsonb_build_object('admitted',true,'account',v_account);
 END; $pia$;`,
 // Release audit is tied to the same transaction as the underlying reset.
 `CREATE FUNCTION public.pia_auth_release_settle(p_kind text,p_key text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE evt jsonb;
 BEGIN
 evt:=public.pia_auth_attempt_release(p_kind,p_key);
 INSERT INTO public.protocolia_auth_event(at_seconds,account_id,origin_digest,subject,kind)
 VALUES((evt->>'at')::bigint,CASE WHEN p_kind='account' THEN p_key END,CASE WHEN p_kind='origin' THEN p_key END,p_kind,'released');
 RETURN evt;
 END; $pia$;`,
 `REVOKE ALL ON FUNCTION public.pia_auth_credential_epoch(),public.pia_auth_login_settle(text,text,boolean,bigint,text),public.pia_auth_session_access(text,boolean),public.pia_auth_release_settle(text,text) FROM PUBLIC;`
 ];
 return {profile:"authentication-session-postgres-candidate/v1",schema,policy:{idleSeconds:idle,absoluteSeconds:absolute,attempt:attempts.policy},
  loginFunction:"pia_auth_login_settle",accessFunction:"pia_auth_session_access",releaseFunction:"pia_auth_release_settle",
  tokenStorage:"digest-only",lockOrder:["credential","account-attempt","origin-attempt","session"],
  callerObligations:["generated-opaque-account-identity","credential-epoch-verified-with-password","trusted-origin-digest","server-generated-random-bearer","commit-before-denial-or-bearer-publication","role-and-active-account-check","session-touch-before-authorized-operation","authorized-release","source-audit-mapping-and-outbox","retention-and-abuse-controls","native-parity"]};
}

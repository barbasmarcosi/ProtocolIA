/** PostgreSQL lowering of the two-axis attempt policy.
 * Internal invoker functions: the caller owns credential verification,
 * trusted origin derivation, session issuance, audit/outbox and release
 * authorization. Never expose the credentialMatch boolean to an HTTP client.
 */
import {bindAuthenticationAttemptPolicy} from "./authentication-attempt-policy.mjs";
export function authenticationAttemptSql(spec){
 const p=bindAuthenticationAttemptPolicy(spec);
 const schema=[
 `CREATE TABLE protocolia_auth_attempt (
 subject_kind text NOT NULL CHECK (subject_kind IN ('account','origin')),
 subject_key text NOT NULL CHECK (
 (subject_kind='account' AND subject_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
 OR (subject_kind='origin' AND subject_key ~ '^[0-9a-f]{64}$')),
 failures integer NOT NULL DEFAULT 0 CHECK (failures>=0 AND ((subject_kind='account' AND failures<${p.accountFailures}) OR (subject_kind='origin' AND failures<${p.originFailures}))),
 locked_until bigint, lockouts bigint[] NOT NULL DEFAULT '{}'::bigint[],
 banned boolean NOT NULL DEFAULT false, last_at bigint,
 PRIMARY KEY(subject_kind,subject_key),
 CHECK (cardinality(lockouts)<=${p.lockoutsToBan}),
 CHECK (NOT banned OR (locked_until IS NULL AND failures=0 AND cardinality(lockouts)=${p.lockoutsToBan})),
 CHECK (banned OR cardinality(lockouts)<${p.lockoutsToBan}),
 CHECK (locked_until IS NULL OR (last_at IS NOT NULL AND failures=0 AND cardinality(lockouts)>0 AND locked_until=lockouts[cardinality(lockouts)]+${p.lockSeconds} AND locked_until>=last_at)),
 CHECK (last_at IS NOT NULL OR (failures=0 AND locked_until IS NULL AND cardinality(lockouts)=0 AND NOT banned))
);`,
 `REVOKE ALL ON TABLE protocolia_auth_attempt FROM PUBLIC;`,
 `CREATE FUNCTION public.pia_auth_attempt_decide(p_account text,p_origin text,p_match boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE a public.protocolia_auth_attempt%ROWTYPE; o public.protocolia_auth_attempt%ROWTYPE;
 now_s bigint; events jsonb:='[]'::jsonb; reasons jsonb:='[]'::jsonb; row_state public.protocolia_auth_attempt%ROWTYPE;
 threshold integer; axis text; axis_key text;
 BEGIN
 IF p_origin IS NULL OR p_origin !~ '^[0-9a-f]{64}$' OR p_match IS NULL OR
 (p_account IS NULL AND p_match) OR (p_account IS NOT NULL AND p_account !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
 THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid internal authentication attempt'; END IF;
 -- Always account before origin, including first insert. Unknown accounts
 -- allocate no account row. No raw account login, address or password here.
 IF p_account IS NOT NULL THEN
 INSERT INTO public.protocolia_auth_attempt(subject_kind,subject_key) VALUES ('account',p_account) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT a FROM public.protocolia_auth_attempt WHERE subject_kind='account' AND subject_key=p_account FOR UPDATE;
 END IF;
 INSERT INTO public.protocolia_auth_attempt(subject_kind,subject_key) VALUES ('origin',p_origin) ON CONFLICT DO NOTHING;
 SELECT * INTO STRICT o FROM public.protocolia_auth_attempt WHERE subject_kind='origin' AND subject_key=p_origin FOR UPDATE;
 -- Time sampled only after locks; a waiting transaction cannot use an old snapshot clock.
 now_s:=floor(extract(epoch FROM clock_timestamp()))::bigint;
 FOR axis IN SELECT unnest(ARRAY['account','origin']) LOOP
 IF axis='account' AND p_account IS NULL THEN CONTINUE; END IF;
 IF axis='account' THEN row_state:=a; ELSE row_state:=o; END IF;
 IF row_state.last_at>now_s THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Authentication clock moved backwards'; END IF;
 IF NOT row_state.banned THEN
 row_state.lockouts:=ARRAY(SELECT t FROM unnest(row_state.lockouts) t WHERE t>now_s-${p.banWindowSeconds} ORDER BY t);
 IF row_state.locked_until<=now_s THEN row_state.locked_until:=NULL; END IF;
 END IF;
 IF row_state.banned OR row_state.locked_until IS NOT NULL THEN
 reasons:=reasons||jsonb_build_array(jsonb_build_object('subject',axis,'kind',CASE WHEN row_state.banned THEN 'banned' ELSE 'locked' END));
 END IF;
 IF axis='account' THEN a:=row_state; ELSE o:=row_state; END IF;
 END LOOP;
 IF jsonb_array_length(reasons)=0 THEN
 events:=jsonb_build_array(jsonb_build_object('subject','authentication','kind',CASE WHEN p_match THEN 'success' ELSE 'failure' END));
 END IF;
 FOR axis IN SELECT unnest(ARRAY['account','origin']) LOOP
 IF axis='account' AND p_account IS NULL THEN CONTINUE; END IF;
 IF axis='account' THEN row_state:=a; threshold:=${p.accountFailures}; axis_key:=p_account;
 ELSE row_state:=o; threshold:=${p.originFailures}; axis_key:=p_origin; END IF;
 IF jsonb_array_length(reasons)=0 THEN
 row_state.last_at:=now_s;
 IF p_match THEN row_state.failures:=0;
 ELSE
 row_state.failures:=row_state.failures+1;
 IF row_state.failures>=threshold THEN
 row_state.failures:=0; row_state.lockouts:=array_append(row_state.lockouts,now_s);
 IF cardinality(row_state.lockouts)>=${p.lockoutsToBan} THEN row_state.banned:=true; row_state.locked_until:=NULL;
 ELSE row_state.locked_until:=now_s+${p.lockSeconds}; END IF;
 events:=events||jsonb_build_array(jsonb_build_object('subject',axis,'kind',CASE WHEN row_state.banned THEN 'banned' ELSE 'locked' END));
 END IF;
 END IF;
 END IF;
 UPDATE public.protocolia_auth_attempt SET failures=row_state.failures,locked_until=row_state.locked_until,lockouts=row_state.lockouts,banned=row_state.banned,last_at=row_state.last_at
 WHERE subject_kind=axis AND subject_key=axis_key;
 END LOOP;
 -- Internal result only; public error must not expose account existence.
 RETURN jsonb_build_object('admitted',p_match AND jsonb_array_length(reasons)=0,'events',events,'blocked',reasons,'at',now_s);
 END; $pia$;`,
 `REVOKE ALL ON FUNCTION public.pia_auth_attempt_decide(text,text,boolean) FROM PUBLIC;`,
 `CREATE FUNCTION public.pia_auth_attempt_release(p_kind text,p_key text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$
 DECLARE previous public.protocolia_auth_attempt%ROWTYPE; now_s bigint;
 BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('account','origin') OR p_key IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0400',MESSAGE='Invalid release'; END IF;
 SELECT * INTO previous FROM public.protocolia_auth_attempt WHERE subject_kind=p_kind AND subject_key=p_key FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Unknown release subject'; END IF;
 now_s:=floor(extract(epoch FROM clock_timestamp()))::bigint;
 IF previous.last_at>now_s THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Authentication clock moved backwards'; END IF;
 UPDATE public.protocolia_auth_attempt SET failures=0,locked_until=NULL,lockouts='{}'::bigint[],banned=false,last_at=now_s WHERE subject_kind=p_kind AND subject_key=p_key;
 RETURN jsonb_build_object('subject',p_kind,'kind','released','at',now_s);
 END; $pia$;`,
 `REVOKE ALL ON FUNCTION public.pia_auth_attempt_release(text,text) FROM PUBLIC;`
 ];
 return {profile:"authentication-attempt-postgres-candidate/v1",policy:p,schema,decideFunction:"pia_auth_attempt_decide",releaseFunction:"pia_auth_attempt_release",
  lockOrder:["account","origin"],subjectKeys:{account:"opaque UUID",origin:"trusted keyed digest of normalized network origin"},
  callerObligations:["credential-verification","trusted-origin","authorized-release","atomic-session-audit-outbox","commit-before-response","retention-and-abuse-controls","native-parity"]};
}

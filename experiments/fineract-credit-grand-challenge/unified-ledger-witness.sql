-- TEST-ONLY composition witness. Not generated code or a public application.
-- Uses the actual emitted disbursement function, append tables, and existing
-- candidate replay/close functions. A single pool per branch for this witness.
CREATE TABLE witness_opening(
 scope_key text PRIMARY KEY REFERENCES branch(id),
 pool_key text UNIQUE NOT NULL REFERENCES cash_pool(id),
 amount numeric NOT NULL CHECK(amount>=0 AND trunc(amount)=amount)
);
CREATE TABLE witness_stream(
 scope_key text NOT NULL,stream_key text NOT NULL,disbursement_key text NOT NULL,
 PRIMARY KEY(scope_key,stream_key),UNIQUE(scope_key,disbursement_key),
 FOREIGN KEY(scope_key,stream_key) REFERENCES pia_replay_stream,
 FOREIGN KEY(scope_key,disbursement_key) REFERENCES pia_atomic_command_outcome(scope_key,command_key)
);
CREATE TABLE witness_command(
 scope_key text NOT NULL REFERENCES branch(id),command_key text NOT NULL,
 actor_key text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,
 PRIMARY KEY(scope_key,command_key)
);
CREATE TRIGGER opening_immutable BEFORE UPDATE OR DELETE ON witness_opening FOR EACH ROW EXECUTE FUNCTION pia_replay_immutable();
CREATE TRIGGER stream_link_immutable BEFORE UPDATE OR DELETE ON witness_stream FOR EACH ROW EXECUTE FUNCTION pia_replay_immutable();
CREATE TRIGGER command_immutable BEFORE UPDATE OR DELETE ON witness_command FOR EACH ROW EXECUTE FUNCTION pia_replay_immutable();
CREATE VIEW witness_ledger AS
 SELECT scope_key,'opening'::text AS operation,'OPENING'::text AS command_key,
 'CASH'::text AS account,amount FROM witness_opening
 UNION ALL SELECT scope_key,'opening','OPENING','EQUITY',-amount FROM witness_opening
 UNION ALL SELECT p.scope_key,'disbursement',p.command_key,
 CASE p.account_code WHEN 1 THEN 'RECEIVABLE' WHEN 2 THEN 'CASH' ELSE 'UNMAPPED' END,p.signed_amount
 FROM pia_append_posting p
 UNION ALL SELECT scope_key,'event',event_id,account,amount FROM pia_replay_posting;

CREATE FUNCTION witness_reconcile(p_scope text) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE opening witness_opening%ROWTYPE; cash numeric; totals jsonb; journal_cash numeric; expected_receivable numeric;
BEGIN
 SELECT * INTO STRICT opening FROM witness_opening WHERE scope_key=p_scope;
 SELECT available INTO STRICT cash FROM cash_pool WHERE id=opening.pool_key AND branch=p_scope;
 IF EXISTS(SELECT 1 FROM witness_ledger WHERE scope_key=p_scope AND account='UNMAPPED') THEN RAISE EXCEPTION 'UNMAPPED_ACCOUNT'; END IF;
 IF EXISTS(SELECT 1 FROM witness_ledger WHERE scope_key=p_scope GROUP BY operation,command_key HAVING sum(amount)<>0) THEN RAISE EXCEPTION 'UNBALANCED_LEDGER'; END IF;
 SELECT COALESCE(sum(amount),0) INTO journal_cash FROM witness_ledger WHERE scope_key=p_scope AND account='CASH';
 IF cash<>journal_cash THEN RAISE EXCEPTION 'CASH_MISMATCH'; END IF;
 IF EXISTS(SELECT 1 FROM credit_case c WHERE c.branch=p_scope AND c.state='active' AND NOT EXISTS(SELECT 1 FROM witness_stream w WHERE w.scope_key=p_scope AND w.stream_key=c.id)) THEN RAISE EXCEPTION 'UNLINKED_DISBURSEMENT'; END IF;
 IF EXISTS(SELECT 1 FROM pia_replay_stream s WHERE s.scope_key=p_scope AND NOT EXISTS(SELECT 1 FROM witness_stream w WHERE w.scope_key=s.scope_key AND w.stream_key=s.stream_key)) THEN RAISE EXCEPTION 'UNLINKED_STREAM'; END IF;
 SELECT COALESCE(sum(c.allocated),0)+COALESCE((SELECT sum(amount) FROM pia_replay_posting WHERE scope_key=p_scope AND account='RECEIVABLE'),0)
 INTO expected_receivable FROM credit_case c WHERE c.branch=p_scope AND c.state='active';
 IF expected_receivable<0 OR expected_receivable<>COALESCE((SELECT sum(amount) FROM witness_ledger WHERE scope_key=p_scope AND account='RECEIVABLE'),0) THEN RAISE EXCEPTION 'RECEIVABLE_MISMATCH'; END IF;
 SELECT COALESCE(jsonb_object_agg(account,n::text),'{}'::jsonb) INTO totals FROM (SELECT account,sum(amount) n FROM witness_ledger WHERE scope_key=p_scope GROUP BY account) j;
 RETURN totals;
END; $fn$;

CREATE FUNCTION witness_execute(p_scope text,p_actor text,p_command text,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE clock pia_replay_clock%ROWTYPE; prior witness_command%ROWTYPE; c credit_case%ROWTYPE;
 opening witness_opening%ROWTYPE; result jsonb; demand jsonb; kind text; stream text; delta numeric; totals jsonb;
BEGIN
 IF EXISTS(SELECT 1 FROM unnest(ARRAY[p_scope,p_actor,p_command]) v WHERE v IS NULL OR length(v) NOT BETWEEN 1 AND 40 OR v ~ '[^A-Za-z0-9_-]') THEN RAISE EXCEPTION 'INVALID_CONTEXT'; END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_PAYLOAD'; END IF;
 SELECT * INTO clock FROM pia_replay_clock WHERE scope_key=p_scope FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 SELECT * INTO prior FROM witness_command WHERE scope_key=p_scope AND command_key=p_command;
 IF FOUND THEN
  IF prior.actor_key<>p_actor OR prior.payload<>p_payload THEN RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT'; END IF;
  RETURN prior.result;
 END IF;
 SELECT * INTO STRICT opening FROM witness_opening WHERE scope_key=p_scope;
 kind=p_payload->>'kind';stream=p_payload->>'stream';
 IF kind='disburse' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_payload))<>2 OR jsonb_typeof(p_payload->'stream') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'INVALID_PAYLOAD'; END IF;
  SELECT * INTO c FROM credit_case WHERE branch=p_scope AND id=stream FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF c.day<>clock.business_day OR c.pool<>opening.pool_key THEN RAISE EXCEPTION 'STALE_OR_WRONG_POOL'; END IF;
  result=pia_cmd_disburse_credit(p_scope,p_actor,p_command,jsonb_build_object('case_id',stream,'pool_id',opening.pool_key));
  -- Use persisted generated installments, not caller amounts or recomputed schedule.
  SELECT jsonb_agg(jsonb_build_object('row_id',i.number::integer,'due_day',i.day::integer,'component',d.component,'rank',d.rank,'amount',d.amount::text) ORDER BY i.ordinal,d.rank)
   INTO demand FROM pia_append_installment i CROSS JOIN LATERAL (VALUES ('fee',0,i.fee),('interest',1,i.interest),('principal',2,i.principal)) d(component,rank,amount)
   WHERE i.scope_key=p_scope AND i.command_key=p_command;
  IF demand IS NULL OR jsonb_array_length(demand)<>c.count*3 THEN RAISE EXCEPTION 'MISSING_DEMAND'; END IF;
  INSERT INTO pia_replay_stream(scope_key,stream_key,start_day,business_day,closed_through,demand) VALUES(p_scope,stream,c.day,clock.business_day,clock.closed_through,demand);
  INSERT INTO witness_stream VALUES(p_scope,stream,p_command);
 ELSIF kind IN ('supply','cancel') THEN
  IF jsonb_typeof(p_payload->'stream') IS DISTINCT FROM 'string' OR NOT EXISTS(SELECT 1 FROM witness_stream w WHERE w.scope_key=p_scope AND w.stream_key=stream) THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  result=pia_replay_admit(p_scope,stream,p_actor,p_command,p_payload-'stream');
  delta=(result->>'supply_delta')::numeric;
  UPDATE cash_pool SET available=available+delta WHERE branch=p_scope AND id=opening.pool_key AND available+delta>=0;
  IF NOT FOUND THEN RAISE EXCEPTION 'INSUFFICIENT_SHARED_CASH'; END IF;
 ELSIF kind='close' THEN
  IF (SELECT count(*) FROM jsonb_object_keys(p_payload))<>2 OR jsonb_typeof(p_payload->'day') IS DISTINCT FROM 'number' OR (p_payload->>'day') !~ '^(0|[1-9][0-9]{0,5})$' THEN RAISE EXCEPTION 'INVALID_PAYLOAD'; END IF;
  totals=witness_reconcile(p_scope);
  result=pia_replay_close_day(p_scope,p_actor,p_command,(p_payload->>'day')::integer);
  IF COALESCE((SELECT sum((value->'outstanding'->>'principal')::numeric) FROM jsonb_each(result->'streams')),0)
     <> COALESCE((totals->>'RECEIVABLE')::numeric,0) THEN RAISE EXCEPTION 'OUTSTANDING_MISMATCH'; END IF;
  result=result||jsonb_build_object('unified_journal',totals);
 ELSE RAISE EXCEPTION 'INVALID_KIND'; END IF;
 totals=witness_reconcile(p_scope);
 result=jsonb_build_object('operation',kind,'result',result,'ledger',totals);
 INSERT INTO witness_command VALUES(p_scope,p_command,p_actor,p_payload,result);
 RETURN result;
END; $fn$;
REVOKE ALL ON FUNCTION witness_execute(text,text,text,jsonb) FROM PUBLIC;

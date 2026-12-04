import {compileOrderedReplay} from './ordered-replay.mjs';

// Native candidate for a scoped exact-unit event book. No HTTP exposure or
// generated-runtime authorization claim. The future binder must supply
// independently authenticated scope and actor; only disposable probes call it.
export function compileReplayTransaction(spec){
 const projection=compileOrderedReplay(spec);
 const maxSlots=spec.maxSlots,maxEvents=spec.maxEvents,maxAmount=spec.maxAmount;
 const ddl=`
CREATE TABLE public.pia_replay_pool (
 scope text NOT NULL, id text NOT NULL, available numeric NOT NULL CHECK (available>=0 AND available=trunc(available)),
 business_day integer NOT NULL CHECK (business_day BETWEEN 0 AND 100000),
 closed_through integer NOT NULL CHECK (closed_through BETWEEN -1 AND business_day),
 PRIMARY KEY(scope,id)
);
CREATE TABLE public.pia_replay_book (
 scope text NOT NULL, id text NOT NULL, pool text NOT NULL, start_day integer NOT NULL CHECK(start_day BETWEEN 0 AND 100000),
 PRIMARY KEY(scope,id), FOREIGN KEY(scope,pool) REFERENCES public.pia_replay_pool(scope,id)
);
CREATE TABLE public.pia_replay_slot (
 scope text NOT NULL, book text NOT NULL, ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND ${maxSlots}),
 bucket text NOT NULL CHECK(bucket<>'cash' AND length(bucket) BETWEEN 1 AND 40 AND bucket !~ '[^A-Za-z0-9_-]'),
 amount numeric NOT NULL CHECK(amount BETWEEN 0 AND ${maxAmount} AND amount=trunc(amount)),
 PRIMARY KEY(scope,book,ordinal), FOREIGN KEY(scope,book) REFERENCES public.pia_replay_book(scope,id)
);
CREATE TABLE public.pia_replay_event (
 scope text NOT NULL, book text NOT NULL, id text NOT NULL, actor text NOT NULL,
 day integer NOT NULL CHECK(day BETWEEN 0 AND 100000), sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND ${maxEvents}),
 kind text NOT NULL CHECK(kind IN ('pay','reverse')), amount numeric, target text,
 CHECK((kind='pay' AND amount BETWEEN 1 AND ${maxAmount} AND amount=trunc(amount) AND target IS NULL AND amount IS NOT NULL)
 OR (kind='reverse' AND target IS NOT NULL AND amount IS NULL)),
 PRIMARY KEY(scope,id), UNIQUE(scope,book,sequence), UNIQUE(scope,book,id),
 FOREIGN KEY(scope,book) REFERENCES public.pia_replay_book(scope,id),
 FOREIGN KEY(scope,book,target) REFERENCES public.pia_replay_event(scope,book,id)
);
CREATE UNIQUE INDEX pia_replay_reverse_once ON public.pia_replay_event(scope,book,target) WHERE kind='reverse';
CREATE TABLE public.pia_replay_posting (
 scope text NOT NULL, event text NOT NULL, bucket text NOT NULL, delta numeric NOT NULL CHECK(delta=trunc(delta)),
 PRIMARY KEY(scope,event,bucket), FOREIGN KEY(scope,event) REFERENCES public.pia_replay_event(scope,id)
);
CREATE TABLE public.pia_replay_outcome (
 scope text NOT NULL, id text NOT NULL, actor text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL,
 PRIMARY KEY(scope,id), FOREIGN KEY(scope,id) REFERENCES public.pia_replay_event(scope,id)
);
CREATE FUNCTION public.pia_replay_immutable() RETURNS trigger LANGUAGE plpgsql AS $immutable$
BEGIN RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='immutable history'; END;
$immutable$;
CREATE TRIGGER pia_slot_immutable BEFORE UPDATE OR DELETE ON public.pia_replay_slot FOR EACH ROW EXECUTE FUNCTION public.pia_replay_immutable();
CREATE TRIGGER pia_event_immutable BEFORE UPDATE OR DELETE ON public.pia_replay_event FOR EACH ROW EXECUTE FUNCTION public.pia_replay_immutable();
CREATE TRIGGER pia_posting_immutable BEFORE UPDATE OR DELETE ON public.pia_replay_posting FOR EACH ROW EXECUTE FUNCTION public.pia_replay_immutable();
CREATE TRIGGER pia_outcome_immutable BEFORE UPDATE OR DELETE ON public.pia_replay_outcome FOR EACH ROW EXECUTE FUNCTION public.pia_replay_immutable();
CREATE FUNCTION public.pia_replay_apply(p_scope text,p_actor text,p_id text,p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $command$
DECLARE
 prior public.pia_replay_outcome%ROWTYPE;
 pool_row public.pia_replay_pool%ROWTYPE; book_row public.pia_replay_book%ROWTYPE;
 p_book text; p_pool text; p_kind text; p_target text; p_day integer; p_amount numeric;
 seq integer; slots jsonb; events jsonb; new_event jsonb; before_state jsonb; after_state jsonb;
 cash_delta numeric; next_cash numeric; postings jsonb; result jsonb;
BEGIN
 IF EXISTS(SELECT 1 FROM unnest(ARRAY[p_scope,p_actor,p_id]) v WHERE v IS NULL OR length(v) NOT BETWEEN 1 AND 40 OR v ~ '[^A-Za-z0-9_-]') THEN
  RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='context';
 END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='payload'; END IF;
 p_kind:=p_payload->>'kind'; p_book:=p_payload->>'book'; p_pool:=p_payload->>'pool';
 IF p_kind IS NULL OR p_kind NOT IN ('pay','reverse') OR (SELECT count(*) FROM jsonb_object_keys(p_payload))<>5
 OR jsonb_typeof(p_payload->'book') IS DISTINCT FROM 'string' OR jsonb_typeof(p_payload->'pool') IS DISTINCT FROM 'string'
 OR jsonb_typeof(p_payload->'kind') IS DISTINCT FROM 'string' OR jsonb_typeof(p_payload->'day') IS DISTINCT FROM 'string'
 OR EXISTS(SELECT 1 FROM unnest(ARRAY[p_book,p_pool]) v WHERE v IS NULL OR length(v) NOT BETWEEN 1 AND 40 OR v ~ '[^A-Za-z0-9_-]')
 OR NOT COALESCE((p_payload->>'day') ~ '^(0|[1-9][0-9]{0,5})$',false) THEN
  RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='payload shape';
 END IF;
 p_day:=(p_payload->>'day')::integer;
 IF p_day>100000 THEN RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='day bound'; END IF;
 IF p_kind='pay' THEN
  IF jsonb_typeof(p_payload->'amount') IS DISTINCT FROM 'string' OR NOT COALESCE((p_payload->>'amount') ~ '^[1-9][0-9]{0,15}$',false) THEN RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='amount'; END IF;
  p_amount:=(p_payload->>'amount')::numeric;
  IF p_amount>${maxAmount} THEN RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='amount bound'; END IF;
 ELSE
  p_target:=p_payload->>'target';
  IF jsonb_typeof(p_payload->'target') IS DISTINCT FROM 'string' OR p_target IS NULL OR length(p_target) NOT BETWEEN 1 AND 40 OR p_target ~ '[^A-Za-z0-9_-]' THEN RAISE EXCEPTION USING ERRCODE='PZ400', MESSAGE='target'; END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(745293002,hashtext(p_scope||':'||p_id));
 SELECT * INTO prior FROM public.pia_replay_outcome WHERE scope=p_scope AND id=p_id;
 IF FOUND THEN
  IF prior.actor<>p_actor OR prior.payload<>p_payload THEN RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='idempotency conflict'; END IF;
  RETURN prior.result;
 END IF;
 -- Pool first, then its linked book: a stable order even across different books.
 SELECT * INTO pool_row FROM public.pia_replay_pool WHERE scope=p_scope AND id=p_pool FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PZ404', MESSAGE='pool unavailable'; END IF;
 SELECT * INTO book_row FROM public.pia_replay_book WHERE scope=p_scope AND id=p_book AND pool=p_pool FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PZ404', MESSAGE='book unavailable'; END IF;
 IF p_day<book_row.start_day OR p_day>pool_row.business_day OR p_day<=pool_row.closed_through THEN
  RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='effective day unavailable';
 END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('ordinal',ordinal::text,'bucket',bucket,'amount',amount::text) ORDER BY ordinal),'[]'::jsonb)
 INTO slots FROM public.pia_replay_slot WHERE scope=p_scope AND book=p_book;
 IF jsonb_array_length(slots) NOT BETWEEN 1 AND ${maxSlots} THEN RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='slots unavailable'; END IF;
 SELECT COALESCE(max(sequence),0)+1,
 COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',id,'day',day::text,'sequence',sequence::text,'kind',kind,'amount',amount::text,'target',target)) ORDER BY sequence),'[]'::jsonb)
 INTO seq,events FROM public.pia_replay_event WHERE scope=p_scope AND book=p_book;
 IF seq>${maxEvents} THEN RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='event bound'; END IF;
 new_event:=jsonb_strip_nulls(jsonb_build_object('id',p_id,'day',p_day::text,'sequence',seq::text,'kind',p_kind,'amount',p_amount::text,'target',p_target));
 EXECUTE $replay$${projection.sql}$replay$ INTO before_state USING slots,events,book_row.start_day,pool_row.business_day,-1;
 EXECUTE $replay$${projection.sql}$replay$ INTO after_state USING slots,events||jsonb_build_array(new_event),book_row.start_day,pool_row.business_day,-1;
 -- Prior reversals were admitted under their own period. Only the NEW target
 -- must remain unsealed; do not retrospectively invalidate old reversals.
 IF p_kind='reverse' AND NOT EXISTS(SELECT 1 FROM public.pia_replay_event WHERE scope=p_scope AND book=p_book AND id=p_target AND kind='pay' AND day>pool_row.closed_through) THEN
  RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='reversal target unavailable';
 END IF;
 IF before_state IS NULL OR after_state IS NULL OR before_state?'error' OR after_state?'error' THEN
  RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='invalid history';
 END IF;
 cash_delta:=(after_state->>'received')::numeric-(before_state->>'received')::numeric;
 next_cash:=pool_row.available+cash_delta;
 IF next_cash<0 THEN RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='insufficient pool'; END IF;
 SELECT jsonb_object_agg(bucket,delta::text) INTO postings FROM (
  SELECT 'cash' AS bucket,cash_delta AS delta UNION ALL
  SELECT k,(before_state->'totals'->k->>'paid')::numeric-(after_state->'totals'->k->>'paid')::numeric
  FROM jsonb_object_keys(before_state->'totals') k
 ) p;
 IF (SELECT sum(value::numeric) FROM jsonb_each_text(postings)) IS DISTINCT FROM 0::numeric THEN
  RAISE EXCEPTION USING ERRCODE='PZ409', MESSAGE='unbalanced projection';
 END IF;
 INSERT INTO public.pia_replay_event(scope,book,id,actor,day,sequence,kind,amount,target)
 VALUES(p_scope,p_book,p_id,p_actor,p_day,seq,p_kind,p_amount,p_target);
 UPDATE public.pia_replay_pool SET available=next_cash WHERE scope=p_scope AND id=p_pool;
 INSERT INTO public.pia_replay_posting(scope,event,bucket,delta)
 SELECT p_scope,p_id,key,value::numeric FROM jsonb_each_text(postings);
 result:=jsonb_build_object('id',p_id,'actor',p_actor,'sequence',seq::text,'available',next_cash::text,'postings',postings,'state',after_state,
 'status',CASE WHEN NOT EXISTS(SELECT 1 FROM jsonb_each(after_state->'totals') t WHERE (t.value->>'remaining')::numeric<>0) THEN 'closed' ELSE 'active' END);
 INSERT INTO public.pia_replay_outcome(scope,id,actor,payload,result) VALUES(p_scope,p_id,p_actor,p_payload,result);
 RETURN result;
END;
$command$;
REVOKE ALL ON FUNCTION public.pia_replay_apply(text,text,text,jsonb) FROM PUBLIC;
`;
 return Object.freeze({ddl});
}

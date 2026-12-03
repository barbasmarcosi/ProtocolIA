-- Experimental, neutral priced-document kernel. Disposable fixture only.
-- No generated HTTP, authorization, provider, or distributed recovery claim.
CREATE SCHEMA priced_probe;
SET search_path = priced_probe, pg_catalog;
CREATE TABLE catalog (
  id text PRIMARY KEY,
  scope_id text NOT NULL,
  units integer NOT NULL CHECK (units BETWEEN 0 AND 1000000),
  unit_price bigint NOT NULL CHECK (unit_price BETWEEN 1 AND 100000000)
);
CREATE TABLE document (
  id text PRIMARY KEY,
  scope_id text NOT NULL,
  tender bigint NOT NULL CHECK (tender BETWEEN 0 AND 20000000000000),
  total bigint NOT NULL CHECK (total BETWEEN 1 AND 20000000000000),
  change_due bigint GENERATED ALWAYS AS (tender-total) STORED,
  CHECK (tender >= total)
);
CREATE TABLE document_line (
  document_id text NOT NULL REFERENCES document(id),
  catalog_id text NOT NULL REFERENCES catalog(id),
  units integer NOT NULL CHECK (units BETWEEN 1 AND 10000),
  unit_price bigint NOT NULL CHECK (unit_price BETWEEN 1 AND 100000000),
  subtotal bigint GENERATED ALWAYS AS (units*unit_price) STORED,
  PRIMARY KEY (document_id,catalog_id)
);
-- Server-priced, exact minor-unit document. One statement is one transaction.
-- A duplicate document ID is a conflict, not replay success.
-- Strictly local sufficient-stock policy: not CoCoME offline/shortage semantics.
CREATE FUNCTION commit_priced_document(p_id text, p_scope text, p_tender bigint, p_lines jsonb)
RETURNS TABLE(total_minor bigint, change_minor bigint)
LANGUAGE plpgsql
SET search_path = priced_probe, pg_catalog
AS $$
DECLARE
  r record;
  c catalog%ROWTYPE;
  v_total bigint := 0;
  v_price bigint;
BEGIN
  IF p_id IS NULL OR p_scope IS NULL OR length(p_id) NOT BETWEEN 1 AND 80
      OR length(p_scope) NOT BETWEEN 1 AND 80 OR p_tender IS NULL
      OR p_tender NOT BETWEEN 0 AND 20000000000000
      OR p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
    RAISE EXCEPTION 'invalid document' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'invalid line count' USING ERRCODE='22023';
  END IF;
  FOR r IN SELECT value AS line FROM jsonb_array_elements(p_lines) LOOP
    IF jsonb_typeof(r.line) <> 'object' THEN
      RAISE EXCEPTION 'invalid line' USING ERRCODE='22023';
    END IF;
    IF NOT (r.line ? 'catalogId' AND r.line ? 'units')
       OR (SELECT count(*) FROM jsonb_object_keys(r.line)) <> 2
       OR jsonb_typeof(r.line->'catalogId') <> 'string'
       OR length(r.line->>'catalogId') NOT BETWEEN 1 AND 80
       OR jsonb_typeof(r.line->'units') <> 'number'
       OR (r.line->>'units') !~ '^([1-9][0-9]{0,3}|10000) THEN
      RAISE EXCEPTION 'invalid line fields' USING ERRCODE='22023';
    END IF;
  END LOOP;
  -- Serialize reuse of document identity before acquiring ordered catalog locks.
  -- Hash collisions only cause additional serialization, never shared identity.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id, 4297));
  IF EXISTS (SELECT 1 FROM document d WHERE d.id=p_id) THEN
    RAISE EXCEPTION 'duplicate document' USING ERRCODE='23505';
  END IF;
  FOR r IN
    SELECT value->>'catalogId' AS cid, sum((value->>'units')::integer)::integer AS n
    FROM jsonb_array_elements(p_lines) GROUP BY value->>'catalogId' ORDER BY value->>'catalogId' COLLATE "C"
  LOOP
    SELECT * INTO c FROM catalog WHERE id=r.cid AND scope_id=p_scope FOR UPDATE;
    IF NOT FOUND OR r.n > 10000 OR c.units < r.n THEN
      RAISE EXCEPTION 'unknown, out-of-scope or insufficient catalog row' USING ERRCODE='23514';
    END IF;
    v_total := v_total + c.unit_price*r.n;
  END LOOP;
  IF p_tender < v_total THEN
    RAISE EXCEPTION 'insufficient tender' USING ERRCODE='23514';
  END IF;
  INSERT INTO document(id,scope_id,tender,total) VALUES(p_id,p_scope,p_tender,v_total);
  FOR r IN
    SELECT value->>'catalogId' AS cid, sum((value->>'units')::integer)::integer AS n
    FROM jsonb_array_elements(p_lines) GROUP BY value->>'catalogId' ORDER BY value->>'catalogId' COLLATE "C"
  LOOP
    UPDATE catalog SET units=units-r.n WHERE id=r.cid AND scope_id=p_scope RETURNING unit_price INTO STRICT v_price;
    INSERT INTO document_line(document_id,catalog_id,units,unit_price) VALUES(p_id,r.cid,r.n,v_price);
  END LOOP;
  RETURN QUERY SELECT v_total,p_tender-v_total;
END;
$$;
 THEN
      RAISE EXCEPTION 'invalid line fields' USING ERRCODE='22023';
    END IF;
  END LOOP;
  -- Serialize reuse of document identity before acquiring ordered catalog locks.
  -- Hash collisions only cause additional serialization, never shared identity.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id, 4297));
  IF EXISTS (SELECT 1 FROM document d WHERE d.id=p_id) THEN
    RAISE EXCEPTION 'duplicate document' USING ERRCODE='23505';
  END IF;
  FOR r IN
    SELECT value->>'catalogId' AS cid, sum((value->>'units')::integer)::integer AS n
    FROM jsonb_array_elements(p_lines) GROUP BY value->>'catalogId' ORDER BY value->>'catalogId' COLLATE "C"
  LOOP
    SELECT * INTO c FROM catalog WHERE id=r.cid AND scope_id=p_scope FOR UPDATE;
    IF NOT FOUND OR r.n > 10000 OR c.units < r.n THEN
      RAISE EXCEPTION 'unknown, out-of-scope or insufficient catalog row' USING ERRCODE='23514';
    END IF;
    v_total := v_total + c.unit_price*r.n;
  END LOOP;
  IF p_tender < v_total THEN
    RAISE EXCEPTION 'insufficient tender' USING ERRCODE='23514';
  END IF;
  INSERT INTO document(id,scope_id,tender,total) VALUES(p_id,p_scope,p_tender,v_total);
  FOR r IN
    SELECT value->>'catalogId' AS cid, sum((value->>'units')::integer)::integer AS n
    FROM jsonb_array_elements(p_lines) GROUP BY value->>'catalogId' ORDER BY value->>'catalogId' COLLATE "C"
  LOOP
    UPDATE catalog SET units=units-r.n WHERE id=r.cid AND scope_id=p_scope RETURNING unit_price INTO STRICT v_price;
    INSERT INTO document_line(document_id,catalog_id,units,unit_price) VALUES(p_id,r.cid,r.n,v_price);
  END LOOP;
  RETURN QUERY SELECT v_total,p_tender-v_total;
END;
$$;

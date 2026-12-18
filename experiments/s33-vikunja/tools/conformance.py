#!/usr/bin/env python3
"""S33 M4: checks each JSON response of a runner transcript against the swagger schema
declared for its operation and status (pinned swagger.json, sha256 in sources.json).
Responses whose operation or status has no schema in the swagger are counted as
'undeclared' and listed apart; binary and empty bodies are skipped.

usage: python3 -I tools/conformance.py SWAGGER.json TRANSCRIPT.json OUT.json"""
import json, re, sys
import jsonschema

sw = json.load(open(sys.argv[1]))
run = json.load(open(sys.argv[2]))
defs = sw.get("definitions", {})


def fix(s):
    # Swagger 2 -> JSON Schema: refs point into this document's definitions.
    if isinstance(s, dict):
        out = {}
        for k, v in s.items():
            if k == "$ref":
                out[k] = "#/definitions/" + v.split("/")[-1]
            else:
                out[k] = fix(v)
        return out
    if isinstance(s, list):
        return [fix(x) for x in s]
    return s


routes = []
for p, ops in sw["paths"].items():
    rx = re.compile("^" + re.sub(r"\{[^}]+\}", "[^/]+", re.escape(p).replace(r"\{", "{").replace(r"\}", "}")) + "$")
    literal = len(re.sub(r"\{[^}]+\}", "", p))
    for m, op in ops.items():
        if m.lower() in ("get", "put", "post", "delete", "patch"):
            routes.append((rx, literal, p, m.upper(), op))
routes.sort(key=lambda r: -r[1])

checked = ok = 0
undeclared, failures = [], []
for sid, rec in sorted(run["scenarios"].items()):
    for i, st in enumerate(rec.get("steps", [])):
        if st.get("kind") == "mail" or not isinstance(st.get("status"), int) or st["status"] == 0:
            continue
        ct = (st.get("headers") or {}).get("content-type", "")
        body = st.get("body")
        if "json" not in ct or body is None or (isinstance(body, dict) and "__bytes_sha256__" in body):
            continue
        path = st.get("path", "").split("?")[0]
        hit = next((r for r in routes if r[3] == st.get("method") and r[0].match(path)), None)
        resp = hit and hit[4].get("responses", {}).get(str(st["status"]))
        if not resp or "schema" not in resp:
            undeclared.append([sid, i, st.get("method"), path, st["status"]])
            continue
        schema = dict(fix(resp["schema"]))
        schema["definitions"] = fix(defs)
        checked += 1
        try:
            jsonschema.validate(body, schema)
            ok += 1
        except jsonschema.ValidationError as e:
            failures.append([sid, i, st.get("method"), hit[2], st["status"], e.message[:160]])
json.dump({"transcript": sys.argv[2], "checked": checked, "valid": ok, "failures": failures,
           "undeclared": undeclared}, open(sys.argv[3], "w"), indent=1)
print(f"M4 {ok}/{checked} valid; undeclared status/operation: {len(undeclared)}")

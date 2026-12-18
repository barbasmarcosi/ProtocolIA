#!/usr/bin/env python3
"""S33 scorer. Applies the comparison and normalisation fixed in S33.md section 8 (N1-N6),
the oracle-defect rules (S33.md section 8, amendments A4, A5, A11) and the metric
definitions of section 9 to runner transcripts.

usage: python3 -I tools/compare.py --suite scenarios/suite.py --set main \
         --oracle results/run-oracle-main.json \
         --target nestjs=results/run-nestjs-main.json --target spring=ABSENT:"reason" \
         --out results/score-main.json
A target given as ABSENT:<reason> has no running application; each of its scenarios is
NOT_AVAILABLE and counts as not agreeing.
"""
import argparse, datetime, importlib.util, json, re

TS_KEYS = {"created", "updated", "done_at"}
SECRET_KEYS = {"token", "hash", "secret", "url"}
UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
RFC3339 = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$")
UNSORTED_PATHS = ("/user/timezones",)


def load_suite(path):
    spec = importlib.util.spec_from_file_location("s33suite", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def is_id_key(k):
    return k == "id" or k.endswith("_id") or k.endswith("ID") or k.endswith("Id")


def parse_ts(v):
    try:
        return datetime.datetime.fromisoformat(v.replace("Z", "+00:00"))
    except ValueError:
        return None


class Norm:
    """Per-scenario, per-system normaliser (N1 ids in order of first appearance)."""

    def __init__(self, window):
        self.ids, self.window = {}, window

    def tok(self, v):
        key = repr(v)
        if key not in self.ids:
            self.ids[key] = "<id%d>" % (len(self.ids) + 1)
        return self.ids[key]

    def path(self, p):
        # N1: ids that appear in paths are tokenised with the same table.
        out = []
        for seg in (p or "").split("/"):
            if seg.isdigit() or UUID.match(seg):
                out.append(self.tok(int(seg) if seg.isdigit() else seg))
            else:
                out.append(seg)
        return "/".join(out)

    def value(self, v, key=None):
        if isinstance(v, dict):
            return {k: self.value(x, k) for k, x in v.items()}
        if isinstance(v, list):
            return [self.value(x, key) for x in v]
        if key is not None and is_id_key(key) and (isinstance(v, int) and not isinstance(v, bool) or isinstance(v, str) and UUID.match(v)):
            return self.tok(v)
        if key in SECRET_KEYS and isinstance(v, str) and v:
            return "<secret>"
        if key in TS_KEYS and isinstance(v, str) and RFC3339.match(v):
            t = parse_ts(v)
            if t and self.window[0] <= t <= self.window[1]:
                return "<ts>"
        if isinstance(v, str) and RFC3339.match(v) and v != "0001-01-01T00:00:00Z":
            t = parse_ts(v)
            if t:
                return t.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        return v

    def error(self, body):
        # N4: error bodies compare by numeric code only.
        if isinstance(body, dict) and "message" in body and set(body) <= {"code", "message"}:
            return {"code": body.get("code")}
        return None

    def step(self, s):
        if s.get("kind") == "mail":
            return {"mail": s.get("found")}
        status = s.get("status")
        h = s.get("headers") or {}
        ct = (h.get("content-type") or "").split(";")[0].strip().lower()
        hdr = {"content-type": ct}
        for k in ("x-pagination-total-pages", "x-pagination-result-count"):
            if k in h:
                hdr[k] = h[k]
        body = s.get("body")
        err = self.error(body) if isinstance(status, int) and status >= 400 else None
        nb = err if err is not None else self.value(body)
        if isinstance(nb, list) and any((s.get("template") or s.get("path") or "").endswith(u) for u in UNSORTED_PATHS):
            nb = sorted(nb, key=lambda x: json.dumps(x, sort_keys=True))
        return {"status": status, "headers": hdr, "body": nb}


def window(run):
    a = parse_ts(run.get("started", "")) or datetime.datetime.min.replace(tzinfo=datetime.timezone.utc)
    b = parse_ts(run.get("finished", "")) or datetime.datetime.max.replace(tzinfo=datetime.timezone.utc)
    return (a - datetime.timedelta(minutes=5), b + datetime.timedelta(minutes=5))


def invariants(rec):
    out = []
    for i, s in enumerate(rec.get("steps", [])):
        for inv in s.get("invariants") or []:
            out.append({"step": i, "inv": inv.get("inv"), "ok": bool(inv.get("ok"))})
    return out


def oracle_class(sc, rec):
    steps = rec.get("steps", [])
    if rec.get("runnerError"):
        return "ORACLE_RUN_ERROR"
    if any(isinstance(s.get("status"), int) and (s["status"] >= 500 or s["status"] == 0) for s in steps if s.get("kind") != "mail"):
        return "ORACLE_DEFECT"
    if any(not i["ok"] for i in invariants(rec)):
        return "ORACLE_SECURITY_DEFECT" if sc["group"] == "security" else "ORACLE_INTEGRITY_DEFECT"
    return "OK"


def score(suite, set_, oracle, targets):
    scs = {s["id"]: s for s in suite.SUITES[set_]}
    ow = window(oracle)
    res = {"set": set_, "scenarios": {}}
    for sid, sc in scs.items():
        orec = oracle["scenarios"].get(sid, {"runnerError": "missing"})
        oc = oracle_class(sc, orec)
        row = {"group": sc["group"], "area": sc["area"], "reqs": sc["reqs"], "oracle": oc,
               "oracle_invariants_failed": [i for i in invariants(orec) if not i["ok"]],
               "oracle_invariant_count": len(invariants(orec)), "targets": {}}
        on = Norm(ow)
        osteps = [on.step(s) for s in orec.get("steps", [])]
        for name, t in targets.items():
            if isinstance(t, str):
                row["targets"][name] = {"verdict": "NOT_AVAILABLE", "reason": t, "status_only": False, "invariants_ok": None, "invariants_passed": 0}
                continue
            trec = t["scenarios"].get(sid, {"runnerError": "missing"})
            tn = Norm(window(t))
            tsteps = [tn.step(s) for s in trec.get("steps", [])]
            inv = invariants(trec)
            inv_ok = all(i["ok"] for i in inv) and len(inv) == len(invariants(orec))
            diff = None
            for i, (a, b) in enumerate(zip(osteps, tsteps)):
                if a != b:
                    diff = {"step": i, "oracle": a, "target": b}
                    break
            if diff is None and len(osteps) != len(tsteps):
                diff = {"step": min(len(osteps), len(tsteps)), "oracle_steps": len(osteps), "target_steps": len(tsteps)}
            status_only = len(osteps) == len(tsteps) and all(a.get("status") == b.get("status") for a, b in zip(osteps, tsteps))
            if oc == "ORACLE_DEFECT" or oc == "ORACLE_RUN_ERROR":
                verdict = "EXCLUDED_ORACLE_DEFECT"
            elif oc in ("ORACLE_SECURITY_DEFECT", "ORACLE_INTEGRITY_DEFECT"):
                verdict = "INVARIANT_PASS" if inv_ok and inv else "INVARIANT_FAIL"
            else:
                verdict = "AGREE" if diff is None and inv_ok else "DISAGREE"
            row["targets"][name] = {"verdict": verdict, "status_only": status_only, "invariants_ok": inv_ok,
                                    "invariants_failed": [i for i in inv if not i["ok"]], "first_difference": diff,
                                    "invariants_passed": min(sum(1 for i in inv if i["ok"]), len(invariants(orec)))}
        res["scenarios"][sid] = row
    # Summaries (section 9).
    summ = {"oracle": {}, "targets": {}}
    for sid, r in res["scenarios"].items():
        summ["oracle"][r["oracle"]] = summ["oracle"].get(r["oracle"], 0) + 1
    for name in targets:
        comparable = [r for r in res["scenarios"].values() if r["oracle"] == "OK"]
        agree = [r for r in comparable if r["targets"][name]["verdict"] == "AGREE"]
        by = {}
        for r in comparable:
            for k in ("group", "area"):
                d = by.setdefault(k, {}).setdefault(r[k], [0, 0])
                d[1] += 1
                d[0] += r["targets"][name]["verdict"] == "AGREE"
        # M6 counts invariant checks (S33.md section 9: "invariants passed / run"), in every
        # scenario that carries one, except scenarios where the original answered 5xx.
        inv_rows = [(sid, r) for sid, r in res["scenarios"].items() if r["oracle"] not in ("ORACLE_DEFECT", "ORACLE_RUN_ERROR") and r["oracle_invariant_count"]]
        inv_total = sum(r["oracle_invariant_count"] for _, r in inv_rows)
        inv_pass = sum(r["targets"][name].get("invariants_passed", 0) for _, r in inv_rows)
        inv_failed = sorted(sid for sid, r in inv_rows if r["targets"][name].get("invariants_passed", 0) < r["oracle_invariant_count"])
        summ["targets"][name] = {
            "M3": [len(agree), len(comparable)],
            "M3_status_only": [sum(1 for r in comparable if r["targets"][name]["status_only"]), len(comparable)],
            "M3_by": by,
            "M6": [inv_pass, inv_total],
            "M6_scenarios_failed": inv_failed,
            "not_available": sum(1 for r in res["scenarios"].values() if r["targets"][name]["verdict"] == "NOT_AVAILABLE"),
        }
    names = [n for n, t in targets.items() if not isinstance(t, str)]
    if len(names) == 2:
        a, b = names
        both = [sid for sid in res["scenarios"]]
        differ = [sid for sid in both if res["scenarios"][sid]["targets"][a].get("first_difference") != res["scenarios"][sid]["targets"][b].get("first_difference") or res["scenarios"][sid]["targets"][a]["verdict"] != res["scenarios"][sid]["targets"][b]["verdict"]]
        summ["M7"] = [len(differ), len(both)]
    else:
        summ["M7"] = None
    res["summary"] = summ
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--suite", required=True)
    ap.add_argument("--set", default="main")
    ap.add_argument("--oracle", required=True)
    ap.add_argument("--target", action="append", default=[])
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    suite = load_suite(a.suite)
    oracle = json.load(open(a.oracle))
    targets = {}
    for t in a.target:
        name, _, src = t.partition("=")
        targets[name] = src if src.startswith("ABSENT:") else json.load(open(src))
    res = score(suite, a.set, oracle, targets)
    json.dump(res, open(a.out, "w"), indent=1, sort_keys=True)
    print(json.dumps(res["summary"], indent=1)[:3000])


if __name__ == "__main__":
    main()

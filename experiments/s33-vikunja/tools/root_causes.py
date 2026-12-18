#!/usr/bin/env python3
"""S33 analysis: map each operation that is not PASS to the general mechanisms it would need.

Written after the results were frozen (results/RESULTS.md). It reads translation/TRANSLATION.json
and an explicit, reviewed assignment below; it changes no result. Output: analysis/root-causes.json
and the tables printed to stdout (copied into ANALYSIS.md).

usage: python3 -I tools/root_causes.py
"""
import json, os, itertools

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ops = {o["id"]: o for o in json.load(open(os.path.join(root, "translation", "TRANSLATION.json")))}

MECH = {
    "R1": "HTTP binding: method and status chosen per operation (PUT create, POST edit, 200 create, extra login fields, inbox path and paging)",
    "R2": "Shared authorization: records reachable by non-owners through user, team or link grants with read/write/admin levels, inherited by children and sub-projects, revocable",
    "R3": "Relations between arbitrary records: junction rows that link other accounts, teams, labels or tasks, with attributes and child lists",
    "R4": "Nested resources under a shared parent (parentPath and cross-entity ownership)",
    "R5": "Query language: filter expressions with AND/OR, comparisons, relative dates, sort and paging names",
    "R6": "Account profile: the reply carries the account id and settings; user search scoped by each user's consent",
    "R7": "Binary content: file fields, multipart upload, download",
    "R8": "Polymorphic and static routes: /{kind}/{id}, entity-generic subscriptions, static reads",
    "R9": "Ordered collections and per-viewer state: views, buckets, positions, read markers",
    "R10": "Events, notifications and background jobs: webhooks, inbox, job status",
    "R11": "Composite atomic operations: bulk all-or-nothing updates, deep copy",
    "R12": "Generator composition: account profiles the compiler accepts but the generator refuses",
    "R13": "Account security lifecycle: mailed confirmation and reset tokens, TOTP, secondary credentials (API and CalDAV tokens), token renewal, self-deletion, background export",
    "T": "Test-only endpoint (not a product capability)",
}

A = {}
def put(ids, *m):
    for i in ids:
        A.setdefault(i, set()).update(m)
r = lambda a, b: [f"OP{n:03d}" for n in range(a, b + 1)]

put(r(5, 8), "R1", "R5")                      # saved filters
put(["OP009", "OP072", "OP138", "OP141"], "R8")
put(r(10, 14), "R1", "R2")                    # labels (visible through shared tasks)
put(["OP015"], "R1", "R12")                   # login body with optional extra fields
put(["OP018", "OP020", "OP023", "OP026", "OP028"], "R10")
put(["OP019", "OP027"], "R7", "R10")
put(r(29, 31), "R1", "R10")
put(r(32, 36), "R1", "R2")                    # projects
put(["OP037", "OP038", "OP040"], "R7", "R2")
put(["OP041"], "R2")
put(["OP042"], "R1", "R2", "R4")
put(["OP043", "OP045"], "R3", "R2")
put(["OP044", "OP046"], "R3", "R1", "R2")
put(["OP047", "OP048", "OP059", "OP060", "OP070"], "R9", "R4", "R2")
put(["OP049"], "R9", "R4", "R2", "R5")
put(r(50, 53), "R10", "R2", "R1")
put(["OP054"], "R11", "R2")
put(["OP055", "OP057"], "R3", "R1")
put(["OP056", "OP058"], "R3")
put(r(61, 64) + ["OP073"], "R2")              # link shares as principals
put(r(65, 69), "R9", "R4", "R5", "R2")
put(["OP071"], "R1")
put(["OP074", "OP075"], "R8", "R10")
put(["OP076"], "R5", "R2")
put(["OP077"], "R11", "R2")
put(r(78, 80), "R1", "R2")
put(r(81, 84), "R7", "R4", "R2")
put(["OP085", "OP086"], "R9")
put(["OP087", "OP097", "OP098", "OP099"], "R3")
put(["OP088", "OP090", "OP100", "OP101"], "R3", "R1")
put(["OP089", "OP096"], "R3", "R11")
put(r(91, 95), "R4", "R2", "R1")
put(r(102, 106), "R1", "R2")                  # teams
put(["OP107", "OP109"], "R3", "R2")
put(["OP108"], "R3", "R1")
put(["OP110"], "T")
put(r(111, 113), "R1", "R13")                  # API tokens
put(["OP114"], "R6", "R12")
put(["OP115", "OP123", "OP124", "OP130", "OP131", "OP132", "OP139"] + r(116, 118) + r(133, 136), "R13")
put(r(119, 121), "R13", "R10")
put(["OP122", "OP128"], "R13", "R1")
put(["OP129"], "R1")
put(r(125, 127) + ["OP145"], "R7", "R6")
put(["OP137"], "R7", "R13")
put(["OP140"], "R6", "R12")
put(r(142, 144), "R8")

local = [i for i, o in ops.items() if o["scope"] == "LOCAL"]
missing = [i for i in local if i not in A]
extra = [i for i in A if i not in local]
assert not missing and not extra, (missing, extra)

per = {m: sorted(i for i in local if m in A[i]) for m in MECH}
single = {m: sorted(i for i in local if A[i] == {m}) for m in MECH}

# Scenarios of the frozen main set: the operations their steps call, matched by method and path template.
import re
norm = lambda m, p: (m, re.sub(r"\{[^}]*\}", "{}", p.split("?")[0]))
key = {norm(o["method"], o["path"]): i for i, o in ops.items()}
# Served routes that differ from the swagger (S33.md amendment A9) and the one call outside it.
ALIAS = {("POST", "/labels/{}"): "OP013", ("GET", "/avatar/{}"): "OP145"}
NO_OP = {("GET", "/nonexistent-route"), ("PROPFIND", "/dav/principals/{}/")}
def match(m, p):
    k = norm(m, p)
    if k in key: return key[k]
    if k in ALIAS: return ALIAS[k]
    seg = k[1].split("/")
    best = None
    for (om, op_), i in key.items():
        os_ = op_.split("/")
        if om != m or len(os_) != len(seg): continue
        if all(a == "{}" or a == b for a, b in zip(os_, seg)):
            lit = sum(1 for a in os_ if a != "{}")
            if best is None or lit > best[0]: best = (lit, i)
    return best[1] if best else None
unmatched = {}
run = json.load(open(os.path.join(root, "results", "run-oracle-main.json")))["scenarios"]
score = json.load(open(os.path.join(root, "results", "score-main.json")))["scenarios"]
scen = {}
for sid, sc in run.items():
    used = set()
    for st in sc.get("steps", []):
        k = norm(st.get("method"), st.get("template") or "")
        hit = match(*k)
        if hit:
            used.add(hit)
        elif k not in NO_OP:
            unmatched.setdefault(k, []).append(sid)
    scen[sid] = {"ops": sorted(used), "group": score[sid]["group"], "oracle": score[sid]["oracle"]}
print("unmatched step templates:", {f"{m} {p}": len(v) for (m, p), v in unmatched.items()})
need = {sid: set().union(*(A[i] for i in v["ops"])) for sid, v in scen.items()}

# Greedy order weighted by scenarios: add the mechanism that leaves the most frozen scenarios with no gap;
# ties go to the one that leaves the most operations with no gap.
def free(chosen):
    c = set(chosen)
    return (sum(1 for s in need if need[s] <= c), sum(1 for i in local if A[i] <= c))
chosen, order = [], []
cands = [m for m in MECH if m != "T"]
while cands:
    best = max(cands, key=lambda m: free(chosen + [m]))
    chosen.append(best); cands.remove(best)
    s_free, o_free = free(chosen)
    sec = sum(1 for s in need if need[s] <= set(chosen) and scen[s]["group"] == "security")
    order.append({"mechanism": best, "scenarios_free": s_free, "security_free": sec, "ops_free": o_free})
per_s = {m: sum(1 for s in need if m in need[s]) for m in MECH}

out = {"mechanisms": MECH, "assignment": {i: sorted(A[i]) for i in sorted(A)},
       "per_mechanism": {m: len(v) for m, v in per.items()}, "single_gap": {m: v for m, v in single.items() if v},
       "greedy_order": order, "local": len(local),
       "scenarios": {k: dict(v, needs=sorted(need[k])) for k, v in scen.items()}, "per_mechanism_scenarios": per_s}
os.makedirs(os.path.join(root, "analysis"), exist_ok=True)
json.dump(out, open(os.path.join(root, "analysis", "root-causes.json"), "w"), indent=1)

print(f"local operations: {len(local)}; frozen main scenarios: {len(scen)}")
nsec0 = sum(1 for v in scen.values() if v["group"] == "security")
print(f"| Mechanism | Ops needing it (of {len(local)}) | Ops where it is the only gap | Scenarios needing it (of {len(scen)}) | Security scenarios needing it (of {nsec0}) |")
print("|---|---|---|---|---|")
for m in MECH:
    sec_m = sum(1 for k, v in scen.items() if v["group"] == "security" and m in need[k])
    print(f"| {m} | {len(per[m])} | {len(single[m])} | {per_s[m]} | {sec_m} |")
print()
nsec = sum(1 for v in scen.values() if v["group"] == "security")
print("| Step | Mechanism added | Scenarios with no gap | Security scenarios with no gap | Local ops with no gap |")
print("|---|---|---|---|---|")
for n, o in enumerate(order, 1):
    print(f"| {n} | {o['mechanism']} | {o['scenarios_free']} / {len(scen)} | {o['security_free']} / {nsec} | {o['ops_free']} / {len(local)} |")

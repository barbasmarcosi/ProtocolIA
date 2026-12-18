#!/usr/bin/env python3
"""Builds translation/TRANSLATION.json and TRANSLATION.md: one row per swagger operation with its
requirement(s), contract declaration, behaviour kind used, translation status (S33.md section 7),
the compile attempt and diagnostic that decided it, M1-near, and the pipeline status per target.
The per-operation facts below are transcribed from the attempt logs in translation/official/."""
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
inv = {o["id"]: o for o in json.load(open(os.path.join(root, "inventory.json")))["operations"]}
reqs = json.load(open(os.path.join(root, "requirements.json")))

A2, A3, A5, A6, A7 = "02", "03", "05-probes", "06", "07"
CR, NE, TR, OOS = "COMPILER_REJECTED", "NOT_EXPRESSIBLE", "TRANSLATED", "OUT_OF_SCOPE"
OWN = "owner-unsupported-behavior: an entity owned by a user needs exactly one create, get and listPage, and every create is refused (create-http)"
GEN_ACCOUNT = "GENERATOR_REJECTED: Invalid self-only account profile Account (a generated account needs a signup create, and OP071 is refused)"
rows = {}
def put(ids, status, kind, attempt, why, decl=None, near=False):
    for i in ids.split():
        rows["OP%03d" % int(i)] = dict(status=status, kind=kind, attempt=attempt, diagnostic=why, declaration=decl, near=near)

for i in "1 2 3 4 16 17 21 22 24 25 39".split():
    put(i, OOS, None, None, "EXTERNAL: needs a third-party service or its credentials (S33.md section 6)")
# Accounts
put("71", CR, "create", A2, "create-http: register must POST and return 201; the source answers 200 (attempt 1 also: public-write)")
put("15", CR, "login", A6, "invalid-account-operation: the login body cannot carry totp_passcode and long_token; the nearest form without them compiles (attempts 4, 7, 8)", "OP015_login", True)
put("114", TR, "currentAccount", A3, "compiles; the reply cannot include the account id (currentAccount publishes profile fields only)", "OP114_user", True)
put("140", TR, "listPage", A7, "compiles; the generator refuses a listPage on an account with generated identity", "OP140_users", True)
put("129", CR, "updateAccount", A2, "invalid-account-update: an account update must be a body-only PUT with 200/401/409/400; the source uses POST")
put("122", CR, "managedPasswordChange", A2, "invalid-account-operation: password change exists only for a managed identity, and the source uses POST")
put("139", CR, "login", A5, "invalid-account-operation: no behaviour renews the token of the signed-in account")
# Owned entities (attempts 2 and 3)
put("33", CR, "create", A2, "create-http: create must POST and return 201; the source creates with PUT. " + OWN)
put("32 34", CR, "listPage/get", A3, OWN)
put("35", CR, "patchFields", A2, "invalid-edit-fields: an edit must be PATCH (all optional) or PUT (all required); the source edits with POST. " + OWN)
put("36", CR, "delete", A3, OWN)
put("42", CR, "create", A2, "invalid-parent-path: a child create under /projects/{id} is refused when the parent is owner-scoped; also create-http (PUT). " + OWN)
put("76", CR, "queryPage", A3, "query-shape: the task query must be sorted and bind 1-8 typed equality filters; the source takes a filter expression (filter, filter_include_nulls, s, sort_by, order_by). In probes a plain listPage compiled only on a task without owner, which drops the documented project permissions")
put("78", CR, "get", A3, OWN)
put("79", CR, "patchFields", A2, "invalid-edit-fields (POST edit). " + OWN)
put("80", CR, "delete", A3, OWN)
put("11", CR, "create", A2, "create-http (PUT create); probe attempt 5 gives the same without an owner. " + OWN)
put("10 12", CR, "listPage/get", A3, OWN)
put("13", CR, "patchFields", A5, "invalid-replacement: PUT is allowed only when the body requires every edited field; the source's PUT takes a partial label. " + OWN)
put("14", CR, "delete", A3, OWN + ". In probes the delete with the source's literal acknowledgement compiled only on a label without owner, which drops the documented owner-only write")
put("103", CR, "create", A2, "create-http (PUT create). " + OWN)
put("102 104", CR, "listPage/get", A3, OWN)
put("105", CR, "patchFields", A2, "invalid-edit-fields (POST edit). " + OWN)
put("106", CR, "delete", A3, OWN)
put("5", CR, "create", A2, "create-http (PUT create). " + OWN)
put("6", CR, "get", A3, OWN)
put("7", CR, "patchFields", A2, "invalid-edit-fields (POST edit). " + OWN)
put("8", CR, "delete", A3, OWN)
put("111", CR, "listPage", A3, OWN)
put("112", CR, "create", A2, "create-http: PUT answering 200. " + OWN)
put("113", CR, "delete", A3, OWN)
put("91 93", CR, "listPage/get", A2, "invalid-parent-path and owner-cross-entity: a comment is owned by its author and belongs to a task that other users may reach; an owned child can only reference a root owned parent")
put("92", CR, "create", A2, "invalid-parent-path, owner-cross-entity and create-http (PUT)")
put("94", CR, "patchFields", A2, "invalid-parent-path, owner-cross-entity and invalid-edit-fields (POST)")
put("95", CR, "delete", A2, "invalid-parent-path and owner-cross-entity")
# Probes (attempt 5)
REL = "invalid-relation: relate/unrelate only link the signed-in owner to the row named by the single path key (POST/DELETE, 200/401/403/404); here another account, team or task is linked by a body field or a second path key, with PUT and 201. Also owner-cross-entity and owner-unsupported-behavior on the junction"
put("44 46 56 58 88 89 90 96 97 98 100 101 107 109", CR, "relate/unrelate", A5, REL)
put("43 45 87 99", CR, "resourceChildList", A5, "invalid-resource-children: a child list needs an authored dependent collection keyed by a string alias; these list shares, assignees or labels of a project or task")
put("55 57", CR, "patchFields", A5, "owner-field-dto: changing the permission of a share is a POST edit of a junction the owner rules refuse")
put("108", CR, "transition", A5, "invalid-transition: toggling a member's admin flag needs @transition(from,to) on an @initial string field")
put("29 30 31", CR, "inboxPage/ackNotification", A5, "recipient-inbox-shape: inbox and acknowledgement are bound to /api/notifications/<entity>[/{id}/ack] with limit/offset; the source uses /notifications, page/per_page and POST /notifications to mark all read")
put("9", CR, "health", A5, "unserved-route: the only static read is GET /health; /info is not served")
# Not expressible: no behaviour kind of the frozen IR carries the function
B = "binary upload or download: the IR has no file or binary field type and no multipart body"
put("37 38 40 81 82 83 84 125 126 127 145", NE, None, None, B)
put("47 48 59 60 70 49", NE, None, None, "Kanban buckets and view task lists: a child collection under a shared project (parentPath with an owned parent is refused, as for OP042) with per-view ordering and bucket moves; no ordering or move behaviour exists")
put("65 66 67 68 69", NE, None, None, "project views: a configurable child collection under a shared project; same parentPath limit as OP042, and view filters use the filter language of OP076")
put("50 51 52 53", NE, None, None, "webhooks: outbound HTTP calls on domain events; no event or outbound behaviour")
put("141", NE, None, None, "static list of webhook events; the only static read is GET /health (as OP009)")
put("72 138", NE, None, None, "static server reads (route list, time zones); the only static read is GET /health (as OP009)")
put("41", NE, None, None, "list of every user who can reach a project through direct shares, teams or the parent chain; no derived access list")
put("54", NE, None, None, "deep copy of a project with tasks, views and shares; no copy behaviour")
put("61 62 63 64 73", NE, None, None, "link shares: a token-bearing principal scoped to one project; principals are accounts or demo users only")
put("74 75", NE, None, None, "subscriptions on a polymorphic path /subscriptions/{entity}/{entityID}; routes bind one entity each")
put("142 143 144", NE, None, None, "reactions on a polymorphic path /{kind}/{id}/reactions; routes bind one entity each")
put("77", NE, None, None, "bulk update of several tasks with all-or-nothing semantics; batch behaviours only increment counters")
put("85", NE, None, None, "task position within a view; no ordering behaviour")
put("86", NE, None, None, "per-user read marker on a task; no per-viewer state")
put("110", NE, None, None, "test seeding endpoint that truncates and fills a named table; no such behaviour")
put("115 123 124", NE, None, None, "mailed confirmation and password-reset tokens: the reset kinds exist only for a managed identity, which has no self-registration (OP071)")
put("116 117 118", NE, None, None, "self-service account deletion with mailed token and cancel; accountDelete is an administrator action by username")
put("119 120 121", NE, None, None, "data export prepared in the background and mailed; exportRecords is a synchronous export of one entity")
put("128", NE, None, None, "e-mail change confirmed by password: an account update must be a body-only PUT (as OP129) and cannot check the password")
put("130 131 132", NE, None, None, "CalDAV tokens: per-account secondary credentials; no credential issuance behaviour")
put("133 134 135 136 137", NE, None, None, "TOTP enrolment, enabling, disabling and QR code; no second factor")
put("18 20 23 26 28", NE, None, None, "status of a per-account migration job; no job-status read")
put("19 27", NE, None, None, "import of an uploaded export file (TickTick CSV, Vikunja zip); no file upload (see binary) and importRecords takes records, not a foreign archive")
missing = sorted(set(inv) - set(rows))
if missing:
    sys.exit("unclassified: " + " ".join(missing))

def pipeline(op, r):
    if r["status"] == OOS:
        return OOS
    if r["declaration"]:
        return GEN_ACCOUNT
    return r["status"]

out = []
for oid in sorted(inv):
    o, r = inv[oid], rows[oid]
    key = o["method"] + " " + o["path"]
    rq = [q["id"] for q in reqs if key in q["operations"]]
    out.append(dict(id=oid, method=o["method"], path=o["path"], scope=o["scope"], area=o["area"], requirements=rq,
                    writable=o.get("writable", []), translation=r["status"], behaviour=r["kind"], attempt=r["attempt"],
                    diagnostic=r["diagnostic"], declaration=r["declaration"], m1_near=r["near"],
                    nestjs=pipeline(o, r), spring=pipeline(o, r)))
os.makedirs(os.path.join(root, "translation"), exist_ok=True)
json.dump(out, open(os.path.join(root, "translation", "TRANSLATION.json"), "w"), indent=1)
from collections import Counter
c = Counter(x["translation"] for x in out)
cl = Counter(x["translation"] for x in out if x["scope"] == "LOCAL")
lines = ["# S33 translation record (frozen engine 0469ced)", "",
         "One row per swagger operation. Status per S33.md section 7. `attempt` names the log in `translation/official/` that decided it",
         "(`05-probes` is the probe contract in `translation/probes/`). The official contract is `contract/contracts/main.tsp` (attempt 8).",
         "The pipeline status per target is the first stage that fails.", "",
         "| Status | All 145 | Local 134 |", "|---|---|---|"]
for k in [TR, CR, NE, OOS]:
    lines.append(f"| {k} | {c.get(k,0)} | {cl.get(k,0)} |")
lines += ["", "M1-near (a declaration with the source's method and path compiles in the official contract): "
          + str(sum(1 for x in out if x["m1_near"])) + " (" + ", ".join(x["id"] for x in out if x["m1_near"]) + ").", "",
          "| Op | Method | Path | Req | Translation | Behaviour | Attempt | NestJS / Spring | Diagnostic or reason |", "|---|---|---|---|---|---|---|---|---|"]
for x in out:
    tgt = x["nestjs"].split(":")[0]
    lines.append(f"| {x['id']} | {x['method']} | `{x['path']}` | {' '.join(x['requirements'])} | {x['translation']} | {x['behaviour'] or ''} | {x['attempt'] or ''} | {tgt} | {x['diagnostic']} |")
open(os.path.join(root, "translation", "TRANSLATION.md"), "w").write("\n".join(lines) + "\n")
print(dict(c), dict(cl))

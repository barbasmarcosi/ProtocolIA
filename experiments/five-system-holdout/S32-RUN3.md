# S32 — third run of Blog (post-holdout recovery, GEN-7)

This run is **not a holdout**. It is the GEN-7 recovery run of the generalization roadmap ([docs/vnext/GENERALIZACION_EJECUCION.md](../../docs/vnext/GENERALIZACION_EJECUCION.md)): the engine was changed (GEN-0 to GEN-7) while Blog's scenarios were known. It is reported separately and changes neither [S32-RUN1.md](S32-RUN1.md) nor [S32-RUN2.md](S32-RUN2.md). Pre-registration: [S32.md](S32.md). Translation rule: [S32-TRANSLATION.md](S32-TRANSLATION.md). Oracle: [S32-ORACLE.md](S32-ORACLE.md).

**Result: `PARTIAL`.** Both targets build and start on PostgreSQL. Of 85 comparable scenarios, 41 agree with the original on each target (run 2: 0). 24 of 54 operations pass the strict translation test (run 2: 5). The recovery goal (54/54 operations, 85/85 scenarios) is not met; every remaining difference has a cause below. One rule of the source is weaker in the generated application than in the original; it is named under "Security".

## What changed since run 2

- **Contract:** a new recovery contract written against the source wire (schema `blogapi.json` and the README), without reading Blog's business code. SHA-256 `d9ef5faeb7a4ca3b868dbfee423d206c5048bbd7197701319ec20b45a38cff4b`; the full text is at the end. It declares 47 routes: 43 of the schema's 52 operations, sign-up and sign-in from the README, a health check and one list (`GET /api/comments`) the schema does not have.
- **Engine:** main at `fdaf2fa` (GEN-0 to GEN-6 merged) plus the GEN-7 branch `feat/gen7-refusal-bodies` at `174e27a`. GEN-7 added, each with a witness from another domain on both targets:
  - refusal bodies shaped per cause (`@refusal`, `@errorField`) and a declared list of every independent field issue (witness `external-error-format`);
  - public reads composed with owner-guarded writes and with restricting references, wire page parameters on public lists, and transition fields that may be stated at create time when they equal their default (witness `recipe-share`);
  - a public row that carries the integer key of another publicly read row, and an owned row that any writer may name when anyone may read it (witness `recipe-share`, `public-read` tests);
  - a private row (only its owner reads it) that its owner edits, moves through a boolean transition and deletes, with another owner's row answered 404 on every read and write (witness: the private shopping list of `recipe-share`).
- **Applications:** used as generated, with no edits.

## Setup

- **Date:** 2026-12-18 (UTC).
- **Oracle:** recreated from its seed before the run, as in S32-ORACLE.md (fresh `mysql:8.0`, EMB's `blogapi.sql` and `data.sql`, `ddl-auto=update`, the admin fixture row); scenarios ran against it at 12:04Z.
- **Targets:** each from its own generated `compose.yaml` on `postgres:16.15-alpine`, from an empty database, with demo authentication and random secrets. The account fixture that the oracle seeds (`user`, `admin`) is created through the target's own sign-up, and `admin` gets the administrator role through the generated bootstrap variable.
- **Scenarios:** the same 100 as run 2: `run.py` is byte-identical (SHA-256 `37f4bab23de336befe2d1fde31ad3f6e57da05c4ec6b9192ea05acb20dae33cb`).
- **Comparison (M3):** unchanged from run 2. `score.py` differs from run 2's copy only in the path of the schema file (SHA-256 `6fbd1e39f60fa44340d6de1a0df28db028f58d87e84d2e8e3dceaac8bea332f0`). Account identifiers, audit columns and messages are not normalized beyond what run 2 normalized, so they count as differences.

## Measurements

| Metric | NestJS | Modular Spring |
|---|---|---|
| M1 strict (S32-TRANSLATION rule) | 24 of 54 | same contract |
| M1, principal parameters set aside (separate column) | 37 of 54 | same contract |
| M1, principal parameters and server-managed body fields set aside (separate column) | 44 of 54 | same contract |
| M2 build | PASS | PASS |
| M2 start on PostgreSQL | PASS | PASS |
| M3 agreement | **41 of 85** | **41 of 85** |
| Oracle defects (excluded from M3) | 15 | 15 |
| README checks on oracle defects | 8 of 8 pass | 8 of 8 pass |
| M4 schema conformance | 92 of 100 | 92 of 100 |
| M5 manual edits to generated code | 0 | 0 |

**M1 columns.** The strict column applies the S32-TRANSLATION test as written: the schema declares seven principal-shaped query parameters (`firstName`, `lastName`, `password`, `id`, `email`, `authorities`, `username`) on 11 operations and, on `PUT /api/todos/{id}/complete|unComplete`, as a request body, so those operations fail it. The contract never lets a client supply the principal; the second column counts an operation as translated when its only difference is that principal. The third column also sets aside request-body fields the server owns (`id`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, and the related collections `user`, `posts`, `photo`), which the schema lists because it reuses entity models as request bodies. The ten operations that still fail are listed under "Unsupported".

### Progress during the recovery

Measured with the same scenarios and scorer; each row is a measurement, not a target.

| Point | Contract and engine | M3 per target |
|---|---|---|
| Run 2 | run 2's contract, frozen engine | 0 of 85 |
| First recovery contract | GEN-6 engine (main `fdaf2fa`) | 14 of 85 |
| Second recovery contract | GEN-7 branch, intermediate | 34 of 85 |
| Third recovery contract, public reads | GEN-7 branch, intermediate | 43 of 85 |
| Third contract with the post's category as a reference | GEN-7 branch at `bb6acdc` | 43 of 85 |
| This run: the todo made private | GEN-7 branch at `174e27a` | 41 of 85 |

The last step lowers the score by two on purpose: until then the contract declared todos with shared reads, which let any signed-in user read another user's todo (S073 answered 200). Making them private closes that and moves S073, S078 and S091 to 404, while the source answers 401 with a message.

### Why scenarios still disagree

The same 44 scenarios disagree on both targets.

| Cause | Scenarios | Nature |
|---|---|---|
| ISSUES | S003 | Sign-up with four invalid fields: the source lists four messages, the target one; the account sign-up path does not collect independent issues. |
| ACC-ENV | S009 | `GET /api/users/me`: the source adds its integer id and returns names lower-cased. |
| ROUTE | S014, S015, S057, S065 | Routes not expressed: user profile (S014, S015), a user's albums (S057), an album's photos (S065). |
| AUDIT | S016, S018, S019, S021, S023, S025, S026, S028, S042, S048, S052, S055, S068, S070, S072, S076, S077 | The source returns audit columns (`createdAt`, `updatedAt`, `updatedBy`), its integer account id in `createdBy` where the target returns the account UUID, child arrays (`posts`, `photo`) and, on comments, the commenter's name and email. Identity representation and audit columns are a legitimate difference of the contract; the comparator is not adjusted. |
| ECHO | S030 | The source's post-create response echoes the request with the category name and no id. |
| REF-404 | S033 | A post naming a missing category: 400 (the reference is refused) against the source's empty 404. Before GEN-7 the target accepted the missing category with 201. |
| CHILD-PUBLIC | S045, S046, S047 | Reads of comments under `/api/posts/{postId}/comments` are public in the source; a public read under a parent path is not supported, so the contract keeps them signed-in. |
| PROJ | S060, S062, S063, S066 | Photo responses without the owner column (the source shows none); `@readResponse` needs an envelope and excludes references, so there is no unwrapped projection. S060 also differs in status (201 against 200). |
| OWN-REF | S061 | A photo added to another user's album: the source refuses (401), the target accepts. A body reference checked against the caller's own rows is not supported. See Security. |
| OWN-HIDE | S073, S078, S091 | Another user's private todo: the target answers 404 on read, transition and delete; the source answers 401 with a message, which reveals that the row exists. |
| TRANS | S075 | The source lets `PUT /api/todos/{id}` set `completed`; the contract drives `completed` only through its transitions, so the target refuses the field (documented guarantee). |
| ADMIN | S079, S080, S081, S082, S083, S099, S100 | Account administration: `setOrUpdateInfo`, `PUT /api/users/{username}` and `POST /api/users` are not expressed (S079 to S083). Account deletion is expressed but differs: the refusal body of S099, and S100, where the source refuses an admin deleting an account that does not exist with 403 and the target answers 404. |

Of the 44, AUDIT (17), ECHO, ACC-ENV and the status of REF-404 are differences in representation that a declared contract chooses; OWN-HIDE (3) and TRANS are deliberate. The rest (CHILD-PUBLIC, PROJ, OWN-REF, ROUTE, ADMIN, ISSUES: 20 scenarios) are capabilities the engine does not offer yet.

### README checks on oracle defects

The source answers 5xx in 15 scenarios. For the 8 where the README says who may act, both targets behave as it says: S040 and S058 (owner edits own post or album) 200; S049, S050, S059 and S089 (neither owner nor admin) 401; S084 and S086 (an admin grants or takes the admin role) 200.

### Security

- **Todos** are private: another user's todo is answered 404 on read, transition and delete (S073, S078, S091), with the same mechanism whose owner-only lists, 404 refusals and unchanged rows the `recipe-share` probe checks on both targets (no Blog scenario lists another user's todos).
- **Photos into another user's album (S061)**: the source refuses; the generated application accepts, because the contract cannot say that `albumId` must name one of the caller's own albums. This rule of the source is not expressed, and the application is weaker than the original here. It is the first open item of the backlog.
- The client never supplies the principal: every principal-shaped parameter of the schema is left out of the contract, and owners come from the session.

### Unsupported

The ten operations that fail even the third M1 column: `GET /api/albums/{id}/photos`, `GET /api/posts/category/{id}`, `GET /api/posts/tag/{id}`, `GET /api/users/{username}/albums`, `GET /api/users/{username}/posts`, `GET /api/users/{username}/profile` (reads of another entity's rows by a parent key or an account name), `POST /api/users`, `PUT /api/users/{username}`, `PUT /api/users/setOrUpdateInfo` (account administration and nested account data), and `PUT /api/todos/{id}` (it may set `completed`, which only the transitions move).

## Reproduction

The scripts ran outside the repository, as in run 2. `run.py` and `score.py` are those of run 2 (see above). The others are reproduced here with their SHA-256, so that this record selects no CI suites.

| File | SHA-256 |
|---|---|
| run.py | 37f4bab23de336befe2d1fde31ad3f6e57da05c4ec6b9192ea05acb20dae33cb |
| score.py | 6fbd1e39f60fa44340d6de1a0df28db028f58d87e84d2e8e3dceaac8bea332f0 |
| classify.py | 6004ddf18d5a73c67222feb4f5e67417d87779cb5e1105b03dcde3f447e9c511 |
| m1.py | 6a90d1f5facfec4d09c5b71ac50a723aa281688c5233e23dce250035b6cb06d6 |
| drive.sh | 3da8b8da1da05cb0453f759b72a8c16d3710c71f1d6a22fda9efc36a3bcdefb2 |
| measure.sh | 754b533a32b01cc9299513601304fa42db33334b652e3b341dcf048071a30e25 |
| main.tsp (contract) | d9ef5faeb7a4ca3b868dbfee423d206c5048bbd7197701319ec20b45a38cff4b |

`measure.sh DIR` builds both targets from the contract, runs `drive.sh` for each (start from empty, apply the account fixture, run the scenarios, tear down) and scores. `classify.py DIR` assigns each disagreeing scenario to one cause and fails to classify any scenario it does not know. `m1.py OPENAPI` applies the translation test to the generated OpenAPI document.

`drive.sh`:

```bash
#!/bin/bash
# usage: drive.sh APPDIR TARGET OUTJSON  — start a generated app on PostgreSQL from empty, apply the
# account fixture (equivalent of the oracle's data.sql + admin role row), run the 100 scenarios, tear down.
set -u
app=$1; t=$2; out=$3
export PATH=/opt/node24/bin:$PATH
[ "$t" = nestjs ] && export COMPOSE_FILE=compose.yaml:/home/claude/tools/compose-local.yaml || unset COMPOSE_FILE
proj=g7_$(head -c4 /dev/urandom | od -An -tx1 | tr -d ' \n')
port=$(python3 -c "import socket;s=socket.socket();s.bind(('127.0.0.1',0));print(s.getsockname()[1])")
envf=$(mktemp)
cat > $envf <<E
PROTOCOLIA_DB_PASSWORD=$(openssl rand -hex 16)
PROTOCOLIA_ACCOUNT_SECRET=$(openssl rand -hex 24)
PROTOCOLIA_ALLOW_DEMO_AUTH=true
PROTOCOLIA_MANAGER_USERNAME=g7_manager
PROTOCOLIA_MANAGER_PASSWORD=$(openssl rand -hex 16)
PROTOCOLIA_READER_USERNAME=g7_reader
PROTOCOLIA_READER_PASSWORD=$(openssl rand -hex 16)
PROTOCOLIA_HOST_PORT=$port
E
dc(){ (cd $app && docker compose --project-name $proj --env-file $envf "$@"); }
health(){ for i in $(seq 1 240); do [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$port/health)" = 200 ] && return 0; sleep 1; done; return 1; }
trap 'dc down -v >/dev/null 2>&1; rm -f $envf' EXIT
dc up --detach --build >/tmp/g7-up-$t.log 2>&1 || { echo "UP FAIL"; tail -20 /tmp/g7-up-$t.log; exit 1; }
health || { echo "NOT HEALTHY"; dc logs app | tail -30; exit 1; }
# Fixture: the oracle seeds 'user' and 'admin' (data.sql) and gives admin the admin role (start.sh).
f1=$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -X POST http://127.0.0.1:$port/api/auth/signup -d '{"firstName":"foo can","lastName":"adminoglu","username":"user","password":"foo123","email":"user@bar.com"}')
f2=$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -X POST http://127.0.0.1:$port/api/auth/signup -d '{"firstName":"admin gul","lastName":"adminoglu","username":"admin","password":"bar123","email":"admin@bar.com"}')
echo "FIXTURE signup user=$f1 admin=$f2"
echo "PROTOCOLIA_ACCOUNT_BOOTSTRAP=admin@bar.com" >> $envf
dc up --detach --no-build app >/dev/null 2>&1; health || { echo "NOT HEALTHY after bootstrap"; exit 1; }
dc logs app 2>&1 | grep -o "PROTOCOLIA_ACCOUNT_BOOTSTRAP_APPLIED [0-9]*" | tail -1
python3 /home/claude/gen7/run.py $t http://127.0.0.1:$port $out
```

`measure.sh`:

```bash
#!/bin/bash
# usage: measure.sh OUTDIR — generate blog-recovery on both targets, run the 100 scenarios, score.
set -u
out=$1; mkdir -p $out
cd /home/claude/pia-b; export PATH=/opt/node24/bin:$PATH
cp /home/claude/gen7/contract/main.tsp examples/vnext/blog-recovery/contracts/main.tsp
for t in nestjs modular-spring; do rm -rf /tmp/g7app-$t; npm run -s app:build -- examples/vnext/blog-recovery --target $t --out /tmp/g7app-$t --passport > $out/build-$t.log 2>&1 || { echo BUILD FAIL $t; tail -5 $out/build-$t.log; exit 1; }; done
cp /home/claude/gen7/oracle.json $out/oracle.json
/home/claude/gen7/drive.sh /tmp/g7app-nestjs nestjs $out/nestjs.json > $out/drive-nestjs.log 2>&1 &
/home/claude/gen7/drive.sh /tmp/g7app-modular-spring modular-spring $out/spring.json > $out/drive-spring.log 2>&1 &
wait
grep -h "FIXTURE\|BOOTSTRAP\|FAIL\|HEALTHY" $out/drive-*.log
cd /home/claude/gen7 && python3 score.py $out 2>&1 | grep -v README
```

`classify.py`:

```python
import json,sys,subprocess
R=sys.argv[1]
C={
 "AUDIT: audit columns, account key (UUID vs integer) and child arrays in bodies":"S016 S018 S019 S021 S023 S025 S026 S028 S042 S048 S052 S055 S068 S070 S072 S076 S077",
 "ECHO: create response echoes the referenced name instead of the key":"S030",
 "REF-404: missing referenced row is 400 (target) vs 404 (oracle)":"S033",
 "CHILD-PUBLIC: public reads under a parent path":"S045 S046 S047",
 "PROJ: response without the owner column (no unwrapped projection)":"S060 S062 S063 S066",
 "OWN-REF: body reference checked against the caller's own rows":"S061",
 "ROUTE: route not expressed (profile, user albums, album photos)":"S014 S015 S057 S065",
 "OWN-HIDE: another owner's private todo is answered 404 (target) vs 401 with a message (oracle)":"S073 S078 S091",
 "TRANS: field edit refused by a declared transition":"S075",
 "ADMIN: account administration":"S079 S080 S081 S082 S083 S099 S100",
 "ACC-ENV: current account body":"S009",
 "ISSUES: sign-up lists one issue vs four":"S003",
}
ids={i:k for k,v in C.items() for i in v.split()}

ID_KEYS = {"id", "accessToken"}
TS_KEYS = {"createdAt", "updatedAt", "timestamp", "joinedAt"}
MSG_KEYS = {"message", "messages", "error"}

def norm(v, err, key=None):
    if isinstance(v, dict):
        return {k: norm(x, err, k) for k, x in v.items()}
    if isinstance(v, list):
        if err and key in MSG_KEYS:
            return ["<msg>"] * len(v)
        return [norm(x, err) for x in v]
    if key in ID_KEYS and v is not None:
        return "<id>"
    if key in TS_KEYS and v is not None:
        return "<ts>"
    if err and key in MSG_KEYS and isinstance(v, str):
        return "<msg>"
    return v

def body(text, status):
    if text.strip() == "":
        return ("empty",)
    try:
        return ("json", norm(json.loads(text), status >= 400))
    except Exception:
        return ("text", text)

o=json.load(open(R+"/oracle.json"))["scenarios"]
out={}
for n,f in [("nestjs","nestjs"),("modular-spring","spring")]:
    t=json.load(open(f"{R}/{f}.json"))["scenarios"]
    dis=[a["id"] for a,b in zip(o,t) if a["status"]<500 and not(a["status"]==b["status"] and body(a["response"],a["status"])==body(b["response"],b["status"]))]
    unk=[i for i in dis if i not in ids]; extra=[i for i in ids if i not in dis]
    cnt={}
    for i in dis: cnt.setdefault(ids.get(i,"UNCLASSIFIED"),[]).append(i)
    out[n]=cnt
    print(n,len(dis),"unclassified",unk,"classified-but-agree",extra)
    for k,v in cnt.items(): print("  ",len(v),k.split(":")[0])
json.dump(out,open(R+"/causes.json","w"),indent=1)
```

`m1.py`:

```python
#!/usr/bin/env python3
"""M1 per S32-TRANSLATION test: same method, path, path/query parameters and top-level request body fields."""
import json,re,sys
S=json.load(open("/home/claude/emb/jdk_8_maven/cs/rest/original/blogapi/src/main/resources/static/blogapi.json"))
C=json.load(open(sys.argv[1]))
def res(doc,x):
    while isinstance(x,dict) and "$ref" in x:
        node=doc
        for k in x["$ref"][2:].split("/"): node=node[k]
        x=node
    return x
def sig(doc,p,m,op):
    params=sorted((q["in"],q["name"]) for q in (res(doc,q) for q in op.get("parameters",[])+doc["paths"][p].get("parameters",[])) if q["in"] in("path","query"))
    rb=op.get("requestBody")
    fields=None
    if rb:
        sch=res(doc,res(doc,rb)["content"].get("application/json",{}).get("schema",{}))
        fields=sorted((sch.get("properties") or {}).keys())
    norm=re.sub(r"\{[^}]+\}","{}",p)
    # path parameter names are compared positionally via the normalized path
    return norm,[q for q in params if q[0]=="query"],fields
cops={}
for p,v in C["paths"].items():
    for m,op in v.items():
        if m in("get","post","put","delete","patch"):
            n,q,f=sig(C,p,m,op); cops[(m,n)]=(q,f)
rows=[]
for p,v in S["paths"].items():
    for m,op in v.items():
        if m not in("get","post","put","delete","patch"): continue
        n,q,f=sig(S,p,m,op)
        c=cops.get((m,n))
        if not c: st="NOT_EXPRESSIBLE (no route)"
        elif c[0]!=q: st=f"NOT_EXPRESSIBLE (query {q} vs {c[0]})"
        elif (f or [])!=(c[1] or []): st=f"NOT_EXPRESSIBLE (body {f} vs {c[1]})"
        else: st="TRANSLATED"
        rows.append((m.upper(),p,st))
t=sum(r[2]=="TRANSLATED" for r in rows)
for r in rows:
    if r[2]!="TRANSLATED": print(*r)
print("schema ops",len(rows),"translated",t)
for m,p,fields in [("post","/api/auth/signup",["email","firstName","lastName","password","username"]),("post","/api/auth/signin",["password","usernameOrEmail"])]:
    c=cops.get((m,p)); print(p, "TRANSLATED" if c and sorted(c[1] or [])==fields else f"NOT ({c})")
PRINC={"authorities","email","firstName","id","lastName","password","username"}
SERVER={"id","createdAt","updatedAt","createdBy","updatedBy","user","posts","photo"}
def score(mode):
    n=0;rest=[]
    for p,v in S["paths"].items():
        for m,op in v.items():
            if m not in("get","post","put","delete","patch"): continue
            nn,q,f=sig(S,p,m,op); c=cops.get((m,nn))
            if not c: rest.append((m,p,"no route")); continue
            pq=[x for x in q if not(x[1] in PRINC)] if mode>=1 and PRINC<={x[1] for x in q} else q
            ff=f
            if mode>=1 and f is not None and set(f)==PRINC: ff=None
            if mode>=2 and ff is not None: ff=sorted(set(ff)-SERVER)
            if pq==c[0] and (ff or [])==(c[1] or []): n+=1
            else: rest.append((m,p,pq,c[0],ff,c[1]))
    return n+2,rest
for mode,label in [(0,"strict"),(1,"PRINC"),(2,"PRINC+server-managed body fields")]:
    n,rest=score(mode);print(label,n,"/54");[print("  ",r) for r in rest] if mode==2 else None
```

`main.tsp`:

```typespec
import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
// GEN-7 recovery contract for the S32 Blog (post-holdout recovery, not a holdout).
// Written from the pinned schema and README only, with the GEN-0..GEN-6 language.
// v3: anonymous reads of categories, tags, posts, albums and photos (README:
// "GET" endpoints of those resources are public).
@service(#{title:"Blog recovery"})
namespace BlogRecovery {
 model Health {status:string;}
 // GEN-7: refusal bodies by cause, as the schema and README describe them.
 @error @refusal("validation") model Invalid {@statusCode _:400; @errorField("reason") error:string; @errorField("status") status:int32; @errorField("issues") messages:string[]; @errorField("timestamp") timestamp:utcDateTime;}
 @error @refusal("unauthenticated") model Unauthorized {@statusCode _:401; @errorField("timestamp") timestamp:utcDateTime; @errorField("status") status:int32; @errorField("reason") error:string; @errorField("message") message:string; @errorField("path") path:string;}
 @error @refusal("forbidden") model Forbidden {@statusCode _:403; @errorField("timestamp") timestamp:utcDateTime; @errorField("status") status:int32; @errorField("reason") error:string; @errorField("message") message:string; @errorField("path") path:string;}
 @error @refusal("owner") model NotOwner {@statusCode _:401; success:false; @errorField("message") message:string;}
 @error @refusal("owner") model NotOwnerSilent {@statusCode _:401;}
 @error @refusal("missing") model Missing {@statusCode _:404;}
 @error model Conflict {@statusCode _:409; message:string;}

 enum MemberRole {user:"user", admin:"admin"}
 @entity @account("email","users.self,blog.read,blog.write,users.admin","Bearer","generated")
 @accountRoles("role","user","user=users.self,blog.read,blog.write;admin=users.self,blog.read,blog.write,users.admin","admin")
 model Member {
  @publicIdentity @unique @minLength(36) @maxLength(36) id:string;
  @unique @minLength(3) @maxLength(15) username:string;
  @unique @minLength(3) @maxLength(40) email:string;
  @minLength(4) @maxLength(40) firstName:string;
  @minLength(4) @maxLength(40) lastName:string;
  role:MemberRole;
 }
 model SignUp {@minLength(4) @maxLength(40) firstName:string; @minLength(4) @maxLength(40) lastName:string; @minLength(3) @maxLength(15) username:string; @password @minLength(6) @maxLength(20) password:string; @minLength(3) @maxLength(40) email:string;}
 model SignedUp {success:true; message:"User registered successfully";}
 model SignIn {usernameOrEmail:string; @password password:string;}
 model Token {accessToken:string; tokenType:string;}
 model Me {username:string; firstName:string; lastName:string;}
 @route("/api/auth/signup") @post @behavior("create","Member") @capability("public")
 op signUp(@body input:SignUp):{@statusCode _:201;@body result:SignedUp;}|Conflict|Invalid;
 @route("/api/auth/signin") @post @behavior("login","Member") @loginBy("usernameOrEmail","username,email") @issueToken("accessToken","tokenType") @capability("public")
 op signIn(@body input:SignIn):Token|Unauthorized|Invalid;
 @route("/api/users/me") @get @behavior("currentAccount","Member") @capability("users.self")
 op me():Me|Unauthorized;
 model Availability {available:boolean;}
 @route("/api/users/checkUsernameAvailability") @get @behavior("keyAvailable","Member","username") @capability("public")
 op checkUsernameAvailability(@query username:string):Availability|Invalid;
 @route("/api/users/checkEmailAvailability") @get @behavior("keyAvailable","Member","email") @capability("public")
 op checkEmailAvailability(@query email:string):Availability|Invalid;
 model Granted {success:true; message:"Role changed";}
 @route("/api/users/{username}/giveAdmin") @put @behavior("accountRole","Member","username") @assignRole("admin") @capability("users.admin")
 op giveAdmin(@path username:string):Granted|Unauthorized|Forbidden|Missing;
 @route("/api/users/{username}/takeAdmin") @put @behavior("accountRole","Member","username") @assignRole("user") @capability("users.admin")
 op takeAdmin(@path username:string):Granted|Unauthorized|Forbidden|Missing;
 @route("/api/users/{username}") @delete @behavior("accountDelete","Member","username") @capability("users.admin")
 op deleteUser(@path username:string):{@statusCode _:204;}|Unauthorized|Forbidden|Missing|Conflict;

 @entity model Category {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity("writes") @ownerOverride("users.admin") @minLength(1) @maxLength(128) createdBy:string;
  @minLength(1) @maxLength(60) name:string;
 }
 model CategoryInput {@minLength(1) @maxLength(60) name:string;}
 model CategoryPage {
  @pageRole("items") content:Category[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/categories") @post @behavior("create","Category") @capability("blog.write")
 op addCategory(@body input:CategoryInput):{@statusCode _:201;@body result:Category;}|Invalid|Unauthorized|Forbidden;
 @route("/api/categories") @get @behavior("listPage","Category") @capability("public")
 op getAllCategories(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):CategoryPage|Invalid;
 @route("/api/categories/{id}") @get @behavior("get","Category") @capability("public")
 op getCategory(@path id:int32):Category|Missing|Invalid;
 @route("/api/categories/{id}") @put @behavior("patchFields","Category") @editFields("name") @capability("blog.write")
 op updateCategory(@path id:int32, @body input:CategoryInput):Category|Missing|Invalid|Unauthorized|Forbidden|NotOwnerSilent;
 @route("/api/categories/{id}") @delete @behavior("delete","Category") @capability("blog.write")
 op deleteCategory(@path id:int32):{@statusCode _:200; @body ack:{success:true; message:"You successfully deleted category";};}|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwnerSilent;

 @entity model Tag {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity("writes") @ownerOverride("users.admin") @minLength(1) @maxLength(128) createdBy:string;
  @unique @minLength(1) @maxLength(60) name:string;
 }
 model TagInput {@minLength(1) @maxLength(60) name:string;}
 model TagPage {
  @pageRole("items") content:Tag[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/tags") @post @behavior("create","Tag") @capability("blog.write")
 op addTag(@body input:TagInput):{@statusCode _:201;@body result:Tag;}|Invalid|Conflict|Unauthorized|Forbidden;
 @route("/api/tags") @get @behavior("listPage","Tag") @capability("public")
 op getAllTags(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):TagPage|Invalid;
 @route("/api/tags/{id}") @get @behavior("get","Tag") @capability("public")
 op getTag(@path id:int32):Tag|Missing|Invalid;
 @route("/api/tags/{id}") @put @behavior("patchFields","Tag") @editFields("name") @capability("blog.write") @errorMessage(401,"message","You don't have permission to edit this tag","owner")
 op updateTag(@path id:int32, @body input:TagInput):Tag|Missing|Invalid|Conflict|Unauthorized|Forbidden|NotOwner;
 @route("/api/tags/{id}") @delete @behavior("delete","Tag") @capability("blog.write") @errorMessage(401,"message","You don't have permission to delete this tag","owner")
 op deleteTag(@path id:int32):{@statusCode _:200; @body ack:{success:true; message:"You successfully deleted tag";};}|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;

 @minLength(1) @maxLength(60) scalar TagName extends string;
 @entity model Post {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity("writes") @ownerOverride("users.admin") @minLength(1) @maxLength(128) createdBy:string;
  @minLength(10) @maxLength(200) title:string;
  @minLength(50) @maxLength(4000) body:string;
  @reference("Category","restrict") categoryId:int32;
  @distinctItems @maxItems(20) tags:TagName[];
 }
 model PostInput {@minLength(10) @maxLength(200) title:string; @minLength(50) @maxLength(4000) body:string; categoryId:int32; @distinctItems @maxItems(20) tags:TagName[];}
 model PostPage {
  @pageRole("items") content:Post[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/posts") @post @behavior("create","Post") @capability("blog.write")
 op addPost(@body input:PostInput):{@statusCode _:201;@body result:Post;}|Invalid|Unauthorized|Forbidden;
 @route("/api/posts") @get @behavior("listPage","Post") @capability("public")
 op getAllPosts(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):PostPage|Invalid;
 @route("/api/posts/{id}") @get @behavior("get","Post") @capability("public")
 op getPost(@path id:int32):Post|Missing|Invalid;
 @route("/api/posts/{id}") @put @behavior("patchFields","Post") @editFields("title,body,categoryId,tags") @capability("blog.write") @errorMessage(401,"message","You don't have permission to edit this post","owner")
 op updatePost(@path id:int32, @body input:PostInput):Post|Missing|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/posts/{id}") @delete @behavior("delete","Post") @capability("blog.write") @errorMessage(401,"message","You don't have permission to delete this post","owner")
 op deletePost(@path id:int32):{@statusCode _:200; @body ack:{success:true; message:"You successfully deleted post";};}|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;

 @entity model Comment {
  @publicIdentity @unique @serverIdentity id:int32;
  @reference("Post","restrict") postId:int32;
  @ownerIdentity("writes") @ownerOverride("users.admin") @minLength(1) @maxLength(128) createdBy:string;
  @minLength(10) @maxLength(1000) body:string;
 }
 model CommentInput {@minLength(10) @maxLength(1000) body:string;}
 model CommentPage {
  @pageRole("items") content:Comment[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/posts/{postId}/comments") @post @behavior("create","Comment") @capability("blog.write")
 op addComment(@path @parentPath("postId") postId:int32, @body input:CommentInput):{@statusCode _:201;@body result:Comment;}|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/posts/{postId}/comments") @get @behavior("queryPage","Comment") @queryOrder("id","asc") @capability("blog.read")
 op getAllComments(@path @parentPath("postId") postId:int32, @query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):CommentPage|Invalid|Missing|Unauthorized|Forbidden;
 @route("/api/comments") @get @behavior("listPage","Comment") @capability("blog.read")
 op listComments(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):CommentPage|Invalid;
 @route("/api/posts/{postId}/comments/{id}") @get @behavior("get","Comment") @capability("blog.read")
 op getComment(@path @parentPath("postId") postId:int32, @path id:int32):Comment|Missing|Invalid;
 @route("/api/posts/{postId}/comments/{id}") @put @behavior("patchFields","Comment") @editFields("body") @capability("blog.write")
 op updateComment(@path @parentPath("postId") postId:int32, @path id:int32, @body input:CommentInput):Comment|Missing|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/posts/{postId}/comments/{id}") @delete @behavior("delete","Comment") @capability("blog.write")
 op deleteComment(@path @parentPath("postId") postId:int32, @path id:int32):{@statusCode _:200; @body ack:{success:true; message:"You successfully deleted comment";};}|Missing|Invalid|Unauthorized|Forbidden|NotOwner;

 @entity model Album {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity("writes") @ownerOverride("users.admin") @minLength(1) @maxLength(128) createdBy:string;
  @minLength(1) @maxLength(200) title:string;
 }
 model AlbumInput {@minLength(1) @maxLength(200) title:string;}
 model AlbumPage {
  @pageRole("items") content:Album[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/albums") @post @behavior("create","Album") @capability("blog.write")
 op addAlbum(@body input:AlbumInput):{@statusCode _:201;@body result:Album;}|Invalid|Unauthorized|Forbidden;
 @route("/api/albums") @get @behavior("listPage","Album") @capability("public")
 op getAllAlbums(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):AlbumPage|Invalid;
 @route("/api/albums/{id}") @get @behavior("get","Album") @capability("public")
 op getAlbum(@path id:int32):Album|Missing|Invalid;
 @route("/api/albums/{id}") @put @behavior("patchFields","Album") @editFields("title") @capability("blog.write")
 op updateAlbum(@path id:int32, @body input:AlbumInput):Album|Missing|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/albums/{id}") @delete @behavior("delete","Album") @capability("blog.write")
 op deleteAlbum(@path id:int32):{@statusCode _:200; @body ack:{success:true; message:"You successfully deleted album";};}|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;

 @entity model Photo {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity("writes") @ownerOverride("users.admin") @minLength(1) @maxLength(128) createdBy:string;
  @minLength(1) @maxLength(200) title:string;
  @minLength(1) @maxLength(400) url:string;
  @minLength(1) @maxLength(400) thumbnailUrl:string;
  @minValue(1) albumId:int32;
 }
 model PhotoInput {@minLength(1) @maxLength(200) title:string; @minLength(1) @maxLength(400) url:string; @minLength(1) @maxLength(400) thumbnailUrl:string; @minValue(1) albumId:int32;}
 model PhotoPage {
  @pageRole("items") content:Photo[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/photos") @post @behavior("create","Photo") @capability("blog.write")
 op addPhoto(@body input:PhotoInput):{@statusCode _:201;@body result:Photo;}|Invalid|Unauthorized|Forbidden;
 @route("/api/photos") @get @behavior("listPage","Photo") @capability("public")
 op getAllPhotos(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):PhotoPage|Invalid;
 @route("/api/photos/{id}") @get @behavior("get","Photo") @capability("public")
 op getPhoto(@path id:int32):Photo|Missing|Invalid;
 @route("/api/photos/{id}") @put @behavior("patchFields","Photo") @editFields("title,url,thumbnailUrl,albumId") @capability("blog.write") @errorMessage(401,"message","You don't have permission to update this photo","owner")
 op updatePhoto(@path id:int32, @body input:PhotoInput):Photo|Missing|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/photos/{id}") @delete @behavior("delete","Photo") @capability("blog.write") @errorMessage(401,"message","You don't have permission to delete this photo","owner")
 op deletePhoto(@path id:int32):{@statusCode _:200; @body ack:{success:true; message:"Photo deleted successfully";};}|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;

 @entity model Todo {
  @publicIdentity @unique @serverIdentity id:int32;
  @ownerIdentity @minLength(1) @maxLength(128) createdBy:string;
  @minLength(1) @maxLength(200) title:string;
  completed?:boolean=false;
 }
 model TodoInput {@minLength(1) @maxLength(200) title:string; completed:boolean;}
 model TodoTitle {@minLength(1) @maxLength(200) title:string;}
 model TodoPage {
  @pageRole("items") content:Todo[]; @pageRole("index") page:int32; @pageRole("size") size:int32;
  @pageRole("total") totalElements:int32; @pageRole("pages") totalPages:int32; @pageRole("last") last:boolean;
 }
 @route("/api/todos") @post @behavior("create","Todo") @capability("blog.write")
 op addTodo(@body input:TodoInput):{@statusCode _:201;@body result:Todo;}|Invalid|Unauthorized|Forbidden;
 @route("/api/todos") @get @behavior("listPage","Todo") @capability("blog.read")
 op getAllTodos(@query @pageRole("index",0) @minValue(0) @maxValue(1000) page?:int32=0, @query @pageRole("size") @minValue(1) @maxValue(30) size?:int32=30):TodoPage|Invalid|Unauthorized|Forbidden;
 @route("/api/todos/{id}") @get @behavior("get","Todo") @capability("blog.read") @errorMessage(401,"message","You don't have permission to make this operation","owner")
 op getTodo(@path id:int32):Todo|Missing|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/todos/{id}") @put @behavior("patchFields","Todo") @editFields("title") @capability("blog.write") @errorMessage(401,"message","You don't have permission to make this operation","owner")
 op updateTodo(@path id:int32, @body input:TodoTitle):Todo|Missing|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/todos/{id}/complete") @put @behavior("transition","Todo","completed") @transition("false","true") @capability("blog.write") @errorMessage(401,"message","You don't have permission to make this operation","owner")
 op completeTodo(@path id:int32):Todo|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/todos/{id}/unComplete") @put @behavior("transition","Todo","completed") @transition("true","false") @capability("blog.write") @errorMessage(401,"message","You don't have permission to make this operation","owner")
 op unCompleteTodo(@path id:int32):Todo|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;
 @route("/api/todos/{id}") @delete @behavior("delete","Todo") @capability("blog.write") @errorMessage(401,"message","You don't have permission to make this operation","owner")
 op deleteTodo(@path id:int32):{@statusCode _:200; @body ack:{success:true; message:"You successfully deleted todo";};}|Missing|Conflict|Invalid|Unauthorized|Forbidden|NotOwner;

 @route("/health") @get @behavior("health","Category") @capability("public") op health():Health;
}
```

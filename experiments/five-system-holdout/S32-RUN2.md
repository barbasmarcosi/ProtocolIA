# S32 — second run of Blog (after run 1)

This run is reported separately from the frozen first run ([S32-RUN1.md](S32-RUN1.md)) and does not change it. Pre-registration: [S32.md](S32.md). Translation: [S32-TRANSLATION.md](S32-TRANSLATION.md). Oracle: [S32-ORACLE.md](S32-ORACLE.md).

**Result: `PARTIAL`.** Both targets start on PostgreSQL. Of 85 comparable scenarios, 0 agree with the original on either target, and 15 more are oracle defects. M4 passes for every scenario the schema covers, but the schema says very little.

## What changed since run 1

- **Contract:** one change. The account entity `User` is renamed `Member` (four lines). Paths, envelopes, fields and every other declaration are unchanged, so the request and response wire is the same as in run 1. `main.tsp` SHA-256 `f265a4235be71d448d4a9504716074163c68ef760a3da344594cad7a9cbddae9`.
- **Engine:** the M5 change from run 1 is #398 (merged as `d22dae9`), which makes the compiler refuse an entity whose table name is a reserved SQL word (`protocolia-reserved-entity-name`). It adds a diagnostic and changes no generated output. The renamed contract built with the frozen engine (`35697c9`) and with the #398 engine (`f2ecbb5`) gives identical generated sources on both targets (build output directories excluded). So this run's applications are what the frozen engine generates for the renamed contract.
- **M5 for this run:** none beyond #398. The rename alone was enough for both targets to start.

## Setup

- **Date:** 2026-12-15 (UTC).
- **Oracle:** recreated from its seed before the run, as in S32-ORACLE.md: fresh `mysql:8.0` with EMB's `blogapi.sql` and `data.sql`, `--spring.jpa.hibernate.ddl-auto=update`, and the admin fixture row.
- **Targets:** each from its own generated `compose.yaml`, on `postgres:16.15-alpine`, from an empty database, with demo authentication and random secrets. The NestJS image needed the registry proxy's CA bundle for `npm ci`, as in run 1; the application files were used as generated.
- **Scenarios:** 100, deterministic, covering all 54 operations. They follow the source wire as the schema and README describe it, with synthetic values only. Each system runs the same sequence from its own empty state. Callers are anonymous, `alice` and `bobby` (both signed up in the run) and the oracle's seeded `admin`. A caller's token is whatever that system's own sign-in returns for the source-wire sign-in request.
- **Comparison (M3, as pre-registered):** a scenario agrees when the status codes match and the bodies match after normalising only server-generated identifiers (`id`, `accessToken`), timestamps (`createdAt`, `updatedAt`, `timestamp`, `joinedAt`), key order and error message text (`message`, `messages`, `error` in responses with status 400 or above). An empty body matches only an empty body.
- **Oracle defects (Amendment A1):** a scenario where the oracle answers 5xx is `ORACLE_DEFECT` and is left out of M3's denominator. These rules were fixed before scoring:
  - The README states the expected behaviour only where its operation table says who may act ("Only for admins", "If … belongs to logged in user or logged in user is admin").
  - An allowed caller expects 2xx, and a refused caller expects 401 or 403.
  - Every other oracle-defect scenario is `NOT_RUN` for the README check.
- **M4:** a target response conforms when its status is declared for that operation in the schema and, if that status declares a JSON object, the body is a JSON object; otherwise it conforms only if the operation declares `default`. Sign-up and sign-in are not in the schema, so M4 does not apply to their 8 scenarios.

## Measurements

| Metric | NestJS | Modular Spring |
|---|---|---|
| M2 build | PASS | PASS |
| M2 start on PostgreSQL | PASS | PASS |
| M3 agreement | 0 of 85 | 0 of 85 |
| Oracle defects (excluded from M3) | 15 | 15 |
| README checks on oracle defects | 0 of 8 pass | 4 of 8 pass (see below) |
| M4 schema conformance | 92 of 92 schema scenarios | 92 of 92 schema scenarios |

Status codes alone matched in 20 (NestJS) and 30 (Spring) of the 85 comparable scenarios. That figure is context only: M3 also requires the bodies to match, and none did.

M4 is weak evidence here. For every operation the schema declares `default: others`, and every success response it declares is a bare `type: object`. Any status with any JSON body conforms.

### Why scenarios disagree

The causes are the same on both targets, classified by whether the contract declares the route and who calls it.

| Cause | Scenarios |
|---|---|
| Operation not in the contract (the target has no such route) | 45 |
| The caller needs a token, and the source-wire sign-in is not expressible, so no target ever issues one | 14 |
| Status differs on a declared route (sign-up and sign-in reject Blog's flat bodies with 400; reads of records that could not be created answer 404) | 10 |
| Same status, body differs (Blog's empty 404 body, its framework-default error body and its `{content,page,size,…}` page, against the targets' `{statusCode,message}` error and `{items,limit,offset,total}` page) | 16 |
| Oracle defect (5xx) | 15 |

None of the five `TRANSLATED` operations (single-record public reads) agreed. Their scenarios read either records that the targets could not create, because creation is not expressible on the source wire, or missing records, where Blog's empty 404 body differs from the targets' JSON error body.

### README checks on oracle defects

| Scenario | Expected by the README | NestJS | Spring |
|---|---|---|---|
| S040 owner edits own post | allowed | 404, fail | 401, fail |
| S049 non-owner edits a comment | refused | 404, fail | 401, pass |
| S050 non-owner deletes a comment | refused | 404, fail | 401, pass |
| S058 owner edits own album | allowed | 404, fail | 401, fail |
| S059 non-owner edits an album | refused | 404, fail | 401, pass |
| S084 admin gives admin | allowed | 404, fail | 401, fail |
| S086 admin takes admin | allowed | 404, fail | 401, fail |
| S089 non-owner deletes an album | refused | 404, fail | 401, pass |

Spring's four passes all come from its 401 answer to a route the contract does not declare, not from an implemented permission rule. The other 7 oracle-defect scenarios (S002, S034, S035, S037, S038, S039, S054) are `NOT_RUN` for the README check.

## Per scenario

| Scenario | Op | Caller | Request | Oracle | NestJS | Spring | Outcome (both targets) |
|---|---|---|---|---|---|---|---|
| S001 | R1 | anon | `POST /api/auth/signup` | 201 | 400 | 400 | disagree: status differs |
| S002 | R1 | anon | `POST /api/auth/signup` | 500 | 400 | 400 | ORACLE_DEFECT |
| S003 | R1 | anon | `POST /api/auth/signup` | 400 | 400 | 400 | disagree: same status, body differs |
| S004 | R1 | anon | `POST /api/auth/signup` | 201 | 400 | 400 | disagree: status differs |
| S005 | R2 | anon | `POST /api/auth/signin` | 200 | 400 | 400 | disagree: status differs |
| S006 | R2 | anon | `POST /api/auth/signin` | 401 | 400 | 400 | disagree: status differs |
| S007 | R2 | anon | `POST /api/auth/signin` | 200 | 400 | 400 | disagree: status differs |
| S008 | R2 | anon | `POST /api/auth/signin` | 200 | 400 | 400 | disagree: status differs |
| S009 | 44 | alice | `GET /api/users/me` | 200 | 401 | 401 | disagree: needs source-wire sign-in |
| S010 | 44 | anon | `GET /api/users/me` | 401 | 401 | 401 | disagree: same status, body differs |
| S011 | 43 | anon | `GET /api/users/checkUsernameAvailability?username=alice` | 200 | 404 | 401 | disagree: not in contract |
| S012 | 43 | anon | `GET /api/users/checkUsernameAvailability?username=nobody` | 200 | 404 | 401 | disagree: not in contract |
| S013 | 42 | anon | `GET /api/users/checkEmailAvailability?email=alice@example.test` | 200 | 404 | 401 | disagree: not in contract |
| S014 | 51 | anon | `GET /api/users/alice/profile` | 200 | 404 | 401 | disagree: not in contract |
| S015 | 51 | anon | `GET /api/users/nobody/profile` | 404 | 404 | 401 | disagree: not in contract |
| S016 | 8 | alice | `POST /api/categories` | 201 | 401 | 401 | disagree: needs source-wire sign-in |
| S017 | 8 | anon | `POST /api/categories` | 401 | 401 | 401 | disagree: same status, body differs |
| S018 | 7 | anon | `GET /api/categories` | 200 | 200 | 200 | disagree: same status, body differs |
| S019 | 10 | anon | `GET /api/categories/1` | 200 | 404 | 404 | disagree: status differs |
| S020 | 10 | anon | `GET /api/categories/999` | 404 | 404 | 404 | disagree: same status, body differs |
| S021 | 11 | alice | `PUT /api/categories/1` | 200 | 404 | 401 | disagree: not in contract |
| S022 | 11 | bob | `PUT /api/categories/1` | 401 | 404 | 401 | disagree: not in contract |
| S023 | 30 | alice | `POST /api/tags` | 201 | 401 | 401 | disagree: needs source-wire sign-in |
| S024 | 30 | anon | `POST /api/tags` | 401 | 401 | 401 | disagree: same status, body differs |
| S025 | 29 | anon | `GET /api/tags` | 200 | 200 | 200 | disagree: same status, body differs |
| S026 | 32 | anon | `GET /api/tags/1` | 200 | 404 | 404 | disagree: status differs |
| S027 | 32 | anon | `GET /api/tags/999` | 404 | 404 | 404 | disagree: same status, body differs |
| S028 | 33 | alice | `PUT /api/tags/1` | 200 | 404 | 401 | disagree: not in contract |
| S029 | 33 | bob | `PUT /api/tags/1` | 401 | 404 | 401 | disagree: not in contract |
| S030 | 18 | alice | `POST /api/posts` | 201 | 401 | 401 | disagree: needs source-wire sign-in |
| S031 | 18 | alice | `POST /api/posts` | 400 | 401 | 401 | disagree: needs source-wire sign-in |
| S032 | 18 | anon | `POST /api/posts` | 401 | 401 | 401 | disagree: same status, body differs |
| S033 | 18 | alice | `POST /api/posts` | 404 | 401 | 401 | disagree: needs source-wire sign-in |
| S034 | 17 | anon | `GET /api/posts` | 500 | 200 | 200 | ORACLE_DEFECT |
| S035 | 22 | anon | `GET /api/posts/1` | 500 | 404 | 404 | ORACLE_DEFECT |
| S036 | 22 | anon | `GET /api/posts/999` | 404 | 404 | 404 | disagree: same status, body differs |
| S037 | 19 | anon | `GET /api/posts/category/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S038 | 20 | anon | `GET /api/posts/tag/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S039 | 50 | anon | `GET /api/users/alice/posts` | 500 | 404 | 401 | ORACLE_DEFECT |
| S040 | 23 | alice | `PUT /api/posts/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S041 | 23 | bob | `PUT /api/posts/1` | 401 | 404 | 401 | disagree: not in contract |
| S042 | 25 | bob | `POST /api/posts/1/comments` | 201 | 404 | 401 | disagree: not in contract |
| S043 | 25 | bob | `POST /api/posts/1/comments` | 400 | 404 | 401 | disagree: not in contract |
| S044 | 25 | anon | `POST /api/posts/1/comments` | 401 | 404 | 401 | disagree: not in contract |
| S045 | 24 | anon | `GET /api/posts/1/comments` | 200 | 404 | 401 | disagree: not in contract |
| S046 | 27 | anon | `GET /api/posts/1/comments/1` | 200 | 404 | 401 | disagree: not in contract |
| S047 | 27 | anon | `GET /api/posts/1/comments/999` | 404 | 404 | 401 | disagree: not in contract |
| S048 | 28 | bob | `PUT /api/posts/1/comments/1` | 200 | 404 | 401 | disagree: not in contract |
| S049 | 28 | alice | `PUT /api/posts/1/comments/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S050 | 26 | alice | `DELETE /api/posts/1/comments/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S051 | 26 | bob | `DELETE /api/posts/1/comments/1` | 200 | 404 | 401 | disagree: not in contract |
| S052 | 2 | alice | `POST /api/albums` | 201 | 401 | 401 | disagree: needs source-wire sign-in |
| S053 | 2 | anon | `POST /api/albums` | 401 | 401 | 401 | disagree: same status, body differs |
| S054 | 1 | anon | `GET /api/albums` | 500 | 200 | 200 | ORACLE_DEFECT |
| S055 | 4 | anon | `GET /api/albums/1` | 200 | 404 | 404 | disagree: status differs |
| S056 | 4 | anon | `GET /api/albums/999` | 404 | 404 | 404 | disagree: same status, body differs |
| S057 | 48 | anon | `GET /api/users/alice/albums` | 200 | 404 | 401 | disagree: not in contract |
| S058 | 5 | alice | `PUT /api/albums/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S059 | 5 | bob | `PUT /api/albums/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S060 | 13 | alice | `POST /api/photos` | 200 | 401 | 401 | disagree: needs source-wire sign-in |
| S061 | 13 | bob | `POST /api/photos` | 401 | 401 | 401 | disagree: needs source-wire sign-in |
| S062 | 12 | anon | `GET /api/photos` | 200 | 200 | 200 | disagree: same status, body differs |
| S063 | 15 | anon | `GET /api/photos/1` | 200 | 404 | 404 | disagree: status differs |
| S064 | 15 | anon | `GET /api/photos/999` | 404 | 404 | 404 | disagree: same status, body differs |
| S065 | 6 | anon | `GET /api/albums/1/photos` | 200 | 404 | 401 | disagree: not in contract |
| S066 | 16 | alice | `PUT /api/photos/1` | 200 | 404 | 401 | disagree: not in contract |
| S067 | 16 | bob | `PUT /api/photos/1` | 401 | 404 | 401 | disagree: not in contract |
| S068 | 35 | alice | `POST /api/todos` | 201 | 401 | 401 | disagree: needs source-wire sign-in |
| S069 | 35 | anon | `POST /api/todos` | 401 | 401 | 401 | disagree: same status, body differs |
| S070 | 34 | alice | `GET /api/todos` | 200 | 401 | 401 | disagree: needs source-wire sign-in |
| S071 | 34 | anon | `GET /api/todos` | 401 | 401 | 401 | disagree: same status, body differs |
| S072 | 37 | alice | `GET /api/todos/1` | 200 | 401 | 401 | disagree: needs source-wire sign-in |
| S073 | 37 | bob | `GET /api/todos/1` | 401 | 401 | 401 | disagree: needs source-wire sign-in |
| S074 | 37 | alice | `GET /api/todos/999` | 404 | 401 | 401 | disagree: needs source-wire sign-in |
| S075 | 38 | alice | `PUT /api/todos/1` | 200 | 404 | 401 | disagree: not in contract |
| S076 | 39 | alice | `PUT /api/todos/1/complete` | 200 | 404 | 401 | disagree: not in contract |
| S077 | 40 | alice | `PUT /api/todos/1/unComplete` | 200 | 404 | 401 | disagree: not in contract |
| S078 | 39 | bob | `PUT /api/todos/1/complete` | 401 | 404 | 401 | disagree: not in contract |
| S079 | 45 | alice | `PUT /api/users/setOrUpdateInfo` | 400 | 404 | 401 | disagree: not in contract |
| S080 | 47 | alice | `PUT /api/users/alice` | 201 | 404 | 401 | disagree: not in contract |
| S081 | 47 | bob | `PUT /api/users/alice` | 401 | 404 | 401 | disagree: not in contract |
| S082 | 41 | admin | `POST /api/users` | 201 | 404 | 401 | disagree: not in contract |
| S083 | 41 | alice | `POST /api/users` | 403 | 404 | 401 | disagree: not in contract |
| S084 | 49 | admin | `PUT /api/users/bobby/giveAdmin` | 500 | 404 | 401 | ORACLE_DEFECT |
| S085 | 49 | alice | `PUT /api/users/bobby/giveAdmin` | 403 | 404 | 401 | disagree: not in contract |
| S086 | 52 | admin | `PUT /api/users/bobby/takeAdmin` | 500 | 404 | 401 | ORACLE_DEFECT |
| S087 | 14 | bob | `DELETE /api/photos/1` | 401 | 404 | 401 | disagree: not in contract |
| S088 | 14 | alice | `DELETE /api/photos/1` | 200 | 404 | 401 | disagree: not in contract |
| S089 | 3 | bob | `DELETE /api/albums/1` | 500 | 404 | 401 | ORACLE_DEFECT |
| S090 | 3 | alice | `DELETE /api/albums/1` | 200 | 404 | 401 | disagree: not in contract |
| S091 | 36 | bob | `DELETE /api/todos/1` | 401 | 404 | 401 | disagree: not in contract |
| S092 | 36 | alice | `DELETE /api/todos/1` | 200 | 404 | 401 | disagree: not in contract |
| S093 | 21 | bob | `DELETE /api/posts/1` | 401 | 404 | 401 | disagree: not in contract |
| S094 | 21 | alice | `DELETE /api/posts/1` | 200 | 404 | 401 | disagree: not in contract |
| S095 | 31 | bob | `DELETE /api/tags/1` | 401 | 404 | 401 | disagree: not in contract |
| S096 | 31 | alice | `DELETE /api/tags/1` | 200 | 404 | 401 | disagree: not in contract |
| S097 | 9 | bob | `DELETE /api/categories/1` | 401 | 404 | 401 | disagree: not in contract |
| S098 | 9 | alice | `DELETE /api/categories/1` | 200 | 404 | 401 | disagree: not in contract |
| S099 | 46 | alice | `DELETE /api/users/bobby` | 403 | 404 | 401 | disagree: not in contract |
| S100 | 46 | admin | `DELETE /api/users/carol` | 403 | 404 | 401 | disagree: not in contract |

## Reproduction

The scripts ran outside the repository. They are reproduced here with their SHA-256, so that this record selects no CI suites.

| Script | SHA-256 |
|---|---|
| run.py | 37f4bab23de336befe2d1fde31ad3f6e57da05c4ec6b9192ea05acb20dae33cb |
| score.py | e1c7daab48223b995d2b008e1e399d1a93c9ee63ece5ff20f8496cd0bd48fac9 |
| causes.py | a6523acb20d38fef24f160d070756bf773cdd84b1099937e4337cc25d3244b49 |

`run.py NAME BASE_URL OUT.json` runs the scenarios against one system; `score.py DIR` and `causes.py DIR` read `oracle.json`, `nestjs.json` and `spring.json` from `DIR`.

`run.py`:

```python
#!/usr/bin/env python3
"""S32 differential runner: the same source-wire scenarios against the oracle and each generated target.

Usage: run.py NAME BASE_URL OUT.json
Scenarios come from the original schema (blogapi.json) and README wire formats, with synthetic values only.
"""
import json, sys, urllib.request, urllib.error

NAME, BASE, OUT = sys.argv[1], sys.argv[2].rstrip('/'), sys.argv[3]
tokens = {}

LONG = "This synthetic post body is long enough to pass the fifty character minimum rule."
# (scenario id, operation id, role, method, path, body)  role: anon | alice | bob | admin
S = []
def s(op, role, method, path, body=None):
    S.append((f"S{len(S)+1:03d}", op, role, method, path, body))

# Accounts (README: sign-up and sign-in)
s("R1", "anon", "POST", "/api/auth/signup", {"firstName": "Alice", "lastName": "Synthetic", "username": "alice", "password": "alicepw1", "email": "alice@example.test"})
s("R1", "anon", "POST", "/api/auth/signup", {"firstName": "Alice", "lastName": "Synthetic", "username": "alice", "password": "alicepw1", "email": "alice@example.test"})
s("R1", "anon", "POST", "/api/auth/signup", {"firstName": "Al", "lastName": "Synthetic", "username": "a", "password": "x", "email": "not-an-email"})
s("R1", "anon", "POST", "/api/auth/signup", {"firstName": "Bobby", "lastName": "Synthetic", "username": "bobby", "password": "bobbypw1", "email": "bobby@example.test"})
s("R2", "anon", "POST", "/api/auth/signin", {"usernameOrEmail": "alice", "password": "alicepw1"})
s("R2", "anon", "POST", "/api/auth/signin", {"usernameOrEmail": "alice", "password": "wrongpw1"})
s("R2", "anon", "POST", "/api/auth/signin", {"usernameOrEmail": "bobby@example.test", "password": "bobbypw1"})
s("R2", "anon", "POST", "/api/auth/signin", {"usernameOrEmail": "admin", "password": "bar123"})
# Users
s(44, "alice", "GET", "/api/users/me")
s(44, "anon", "GET", "/api/users/me")
s(43, "anon", "GET", "/api/users/checkUsernameAvailability?username=alice")
s(43, "anon", "GET", "/api/users/checkUsernameAvailability?username=nobody")
s(42, "anon", "GET", "/api/users/checkEmailAvailability?email=alice@example.test")
s(51, "anon", "GET", "/api/users/alice/profile")
s(51, "anon", "GET", "/api/users/nobody/profile")
# Categories
s(8, "alice", "POST", "/api/categories", {"name": "travel"})
s(8, "anon", "POST", "/api/categories", {"name": "travel"})
s(7, "anon", "GET", "/api/categories")
s(10, "anon", "GET", "/api/categories/1")
s(10, "anon", "GET", "/api/categories/999")
s(11, "alice", "PUT", "/api/categories/1", {"name": "journeys"})
s(11, "bob", "PUT", "/api/categories/1", {"name": "stolen"})
# Tags
s(30, "alice", "POST", "/api/tags", {"name": "alpha"})
s(30, "anon", "POST", "/api/tags", {"name": "alpha"})
s(29, "anon", "GET", "/api/tags")
s(32, "anon", "GET", "/api/tags/1")
s(32, "anon", "GET", "/api/tags/999")
s(33, "alice", "PUT", "/api/tags/1", {"name": "beta"})
s(33, "bob", "PUT", "/api/tags/1", {"name": "gamma"})
# Posts
s(18, "alice", "POST", "/api/posts", {"title": "A synthetic title", "body": LONG, "categoryId": 1, "tags": ["beta"]})
s(18, "alice", "POST", "/api/posts", {"title": "short", "body": "short", "categoryId": 1, "tags": []})
s(18, "anon", "POST", "/api/posts", {"title": "A synthetic title", "body": LONG, "categoryId": 1, "tags": []})
s(18, "alice", "POST", "/api/posts", {"title": "A synthetic title", "body": LONG, "categoryId": 999, "tags": []})
s(17, "anon", "GET", "/api/posts")
s(22, "anon", "GET", "/api/posts/1")
s(22, "anon", "GET", "/api/posts/999")
s(19, "anon", "GET", "/api/posts/category/1")
s(20, "anon", "GET", "/api/posts/tag/1")
s(50, "anon", "GET", "/api/users/alice/posts")
s(23, "alice", "PUT", "/api/posts/1", {"title": "An edited synthetic title", "body": LONG, "categoryId": 1, "tags": []})
s(23, "bob", "PUT", "/api/posts/1", {"title": "A hijacked synthetic title", "body": LONG, "categoryId": 1, "tags": []})
# Comments
s(25, "bob", "POST", "/api/posts/1/comments", {"body": "A synthetic comment body"})
s(25, "bob", "POST", "/api/posts/1/comments", {"body": "short"})
s(25, "anon", "POST", "/api/posts/1/comments", {"body": "A synthetic comment body"})
s(24, "anon", "GET", "/api/posts/1/comments")
s(27, "anon", "GET", "/api/posts/1/comments/1")
s(27, "anon", "GET", "/api/posts/1/comments/999")
s(28, "bob", "PUT", "/api/posts/1/comments/1", {"body": "An edited synthetic comment"})
s(28, "alice", "PUT", "/api/posts/1/comments/1", {"body": "A hijacked synthetic comment"})
s(26, "alice", "DELETE", "/api/posts/1/comments/1")
s(26, "bob", "DELETE", "/api/posts/1/comments/1")
# Albums and photos
s(2, "alice", "POST", "/api/albums", {"title": "Synthetic album"})
s(2, "anon", "POST", "/api/albums", {"title": "Another album"})
s(1, "anon", "GET", "/api/albums")
s(4, "anon", "GET", "/api/albums/1")
s(4, "anon", "GET", "/api/albums/999")
s(48, "anon", "GET", "/api/users/alice/albums")
s(5, "alice", "PUT", "/api/albums/1", {"title": "Renamed album"})
s(5, "bob", "PUT", "/api/albums/1", {"title": "Hijacked album"})
s(13, "alice", "POST", "/api/photos", {"title": "Synthetic photo", "url": "https://example.test/p.png", "thumbnailUrl": "https://example.test/t.png", "albumId": 1})
s(13, "bob", "POST", "/api/photos", {"title": "Foreign photo", "url": "https://example.test/q.png", "thumbnailUrl": "https://example.test/u.png", "albumId": 1})
s(12, "anon", "GET", "/api/photos")
s(15, "anon", "GET", "/api/photos/1")
s(15, "anon", "GET", "/api/photos/999")
s(6, "anon", "GET", "/api/albums/1/photos")
s(16, "alice", "PUT", "/api/photos/1", {"title": "Renamed photo", "url": "https://example.test/p.png", "thumbnailUrl": "https://example.test/t.png", "albumId": 1})
s(16, "bob", "PUT", "/api/photos/1", {"title": "Hijacked photo", "url": "https://example.test/p.png", "thumbnailUrl": "https://example.test/t.png", "albumId": 1})
# Todos
s(35, "alice", "POST", "/api/todos", {"title": "Synthetic todo", "completed": False})
s(35, "anon", "POST", "/api/todos", {"title": "Synthetic todo", "completed": False})
s(34, "alice", "GET", "/api/todos")
s(34, "anon", "GET", "/api/todos")
s(37, "alice", "GET", "/api/todos/1")
s(37, "bob", "GET", "/api/todos/1")
s(37, "alice", "GET", "/api/todos/999")
s(38, "alice", "PUT", "/api/todos/1", {"title": "Edited todo", "completed": False})
s(39, "alice", "PUT", "/api/todos/1/complete", {})
s(40, "alice", "PUT", "/api/todos/1/unComplete", {})
s(39, "bob", "PUT", "/api/todos/1/complete", {})
# Account administration and profile edits
s(45, "alice", "PUT", "/api/users/setOrUpdateInfo", {"firstName": "Alicia", "lastName": "Synthetic", "username": "alice", "password": "alicepw1", "email": "alice@example.test"})
s(47, "alice", "PUT", "/api/users/alice", {"firstName": "Alicia", "lastName": "Synthetic", "username": "alice", "password": "alicepw1", "email": "alice@example.test"})
s(47, "bob", "PUT", "/api/users/alice", {"firstName": "Hijack", "lastName": "Synthetic", "username": "alice", "password": "alicepw1", "email": "alice@example.test"})
s(41, "admin", "POST", "/api/users", {"firstName": "Carol", "lastName": "Synthetic", "username": "carol", "password": "carolpw1", "email": "carol@example.test"})
s(41, "alice", "POST", "/api/users", {"firstName": "Carol", "lastName": "Synthetic", "username": "carol2", "password": "carolpw1", "email": "carol2@example.test"})
s(49, "admin", "PUT", "/api/users/bobby/giveAdmin")
s(49, "alice", "PUT", "/api/users/bobby/giveAdmin")
s(52, "admin", "PUT", "/api/users/bobby/takeAdmin")
# Deletes last
s(14, "bob", "DELETE", "/api/photos/1")
s(14, "alice", "DELETE", "/api/photos/1")
s(3, "bob", "DELETE", "/api/albums/1")
s(3, "alice", "DELETE", "/api/albums/1")
s(36, "bob", "DELETE", "/api/todos/1")
s(36, "alice", "DELETE", "/api/todos/1")
s(21, "bob", "DELETE", "/api/posts/1")
s(21, "alice", "DELETE", "/api/posts/1")
s(31, "bob", "DELETE", "/api/tags/1")
s(31, "alice", "DELETE", "/api/tags/1")
s(9, "bob", "DELETE", "/api/categories/1")
s(9, "alice", "DELETE", "/api/categories/1")
s(46, "alice", "DELETE", "/api/users/bobby")
s(46, "admin", "DELETE", "/api/users/carol")

SIGNIN = {"S005": "alice", "S007": "bob", "S008": "admin"}

def call(method, path, body, token):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")

results = []
for sid, op, role, method, path, body in S:
    token = tokens.get(role)
    status, text = call(method, path, body, token)
    if sid in SIGNIN and status == 200:
        try:
            t = json.loads(text)
            t = t.get("accessToken") or (t.get("user") or {}).get("accessToken")
            if t:
                tokens[SIGNIN[sid]] = t
        except Exception:
            pass
    results.append({"id": sid, "op": op, "role": role, "auth": bool(token), "method": method, "path": path,
                    "body": body, "status": status, "response": text[:4000]})
json.dump({"system": NAME, "base": BASE, "scenarios": results}, open(OUT, "w"), indent=1)
print(NAME, len(results), "scenarios;", "tokens for", sorted(tokens))
```

`score.py`:

```python
#!/usr/bin/env python3
"""Score S32 runs: M3 (differential agreement), oracle defects with README checks, M4 (schema conformance)."""
import json, re, sys
from collections import defaultdict

SCHEMA = json.load(open("/tmp/s32/emb/jdk_8_maven/cs/rest/original/blogapi/src/main/resources/static/blogapi.json"))
RES = sys.argv[1]
oracle = json.load(open(RES + "/oracle.json"))["scenarios"]
targets = {n: json.load(open(f"{RES}/{f}.json"))["scenarios"] for n, f in [("nestjs", "nestjs"), ("modular-spring", "spring")]}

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

# README expectations for oracle-defect scenarios (fixed before scoring; S32 Amendment A1).
# allowed -> any 2xx; refused -> 401 or 403. Scenarios not listed are NOT_RUN.
README = {
    "S040": ("allowed", "PUT /api/posts/{id}: post belongs to the logged-in user"),
    "S049": ("refused", "PUT comment: neither the comment's author nor an admin"),
    "S050": ("refused", "DELETE comment: neither the comment's author nor an admin"),
    "S058": ("allowed", "PUT /api/albums/{id}: album belongs to the logged-in user"),
    "S059": ("refused", "PUT /api/albums/{id}: neither owner nor admin"),
    "S084": ("allowed", "giveAdmin: only for admins; caller is admin"),
    "S086": ("allowed", "takeAdmin: only for admins; caller is admin"),
    "S089": ("refused", "DELETE /api/albums/{id}: neither owner nor admin"),
}

def schema_path(path):
    p = path.split("?")[0]
    for sp in SCHEMA["paths"]:
        if re.fullmatch(re.sub(r"\{[^}]+\}", r"[^/]+", sp), p):
            # prefer literal segments over templates
            yield sp

def m4(sc):
    method = sc["method"].lower()
    cands = sorted(schema_path(sc["path"]), key=lambda s: s.count("{"))
    for sp in cands:
        op = SCHEMA["paths"][sp].get(method)
        if not op:
            continue
        resp = op.get("responses", {})
        r = resp.get(str(sc["status"]))
        if r is None:
            return "default" in resp
        content = (r.get("content") or {}).get("application/json")
        if not content:
            return True
        try:
            return isinstance(json.loads(sc["response"]), dict) if content["schema"].get("type") == "object" else True
        except Exception:
            return False
    return False

out = {"targets": {}}
for name, rows in targets.items():
    per_op = defaultdict(lambda: {"scenarios": 0, "agree": 0, "disagree": 0, "oracle_defect": 0, "status_only": 0})
    readme, conform, defects = [], 0, []
    for o, t in zip(oracle, rows):
        assert o["id"] == t["id"]
        k = per_op[str(o["op"])]
        k["scenarios"] += 1
        if m4(t):
            conform += 1
        if o["status"] >= 500:
            k["oracle_defect"] += 1
            exp = README.get(o["id"])
            if exp:
                ok = (200 <= t["status"] < 300) if exp[0] == "allowed" else t["status"] in (401, 403)
                readme.append({"id": o["id"], "expect": exp[0], "statement": exp[1], "status": t["status"], "pass": ok})
            else:
                readme.append({"id": o["id"], "expect": None, "status": t["status"], "pass": None})
            continue
        if o["status"] == t["status"]:
            k["status_only"] += 1
        if o["status"] == t["status"] and body(o["response"], o["status"]) == body(t["response"], t["status"]):
            k["agree"] += 1
        else:
            k["disagree"] += 1
    tot = {x: sum(v[x] for v in per_op.values()) for x in ["scenarios", "agree", "disagree", "oracle_defect", "status_only"]}
    out["targets"][name] = {"totals": tot, "per_op": dict(per_op), "readme": readme, "m4_conform": conform, "m4_total": len(rows)}
    print(name, tot, "M4", conform, "/", len(rows))
    print("  README checks:", [(r["id"], r["expect"], r["status"], r["pass"]) for r in readme])
json.dump(out, open(RES + "/score.json", "w"), indent=1)
```

`causes.py`:

```python
import json,re,sys
R=sys.argv[1]
DECL={("POST","/api/auth/signup"),("POST","/api/auth/signin"),("GET","/api/users/me")}
for r in ["categories","tags","posts","albums","photos","todos"]:
  DECL|={("GET","/api/"+r),("POST","/api/"+r),("GET","/api/"+r+"/{id}")}
def declared(m,p):
  p=p.split("?")[0]
  return any(m==dm and re.fullmatch(re.sub(r"\{[^}]+\}",r"[^/]+",dp),p) for dm,dp in DECL)
o=json.load(open(R+'/oracle.json'))['scenarios']
out={}
for n,f in [('nestjs','nestjs'),('modular-spring','spring')]:
  t=json.load(open(f'{R}/{f}.json'))['scenarios']; c={}
  for a,b in zip(o,t):
    if a['status']>=500: k='oracle_defect'
    elif not declared(a['method'],a['path']): k='not_in_contract'
    elif a['role']!='anon': k='needs_signin'
    elif a['status']==b['status']: k='same_status_body_differs'
    else: k='status_differs'
    c.setdefault(k,[]).append(a['id'])
  out[n]=c; print(n,{k:len(v) for k,v in c.items()}); print('  status_differs',c.get('status_differs')); print('  same',c.get('same_status_body_differs'))
json.dump(out,open(R+'/causes.json','w'),indent=1)
```

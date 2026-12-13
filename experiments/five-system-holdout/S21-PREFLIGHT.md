# S21 — protected keyed collection: frozen-engine preflight

Status: **prepared, not executed**. Engine baseline `f2613a355b3f4b8d466eb3b4c472406577e35850` (S20).
These two synthetic diagnostic candidates derive from the existing S20 event and order-line controls. They are not translations of WolfScheduler or TPC-C and do not replace any frozen source or oracle.

## Attempt and known static blockers

Both candidates preserve the original protected root GET grant, replace its response with a root envelope containing an explicit child projection, and use existing readResponse + readCollection. The synthetic invariant is at most 50 children per root, enforced in the contract, not a silently truncated response or an original system requirement. Ordinary child GET/list operations remain protected. Existing queryPage stays in place. This deliberately tests a bounded first profile; order by the domain field is a future missing binding, not claimed by the existing decorator.

Source inspection of packages/compiler/src/index.ts (collectionMeta branch) predicts invalid-read-collection because cap.name must equal public. packages/adapters/read-response.mjs independently requires paired public mapped GET/list operations, a validated forward edge and orders by child identity. S20 queryPage provides flat rows, not the required envelope. No execution has been observed yet.

## Fixed independent expectations for the intended S21 behavior

| Case | Input / state | Expected |
|---|---|---|
| Empty | root A exists, no children | 200 with empty array, no null |
| Membership and ordering | A children z:1, a:2, b:2; B child c:0 | A returns z,a,b in that order; no c |
| Missing | authenticated with both grants, absent root | 404 |
| No session | any root | 401 |
| Partial grant | only parents.read or only lines.read | 403, no data |
| Complete grant | both read grants, no write grant | 200 |
| Projection | persisted child FK present | wire child has only code and order field |
| Bound | 50 children, then attempt 51st | 50 returned; extra insert rejected, never truncate |
| Concurrent write | atomically modify root and child data in another transaction | response all before or all after, never mixed |
| Tampered IR | change FK, field, order, scope or required grant | reject before generation |
| Regression | original S20 contracts unchanged | previous outputs and permissions remain valid |

For schedule-events the root example is {"schedule":{"code":"A","title":"A","events":[{"code":"z","startMinute":1},{"code":"a","startMinute":2},{"code":"b","startMinute":2}]}}. For order-lines it is {"order":{"code":"A","customer":"A","lines":[{"code":"z","lineNumber":1},{"code":"a","lineNumber":2},{"code":"b","lineNumber":2}]}}. These are manually authored expectations, not generated responses.

## Execute on a checkout

With Node 24 and installed locked dependencies:

```sh
npm run build:vnext
node experiments/five-system-holdout/s21-preflight.mjs /tmp/protocolia-s21-baseline
```

The runner refuses an engine diff against S20 and retains each complete compiler log. Exit 0 means only that the predicted diagnostic was observed in both cases. Any compilation success requires independent adapter and runtime verification; never score it as acceptance. Keep logs outside the repository or commit a reviewed evidence summary. The current candidates lack an explicit nested sort binding because the existing decorator has none. Subsequent positive candidates must express it and preserve these original failed attempts unchanged.

Next: execute the preflight, then design a closed protected keyed collection profile reusing the existing projection machinery without broadening the public profile. Derive both grants from actual GET operations, explicitly bind sort + identity tie-break, validate source/IR/OpenAPI and check both backends before integration. No CI family changes.

# PackScheduler recovery — 2026-12-02

Remote baseline: 7ef1b54a72f90eb544fc8be7424357b227d96ca0.
The execution environment became unavailable before local changes were pushed.
No PackScheduler branch was found in the remote branch inventory. GitHub could
not resolve local head f395b5e. This is not proof that the local files were lost.

This branch reconstructs the transport argument validator and its focused tests
from conversation-preserved source. It does not recreate the original git
objects or claim byte-identical recovery. New CI results apply only to this
new commit; historical local PASS results are not transferred.

Owner-approved decisions remain:
- Web multiuser adaptation with documented differences from the desktop source.
- Waiting entries reserve credits and timetable space; promotion is FIFO.
- Temporary isolated deployments with fictitious data are authorized.
- No production/data changes or paid-resource commitments are implied.

Selected source: https://courses.csc.ncsu.edu/csc217/labs/11-lab/11-lab-requirements/
Full UC0–UC25 coverage remains the denominator.

## Recovery inventory

Local commits previously observed:
a7495c3 (source selection), 98b6e05 (HTTP proposal),
ef587dd (inclusive comparisons), aaa4fee (admission SQL kernel),
f395b5e (transport helper).

Only the transport helper/test are reconstructed here. Still to recover:
TypeSpec source and policies, inclusive comparison support across targets,
admission transaction generation, example fixtures, SQL tests and dependency lock.

The kernel was previously exercised locally through PGlite against both
generated SQL outputs. Those results are historical and not reproduced here.
Authenticated HTTP controllers, enrollment UI and independent-connection
PostgreSQL concurrency were never completed. Do not deploy this branch as
a finished PackScheduler app.

## Next implementation

Recover or reconstruct the remaining source into this remote branch, run fresh
CI on the exact recovered commit, then complete authenticated API bindings for
both targets, enrollment UI and multi-connection acceptance. Keep v1.0.0 and
historical evidence unchanged. The helper accepts a trusted subject but does
not authenticate it; passing its tests is not proof of HTTP authorization.

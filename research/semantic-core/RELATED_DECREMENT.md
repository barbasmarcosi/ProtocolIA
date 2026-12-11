# Contract-bound related decrement

Builds on the native relational source experiment. @relatedEffect binds
a persisted child target reference, amount field, and target balance field.
The parent is declared by @behavior("atomicRelatedDecrement", parent).
Target identity and bounds come from the FK and persisted IR; no prior
increment operation is needed. One bounded nonempty unique collection
from the existing createDetails relation (up to 20 rows). The protected
POST accepts only one bounded parent identity string, returns updated row
count, and calls the same SQL decrement kernel. All target writes require
the target entity create capability; parent, child and target read
capabilities are independently required in both generated runtimes.
No arbitrary client-supplied amounts, rescheduling, contextual ownership,
payment, refund, retry/idempotency, migration or UI action. Candidate
wire mapping is not full UC6 approval. Passport embeds both reviewed
planner modules; direct IR, TypeSpec, OpenAPI and portable checks retained.
Existing native candidate remains callable only in tests; generated
applications contain only the declared function. Existing research workflow.
CI pending.

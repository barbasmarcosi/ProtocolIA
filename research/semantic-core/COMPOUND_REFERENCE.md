# Identity-anchored compound referential invariant

The frozen Wolf interval witness accepted a ScheduledCourse with a real
courseCode and false courseName. Source UC4.add requires canonical details;
UC4.duplicate rejects another section of the same name. Add one annotation
to a copy of the original witness, no edits to the frozen source or oracle:
@referenceTogether("courseCode,courseName","Course","code,courseName").

The primitive binds a required local tuple to a single referenced row,
anchored by an existing scalar identity FK. A unique target tuple and
composite FK enforce the relation in PostgreSQL, including concurrent writes
and direct SQL. This constrains existing client-supplied redundant data;
it does not automatically project or populate catalog values. A normalized
projection is preferable when the contract does not need a persisted tuple.
No arbitrary joins or cross-entity interval constraints are implemented.

Initial scope: 2–4 required bounded plain string columns, identity first,
one tuple per entity, protected plain CRUD with no mutations of bound fields,
no owner/tenant authority or specialized writes. Fresh builds only;
migration is explicitly rejected. Existing scalar FK and compound business
key remain. JHipster reports a blocker rather than claiming semantic parity.

Validation: compiler and direct-IR rejects, existing quality and integration,
opt-in research real generated NestJS/Spring HTTP and PostgreSQL, forged
name even if it belongs to a different actual catalog row, legitimate
selection, duplicate sections, distinct schedule, concurrency, direct
write/update/delete failures and persistence. The second named domain in
unit tests checks name independence only, not a new accepted application.
Full Wolf UC4 and UC6 remain incomplete: canonical projection, arranged and
multiple-day conflicts, cross-table occupancy and other UCs are unresolved.
Results pending CI; original R0 evidence unchanged.

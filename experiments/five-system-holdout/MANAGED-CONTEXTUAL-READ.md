# Managed contextual read — first bounded relational candidate

The verified managed issuer is reused. A capability is necessary but not sufficient: each permitted scope additionally requires a restrictive FK from the requested resource to the authenticated account. Different declared grants can use different FK fields (e.g. owner and assigned reviewer). The candidate is generic and contains no iTrust2 labels.

The SQL function accepts only a digest and opaque resource UUID, revalidates live session/role, checks gate and explicit scope, locks the matching row, projects only explicitly selected scalar fields, and appends a success audit in the same transaction. Missing and out-of-scope rows both return 404. No implicit administrator override. No raw identity login or credential projection, arbitrary predicates, public reads, or alternate resource operations. The first bounded profile covers one additional resource, one keyed read and direct restrictive identity FKs, not joins, lists or mutations. It does not authorize access to clinical records in real deployments.

Not yet bound to TypeSpec/OpenAPI or emitted by either adapter; resource creation is not provided. Existing owner-scope and relational read code remain unchanged. Next extend the compiler/binder and runtime with explicit read behavior, then validate on PostgreSQL and expand to relationship writes and source event mapping. No CI or native acceptance claimed.

Isolated JavaScript evaluation of the exact committed module and both test functions at `1905922`: 20/20 assertions passed, including ten negative cases. This used a dependency loader for the pure JS modules; no native PostgreSQL, TypeSpec or HTTP execution. The admin lifecycle PR remains separate.

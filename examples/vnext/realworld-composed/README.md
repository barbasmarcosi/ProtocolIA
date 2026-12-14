# RealWorld composed candidate — not acceptance evidence

Base engine: 5359082a7f58672bea704ec41e2ebae74732bc04. Pinned external source: [OpenAPI 4248dbe](https://github.com/realworld-apps/realworld/blob/4248dbe042138a357578c15a655a38c12abba353/specs/api/openapi.yml). Original 19-route holdout and external Hurl/Playwright remain unchanged.

This is a separate source candidate, composing the integrated account edge and the independent resource diagnostic from PR #349. It declares 18 of the 19 API routes (7 account/profile, 5 article CRUD/list, 3 comment, 2 favorite, 1 active tag catalog); /health is infrastructure only. The list summary omits body as in the pinned OpenAPI; single/mutation article responses include body. The default page size is 20. The active tag catalog derives distinct labels from live links; no feed endpoint is declared until the generic planner supports it. All 19 remain mandatory in the original holdout.

## Known deviations (not accepted)

- Resource error contracts still use the engine's current 400/409 and some additional error statuses rather than the pinned 422 error map; translate and validate exact declared statuses and bodies without reducing authorization. Existing account edge also has an additional update conflict response.
- UpdateArticle's optional tagList is required by the source schema but unsupported by the current immutable-tag edit profile. Add transactional replacement with source-declared semantics before acceptance. Do not omit this field from the original external tests.
- Existing length limits (title/slug 80, description 400, body 10000, comment 500, tag list 10, tag length 40, page bounds and account limits) and ASCII slug/collision policy are candidate constraints, not source guarantees; assess and resolve the differences. Comment ID is generated int32. Exact source error bodies, optional-auth policy, slug behavior, UI, and all frozen tests remain unverified.
- No source compilation, app build, HTTP, PostgreSQL or browser test has been run on this candidate. PR #349 is integrated in dce2f43 after dual-target HTTP evidence (49301842370), Quality (49301842316), and Research (49301842301). The existing semantic integration matrix now builds this candidate on both targets; a successful build is not external acceptance.

## Next execution

Compile this contract and generate both targets with the existing app:build command, keeping the original source and test assertions immutable. Inspect the first actual error and fix only a generic missing capability. Next implement contextual authenticated feed, transactional tag editing and exact error transport; then run the original Hurl/Playwright acceptance with unchanged assertions. Track the external denominator as 19, not 18. No credit run or new workflow.

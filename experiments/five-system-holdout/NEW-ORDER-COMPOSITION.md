# Ordered collection effects — New-Order candidate

Baseline: main 2a185f1 (#360), Payment monetary/history/credit functional profile verified in NestJS and Spring (integration 49372074226). This is an internal candidate, not an exposed New-Order operation.

The frozen translated New-OrderInput has warehouse, district, customer and 5–15 lines of item, supplyingWarehouse and quantity. Existing priced-document grouping is not sufficient for conditional stock transitions: repeated target rows must be applied in original occurrence order, with each occurrence observing the previous update. The stock rule already exists in S10 and the generic integer conditional lowering is reused.

The new planner binds a bounded array of closed scalar objects to required restrictive FK selectors backed by actual unique/composite unique constraints. It emits ordinal-preserving key resolution, separate deduplicated physical lock groups and guarded per-occurrence assignments. All targets must resolve before any effect. It uses the existing neutral read authority, integer arithmetic and conditional range checks, and row assignment representation. No domain names, raw SQL or arbitrary expressions in the descriptor.

Next: bind the original nested request and combine its collection lock groups with the ranked root graph before taking any locks. Introduce guarded sequence allocation and creation of parent, pending-order and ordered child rows; price multiplication in minor units, remote counters, source-defined total, rollback after late line failure, and both HTTP targets. A separately verified command authority remains mandatory. No claim of native compilation or complete New-Order.

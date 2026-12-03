# Frozen-toolchain experiment — recorded results

## First run: passed

- Baseline engine: `59e5d59c38cf003a87d3432fed6f2789e8cfd296`.
- Preregistration: `5124cb8148a36993345eab1e7adc7a8e85691d76`.
- Exact accepted head: `4742541a8a46e68156d6c97a0c6acd27c69070af`.
- [Acceptance run 47164175052](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47164175052), [quality 47164174724](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47164174724): success.
- NestJS job 144459552242, modular-Spring job 144459551685 each emitted G01_PASS through G08_PASS and OPEN311_HOLDOUT_FUNCTIONAL_PASS. No failed attempt preceded this exact run. Cases G01–G07 exercised actual HTTP/PostgreSQL and browser; G08 checked generated source ownership, contract/IR/OpenAPI and frozen-core diff.
- Core/toolchain changed paths: zero; seven fixture, test, document and CI files.

| Metric | NestJS | Spring |
|---|---:|---:|
| Contract entities | 2 | 2 |
| Contract operations | 9 | 9 |
| Contract nonblank lines | 56 | 56 |
| Contract bytes | 4039 | 4039 |
| Backend nonblank lines | 2866 | 5267 |
| Frontend nonblank lines | 3318 | 3318 |
| Backend files (managed) | 6 | 31 |
| Frontend files (managed) | 13 | 13 |
| Total managed files | 51 | 74 |
| CLI elapsed build seconds | 16 | 26 |
| Accepted cases | 8/8 | 8/8 |

Matching contract SHA-256: `081fc0701e051c6474db40da63627adb5c37d1fa7f5d606a41ff88abb785663d`

Matching IR SHA-256: `a325175c2c862aee2b7a35fdc1ae3dad400991324f015a2a6108051bf6777fbd`

Matching OpenAPI SHA-256: `18e4b9e896e16a66728c568c16cc178bf1a99f01ce05e973d07641e47ca8ac44`

## Interpretation and limits

This is an independently specified application domain relative to CoCoME, not an independently operated blinded research study. The domain was selected after the engine's capabilities were known. This evidence supports transfer of the existing create/get/list/query/transition/audit primitives and generated UI, with no core work for this fixture; it does not prove arbitrary domain logic or official Open311 wire conformance. The original scope has not changed. Times are single CI measurements of the CLI build after workspace npm ci, not total human or AI work; no confidence interval or conventional baseline exists. Generated lines include reused generic code and manifest/SQL; they are not lines a developer would otherwise have to write. No productivity multiplier is inferred.

## Runnable handoff (additional acceptance, pending exact-head CI)

The experiment workflow will package only the verified managed files and required compiled runtime assets (Nest dist or Spring JAR), without dependency caches, live database, credentials or node_modules. It must execute the same functional probe against the extracted archive before publishing it. Use the artifact from a successful run, unzip the GitHub wrapper and extract its tar.gz. In the extracted app directory, create a fresh local .env containing only:

```dotenv
PROTOCOLIA_ALLOW_DEMO_AUTH=true
PROTOCOLIA_DB_PASSWORD=REPLACE_WITH_UNIQUE_RANDOM_SECRET
PROTOCOLIA_MANAGER_USERNAME=manager
PROTOCOLIA_MANAGER_PASSWORD=REPLACE_WITH_DIFFERENT_RANDOM_SECRET
PROTOCOLIA_READER_USERNAME=reader
PROTOCOLIA_READER_PASSWORD=REPLACE_WITH_ANOTHER_RANDOM_SECRET
PROTOCOLIA_HOST_PORT=8080
```

Replace every placeholder before use. Run `docker compose --project-name pia_open311_demo up --build -d`, then open http://127.0.0.1:8080. Log in as manager, create a service, create a request, resolve it from its detail. Log in as reader to check that changes are unavailable. A fresh demo has no initial records. To stop, run `docker compose --project-name pia_open311_demo down`; only add `--volumes` when intentionally deleting demo data. Docker and network access to pull images/install runtime dependencies are required. Do not expose demo Basic authentication publicly or enter personal information. Ownership verifies managed source; compiled artifacts have separate archive checksums, not authenticated signatures.

// These suites inspect emitted contracts before running their negative cases.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const compiler = join(dirname(require.resolve("@typespec/compiler/package.json")), "cmd/tsp.js");
for (const example of [
  "composite-key-patch", "date-ordering", "exact-debits", "exact-decimals",
  "finite-choices", "owner-relations", "owner-scope", "volunteer-evaluations",
]) {
  execFileSync(process.execPath, [compiler, "compile", `examples/vnext/${example}`], { stdio: "inherit" });
}

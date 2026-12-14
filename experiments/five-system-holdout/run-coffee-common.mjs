// S31 prerequisite: one generated CoffeeMaker candidate per target, two
// disposable DBs per target (API and browser), original acceptance denominator.
// The S9 historical probe and R0 business scenarios remain untouched.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

const [outputArg, targetArg, ...extra] = process.argv.slice(2);
assert.ok(outputArg && !extra.length && (!targetArg || ['nestjs','modular-spring'].includes(targetArg)), 'Usage: node experiments/five-system-holdout/run-coffee-common.mjs NEW_EXTERNAL_DIRECTORY [nestjs|modular-spring]');
const dir = 'experiments/five-system-holdout';
const candidate = 'examples/vnext/coffee-task-menu';
const apiSource = dir + '/probe-coffee-complete.mjs';
const browserSource = 'scripts/vnext/probe-task-menu-browser.mjs';
const rubric = dir + '/coffee-acceptance.json';
const targets = targetArg ? [targetArg] : ['nestjs', 'modular-spring'];
const read = p => readFileSync(p, 'utf8');
const json = p => JSON.parse(read(p));
const sha256 = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const git = (...args) => {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || String(r.error));
  return r.stdout.trim();
};
assert.equal(resolve(git('rev-parse', '--show-toplevel')), resolve('.'), 'Run at repository root');
const engine = git('rev-parse', 'HEAD');
function clean() {
  assert.equal(git('rev-parse', 'HEAD'), engine, 'HEAD changed during acceptance');
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '', 'Tracked checkout must stay clean');
}
clean();
assert.equal(process.versions.node.split('.')[0], '24', 'Use the pinned Node 24 toolchain');
const requireBrowser = createRequire(resolve(browserSource));
for (const [pkg, version] of [['playwright','1.56.1'], ['axe-core','4.10.2']]) {
  assert.equal(requireBrowser(pkg + '/package.json').version, version, 'Install pinned browser tools');
}
const root = resolve(outputArg);
const rel = relative(resolve('.'), root);
assert.ok(rel === '..' || rel.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')) || isAbsolute(rel),
  'Output must be outside repository');
assert.ok(!existsSync(root), 'Use a new report directory');
mkdirSync(root, { recursive: true });
const criteria = json(rubric).criteria;
assert.equal(criteria.length, 30);
assert.equal(new Set(criteria.map(c => c.id)).size, 30);
assert.equal(criteria.filter(c => c.channel === 'api').length, 23);
assert.equal(criteria.filter(c => c.channel === 'browser').length, 7);
const source = read(apiSource);
// Preserve the existing source-derived scenarios byte-for-byte; adapt only
// candidate and backend selection plus the existing R0 transport workaround.
function bindApi(target) {
  let bound = source;
  for (const [before, after] of [
    ["root='examples/vnext/coffee-holdout-full-attempt'", "root='" + candidate + "'"],
    ["'--target','nestjs'", "'--target','" + target + "'"],
    [".namespace,'CoffeeFullAttempt'", ".namespace,'CoffeePartial'"],
    ["headers:{authorization:auth,", "headers:{connection:'close',authorization:auth,"]
  ]) {
    assert.equal(bound.split(before).length, 2, 'Unexpected harness binding: ' + before);
    bound = bound.replace(before, after);
  }
  const first = " await record('UC7.add'", last = " // Browser criteria intentionally";
  assert.ok(source.indexOf(first) >= 0 && source.indexOf(last) > source.indexOf(first));
  assert.equal(bound.slice(bound.indexOf(first), bound.indexOf(last)),
    source.slice(source.indexOf(first), source.indexOf(last)), 'Original API scenarios changed');
  return bound;
}
// Each marker is emitted only after the named browser flow's assertions.
// Require a clean full probe exit too, including its cross-cutting checks.
const markers = {
  'UC1.menu': 'ok UC1 six actions open their forms and return to the menu',
  'UC2.form': 'ok UC2 selections added, one removed, amounts edited, invalid kept, created and returned',
  'UC3.form': 'ok UC3 multiple selection confirmed, stale deletion reported and refreshed, success returns',
  'UC4.form': 'ok UC4 prefilled composition, invalid edit stayed, stale edit refused, ingredient and amounts updated and returned',
  'UC5.form': 'ok UC5 amounts shown, invalid kept, inventory added and returned',
  'UC6.form': 'ok UC6 refusal refunds and stays, success shows change and returns',
  'UC7.form': 'ok UC7 repeated ingredient creation, invalid input kept in form, return to menu'
};
assert.deepEqual(Object.keys(markers).sort(), criteria.filter(c => c.channel === 'browser').map(c => c.id).sort());
const results = {
  engine, candidate, scope: 'CoffeeMaker original 30 source-derived groups; S29 browser witness, not upstream instructor tests',
  inputs: Object.fromEntries([rubric, apiSource, browserSource, candidate + '/contracts/main.tsp', candidate + '/tspconfig.yaml'].map(p => [p, sha256(p)])),
  targets: {}, fullSystem: 'NOT_APPROVED', executionScope: targetArg ? 'single-target' : 'both-targets'
};
const save = () => writeFileSync(join(root, 'coffee-common.json'), JSON.stringify(results, null, 2) + '\n');
function run(cmd, args, log, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 1800000, maxBuffer: 32 * 1024 * 1024, ...opts });
  writeFileSync(log, (r.stdout || '') + '\n--- stderr ---\n' + (r.stderr || ''));
  return { exit: r.status, signal: r.signal, error: r.error?.message ?? null, stdout: r.stdout || '' };
}
for (const target of targets) {
  clean();
  const work = join(root, target), shots = join(work, 'screenshots');
  // Keep compiled application/dependencies out of the evidence artifact.
  const scratch = mkdtempSync(join(tmpdir(), 'pia-coffee-common-'));
  const app = join(scratch, 'app');
  mkdirSync(shots, { recursive: true });
  const report = results.targets[target] = {
    criteria: criteria.map(c => ({ ...c, status: 'NOT_RUN' })), fullSystem: 'NOT_APPROVED'
  };
  save();
  try {
    // API harness builds the candidate once and owns its disposable DB.
    const api = run(process.execPath, ['--input-type=module', '-', app, work],
      join(work, 'api.log'), { input: bindApi(target) });
    report.apiProcess = { exit: api.exit, signal: api.signal, error: api.error };
    const apiReport = join(work, 'coffee-complete.json');
    if (existsSync(apiReport)) {
      const actual = json(apiReport).criteria;
      assert.deepEqual(actual.map(({id, channel, intent, source, sourceSha256}) => ({id, channel, intent, source, sourceSha256})),
        criteria.map(({id, channel, intent, source, sourceSha256}) => ({id, channel, intent, source, sourceSha256})), 'Acceptance rubric drift');
      for (const row of report.criteria.filter(c => c.channel === 'api')) {
        const observed = actual.find(c => c.id === row.id);
        assert.ok(['PASS','FAIL','NOT_RUN','BLOCKED_BUILD'].includes(observed.status));
        row.status = observed.status;
        if (observed.reason) row.reason = observed.reason;
      }
    }
    const ir = join(app, 'protocolia-contract-ir.json');
    if (api.exit !== 0 || !existsSync(ir)) {
      report.blocker = 'API harness did not finish cleanly or generated candidate missing; browser not run';
      continue;
    }
    report.generatedIrSha256 = sha256(ir);
    const metadata = json(join(app, 'protocolia-build.json'));
    assert.equal(metadata.target, target);
    assert.equal(metadata.irSha256, report.generatedIrSha256);
    const tasks = json(ir).operations.filter(o=>o.uiTask).map(o=>o.uiTask.label).sort();
    assert.deepEqual(tasks, ['Agregar ingrediente','Agregar inventario','Agregar receta','Editar receta','Eliminar recetas','Preparar bebida'].sort(), 'All six original tasks must be declared');
    // Reuse exact generated sources, with a new isolated browser database.
    const browser = run(process.execPath, [browserSource, app, target], join(work, 'browser.log'),
      { env: { ...process.env, TASK_MENU_SHOTS: shots } });
    report.browserProcess = { exit: browser.exit, signal: browser.signal, error: browser.error };
    const lines = browser.stdout.split(/\r?\n/);
    const summaries = lines.filter(l => l.startsWith('TASK_MENU_PASS '));
    const summary = summaries.length === 1 ? JSON.parse(summaries[0].slice('TASK_MENU_PASS '.length)) : null;
    report.browserSummary = summary;
    assert.equal(sha256(ir), report.generatedIrSha256, 'Generated IR changed between channels');
    if (browser.exit === 0 && summary?.target === target && summary.domain === 'coffee' &&
        Object.values(markers).every(m => lines.filter(l => l === m).length === 1)) {
      for (const row of report.criteria.filter(c => c.channel === 'browser')) {
        row.status = 'PASS'; row.evidence = markers[row.id];
      }
    } else report.blocker = 'Browser witness incomplete; see browser.log and screenshots; no inferred PASS';
    report.fullSystem = report.criteria.every(c => c.status === 'PASS') ? 'APPROVED' : 'NOT_APPROVED';
  } catch (error) {
    report.blocker = String(error.message);
  } finally {
    report.counts = Object.fromEntries(['PASS','FAIL','NOT_RUN','BLOCKED_BUILD'].map(s => [s, report.criteria.filter(c => c.status === s).length]));
    save();
    rmSync(scratch, {recursive:true, force:true});
    console.log('COFFEE_COMMON_TARGET ' + JSON.stringify({target, counts: report.counts, fullSystem: report.fullSystem, blocker: report.blocker}));
  }
}
clean();
const passed = targets.every(t => results.targets[t]?.fullSystem === 'APPROVED');
results.fullSystem = targetArg ? 'REQUIRES_BOTH_TARGETS' : passed ? 'APPROVED' : 'NOT_APPROVED';
results.executionStatus = passed ? 'PASS' : 'FAIL';
save();
console.log('COFFEE_COMMON ' + JSON.stringify({engine, executionScope: results.executionScope, executionStatus: results.executionStatus, fullSystem: results.fullSystem, report: join(root, 'coffee-common.json')}));
if (!passed) process.exitCode = 1;

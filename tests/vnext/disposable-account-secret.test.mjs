import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// An application with accounts refuses to start without a signing secret of at
// least 32 characters. Every disposable copy the CLI starts (app:test, the
// runtime stage and the recovery drill) gets a fresh one of its own, never the
// live secret, or the rehearsal cannot start such an application at all.
for (const [file, pattern] of [
  ['packages/cli/compose.mjs', /PROTOCOLIA_ACCOUNT_SECRET:randomBytes\(32\)\.toString\("hex"\)/],
  ['packages/cli/runtime-stage.mjs', /PROTOCOLIA_ACCOUNT_SECRET:randomBytes\(32\)\.toString\("hex"\)/],
  ['packages/cli/cutover-recovery.mjs', /"PROTOCOLIA_ACCOUNT_SECRET="\+randomBytes\(32\)\.toString\("hex"\)/],
]) {
  test(file + ' gives its disposable application its own account secret', () => {
    const source = readFileSync(file, 'utf8');
    assert.match(source, pattern);
    assert.doesNotMatch(source, /process\.env\.PROTOCOLIA_ACCOUNT_SECRET/);
  });
}

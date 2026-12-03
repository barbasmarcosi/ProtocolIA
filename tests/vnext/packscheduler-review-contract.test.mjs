import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

test('enrollment review preserves course identity and separates waiting from admission', () => {
  const output = mkdtempSync(join(tmpdir(), 'packscheduler-review-'));
  try {
    const run = spawnSync('node_modules/.bin/tsp', [
      'compile', 'examples/vnext/packscheduler-context', '--output-dir', output
    ], {encoding: 'utf8', timeout: 30000});
    assert.equal(run.status, 0, run.stdout + run.stderr);
    const api = JSON.parse(readFileSync(join(output, '@typespec/openapi3/openapi.json')));
    const schemas = api.components.schemas;
    const deref = schema => schema.$ref ? schemas[schema.$ref.split('/').at(-1)] : schema;
    const enroll = api.paths['/api/me/enrollments'].post;
    const input = deref(enroll.requestBody.content['application/json'].schema);
    assert.deepEqual(input.required.toSorted(), ['name', 'section']);
    assert.deepEqual(Object.keys(input.properties).toSorted(), ['name', 'section']);
    const name = deref(input.properties.name);
    const section = deref(input.properties.section);
    assert.equal(section.type, 'string'); // Leading zeroes are significant.
    assert.match('007', new RegExp(section.pattern));
    assert.doesNotMatch('7', new RegExp(section.pattern));
    assert.match('CSC217', new RegExp(name.pattern));
    assert.doesNotMatch('CSC 217', new RegExp(name.pattern));
    assert.equal(name.maxLength, 8);
    const response = deref(enroll.responses['201'].content['application/json'].schema);
    assert.deepEqual(deref(response.properties.state).enum.toSorted(), ['enrolled', 'waitlisted']);
    for (const code of ['400', '401', '403', '404', '409']) assert.ok(enroll.responses[code]);
    const withdraw = api.paths['/api/me/enrollments/{name}/{section}'].delete;
    assert.equal(withdraw.requestBody, undefined);
    assert.equal(withdraw.responses['204'].content, undefined);
    assert.deepEqual(withdraw.parameters.map(p => p.name).toSorted(), ['name', 'section']);
    // This asserts transport structure only, not authentication or runtime rejection.
  } finally {
    rmSync(output, {recursive: true, force: true});
  }
});

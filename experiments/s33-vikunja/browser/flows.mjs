// S33 browser flows G01–G09: frozen journeys and end-state checks.
//
// A flow drives the system's own web UI through an adapter (adapters/<system>.mjs) and then
// checks the end state through the system's HTTP API. The journeys, the seeding and the
// end-state checks below are frozen with the scenario suite. An adapter only binds the abstract
// UI actions to that UI's controls (locators, clicks, typing); it makes no API calls. A UI that
// offers no way to do an action throws NotAvailable, and the flow fails.
//
// Usage: node flows.mjs <system> <ui-base> <api-base> <out.json> [G01,G02,…]

import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const require = createRequire('/home/claude/s33/vikunja/frontend/package.json');
const {chromium} = require('@playwright/test');

export class NotAvailable extends Error {}

const PW = 's33-Pass-1234';

async function api(base, method, path, body, token) {
  const headers = {'Content-Type': 'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const r = await fetch(base + path, {method, headers, body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return {status: r.status, body: json};
}

async function account(base, name) {
  const r1 = await api(base, 'POST', '/register', {username: name, email: name + '@example.test', password: PW});
  const r2 = await api(base, 'POST', '/login', {username: name, password: PW});
  if (r2.status !== 200) throw new Error(`seed login ${name}: ${r2.status}`);
  return {username: name, token: r2.body.token, id: r1.body && r1.body.id};
}

function check(list, name, ok, detail) {
  list.push({name, ok: !!ok, detail: detail === undefined ? undefined : String(detail).slice(0, 300)});
}

const projectByTitle = async (A, u, title, q = '') =>
  ((await api(A, 'GET', '/projects' + q, undefined, u.token)).body || []).find(p => p.title === title);

export const FLOWS = {
  // G01 Register, log in and log out through the UI.
  async G01({ui, A, S, checks}) {
    const name = `g01${S}`;
    await ui.register(name, name + '@example.test', PW);
    check(checks, 'registered user can log in by API', (await api(A, 'POST', '/login', {username: name, password: PW})).status === 200);
    await ui.logout();
    check(checks, 'after logout the UI asks for a login', await ui.isLoggedOut());
    await ui.login(name, PW);
    check(checks, 'after login the UI is signed in', !(await ui.isLoggedOut()));
  },

  // G02 Create, rename, archive, unarchive and delete a project through the UI.
  async G02({ui, A, S, checks}) {
    const u = await account(A, `g02${S}`);
    await ui.login(u.username, PW);
    const title = `G02 project ${S}`;
    await ui.createProject(title);
    const p = await projectByTitle(A, u, title);
    check(checks, 'project exists after create', p);
    if (!p) return;
    await ui.renameProject(p.id, title + ' renamed');
    const p2 = (await api(A, 'GET', `/projects/${p.id}`, undefined, u.token)).body;
    check(checks, 'project renamed', p2 && p2.title === title + ' renamed', p2 && p2.title);
    await ui.archiveProject(p.id);
    const p3 = (await api(A, 'GET', `/projects/${p.id}`, undefined, u.token)).body;
    check(checks, 'project archived', p3 && p3.is_archived === true);
    await ui.unarchiveProject(p.id);
    const p4 = (await api(A, 'GET', `/projects/${p.id}`, undefined, u.token)).body;
    check(checks, 'project unarchived', p4 && p4.is_archived === false);
    await ui.deleteProject(p.id);
    check(checks, 'project deleted', (await api(A, 'GET', `/projects/${p.id}`, undefined, u.token)).status === 404);
  },

  // G03 Create a task, mark it done, set priority, due date, assignee and label through the UI.
  async G03({ui, A, S, checks}) {
    const u = await account(A, `g03a${S}`), v = await account(A, `g03b${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G03 ${S}`}, u.token)).body;
    await api(A, 'PUT', `/projects/${p.id}/users`, {username: v.username, permission: 1}, u.token);
    await ui.login(u.username, PW);
    const title = `G03 task ${S}`;
    await ui.addTask(p.id, title);
    const list = (await api(A, 'GET', `/tasks?filter=${encodeURIComponent('project = ' + p.id)}`, undefined, u.token)).body || [];
    const t = list.find(x => x.title === title);
    check(checks, 'task created', t);
    if (!t) return;
    await ui.openTask(t.id);
    await ui.setPriority(4);
    await ui.setDueDateTomorrow();
    await ui.addNewLabel(`g03label${S}`);
    await ui.assign(v.username);
    await ui.markDone();
    const t2 = (await api(A, 'GET', `/tasks/${t.id}`, undefined, u.token)).body;
    check(checks, 'priority 4', t2.priority === 4, t2.priority);
    check(checks, 'due date set', t2.due_date && !String(t2.due_date).startsWith('0001'), t2.due_date);
    check(checks, 'label attached', (t2.labels || []).some(l => l.title === `g03label${S}`));
    check(checks, 'user assigned', (t2.assignees || []).some(a => a.username === v.username));
    check(checks, 'task done', t2.done === true);
  },

  // G04 List view shows a project's tasks and paginates over 50.
  async G04({ui, A, S, checks}) {
    const u = await account(A, `g04${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G04 ${S}`}, u.token)).body;
    for (let i = 1; i <= 55; i++) await api(A, 'PUT', `/projects/${p.id}/tasks`, {title: `G04 t${String(i).padStart(2, '0')}`}, u.token);
    await ui.login(u.username, PW);
    const first = await ui.listTaskTitles(p.id);
    check(checks, 'first page shows 50 tasks', first.length === 50, first.length);
    const second = await ui.nextPage();
    check(checks, 'second page shows the other 5', second.length === 5, second.length);
    const all = new Set([...first, ...second]);
    check(checks, 'all 55 tasks reachable, none twice', all.size === 55, all.size);
  },

  // G05 Kanban view shows buckets and moves tasks between them.
  async G05({ui, A, S, checks}) {
    const u = await account(A, `g05${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G05 ${S}`}, u.token)).body;
    const t = (await api(A, 'PUT', `/projects/${p.id}/tasks`, {title: `G05 card ${S}`}, u.token)).body;
    await ui.login(u.username, PW);
    const buckets = await ui.kanbanBuckets(p.id);
    check(checks, 'kanban shows at least two buckets', buckets.length >= 2, buckets.join('|'));
    await ui.kanbanMove(p.id, t.title, buckets[buckets.length - 1]);
    const t2 = (await api(A, 'GET', `/tasks/${t.id}`, undefined, u.token)).body;
    check(checks, 'task moved into the last bucket (done)', t2.done === true, JSON.stringify({done: t2.done, bucket: t2.bucket_id}));
  },

  // G06 Filter tasks through the UI and keep the filter after reload.
  async G06({ui, A, S, checks}) {
    const u = await account(A, `g06${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G06 ${S}`}, u.token)).body;
    for (const [n, pr] of [['low', 1], ['mid', 3], ['high', 4], ['top', 5]]) await api(A, 'PUT', `/projects/${p.id}/tasks`, {title: `G06 ${n}`, priority: pr}, u.token);
    await ui.login(u.username, PW);
    const want = ['G06 high', 'G06 top'];
    const got = (await ui.filterList(p.id, 'priority >= 4')).sort();
    check(checks, 'filter shows only matching tasks', JSON.stringify(got) === JSON.stringify(want), got.join('|'));
    const again = (await ui.reloadTitles()).sort();
    check(checks, 'filter kept after reload', JSON.stringify(again) === JSON.stringify(want), again.join('|'));
  },

  // G07 Create a team, add a member and share a project with it through the UI.
  async G07({ui, A, S, checks}) {
    const u = await account(A, `g07a${S}`), v = await account(A, `g07b${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G07 ${S}`}, u.token)).body;
    await ui.login(u.username, PW);
    const team = `G07 team ${S}`;
    await ui.createTeam(team);
    const t = ((await api(A, 'GET', '/teams', undefined, u.token)).body || []).find(x => x.name === team);
    check(checks, 'team created', t);
    if (!t) return;
    await ui.addTeamMember(t.id, v.username);
    const t2 = (await api(A, 'GET', `/teams/${t.id}`, undefined, u.token)).body;
    check(checks, 'member added', (t2.members || []).some(m => m.username === v.username));
    await ui.shareProjectWithTeam(p.id, team);
    const shares = (await api(A, 'GET', `/projects/${p.id}/teams`, undefined, u.token)).body || [];
    check(checks, 'project shared with the team', shares.some(s => s.name === team || s.id === t.id));
    check(checks, 'member reaches the project', (await api(A, 'GET', `/projects/${p.id}`, undefined, v.token)).status === 200);
  },

  // G08 A read-only sharee sees no editing controls.
  async G08({ui, A, S, checks}) {
    const u = await account(A, `g08a${S}`), v = await account(A, `g08b${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G08 ${S}`}, u.token)).body;
    const t = (await api(A, 'PUT', `/projects/${p.id}/tasks`, {title: `G08 task ${S}`}, u.token)).body;
    await api(A, 'PUT', `/projects/${p.id}/users`, {username: v.username, permission: 0}, u.token);
    await ui.login(v.username, PW);
    const seen = await ui.listTaskTitles(p.id);
    check(checks, 'read-only sharee sees the task', seen.includes(t.title), seen.join('|'));
    check(checks, 'no control to add a task', !(await ui.canAddTask(p.id)));
    check(checks, 'no control to edit the task', !(await ui.canEditTask(t.id)));
  },

  // G09 Comment on a task through the UI.
  async G09({ui, A, S, checks}) {
    const u = await account(A, `g09${S}`);
    const p = (await api(A, 'PUT', '/projects', {title: `G09 ${S}`}, u.token)).body;
    const t = (await api(A, 'PUT', `/projects/${p.id}/tasks`, {title: `G09 task ${S}`}, u.token)).body;
    await ui.login(u.username, PW);
    await ui.openTask(t.id);
    await ui.comment(`G09 comment ${S}`);
    const cs = (await api(A, 'GET', `/tasks/${t.id}/comments`, undefined, u.token)).body || [];
    check(checks, 'comment stored', cs.some(c => String(c.comment).includes(`G09 comment ${S}`)), JSON.stringify(cs).slice(0, 200));
  },
};

async function main() {
  const [system, uiBase, apiBase, out, only] = process.argv.slice(2);
  const {makeAdapter} = await import(`./adapters/${system.split('-')[0]}.mjs`);
  const browser = await chromium.launch({executablePath: process.env.S33_CHROME || '/home/claude/pwb/ms-playwright/chromium-1194/chrome-linux/chrome'});
  const S = randomBytes(3).toString('hex');
  const results = {system, uiBase, apiBase, started: new Date().toISOString(), flows: {}};
  for (const [id, flow] of Object.entries(FLOWS)) {
    if (only && !only.split(',').includes(id)) continue;
    const context = await browser.newContext({viewport: {width: 1400, height: 1000}});
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const raw = makeAdapter(page, uiBase, NotAvailable);
    let step = '';
    const ui = new Proxy(raw, {get: (o, k) => typeof o[k] === 'function' ? (...a) => { step = String(k); return o[k](...a); } : o[k]});
    const checks = [];
    const t0 = Date.now();
    let error = null;
    try {
      await flow({ui, A: apiBase, S, checks});
    } catch (e) {
      error = (e instanceof NotAvailable ? 'NOT_AVAILABLE: ' : '') + `[${step}] ` + String(e.message || e).split('\n')[0].slice(0, 300);
    }
    const pass = !error && checks.length > 0 && checks.every(c => c.ok);
    results.flows[id] = {pass, error, checks, ms: Date.now() - t0};
    console.log(id, pass ? 'PASS' : 'FAIL', error || '', checks.filter(c => !c.ok).map(c => c.name).join('; '));
    await context.close();
  }
  await browser.close();
  writeFileSync(out, JSON.stringify(results, null, 1));
}

if (import.meta.url === `file://${process.argv[1]}`) await main();

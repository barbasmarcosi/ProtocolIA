#!/usr/bin/env python3
"""S33 diagnostic-variant runtime probe. Evidence for the root-cause analysis only:
it targets the diagnostic contract's own routes, so it is never part of M1-M8."""
import json, sys, time, urllib.request, urllib.error, uuid
base, out = sys.argv[1], sys.argv[2]
log = []
def r(method, path, body=None, tok=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(base + path, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if tok: req.add_header('Authorization', 'Bearer ' + tok)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            code, raw = resp.status, resp.read()
    except urllib.error.HTTPError as e:
        code, raw = e.code, e.read()
    try: payload = json.loads(raw) if raw else None
    except ValueError: payload = raw.decode(errors='replace')[:300]
    return code, payload
checks = []
def check(cid, desc, ok, got):
    checks.append({'id': cid, 'desc': desc, 'pass': bool(ok), 'got': got})
sfx = uuid.uuid4().hex[:8]
def account(n):
    u = f'{n}{sfx}'
    c, b = r('POST', '/api/v1/register', {'username': u, 'email': f'{u}@example.test', 'password': 'correct-horse-9'})
    check(f'reg-{n}', 'register returns 201', c == 201, [c, b])
    c, b = r('POST', '/api/v1/login', {'username': u, 'password': 'correct-horse-9'})
    check(f'login-{n}', 'login returns a token', c == 200 and isinstance(b, dict) and b.get('token'), [c, b if c != 200 else '<token>'])
    return (b or {}).get('token') if isinstance(b, dict) else None
a, b_ = account('alice'), account('bob')
c, me = r('GET', '/api/v1/user', tok=a); check('me', 'current user is alice', c == 200 and me.get('username', '').startswith('alice'), [c, me])
c, p = r('POST', '/api/v1/projects', {'title': 'Alpha', 'is_archived': False}, a); check('p-create', 'create project 201', c == 201, [c, p])
pid = p.get('id') if isinstance(p, dict) else None
c, x = r('GET', f'/api/v1/projects/{pid}', tok=b_); check('p-iso', 'bob cannot read alice project', c in (403, 404), [c, x])
c, x = r('GET', '/api/v1/projects', tok=b_); items = (x or {}).get('content', []) if isinstance(x, dict) else []
check('p-list-iso', 'bob list excludes alice project', c == 200 and all(i.get('id') != pid for i in items), [c, len(items)])
c, x = r('PUT', f'/api/v1/projects/{pid}', {'title': 'Alpha 2'}, a); check('p-rename', 'rename', c == 200 and x.get('title') == 'Alpha 2', [c, x])
c, x = r('PUT', f'/api/v1/projects/{pid}', {'title': 'pwn'}, b_); check('p-rename-iso', 'bob cannot rename', c in (403, 404), [c, x])
c, x = r('POST', f'/api/v1/projects/{pid}/archive', tok=a); check('p-archive', 'archive', c == 200 and x.get('is_archived') is True, [c, x])
c, x = r('POST', f'/api/v1/projects/{pid}/archive', tok=a); check('p-archive-twice', 'second archive refused 409', c == 409, [c, x])
c, x = r('POST', f'/api/v1/projects/{pid}/unarchive', tok=a); check('p-unarchive', 'unarchive', c == 200 and x.get('is_archived') is False, [c, x])
c, t = r('POST', '/api/v1/tasks', {'project_id': pid, 'title': 'T1', 'done': False, 'priority': 3}, a); check('t-create', 'create task 201', c == 201, [c, t])
tid = t.get('id') if isinstance(t, dict) else None
c, x = r('POST', '/api/v1/tasks', {'project_id': pid, 'title': 'intrusion', 'done': False}, b_)
check('t-cross-project', 'bob cannot add a task to alice project (Vikunja invariant B/D)', c in (403, 404), [c, x])
c, x = r('POST', '/api/v1/tasks', {'project_id': 999999, 'title': 'dangling', 'done': False}, a)
check('t-dangling', 'task in a missing project refused', c in (400, 404, 409), [c, x])
c, x = r('POST', '/api/v1/tasks', {'project_id': pid, 'title': 'bad', 'done': False, 'priority': 9}, a); check('t-prio-range', 'priority 9 refused', c == 400, [c, x])
c, x = r('POST', f'/api/v1/tasks/{tid}/done', tok=a); check('t-done', 'mark done', c == 200 and x.get('done') is True, [c, x])
c, x = r('GET', f'/api/v1/tasks/{tid}', tok=b_); check('t-iso', 'bob cannot read alice task', c in (403, 404), [c, x])
c, l = r('POST', '/api/v1/labels', {'title': 'urgent', 'hex_color': 'ff0000'}, a); check('l-create', 'label 201', c == 201, [c, l])
lid = l.get('id') if isinstance(l, dict) else None
c, x = r('DELETE', f'/api/v1/labels/{lid}', tok=b_); check('l-del-iso', 'bob cannot delete alice label', c in (403, 404), [c, x])
c, x = r('DELETE', f'/api/v1/labels/{lid}', tok=a); check('l-del', 'alice deletes label 204', c == 204, [c, x])
c, tm = r('POST', '/api/v1/teams', {'name': 'Core'}, a); check('team-create', 'team 201', c == 201, [c, tm])
c, x = r('DELETE', f'/api/v1/projects/{pid}', tok=a); check('p-delete', 'delete project 204', c == 204, [c, x])
c, x = r('GET', f'/api/v1/tasks/{tid}', tok=a)
check('t-after-project-delete', 'task of a deleted project is gone (Vikunja deletes tasks with the project)', c == 404, [c, x])
c, x = r('GET', '/api/v1/tasks', tok='not-a-token'); check('auth-bad-token', 'bad token refused 401', c == 401, [c, x])
json.dump({'base': base, 'checks': checks, 'passed': sum(1 for c in checks if c['pass']), 'total': len(checks),
           'at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}, open(out, 'w'), indent=1)
print(f"{sum(1 for c in checks if c['pass'])}/{len(checks)}", ' '.join(c['id'] for c in checks if not c['pass']))

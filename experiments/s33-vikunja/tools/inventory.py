#!/usr/bin/env python3
"""S33 inventory: one row per HTTP operation of Vikunja v1.0.0's swagger.json.

Usage: python3 -I inventory.py <path to pkg/swagger/swagger.json> <out dir>
The rules below were fixed in the preregistration (S33.md) before any
contract was written; they are mechanical so that the inventory can be
re-derived from the pinned source.
"""
import hashlib, json, re, sys

SRC, OUT = sys.argv[1], sys.argv[2]
raw = open(SRC, 'rb').read()
spec = json.loads(raw)
defs = spec['definitions']
METHODS = ('get', 'post', 'put', 'delete', 'patch')

# R-SCOPE: an operation is EXTERNAL when its documented function needs a
# third-party service or credentials issued by one. Everything else is LOCAL.
EXTERNAL = {
    ('POST', '/auth/openid/{provider}/callback'): 'OpenID Connect identity provider',
    ('GET', '/backgrounds/unsplash/image/{image}'): 'Unsplash API',
    ('GET', '/backgrounds/unsplash/image/{image}/thumb'): 'Unsplash API',
    ('GET', '/backgrounds/unsplash/search'): 'Unsplash API',
    ('POST', '/projects/{id}/backgrounds/unsplash'): 'Unsplash API',
    ('GET', '/migration/microsoft-todo/auth'): 'Microsoft To Do OAuth application',
    ('POST', '/migration/microsoft-todo/migrate'): 'Microsoft To Do API',
    ('GET', '/migration/todoist/auth'): 'Todoist OAuth application',
    ('POST', '/migration/todoist/migrate'): 'Todoist API',
    ('GET', '/migration/trello/auth'): 'Trello OAuth application',
    ('POST', '/migration/trello/migrate'): 'Trello API',
}

# R-AREA: functional area of the mandate (A-F) or "other", by path only.
def area(method, path, tag):
    p = path
    if p.startswith(('/login', '/register', '/user', '/users', '/auth', '/tokens', '/teams', '/shares')) or '/users' in p or '/teams' in p or '/shares' in p or p.endswith('/projectusers') or p == '/{username}/avatar':
        return 'A'
    if p.startswith('/filters') or (p in ('/tasks', '/projects/{id}/views/{view}/tasks') and method == 'GET'):
        return 'E'
    if '/relations' in p:
        return 'D'
    if p.startswith('/tasks') or p.endswith('/tasks') or '/buckets/{bucket}/tasks' in p:
        return 'C'
    if p.startswith('/projects') or p.startswith('/labels') is False and p.startswith('/projects'):
        return 'B'
    if p.startswith('/labels'):
        return 'C'
    return 'other'

# R-WRITABLE: a body property is client-writable unless it is the record id or
# its description says that the server controls it. Principal-derived
# properties (the creator, owner, author or sharer of the record) are listed
# apart: the source sets them from the signed-in user, and a contract must not
# take them from the client.
READONLY = re.compile(r"cannot change this value|read-?only|system-controlled|can only read this property|only (be )?present when|will only be populated|calculated per|cannot be set", re.I)
PRINCIPAL = {'created_by', 'owner', 'author', 'shared_by', 'user'}

def resolve(ref):
    return defs[ref.split('/')[-1]]

def body_fields(schema):
    if '$ref' not in schema:
        return None, [], [], []
    name = schema['$ref'].split('/')[-1]
    props = resolve(schema['$ref']).get('properties', {})
    writable, readonly, principal = [], [], []
    for k, v in props.items():
        desc = v.get('description', '')
        if k == 'id' or READONLY.search(desc) or v.get('readOnly'):
            readonly.append(k)
        elif k in PRINCIPAL:
            principal.append(k)
        else:
            writable.append(k)
    return name, writable, readonly, principal

rows = []
for path, item in sorted(spec['paths'].items()):
    for m in METHODS:
        if m not in item:
            continue
        o = item[m]
        M = m.upper()
        params = [{'in': p['in'], 'name': p['name'], 'required': bool(p.get('required')), 'type': p.get('type')} for p in o.get('parameters', []) if p['in'] != 'body']
        body = next((p for p in o.get('parameters', []) if p['in'] == 'body'), None)
        bname, writable, readonly, principal = body_fields(body['schema']) if body else (None, [], [], [])
        responses = {code: (r.get('schema', {}).get('$ref', '') or r.get('schema', {}).get('type', '')).split('/')[-1] for code, r in o.get('responses', {}).items()}
        rows.append({
            'method': M, 'path': path, 'tag': (o.get('tags') or ['-'])[0],
            'summary': o.get('summary', ''), 'secured': bool(o.get('security')),
            'consumes': o.get('consumes', spec.get('consumes', [])),
            'produces': o.get('produces', spec.get('produces', [])),
            'params': params, 'body': bname, 'bodyRequired': bool(body and body.get('required')),
            'writable': writable, 'serverFields': readonly, 'principalFields': principal,
            'responses': responses,
            'scope': 'EXTERNAL' if (M, path) in EXTERNAL else 'LOCAL',
            'externalService': EXTERNAL.get((M, path)),
            'area': area(M, path, (o.get('tags') or ['-'])[0]),
        })
for i, r in enumerate(rows, 1):
    r['id'] = f'OP{i:03d}'

summary = {
    'source': 'pkg/swagger/swagger.json', 'sha256': hashlib.sha256(raw).hexdigest(),
    'paths': len(spec['paths']), 'operations': len(rows),
    'local': sum(r['scope'] == 'LOCAL' for r in rows), 'external': sum(r['scope'] == 'EXTERNAL' for r in rows),
    'byArea': {a: sum(r['area'] == a for r in rows) for a in sorted({r['area'] for r in rows})},
}
json.dump({'summary': summary, 'operations': rows}, open(f'{OUT}/inventory.json', 'w'), indent=1)
with open(f'{OUT}/INVENTORY.md', 'w') as f:
    f.write('# S33 operation inventory (generated by tools/inventory.py)\n\n')
    f.write(f"Source `pkg/swagger/swagger.json` SHA-256 `{summary['sha256']}`: {summary['paths']} paths, {summary['operations']} operations; {summary['local']} LOCAL, {summary['external']} EXTERNAL.\n\n")
    f.write('| Id | Method | Path | Area | Scope | Body | Client-writable body fields |\n|---|---|---|---|---|---|---|\n')
    for r in rows:
        f.write(f"| {r['id']} | {r['method']} | `{r['path']}` | {r['area']} | {r['scope']}{' ('+r['externalService']+')' if r['externalService'] else ''} | {r['body'] or ''} | {', '.join(r['writable'])} |\n")
print(json.dumps(summary))

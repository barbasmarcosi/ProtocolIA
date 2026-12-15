# S32 — selection record

Step 2 of [S32](S32.md). Produced on 2026-12-15 from EMB `v5.0.0` (`1e2e81279c60b5b095d6524a66e0d192c39705eb`), the highest release tag that day, and `CRITERIA_SHA` `79dd9fab585ca054411e73af4605805013cd0ec2` (the merge of PR #393).

## Result
- E1–E4 left 3 systems, sorted by lower-cased name: Blog, CatWatch, Spring PetClinic REST.
- `h = 93cb5fd254fd174a1b924d6b3cd32f90754fb9e6ea1932d64a145efd04907b95`; `int(h[0:16], 16) mod 3 = 0`.
- Walk: index 0 is **Blog**. It passes E5 (starts with MySQL only; no API key, paid service or external account in its README, `application.yml` or `docker-compose.yml`), E6 (the bundled SQL seeds only the two roles) and E7 (AGPL-3.0 `LICENSE` in its directory; EMB lists AGPL). No system was skipped.
- **S32 is Blog**: EMB directory `jdk_8_maven/cs/rest/original/blogapi`, upstream <https://github.com/osopromadze/Spring-Boot-Blog-REST-API>, 52 endpoints in the catalog, MySQL in the original.

Blog is a blog API (posts, comments, users and similar resources). It is not a RealWorld/Conduit implementation, so E3 does not exclude it, but its domain overlaps RealWorld's articles and comments. That overlap is noted here because it can make the first run easier than a domain the engine has never met.

## Deviation from S32.md
S32.md said the record would go in `s32-selection.json`. The CI selector treats any `.json` under this folder as an executable fixture and would select the full suite for a record file, so the record is kept in this Markdown file instead. The change happened after `CRITERIA_SHA` was fixed and does not affect the draw.

Most catalog systems fail E1 because their schema is generated at runtime and no schema file is committed in their directory. E1 was applied as written; EMB's separate top-level `openapi/` folder is not the system's directory.

## Full record
```json
{
 "schema": 1,
 "step": "selection",
 "embTag": "v5.0.0",
 "embCommit": "1e2e81279c60b5b095d6524a66e0d192c39705eb",
 "criteriaSha": "79dd9fab585ca054411e73af4605805013cd0ec2",
 "hash": "93cb5fd254fd174a1b924d6b3cd32f90754fb9e6ea1932d64a145efd04907b95",
 "n": 3,
 "start": 0,
 "order": [
  "Blog",
  "CatWatch",
  "Spring PetClinic REST"
 ],
 "eligible": [
  {
   "name": "Blog",
   "dir": "jdk_8_maven/cs/rest/original/blogapi",
   "upstream": "https://github.com/osopromadze/Spring-Boot-Blog-REST-API",
   "endpoints": 52,
   "catalogDatabases": "MySQL",
   "schemaFiles": [
    "src/main/resources/static/blogapi.json"
   ],
   "relationalMarkers": [
    "mysql",
    "spring-boot-starter-data-jpa"
   ]
  },
  {
   "name": "CatWatch",
   "dir": "jdk_8_maven/cs/rest/original/catwatch",
   "upstream": "https://github.com/zalando-incubator/catwatch",
   "endpoints": 23,
   "catalogDatabases": "H2",
   "schemaFiles": [
    "catwatch-api/catwatch_rest_api.yaml"
   ],
   "relationalMarkers": [
    "com.h2database",
    "h2",
    "postgresql",
    "spring-boot-starter-data-jpa"
   ]
  },
  {
   "name": "Spring PetClinic REST",
   "dir": "jdk_17_maven/cs/rest/petclinic-rest",
   "upstream": "https://github.com/spring-petclinic/spring-petclinic-rest",
   "endpoints": 43,
   "catalogDatabases": "H2",
   "schemaFiles": [
    "src/main/resources/openapi.yml"
   ],
   "relationalMarkers": [
    "com.h2database",
    "h2",
    "hsqldb",
    "mysql",
    "postgresql",
    "spring-boot-starter-data-jpa"
   ]
  }
 ],
 "excluded": [
  {
   "name": "AdoptMe",
   "dir": "jdk_21_maven/cs/rest/adoptme",
   "endpoints": 14,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Arimaa",
   "dir": "jdk_21_maven/cs/rest/arimaa",
   "endpoints": 38,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "Bibliothek",
   "dir": "jdk_17_gradle/cs/rest/bibliothek",
   "endpoints": 8,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 8 outside 10-60"
   ]
  },
  {
   "name": "CommaFeed",
   "dir": "jdk_25_maven/cs/rest/commafeed",
   "endpoints": 44,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "CWA-Verification-Server",
   "dir": "jdk_11_maven/cs/rest/cwa-verification-server",
   "endpoints": 5,
   "excludedBy": [
    "E4: endpoints 5 outside 10-60"
   ]
  },
  {
   "name": "Digital Banking",
   "dir": "jdk_17_maven/cs/rest/digitalbanking",
   "endpoints": 55,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "ERC20 Rest Service",
   "dir": "jdk_8_gradle/cs/rest/erc20-rest-service",
   "endpoints": 13,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Familie Ba Sak",
   "dir": "jdk_17_maven/cs/rest/familie-ba-sak",
   "endpoints": 183,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 183 outside 10-60"
   ]
  },
  {
   "name": "Features-Service",
   "dir": "jdk_8_maven/cs/rest/original/features-service",
   "endpoints": 18,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "Flight Search API",
   "dir": "jdk_21_maven/cs/rest/flight-search-api",
   "endpoints": 40,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "GDPR-KV",
   "dir": "jdk_21_gradle/cs/rest/gdpr-kv",
   "endpoints": 7,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 7 outside 10-60"
   ]
  },
  {
   "name": "Genome Nexus",
   "dir": "jdk_8_maven/cs/rest-gui/genome-nexus",
   "endpoints": 23,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Gestao Hospital",
   "dir": "jdk_8_maven/cs/rest-gui/gestaohospital",
   "endpoints": 20,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Gravitee API Management - Management API",
   "dir": "jdk_21_maven/cs/rest/gravitee",
   "endpoints": 1007,
   "excludedBy": [
    "E4: endpoints 1007 outside 10-60"
   ]
  },
  {
   "name": "HTTP Patch Spring",
   "dir": "jdk_11_maven/cs/rest/http-patch-spring",
   "endpoints": 6,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 6 outside 10-60"
   ]
  },
  {
   "name": "Jasper",
   "dir": "jdk_25_maven/cs/rest/jasper",
   "endpoints": 61,
   "excludedBy": [
    "E4: endpoints 61 outside 10-60"
   ]
  },
  {
   "name": "Kafka REST Proxy",
   "dir": "jdk_17_maven/cs/rest/kafka-rest",
   "endpoints": 50,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "JoinUs",
   "dir": "jdk_21_maven/cs/rest/joinus",
   "endpoints": 37,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Komga",
   "dir": "jdk_17_gradle/cs/rest/komga",
   "endpoints": 174,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 174 outside 10-60"
   ]
  },
  {
   "name": "Languagetool",
   "dir": "jdk_8_maven/cs/rest/original/languagetool",
   "endpoints": 2,
   "excludedBy": [
    "E4: endpoints 2 outside 10-60"
   ]
  },
  {
   "name": "LoveMining",
   "dir": "jdk_21_maven/cs/rest/lovemining",
   "endpoints": 18,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Management API for Apache Cassandra",
   "dir": "jdk_11_maven/cs/rest/management-cassandra",
   "endpoints": 63,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 63 outside 10-60"
   ]
  },
  {
   "name": "Market",
   "dir": "jdk_11_maven/cs/rest-gui/market",
   "endpoints": 13,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "Microcks",
   "dir": "jdk_21_maven/cs/rest-gui/microcks",
   "endpoints": 88,
   "excludedBy": [
    "E4: endpoints 88 outside 10-60"
   ]
  },
  {
   "name": "Movies XML",
   "dir": "jdk_21_maven/cs/rest/movies-xml",
   "endpoints": 7,
   "excludedBy": [
    "E4: endpoints 7 outside 10-60"
   ]
  },
  {
   "name": "NCS",
   "dir": "jdk_8_maven/cs/rest/artificial/ncs",
   "endpoints": 6,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 6 outside 10-60"
   ]
  },
  {
   "name": "News",
   "dir": "jdk_8_maven/cs/rest/artificial/news",
   "endpoints": 7,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 7 outside 10-60"
   ]
  },
  {
   "name": "NoteBook Manager",
   "dir": "jdk_8_maven/cs/rest/original/notebook-manager",
   "endpoints": 5,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 5 outside 10-60"
   ]
  },
  {
   "name": "OCVN",
   "dir": "jdk_8_maven/cs/rest-gui/ocvn",
   "endpoints": 258,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 258 outside 10-60"
   ]
  },
  {
   "name": "Ohsome API",
   "dir": "jdk_17_maven/cs/rest/ohsome-api",
   "endpoints": 134,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 134 outside 10-60"
   ]
  },
  {
   "name": "Payments Public API",
   "dir": "jdk_11_maven/cs/rest/pay-publicapi",
   "endpoints": 16,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Person Controller",
   "dir": "jdk_21_maven/cs/rest/person-controller",
   "endpoints": 12,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "PN Paper Tracker",
   "dir": "jdk_21_maven/cs/rest/pn-paper-tracker",
   "endpoints": 8,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 8 outside 10-60"
   ]
  },
  {
   "name": "Project Tracking System",
   "dir": "jdk_11_maven/cs/rest/tracking-system",
   "endpoints": 67,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 67 outside 10-60"
   ]
  },
  {
   "name": "ProxyPrint",
   "dir": "jdk_8_maven/cs/rest/original/proxyprint",
   "endpoints": 115,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 115 outside 10-60"
   ]
  },
  {
   "name": "Quartz Manager",
   "dir": "jdk_11_maven/cs/rest-gui/quartz-manager",
   "endpoints": 11,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "Redis Sample",
   "dir": "jdk_21_maven/cs/rest/redis-sample",
   "endpoints": 4,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 4 outside 10-60"
   ]
  },
  {
   "name": "Reservations API",
   "dir": "jdk_11_gradle/cs/rest/reservations-api",
   "endpoints": 7,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 7 outside 10-60"
   ]
  },
  {
   "name": "Restcountries",
   "dir": "jdk_8_maven/cs/rest/original/restcountries",
   "endpoints": 22,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Scout-API",
   "dir": "jdk_8_maven/cs/rest/original/scout-api",
   "endpoints": 49,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "SCS",
   "dir": "jdk_8_maven/cs/rest/artificial/scs",
   "endpoints": 11,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Session Service",
   "dir": "jdk_8_maven/cs/rest/original/session-service",
   "endpoints": 8,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 8 outside 10-60"
   ]
  },
  {
   "name": "Spring-actuator-demo",
   "dir": "jdk_8_maven/cs/rest/original/spring-actuator-demo",
   "endpoints": 2,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 2 outside 10-60"
   ]
  },
  {
   "name": "Spring-batch-rest",
   "dir": "jdk_8_maven/cs/rest/original/spring-batch-rest",
   "endpoints": 5,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 5 outside 10-60"
   ]
  },
  {
   "name": "Spring Boot Restful API Example",
   "dir": "jdk_17_maven/cs/rest/spring-rest-example",
   "endpoints": 9,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 9 outside 10-60"
   ]
  },
  {
   "name": "Spring ECommerce",
   "dir": "jdk_8_maven/cs/rest/original/spring-ecommerce",
   "endpoints": 27,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Swagger Petstore",
   "dir": "jdk_8_maven/cs/rest/original/swagger-petstore",
   "endpoints": 19,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests"
   ]
  },
  {
   "name": "Testing System",
   "dir": "jdk_21_maven/cs/rest/testing-system",
   "endpoints": 11,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "Tiltaksgjennomføring",
   "dir": "jdk_17_maven/cs/rest/tiltaksgjennomforing",
   "endpoints": 79,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 79 outside 10-60"
   ]
  },
  {
   "name": "Traccar",
   "dir": "jdk_21_gradle/cs/rest/traccar",
   "endpoints": 117,
   "excludedBy": [
    "E4: endpoints 117 outside 10-60"
   ]
  },
  {
   "name": "User Management",
   "dir": "jdk_8_maven/cs/rest/original/user-management",
   "endpoints": 21,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory"
   ]
  },
  {
   "name": "WebGoat",
   "dir": "jdk_21_maven/cs/rest-gui/webgoat",
   "endpoints": 204,
   "excludedBy": [
    "E1: no OpenAPI/Swagger file in its directory",
    "E4: endpoints 204 outside 10-60"
   ]
  },
  {
   "name": "YouTubeMock",
   "dir": "jdk_8_maven/cs/rest/original/youtube-mock",
   "endpoints": 1,
   "excludedBy": [
    "E2: no relational driver or JPA in its build manifests",
    "E4: endpoints 1 outside 10-60"
   ]
  }
 ],
 "walk": [
  {
   "index": 0,
   "name": "Blog",
   "E5": "pass: starts with MySQL only; no API key, paid service or external account in its README, application.yml or docker-compose.yml",
   "E6": "pass: bundled SQL seeds only the two roles; no dataset import",
   "E7": "pass: AGPL-3.0 (LICENSE in its directory; EMB lists AGPL)"
  }
 ],
 "selected": {
  "name": "Blog",
  "catalogKey": "blogapi",
  "embDirectory": "jdk_8_maven/cs/rest/original/blogapi",
  "upstream": "https://github.com/osopromadze/Spring-Boot-Blog-REST-API",
  "catalogEndpoints": 52,
  "catalogDatabase": "MySQL"
 },
 "reproduce": "python3 -I s32-select.py EMB_CHECKOUT PROTOCOLIA_CHECKOUT CRITERIA_SHA EMB_TAG_COMMIT  (script below)"
}
```

## Selection script
Run outside the EMB checkout, with Python's isolated mode, on a clone of EMB at the tag and a clone of this repository that contains `CRITERIA_SHA`.
```python
import sys, re, os, json, hashlib, subprocess
emb, repo, criteria_sha, emb_sha = sys.argv[1:5]
readme = open(os.path.join(emb,'README.md'),encoding='utf-8').read()
sec = readme.split('### REST: Java/Kotlin (56)')[1].split('### GraphQL')[0]
entries=[]
for m in re.finditer(r'^\* \*\*(.+?)\*\*[^\[]*\[([^\]]+)\]\(([^)]+)\)(?:, from \[(https?://[^\]]+)\])?', sec, re.M):
    entries.append({'name':m.group(1),'dir':m.group(3),'upstream':m.group(4)})
assert len(entries)==56, len(entries)
# endpoints from table_wfd.md keyed by dir basename
tbl={}
for line in open(os.path.join(emb,'statistics/table_wfd.md'),encoding='utf-8'):
    c=[x.strip() for x in line.strip().split('|')][1:]
    if len(c)>=9 and c[0]=='REST':
        tbl[c[1].strip('_')]={'endpoints':int(c[4]),'databases':c[8]}
REL=re.compile(r'(com\.h2database|\bh2\b|hsqldb|derby|mysql|mariadb|postgresql|spring-boot-starter-data-jpa|hibernate-core|jakarta\.persistence|javax\.persistence)',re.I)
def schema_files(d):
    out=[]
    for root,_,files in os.walk(d):
        if '/target/' in root+'/' or '/build/' in root+'/' or '/node_modules/' in root+'/': continue
        for f in files:
            if not f.lower().endswith(('.json','.yaml','.yml')): continue
            p=os.path.join(root,f)
            try: txt=open(p,encoding='utf-8',errors='ignore').read()
            except: continue
            ok=False
            if f.lower().endswith('.json'):
                try:
                    o=json.loads(txt); ok=isinstance(o,dict) and ('openapi' in o or 'swagger' in o) and 'paths' in o
                except Exception: ok=False
            else:
                ok=bool(re.search(r'^["\']?(openapi|swagger)["\']?\s*:',txt,re.M) and re.search(r'^paths\s*:',txt,re.M))
            if ok: out.append(os.path.relpath(p,d))
    return sorted(out)
def manifests(d):
    out=[]
    for root,_,files in os.walk(d):
        if any(x in root for x in ('/target','/build/','/node_modules')): continue
        for f in files:
            if f in ('pom.xml','build.gradle','build.gradle.kts','package.json'): out.append(os.path.join(root,f))
    return out
rows=[]
for e in entries:
    d=os.path.join(emb,e['dir'])
    base=os.path.basename(e['dir'].rstrip('/'))
    r=dict(e, key=base)
    cands=[k for k in (base,'rest-'+base) if k in tbl] or [k for k in tbl if base.startswith(k) or k.startswith(base)]
    assert len(cands)==1,(base,cands)
    r['catalogKey']=cands[0]; t=tbl[cands[0]]
    r['endpoints']=t['endpoints'] if t else None
    r['catalogDatabases']=t['databases'] if t else None
    r['schemaFiles']=schema_files(d)
    rel=set()
    for mf in manifests(d):
        rel.update(x.lower() for x in REL.findall(open(mf,encoding='utf-8',errors='ignore').read()))
    r['relationalMarkers']=sorted(rel)
    hits=[]
    for pat in [x for x in [e['upstream'] and e['upstream'].split('://',1)[1].rstrip('/'), e['dir'].rstrip('/')] if x]:
        g=subprocess.run(['git','-C',repo,'grep','-l','-i','-F',pat,criteria_sha,'--',':!experiments/five-system-holdout/S32.md',':!experiments/five-system-holdout/s32-selection.json'],capture_output=True,text=True)
        hits+=g.stdout.split()
    r['e3Hits']=hits
    used=re.search(r'coffee|wolf|realworld|conduit|itrust|tpc|cocome|fineract|open311',(e['name']+' '+(e['upstream'] or '')),re.I)
    reasons=[]
    if not r['schemaFiles']: reasons.append('E1: no OpenAPI/Swagger file in its directory')
    if not rel: reasons.append('E2: no relational driver or JPA in its build manifests')
    if hits or used: reasons.append('E3: already used')
    if r['endpoints'] is None or not (10<=r['endpoints']<=60): reasons.append(f"E4: endpoints {r['endpoints']} outside 10-60")
    r['excludedBy']=reasons
    rows.append(r)
elig=sorted([r for r in rows if not r['excludedBy']], key=lambda r:r['name'].lower().encode())
h=hashlib.sha256(f"ProtocolIA-S32|{emb_sha}|{criteria_sha}".encode('ascii')).hexdigest()
n=len(elig)
start=int(h[:16],16)%n if n else None
print(json.dumps({'embTag':'v5.0.0','embCommit':emb_sha,'criteriaSha':criteria_sha,'hash':h,'n':n,'start':start,
  'order':[ (elig[(start+i)%n]['name'] if n else None) for i in range(n)],
  'eligible':[{k:r[k] for k in ('name','dir','upstream','endpoints','catalogDatabases','schemaFiles','relationalMarkers')} for r in elig],
  'excluded':[{'name':r['name'],'dir':r['dir'],'endpoints':r['endpoints'],'excludedBy':r['excludedBy']} for r in rows if r['excludedBy']]},indent=1,ensure_ascii=False))
```

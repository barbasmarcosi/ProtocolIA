import json,sys,urllib.request,urllib.error
base,phase,state=sys.argv[1],sys.argv[2],sys.argv[3]
def r(m,p,b=None,t=None):
    q=urllib.request.Request(base+p,data=None if b is None else json.dumps(b).encode(),method=m);q.add_header('Content-Type','application/json')
    if t:q.add_header('Authorization','Bearer '+t)
    try:
        with urllib.request.urlopen(q,timeout=15) as s:return s.status,json.loads(s.read() or b'null')
    except urllib.error.HTTPError as e:return e.code,None
if phase=='seed':
    u='persist'+base[-4:]
    r('POST','/api/v1/register',{'username':u,'email':u+'@example.test','password':'correct-horse-9'})
    t=r('POST','/api/v1/login',{'username':u,'password':'correct-horse-9'})[1]['token']
    c,p=r('POST','/api/v1/projects',{'title':'Persist','is_archived':False},t)
    json.dump({'u':u,'pid':p['id']},open(state,'w'));print('seeded',c,p['id'])
else:
    s=json.load(open(state));c,b=r('POST','/api/v1/login',{'username':s['u'],'password':'correct-horse-9'})
    c2,p=r('GET',f"/api/v1/projects/{s['pid']}",None,b['token'])
    print('verify login',c,'project',c2,p and p.get('title'))

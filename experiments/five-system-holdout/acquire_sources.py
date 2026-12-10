import hashlib,json,sys,urllib.request,pathlib,re
from html.parser import HTMLParser
manifest=json.loads(pathlib.Path("experiments/five-system-holdout/sources.json").read_text())
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
class Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript"): self.skip+=1
        elif not self.skip and tag in ("p","div","li","h1","h2","h3","h4","br","tr","td","pre"): self.parts.append(" ")
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript"): self.skip=max(0,self.skip-1)
        elif not self.skip and tag in ("p","div","li","h1","h2","h3","h4","tr","td","pre"): self.parts.append(" ")
    def handle_data(self,data):
        if not self.skip: self.parts.append(data)
def normalize(content,system):
    parser=Text();parser.feed(content.decode("utf-8"))
    text=re.sub(r"\s+"," ","".join(parser.parts)).strip()
    start="Use Case 1: Display Menu" if system=="coffee" else "Load the catalog of courses"
    end="No ingredient or inventory is added." if system=="coffee" else "returned to the file saving dialog."
    a=text.index(start);b=text.rindex(end)
    if b<=a: raise ValueError("requirements boundaries")
    normalized=text[a:b+len(end)]
    expected=7 if system=="coffee" else 10
    for i in range(2,expected+1):
        if not re.search(r"Use Case\s+"+str(i)+r"\s*:",normalized):raise ValueError("missing UC "+str(i))
    return normalized.encode("utf-8")
def download(url):
    request=urllib.request.Request(url,headers={"User-Agent":"ProtocolIA research source verification"})
    with urllib.request.urlopen(request,timeout=40) as response:
        content=response.read(25*1024*1024+1)
        if len(content)>25*1024*1024: raise ValueError("source exceeds bound")
        return content,response.url
def digest(content):return hashlib.sha256(content).hexdigest()
records=[]
for item in manifest["systems"]:
    for url in item["sources"] if item["sourceKind"]!="git" else []:
        try:
            content,final=download(url);raw=digest(content)
            result={"system":item["id"],"url":url,"finalUrl":final,"bytes":len(content),"rawSha256":raw}
            if item["id"] in ("coffee","wolf"):
                again,_=download(url);a=normalize(content,item["id"]);b=normalize(again,item["id"])
                if a!=b:raise ValueError("canonical requirements changed during acquisition")
                canonical=digest(a);expected=item.get("canonicalSha256")
                result.update({"secondRawSha256":digest(again),"canonicalSha256":canonical,"status":"retrieved" if expected==canonical else "lock_pending" if expected is None else "blocked"})
                if expected and expected!=canonical:result["reason"]="canonical requirements changed"
            else:
                result["status"]="retrieved" if item.get("sha256")==raw else "blocked"
            records.append(result)
        except Exception as e:
            records.append({"system":item["id"],"url":url,"status":"blocked","reason":str(e)})
(out/"source-hashes.json").write_text(json.dumps(records,indent=2)+"\n")
print("SOURCE_ACQUISITION "+json.dumps(records))
# Per-system result gates below; one inaccessible source must not stop unrelated systems.

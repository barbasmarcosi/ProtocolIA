import hashlib,json,sys,urllib.request,pathlib
manifest=json.loads(pathlib.Path("experiments/five-system-holdout/sources.json").read_text())
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
records=[]
for item in manifest["systems"]:
    for url in item["sources"] if item["sourceKind"]!="git" else []:
        request=urllib.request.Request(url,headers={"User-Agent":"ProtocolIA research source verification"})
        try:
            with urllib.request.urlopen(request,timeout=40) as response:
                content=response.read(25*1024*1024+1)
                if len(content)>25*1024*1024: raise ValueError("source exceeds bound")
                digest=hashlib.sha256(content).hexdigest()
                if item.get("sha256") != digest: raise ValueError("source hash changed: "+digest)
                records.append({"system":item["id"],"url":url,"finalUrl":response.url,"bytes":len(content),"sha256":digest,"status":"retrieved"})
        except Exception as e:
            records.append({"system":item["id"],"url":url,"status":"blocked","reason":str(e)})
(out/"source-hashes.json").write_text(json.dumps(records,indent=2)+"\n")
print("SOURCE_ACQUISITION "+json.dumps(records))
if any(x["status"]!="retrieved" for x in records): sys.exit(1)

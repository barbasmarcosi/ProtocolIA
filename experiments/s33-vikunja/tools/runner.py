#!/usr/bin/env python3
"""S33 black-box scenario runner.

Runs every scenario of scenarios/suite.py against one system and writes a
transcript. It knows nothing about the system under test except its base URL;
the same transcript format is produced for the original and for each target.

usage: python3 -I tools/runner.py --base http://127.0.0.1:3456/api/v1 --system oracle \
           --suite scenarios/suite.py --out results/run-oracle.json [--only ID,ID]
"""
import argparse, base64, hashlib, hmac, importlib.util, json, re, struct, sys, threading, time, urllib.error, urllib.parse, urllib.request, uuid

KEEP_HEADERS = ("content-type", "x-pagination-total-pages", "x-pagination-result-count")
VAR = re.compile(r"\{([A-Za-z0-9_.]+)\}")


def load_suite(path):
    spec = importlib.util.spec_from_file_location("s33suite", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def lookup(vars_, name):
    if name in vars_:
        return vars_[name]
    parts = name.split(".")
    for k in range(len(parts) - 1, 0, -1):
        key, rest_ = ".".join(parts[:k]), ".".join(parts[k:])
        if key in vars_:
            got = extract(vars_[key], rest_)
            if got is not None:
                return got
    head, _, rest = name.partition(".")
    if head in vars_ and rest:
        return extract(vars_[head], rest) if extract(vars_[head], rest) is not None else _missing(name)
    cur = vars_
    for part in name.split("."):
        if isinstance(cur, dict) and part in cur:
            cur = cur[part]
        elif isinstance(cur, list) and part.isdigit() and int(part) < len(cur):
            cur = cur[int(part)]
        else:
            raise KeyError(name)
    return cur


def _missing(name):
    raise KeyError(name)


def subst(value, vars_):
    if isinstance(value, str):
        whole = VAR.fullmatch(value)
        if whole:
            try:
                return lookup(vars_, whole.group(1))
            except KeyError:
                return value
        def rep(m):
            try:
                return str(lookup(vars_, m.group(1)))
            except KeyError:
                return m.group(0)
        return VAR.sub(rep, value)
    if isinstance(value, list):
        return [subst(v, vars_) for v in value]
    if isinstance(value, dict):
        return {k: subst(v, vars_) for k, v in value.items()}
    return value


def extract(body, path):
    cur = body
    if path in ("", "."):
        return cur
    for part in path.split("."):
        if isinstance(cur, list):
            if part == "#":
                return len(cur)
            if part.startswith("[") and part.endswith("]"):
                k, v = part[1:-1].split("=", 1)
                found = [x for x in cur if isinstance(x, dict) and str(x.get(k)) == v]
                cur = found[0] if found else None
                continue
            idx = int(part)
            cur = cur[idx] if -len(cur) <= idx < len(cur) else None
        elif isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
    return cur


def multipart(fields):
    boundary = "s33" + uuid.uuid4().hex
    out = bytearray()
    for name, val in fields:
        out += f"--{boundary}\r\n".encode()
        if isinstance(val, (tuple, list)):
            fname, data, ctype = val
            out += f'Content-Disposition: form-data; name="{name}"; filename="{fname}"\r\nContent-Type: {ctype}\r\n\r\n'.encode()
            if isinstance(data, str):
                data = data.encode("latin-1") if ctype.startswith("image/") else data.encode()
            out += data
        else:
            out += f'Content-Disposition: form-data; name="{name}"\r\n\r\n{val}'.encode()
        out += b"\r\n"
    out += f"--{boundary}--\r\n".encode()
    return bytes(out), f"multipart/form-data; boundary={boundary}"


def http(base, step, vars_, timeout=30):
    method = step["m"]
    path = subst(step["p"], vars_)
    root = base.rstrip("/")
    if step.get("root"):
        root = root[: -len("/api/v1")] if root.endswith("/api/v1") else root
    url = root + path
    q = step.get("q")
    if q:
        q = subst(q, vars_)
        url += "?" + urllib.parse.urlencode(q, doseq=True)
    headers = {"Accept": "application/json"}
    who = step.get("as")
    if who:
        tok = step.get("token") or f"{{{who}.token}}"
        tok = subst(tok, vars_)
        if isinstance(tok, str) and not tok.startswith("{"):
            headers["Authorization"] = f"Bearer {tok}"
    if "basic" in step:
        user, pw = subst(step["basic"], vars_)
        headers["Authorization"] = "Basic " + base64.b64encode(f"{user}:{pw}".encode()).decode()
    if "auth" in step:
        headers["Authorization"] = subst(step["auth"], vars_)
    data = None
    if "b" in step:
        data = json.dumps(subst(step["b"], vars_)).encode()
        headers["Content-Type"] = "application/json"
    elif "form" in step:
        data, headers["Content-Type"] = multipart(subst(step["form"], vars_))
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            status, hdrs, raw = r.status, dict(r.headers.items()), r.read()
    except urllib.error.HTTPError as e:
        status, hdrs, raw = e.code, dict(e.headers.items()), e.read()
    except Exception as e:  # connection refused, timeout
        return {"status": 0, "error": type(e).__name__ + ": " + str(e)[:200], "headers": {}, "body": None,
                "ms": int((time.time() - t0) * 1000), "path": path}
    lh = {k.lower(): v for k, v in hdrs.items()}
    ctype = lh.get("content-type", "")
    body = None
    if "json" in ctype:
        try:
            body = json.loads(raw.decode() or "null")
        except Exception:
            body = {"__unparsed__": raw[:2000].decode("utf-8", "replace")}
    elif raw:
        if ctype.startswith("text/"):
            body = {"__text__": raw[:2000].decode("utf-8", "replace")}
        else:
            import hashlib
            body = {"__bytes_sha256__": hashlib.sha256(raw).hexdigest(), "__len__": len(raw)}
    return {"status": status, "headers": {k: lh[k] for k in KEEP_HEADERS if k in lh}, "body": body,
            "ms": int((time.time() - t0) * 1000), "path": path}


def check_invariants(step, res, vars_):
    out = []
    for inv in step.get("inv", []):
        kind = inv[0]
        ok = False
        if kind == "status_in":
            ok = res["status"] in inv[1]
        elif kind == "status_not_in":
            ok = res["status"] not in inv[1]
        elif kind == "no_text":
            needle = str(subst(inv[1], vars_))
            ok = needle not in json.dumps(res.get("body"))
        elif kind == "has_text":
            needle = str(subst(inv[1], vars_))
            ok = needle in json.dumps(res.get("body"))
        elif kind == "eq":
            ok = extract(res.get("body"), inv[1]) == subst(inv[2], vars_)
        elif kind == "len":
            got = res.get("body")
            ok = isinstance(got, list) and len(got) == inv[1]
        elif kind == "distinct":
            got = res.get("body")
            vals = [extract(x, inv[1]) for x in got] if isinstance(got, list) else None
            ok = vals is not None and len(vals) == inv[2] and len(set(map(json.dumps, vals))) == inv[2]
        elif kind == "header":
            ok = res["headers"].get(inv[1]) == str(inv[2])
        out.append({"inv": inv, "ok": ok})
    return out


def totp(secret, offset=0):
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    counter = int(time.time() // 30) + offset
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[o:o + 4])[0] & 0x7FFFFFFF) % 1000000
    return f"{code:06d}"


MAILPIT = "http://127.0.0.1:8025/api/v1"


def mail_token(step, vars_):
    """Reads the newest mail to an address from the local Mailpit sink and returns the
    first match of step['re'] (group 1). Returns None when no mail or no match."""
    to = subst(step["to"], vars_)
    deadline = time.time() + step.get("wait", 8)
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{MAILPIT}/search?query=" + urllib.parse.quote(f'to:"{to}"'), timeout=5) as r:
                msgs = json.load(r).get("messages", [])
            for m in msgs:
                if step.get("subject") and step["subject"].lower() not in m.get("Subject", "").lower():
                    continue
                with urllib.request.urlopen(f"{MAILPIT}/message/{m['ID']}", timeout=5) as r:
                    body = json.load(r)
                text = (body.get("Text") or "") + (body.get("HTML") or "")
                found = re.search(step["re"], text)
                if found:
                    return found.group(1)
        except Exception:
            pass
        time.sleep(1)
    return None


def run_step(base, step, vars_, rec):
    res = http(base, step, vars_)
    res["template"] = step["p"]
    res["method"] = step["m"]
    res["as"] = step.get("as")
    if step.get("label"):
        res["label"] = step["label"]
    res["invariants"] = check_invariants(step, res, vars_)
    for name, path in step.get("save", {}).items():
        val = extract(res.get("body"), subst(path, vars_))
        if val is not None:
            vars_[name] = val
    if step.get("compare") is False:
        res["compare"] = False
    rec.append(res)
    return res


def run_scenario(base, sc, suite):
    vars_ = {"S": sc["id"].lower().replace("-", "")}
    rec = []
    for step in suite.expand(sc):
        kind = step.get("kind", "req")
        if kind == "req":
            run_step(base, step, vars_, rec)
        elif kind == "set":
            vars_.update(subst(step["vars"], vars_))
        elif kind == "totp":
            secret = str(lookup(vars_, step["secret"]))
            vars_[step["into"]] = totp(secret, step.get("offset", 0))
        elif kind == "mail":
            got = mail_token(step, vars_)
            vars_[step["into"]] = got
            rec.append({"kind": "mail", "to_template": step["to"], "subject_filter": step.get("subject"),
                        "found": got is not None})
        elif kind == "sleep":
            time.sleep(step["s"])
        elif kind == "par":
            results = [None] * len(step["steps"])
            def go(i, st):
                r = []
                run_step(base, st, vars_, r)
                results[i] = r[0]
            ths = [threading.Thread(target=go, args=(i, st)) for i, st in enumerate(step["steps"])]
            for t in ths:
                t.start()
            for t in ths:
                t.join()
            for r in results:
                r["parallel"] = True
                rec.append(r)
    return rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--system", required=True)
    ap.add_argument("--suite", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--only")
    ap.add_argument("--set", default="main", help="scenario set in SUITES (main or mail)")
    a = ap.parse_args()
    suite = load_suite(a.suite)
    only = set(a.only.split(",")) if a.only else None
    out = {"system": a.system, "base": a.base, "started": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "suite": a.suite, "set": a.set, "scenarios": {}}
    for sc in getattr(suite, "SUITES", {"main": suite.SCENARIOS})[a.set]:
        if only and sc["id"] not in only:
            continue
        t0 = time.time()
        try:
            steps = run_scenario(a.base, sc, suite)
            err = None
        except Exception as e:
            steps, err = [], f"{type(e).__name__}: {e}"
        out["scenarios"][sc["id"]] = {"steps": steps, "runnerError": err, "seconds": round(time.time() - t0, 2)}
        sys.stderr.write(f"{sc['id']} {len(steps)} steps {'ERR ' + err if err else ''}\n")
    out["finished"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()

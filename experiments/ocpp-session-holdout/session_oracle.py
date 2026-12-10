"""Independent reference for the normalized holdout; not OCPP wire implementation."""
from dataclasses import dataclass
import re

IDENT = re.compile(r"[A-Za-z0-9_-]{1,40}")
WH = re.compile(r"0|[1-9][0-9]{0,15}")
KEYS = {"transaction", "seq", "kind", "timestamp", "wh", "offline"}
MAX_WH = 10**15

@dataclass(frozen=True)
class Event:
    transaction: str
    seq: int
    kind: str
    timestamp: int
    wh: str
    offline: bool

def identity(s):
    if type(s) is not str or IDENT.fullmatch(s) is None:
        raise ValueError("identity")
    return s

def event(payload):
    if type(payload) is not dict or set(payload) != KEYS:
        raise ValueError("shape")
    identity(payload["transaction"])
    seq, ts, wh = payload["seq"], payload["timestamp"], payload["wh"]
    if type(seq) is not int or not 0 <= seq <= 255:
        raise ValueError("seq")
    if type(ts) is not int or not 0 <= ts <= 4102444800:
        raise ValueError("timestamp")
    if type(wh) is not str or not WH.fullmatch(wh) or int(wh) > MAX_WH:
        raise ValueError("wh")
    if type(payload["offline"]) is not bool:
        raise ValueError("offline")
    kind = payload["kind"]
    if kind not in ("Started", "Updated", "Ended"):
        raise ValueError("kind")
    if (seq == 0) != (kind == "Started"):
        raise ValueError("start")
    return Event(**payload)

def project(events):
    rows = sorted(events, key=lambda e: e.seq)
    if not rows:
        raise ValueError("empty")
    if len({e.transaction for e in rows}) != 1 or len({e.seq for e in rows}) != len(rows):
        raise ValueError("identity")
    ends = [e for e in rows if e.kind == "Ended"]
    if len(ends) > 1 or (ends and ends[0] != rows[-1]):
        raise ValueError("end")
    for a, b in zip(rows, rows[1:]):
        if a.timestamp > b.timestamp or int(a.wh) > int(b.wh):
            raise ValueError("nonmonotonic")
    present = {e.seq for e in rows}
    missing = [n for n in range(rows[-1].seq + 1) if n not in present]
    complete = bool(ends) and not missing and rows[0].kind == "Started"
    return {"state": "complete" if complete else "incomplete",
            "missing": missing, "end_seen": bool(ends), "events": len(rows),
            "energy_wh": str(int(rows[-1].wh) - int(rows[0].wh)) if complete else None}

class Reference:
    """Pure semantic reference, not a persistence or concurrency implementation."""
    def __init__(self):
        self._events = {}

    def ingest(self, authenticated_station, payload):
        station = identity(authenticated_station)
        item = event(payload)
        key = (station, item.transaction, item.seq)
        prior = self._events.get(key)
        if prior is not None:
            if prior != item:
                raise ValueError("conflict")
            return "retry"
        # Validate prospective entire history before committing one immutable item.
        rows = [e for k, e in self._events.items() if k[:2] == key[:2]]
        project(rows + [item])
        self._events[key] = item
        return "accepted"

    def read(self, authenticated_station, transaction):
        key = (identity(authenticated_station), identity(transaction))
        rows = [e for k, e in self._events.items() if k[:2] == key]
        if not rows:
            raise KeyError("not found")
        return project(rows)

    def snapshot(self):
        return tuple(sorted(self._events.items()))

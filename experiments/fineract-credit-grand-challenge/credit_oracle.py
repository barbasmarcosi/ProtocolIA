"""Independent, test-only reference for C03/C05/C06/C07.
No ProtocolIA imports. All money is int minor units; immutable inputs.
Not a banking runtime and not complete acceptance of the challenge.
"""
from dataclasses import dataclass
from random import Random
import unittest

COMPONENTS = ("principal", "interest", "fee")
PRIORITIES = (("fee", "interest", "principal"), ("principal", "interest", "fee"))

@dataclass(frozen=True)
class Terms:
    principal: int
    count: int
    period: int
    rate: int
    fee: int
    priority: tuple
    day: int

def strict_int(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise ValueError("invalid integer")
    return value

def schedule(t):
    strict_int(t.principal, 1, 10**12)
    strict_int(t.count, 1, 60)
    strict_int(t.period, 1, 90)
    strict_int(t.rate, 0, 1000)
    strict_int(t.fee, 0, 10**8)
    strict_int(t.day, 0, 100000)
    strict_int(t.day + t.count * t.period, 0, 100000)
    if t.priority not in PRIORITIES:
        raise ValueError("invalid priority")
    q, r = divmod(t.principal, t.count)
    result = []
    opening = t.principal
    for k in range(t.count):
        principal = q + int(k < r)
        interest = (opening * t.rate + 5000) // 10000
        result.append({"number": k + 1, "day": t.day + (k + 1) * t.period,
                       "principal": principal, "interest": interest,
                       "fee": t.fee if k == 0 else 0})
        opening -= principal
    assert opening == 0
    return result

@dataclass(frozen=True)
class Payment:
    id: str
    day: int
    seq: int
    amount: int

@dataclass(frozen=True)
class Reversal:
    id: str
    day: int
    seq: int
    target: str

def replay(t, events, business_day, closed_through=-1):
    """Replay current effective obligations. Historical journal is not rewritten.
    Closed-period handling here only checks that a reversal may not change a
    sealed original. New command admission and journal persistence are separate.
    """
    strict_int(business_day, t.day, 100000)
    strict_int(closed_through, -1, business_day)
    rows = schedule(t)
    seen, sequences, reversed_ids = {}, set(), set()
    # Committed sequence governs existence; effective day governs allocation.
    for e in sorted(events, key=lambda x: x.seq):
        strict_int(e.seq, 1, 10**12)
        strict_int(e.day, t.day, business_day)
        if not isinstance(e.id, str) or not e.id or e.id in seen or e.seq in sequences:
            raise ValueError("duplicate event")
        sequences.add(e.seq)
        if isinstance(e, Payment):
            strict_int(e.amount, 1, 10**15)
        elif isinstance(e, Reversal):
            target = seen.get(e.target)
            if (not isinstance(target, Payment) or e.target in reversed_ids
                    or target.day > e.day or target.day <= closed_through
                    or e.day <= closed_through):
                raise ValueError("invalid reversal")
            reversed_ids.add(e.target)
        else:
            raise ValueError("unknown event")
        seen[e.id] = e
    remaining = [dict(row) for row in rows]
    allocations = {}
    active = sorted((e for e in events if isinstance(e, Payment) and e.id not in reversed_ids),
                    key=lambda e: (e.day, e.seq))
    for e in active:
        left = e.amount
        lines = []
        for row in remaining:
            for component in t.priority:
                amount = min(row[component], left)
                if amount:
                    row[component] -= amount
                    left -= amount
                    lines.append((row["number"], component, amount))
            if left == 0:
                break
        if left:
            raise ValueError("overpayment")
        allocations[e.id] = lines
    paid = {c: sum(row[c] - rest[c] for row, rest in zip(rows, remaining)) for c in COMPONENTS}
    outstanding = {c: sum(row[c] for row in remaining) for c in COMPONENTS}
    received = sum(e.amount for e in active)
    assert sum(paid.values()) == received
    return {"schedule": rows, "remaining": remaining, "paid": paid,
            "outstanding": outstanding, "received": received, "allocations": allocations,
            "status": "closed" if sum(outstanding.values()) == 0 else "active",
            "arrears": sum(sum(row[c] for c in COMPONENTS) for row in remaining if row["day"] < business_day)}

def journal_delta(before, after):
    """Debit positive, credit negative. Delta after a repayment or reversal;
    captures allocation reclassification, rather than deleting old journal lines."""
    result = {"CASH": after["received"] - before["received"]}
    for comp, account in (("principal", "RECEIVABLE"), ("interest", "INTEREST"), ("fee", "FEES")):
        result[account] = before["paid"][comp] - after["paid"][comp]
    assert sum(result.values()) == 0
    return result

class GoldenTests(unittest.TestCase):
    def setUp(self):
        self.t = Terms(10001, 3, 30, 100, 50, PRIORITIES[0], 100)
    def test_schedule(self):
        self.assertEqual(schedule(self.t), [
            {"number":1,"day":130,"principal":3334,"interest":100,"fee":50},
            {"number":2,"day":160,"principal":3334,"interest":67,"fee":0},
            {"number":3,"day":190,"principal":3333,"interest":33,"fee":0}])
        self.assertEqual(schedule(Terms(5,1,1,1000,0,PRIORITIES[0],0))[0]["interest"],1)
        self.assertEqual(schedule(Terms(4,1,1,1000,0,PRIORITIES[0],0))[0]["interest"],0)
        for bad in (0, -1, 10**12+1, True, 1.0):
            with self.assertRaises(ValueError):
                schedule(Terms(bad,1,1,0,0,PRIORITIES[0],0))
    def test_allocation_and_priority(self):
        a = replay(self.t,[Payment("a",120,1,200)],150)
        self.assertEqual(a["allocations"]["a"],[(1,"fee",50),(1,"interest",100),(1,"principal",50)])
        self.assertEqual(a["paid"],{"principal":50,"interest":100,"fee":50})
        self.assertEqual(a["arrears"],3284)
        t2 = Terms(10001,3,30,100,50,PRIORITIES[1],100)
        self.assertEqual(replay(t2,[Payment("a",120,1,200)],150)["paid"],
                         {"principal":200,"interest":0,"fee":0})
    def test_replay_and_reversal(self):
        p1,p2 = Payment("a",140,1,200),Payment("b",110,2,100)
        original = replay(self.t,[p1],150)
        later = replay(self.t,[p1,p2],150)
        self.assertEqual(later["allocations"]["b"],[(1,"fee",50),(1,"interest",50)])
        self.assertEqual(later["allocations"]["a"],[(1,"interest",50),(1,"principal",150)])
        self.assertEqual(journal_delta(original,later),{"CASH":100,"RECEIVABLE":-100,"INTEREST":0,"FEES":0})
        reversed_result = replay(self.t,[p1,p2,Reversal("r",150,3,"a")],150)
        self.assertEqual(journal_delta(later,reversed_result),{"CASH":-200,"RECEIVABLE":150,"INTEREST":50,"FEES":0})
        with self.assertRaises(ValueError):
            replay(self.t,[p1,p2,Reversal("r",150,3,"a"),Reversal("r2",150,4,"a")],150)
        with self.assertRaises(ValueError):
            replay(self.t,[p1,Reversal("r",150,2,"a")],150,140)
        with self.assertRaises(ValueError):
            replay(self.t,[Payment("p",151,1,1)],150)
    def test_payoff(self):
        full = Payment("p",150,1,10251)
        self.assertEqual(replay(self.t,[full],150)["status"],"closed")
        self.assertEqual(replay(self.t,[full,Reversal("r",151,2,"p")],151)["status"],"active")
        with self.assertRaises(ValueError):
            replay(self.t,[Payment("p",150,1,10252)],150)
    def test_seeded_sequences(self):
        rng = Random(311205)
        commands = 0
        for k in range(500):
            t = Terms(rng.randrange(1,10**12),rng.randrange(1,61),rng.randrange(1,91),
                      rng.randrange(0,1001),rng.randrange(0,10**8+1),PRIORITIES[k%2],100)
            history = []
            result = replay(t,history,1000)
            active = []
            for seq in range(1,21):
                if active and (rng.randrange(4)==0 or result["status"]=="closed"):
                    target = active.pop(rng.randrange(len(active)))
                    cmd = Reversal(f"R{seq}",1000,seq,target.id)
                else:
                    left = sum(result["outstanding"].values())
                    if left == 0:
                        raise AssertionError("no active payments on closed loan")
                    cmd = Payment(f"P{seq}",rng.randrange(100,1001),seq,rng.randrange(1,left+1))
                    active.append(cmd)
                history.append(cmd)
                next_result = replay(t,history,1000)
                for c in COMPONENTS:
                    self.assertEqual(next_result["paid"][c]+next_result["outstanding"][c],
                                     sum(row[c] for row in next_result["schedule"]))
                self.assertTrue(all(v>=0 for v in next_result["outstanding"].values()))
                self.assertEqual(sum(journal_delta(result,next_result).values()),0)
                self.assertEqual(replay(t,list(reversed(history)),1000),next_result)
                result=next_result
                commands+=1
        self.assertEqual(commands,10000)
        print("CREDIT_ORACLE_RANDOM_PASS seed=311205 commands=10000 (oracle self-check, not generated-runtime acceptance)")

if __name__ == "__main__":
    unittest.main(verbosity=2)

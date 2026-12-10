import importlib.util
import itertools
from pathlib import Path
import sys
import unittest

path = Path(__file__).resolve().parents[1] / "experiments/ocpp-session-holdout/session_oracle.py"
spec = importlib.util.spec_from_file_location("ocpp_holdout_oracle", path)
oracle = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = oracle
spec.loader.exec_module(oracle)

def sample(seq, kind, wh, transaction="TX", timestamp=None, offline=False):
    return {"transaction": transaction, "seq": seq, "kind": kind,
            "timestamp": 100 + seq if timestamp is None else timestamp,
            "wh": str(wh), "offline": offline}

class OcppSessionHoldoutTest(unittest.TestCase):
    def setUp(self):
        self.events = [sample(0, "Started", 1000), sample(1, "Updated", 1050),
                       sample(2, "Updated", 1200, offline=True), sample(3, "Ended", 1300)]

    def test_all_24_valid_permutations(self):
        for order in itertools.permutations(self.events):
            ref = oracle.Reference()
            for i, e in enumerate(order):
                self.assertEqual(ref.ingest("ST1", e), "accepted")
                view = ref.read("ST1", "TX")
                self.assertEqual(view["energy_wh"], None if i < 3 else "300")
                self.assertEqual(view["state"], "incomplete" if i < 3 else "complete")
                before = ref.snapshot()
                self.assertEqual(ref.ingest("ST1", e), "retry")
                self.assertEqual(ref.snapshot(), before)
            self.assertEqual(ref.read("ST1", "TX"), {"state":"complete", "missing":[],
                "end_seen":True, "events":4, "energy_wh":"300"})

    def test_end_first_and_gaps(self):
        ref = oracle.Reference()
        ref.ingest("ST1", self.events[3])
        self.assertEqual(ref.read("ST1", "TX")["missing"], [0, 1, 2])
        ref.ingest("ST1", self.events[1])
        self.assertEqual(ref.read("ST1", "TX")["missing"], [0, 2])
        ref.ingest("ST1", self.events[0])
        self.assertIsNone(ref.read("ST1", "TX")["energy_wh"])
        ref.ingest("ST1", self.events[2])
        self.assertEqual(ref.read("ST1", "TX")["energy_wh"], "300")

    def test_conflicts_preserve_snapshot(self):
        ref = oracle.Reference()
        for e in self.events:
            ref.ingest("ST1", e)
        before = ref.snapshot()
        for bad in [sample(1, "Updated", 1051), sample(4, "Updated", 1400),
                    sample(4, "Ended", 1400), {**self.events[0], "offline":True}]:
            with self.assertRaises(ValueError):
                ref.ingest("ST1", bad)
            self.assertEqual(ref.snapshot(), before)

    def test_scope_and_incompatible_partial_history(self):
        ref = oracle.Reference()
        ref.ingest("ST1", self.events[3])
        with self.assertRaises(KeyError):
            ref.read("ST2", "TX")
        ref.ingest("ST2", sample(0, "Started", 9999))
        before = ref.snapshot()
        for bad in [sample(1, "Updated", 1301), sample(2, "Ended", 1200),
                    sample(0, "Started", 1000, timestamp=104)]:
            with self.assertRaises(ValueError):
                ref.ingest("ST1", bad)
            self.assertEqual(ref.snapshot(), before)
        self.assertEqual(ref.read("ST2", "TX")["events"], 1)

    def test_strict_wire_and_extrema(self):
        ref = oracle.Reference()
        good = self.events[0]
        bads = [{**good, "seq":True}, {**good, "seq":256}, {**good, "seq":-1},
                {**good, "wh":"01"}, {**good, "wh":"1e2"}, {**good, "wh":1},
                {**good, "wh":"1000000000000001"}, {**good, "offline":0},
                {**good, "timestamp":True}, {**good, "timestamp":4102444801},
                {**good, "kind":"Ended"}, {**good, "transaction":"x/y"},
                {**good, "station":"ST2"}, {**good, "seq":1}]
        for bad in bads:
            with self.assertRaises(ValueError):
                ref.ingest("ST1", bad)
            self.assertEqual(ref.snapshot(), ())
        ref.ingest("ST1", sample(1, "Ended", 10**15))
        ref.ingest("ST1", sample(0, "Started", 0))
        self.assertEqual(ref.read("ST1", "TX")["energy_wh"], "1000000000000000")

if __name__ == "__main__":
    unittest.main()

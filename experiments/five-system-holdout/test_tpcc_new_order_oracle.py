import unittest
from tpcc_new_order_oracle import new_order_after

class NewOrderWitness(unittest.TestCase):
    def test_new_order_state_and_rounding(self):
        stocks = {"W1/I1": {"quantity": 19, "yearUnits": 0, "orderCount": 0, "remoteCount": 0},
                  "W2/I1": {"quantity": 50, "yearUnits": 0, "orderCount": 0, "remoteCount": 0}}
        lines = [{"item": "I1", "supplyingWarehouse": w, "quantity": q}
                 for w, q in [("W1", 10), ("W1", 2), ("W2", 3), ("W1", 1), ("W2", 1)]]
        result = new_order_after("W1", lines, stocks, {"I1": 525}, [1000, 500], 1000)
        self.assertEqual(result["stocks"]["W1/I1"], {"quantity": 97, "yearUnits": 13, "orderCount": 3, "remoteCount": 0})
        self.assertEqual(result["stocks"]["W2/I1"], {"quantity": 46, "yearUnits": 4, "orderCount": 2, "remoteCount": 2})
        self.assertEqual((result["subtotal"], result["total"], result["allLocal"]), (8925, 9237, 0))
        self.assertEqual(result["remaining"], [100, 98, 47, 97, 46])
        self.assertEqual(stocks["W1/I1"]["quantity"], 19)
if __name__=='__main__':unittest.main()

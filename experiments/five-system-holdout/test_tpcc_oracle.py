import unittest
from tpcc_oracle import stock_after, customer_by_last_name, low_stock_count, order_status, delivery_plan, payment_after, new_order_after

class TpcWitnesses(unittest.TestCase):
    def test_new_order_stock_branch(self):
        self.assertEqual(stock_after(20,10),10)
        self.assertEqual(stock_after(19,10),100)
        self.assertEqual(stock_after(10,1),100)
        self.assertEqual(stock_after(100,10),90)
        with self.assertRaises(ValueError):stock_after(10,0)
    def test_customer_selection_even_and_odd(self):
        customers=[{"first":x,"last":"SMITH","id":i} for i,x in enumerate(["D","A","C","B"],1)]
        self.assertEqual(customer_by_last_name(customers,"SMITH"),4)
        self.assertEqual(customer_by_last_name(customers[:3],"SMITH"),3)
        with self.assertRaises(ValueError):customer_by_last_name(customers,"OTHER")
    def test_stock_level_distinct_and_boundary(self):
        rows=[(79,"A"),(80,"B"),(81,"B"),(99,"C"),(100,"D"),(99,"D")]
        self.assertEqual(low_stock_count(100,rows,{"A":0,"B":9,"C":10,"D":0},10),2)
    def test_latest_order_for_customer(self):
        orders=[{"number":2,"customer":1},{"number":9,"customer":2},{"number":4,"customer":1}]
        lines=[{"order":4,"number":2},{"order":2,"number":1},{"order":4,"number":1}]
        self.assertEqual(order_status(1,orders,lines),(4,[lines[2],lines[0]]))
        self.assertEqual(order_status(3,orders,lines),(None,[]))
    def test_delivery_skips_empty_district(self):
        self.assertEqual(delivery_plan(range(1,11),{1:[19,5],2:[],10:[30,20]}),[(1,5),(10,20)])
    def test_payment_delta_and_bounds(self):
        self.assertEqual(payment_after(1000,200,500,20,2,100),(1100,300,400,120,3))
        self.assertEqual(payment_after(0,0,0,0,0,500000),(500000,500000,-500000,500000,1))
        with self.assertRaises(ValueError):payment_after(0,0,0,0,0,99)
        with self.assertRaises(ValueError):payment_after(0,0,0,0,0,500001)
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

"""Pure independent selected TPC-C 5.11 clause witnesses. Not an implementation.
Integer cents and integer quantities; no generator imports or database side effects.
"""
def stock_after(quantity, ordered):
    if type(quantity) is not int or type(ordered) is not int or not 0 <= quantity <= 100 or not 1 <= ordered <= 10:
        raise ValueError("bounded witness input")
    return quantity - ordered if quantity >= ordered + 10 else quantity - ordered + 91

def customer_by_last_name(customers, last_name):
    """2.5/2.6: ascending first name; lower middle when count is even."""
    matches = sorted((c for c in customers if c["last"] == last_name), key=lambda c: (c["first"],c["id"]))
    if not matches: raise ValueError("no customer")
    return matches[(len(matches)-1)//2]["id"]

def low_stock_count(next_order, order_lines, stock, threshold):
    """2.8: distinct items in district's last twenty orders; local warehouse stock."""
    if type(threshold) is not int or not 10 <= threshold <= 20: raise ValueError("threshold")
    ids={item for order,item in order_lines if next_order-20 <= order < next_order}
    return sum(stock[i] < threshold for i in ids)

def order_status(customer, orders, lines):
    """2.6: latest order for selected customer, not globally latest."""
    matching=[o for o in orders if o["customer"]==customer]
    if not matching:return None,[]
    latest=max(matching,key=lambda o:o["number"])
    return latest["number"], sorted((line for line in lines if line["order"]==latest["number"]),key=lambda l:l["number"])

def delivery_plan(districts, new_orders):
    """2.7: lowest order number per district, skip empty districts."""
    return [(d,min(new_orders[d])) for d in districts if new_orders.get(d)]

def payment_after(warehouse_ytd,district_ytd,balance,ytd_payment,payment_count,amount):
    """2.5: independent monetary state deltas in integer cents."""
    if type(amount) is not int or not 100 <= amount <= 500000:raise ValueError("payment bound")
    return warehouse_ytd+amount,district_ytd+amount,balance-amount,ytd_payment+amount,payment_count+1


def payment_data_after(credit, prior, customer, customer_district, customer_warehouse, paying_district, paying_warehouse, amount):
    """2.5 bounded witness: bad-credit data prepend with exact cents.

    Warehouse identifiers follow the candidate's string identities. The
    concrete separator is a candidate format, not a new TPC-C requirement.
    """
    if type(amount) is not int or not 100 <= amount <= 500000:
        raise ValueError("payment bound")
    if credit not in ("GC", "BC"):
        raise ValueError("credit")
    if credit == "GC":
        return prior
    dollars, cents = divmod(amount, 100)
    return f"{customer} {customer_district} {customer_warehouse} {paying_district} {paying_warehouse} {dollars}.{cents:02d} | {prior}"[:500]


def new_order_after(home, lines, stocks, prices, tax_basis_points, discount_basis_points):
    """Independent bounded logical New-Order witness; all amounts integer cents."""
    if not 5 <= len(lines) <= 15 or not 0 <= discount_basis_points <= 5000:
        raise ValueError("order bounds")
    if len(tax_basis_points) != 2 or any(not 0 <= x <= 2000 for x in tax_basis_points):
        raise ValueError("tax bounds")
    state = {key: dict(value) for key, value in stocks.items()}
    amounts = []
    remaining = []
    for line in lines:
        item, supplier, quantity = line["item"], line["supplyingWarehouse"], line["quantity"]
        stock = state[supplier + "/" + item]
        stock["quantity"] = stock_after(stock["quantity"], quantity)
        stock["yearUnits"] += quantity
        stock["orderCount"] += 1
        stock["remoteCount"] += int(supplier != home)
        amounts.append(prices[item] * quantity)
        remaining.append(stock["quantity"])
    subtotal = sum(amounts)
    numerator = subtotal * (10000 - discount_basis_points) * (10000 + sum(tax_basis_points))
    total = (numerator + 50000000) // 100000000
    return {"stocks": state, "amounts": amounts, "remaining": remaining, "subtotal": subtotal, "total": total,
            "allLocal": int(all(line["supplyingWarehouse"] == home for line in lines))}

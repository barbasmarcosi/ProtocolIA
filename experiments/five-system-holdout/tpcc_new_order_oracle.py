"""Independent bounded New-Order extension; original source witness stays frozen."""
from tpcc_oracle import stock_after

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

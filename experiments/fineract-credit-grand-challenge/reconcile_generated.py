"""Test-only reconciliation of the generated database against the frozen oracle.
Input is an exact JSON snapshot, not a runtime dependency. No compiler imports."""
import json
import sys
from collections import defaultdict
from credit_oracle import Terms, Payment, Reversal, PRIORITIES, schedule, replay, journal_delta

s=json.load(sys.stdin)
pools={(x["branch"],x["id"]):x for x in s["pools"]}
loans={(x["branch"],x["id"]):x for x in s["loans"]}
outcomes={(x["scope_key"],x["command_key"]):x for x in s["outcomes"]}
by_loan=defaultdict(list)
by_schedule=defaultdict(list)
for o in outcomes.values():
    if "case_id" in o["payload"]:
        by_loan[o["scope_key"],o["payload"]["case_id"]].append(o)
for row in s["schedule"]:
    by_schedule[row["scope_key"],row["command_key"]].append(row)
actual=defaultdict(list)
for row in s["journal"]:
    actual[row["scope_key"],row["command_key"]].append(row)
expected={}
balances=defaultdict(lambda: [0]*5)
def verify(o,day,entries):
    key=(o["scope_key"],o["command_key"])
    assert key not in expected, key
    expected[key]=True
    got=sorted(actual[key],key=lambda r:r["account_code"])
    wanted=sorted(entries.items())
    assert [(r["account_code"],r["signed_amount"]) for r in got]==wanted,(key,got,wanted)
    assert all(r["actor_key"]==o["actor_key"] and r["pool_key"]==o["payload"]["pool_id"] and r["effective_day"]==day and r["operation"]==o["operation"] for r in got),key
    assert sum(entries.values())==0,key
    for c,n in entries.items():
        balances[(o["scope_key"],o["payload"]["pool_id"])][c-1]+=n
for o in outcomes.values():
    if o["operation"]=="open_cash":
        amount=int(o["payload"]["amount"])
        verify(o,int(o["payload"]["effective_day"]),{1:amount,5:-amount})
for (scope,key),loan in loans.items():
    selected=by_loan[scope,key]
    dis=[o for o in selected if o["operation"]=="disburse_credit"]
    history=[o for o in selected if o["operation"] in ("repay_credit","reverse_credit")]
    if not dis:
        assert not history and loan["allocated"]==0 and loan["received"]==0,(scope,key)
        continue
    assert len(dis)==1
    pool=pools[scope,loan["pool"]]
    terms=Terms(loan["amount"],loan["count"],loan["period"],loan["rate"],loan["fee"],PRIORITIES[loan["priority"]],loan["day"])
    verify(dis[0],terms.day,{1:-terms.principal,2:terms.principal})
    expected_schedule=schedule(terms)
    rows=sorted(by_schedule[scope,dis[0]["command_key"]],key=lambda r:r["number"])
    assert [{k:r[k] for k in ("number","day","principal","interest","fee")} for r in rows]==expected_schedule,key
    assert loan["allocated"]==terms.principal,key
    events=[]
    before=replay(terms,events,pool["business_day"])
    for o in sorted(history,key=lambda x:int(x["result"]["effects"]["credit"]["event_seq"])):
        seq=int(o["result"]["effects"]["credit"]["event_seq"])
        day=int(o["payload"]["effective_day"])
        assert seq==len(events)+1,(scope,key,seq)
        e=Payment(o["command_key"],day,seq,int(o["payload"]["payment"])) if o["operation"]=="repay_credit" else Reversal(o["command_key"],day,seq,o["payload"]["target"])
        events.append(e)
        after=replay(terms,events,pool["business_day"])
        delta=journal_delta(before,after)
        verify(o,day,{i+1:delta[k] for i,k in enumerate(("CASH","RECEIVABLE","INTEREST","FEES"))})
        before=after
    assert before["received"]==loan["received"] and len(events)==loan["event_seq"] and before["status"]==loan["state"],(scope,key)
assert set(actual)==set(expected),"Unexpected or missing journal commands"
for key,pool in pools.items():
    cash,receivable,interest,fee,equity=balances[key]
    assert cash==pool["available"],("cash drift",key,cash,pool["available"])
    assert sum(balances[key])==0,key
    assert receivable>=0 and interest<=0 and fee<=0 and equity<0,key
    assert sum(1 for o in outcomes.values() if o["scope_key"]==key[0] and o["operation"]=="open_cash" and o["payload"]["pool_id"]==key[1])==1,key
actual_balances={(x["scope_key"],x["pool_key"],x["account_code"]):x["balance"] for x in s["balances"]}
for (scope,pool),amounts in balances.items():
    for i,v in enumerate(amounts,1):
        assert actual_balances.pop((scope,pool,i),0)==v,(scope,pool,i)
assert not actual_balances
print("CREDIT_LEDGER_RECONCILIATION_PASS",json.dumps({"pools":len(pools),"loans":len(loans),"journal_commands":len(expected),"journal_rows":len(s["journal"])}))

# Each immutable close outcome must match the independent historical oracle.
# Later commands cannot backdate into the sealed day; filter by effective date.
closes=[o for o in outcomes.values() if o["operation"]=="close_period"]
for o in closes:
    scope=o["scope_key"]
    pool=o["payload"]["pool_id"]
    day=int(o["payload"]["through_day"])
    totals={"arrears":0,"outstanding":0,"delinquent":0,"active_count":0}
    for (s,k),loan in loans.items():
        if s!=scope or loan["pool"]!=pool: continue
        history=by_loan[s,k]
        dis=[x for x in history if x["operation"]=="disburse_credit" and int(x["result"]["effects"]["credit"]["day"])<=day]
        if not dis: continue
        terms=Terms(loan["amount"],loan["count"],loan["period"],loan["rate"],loan["fee"],PRIORITIES[loan["priority"]],loan["day"])
        events=[]
        for x in history:
            if x["operation"] not in ("repay_credit","reverse_credit") or int(x["payload"]["effective_day"])>day: continue
            seq=int(x["result"]["effects"]["credit"]["event_seq"])
            date=int(x["payload"]["effective_day"])
            events.append(Payment(x["command_key"],date,seq,int(x["payload"]["payment"])) if x["operation"]=="repay_credit" else Reversal(x["command_key"],date,seq,x["payload"]["target"]))
        result=replay(terms,events,day)
        totals["arrears"]+=result["arrears"]
        totals["outstanding"]+=sum(result["outstanding"].values())
        totals["delinquent"]+=int(result["arrears"]>0)
        totals["active_count"]+=int(result["status"]=="active")
    expected={"closed_through":str(day),"business_day":str(day+1),**{k:str(v) for k,v in totals.items()}}
    assert o["result"]["effects"]["pool"]==expected,("period report mismatch",o["command_key"],expected,o["result"]["effects"]["pool"])
for key,pool in pools.items():
    relevant=[o for o in closes if (o["scope_key"],o["payload"]["pool_id"])==key]
    if relevant:
        latest=max(relevant,key=lambda o:int(o["payload"]["through_day"]))
        assert all(int(latest["result"]["effects"]["pool"][f])==pool[f] for f in ("arrears","outstanding","delinquent","active_count")),key
print("CREDIT_PERIOD_RECONCILIATION_PASS",json.dumps({"close_snapshots":len(closes),"due_rule":"due_day < closed_day"}))

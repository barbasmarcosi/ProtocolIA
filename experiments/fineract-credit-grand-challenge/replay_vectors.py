"""Independent oracle vectors for the SQL allocation-replay experiment."""
import json
from random import Random
from credit_oracle import Terms, Payment, Reversal, PRIORITIES, COMPONENTS, replay, journal_delta

def case(t,history,day,before=None):
    result=replay(t,history,day)
    rows=[{"id":r["number"],"day":r["day"],"amounts":{c:str(r[c]) for c in COMPONENTS}} for r in result["schedule"]]
    events=[dict(id=e.id,kind="supply",day=e.day,seq=e.seq,amount=str(e.amount)) if isinstance(e,Payment)
            else dict(id=e.id,kind="cancel",day=e.day,seq=e.seq,target=e.target) for e in reversed(history)]
    ordered=sorted((e for e in history if e.id in result["allocations"]),key=lambda e:(e.day,e.seq))
    expected=dict(
        remaining=[dict(row_id=r["number"],component=c,amount=str(r[c])) for r in result["remaining"] for c in t.priority],
        allocations=[dict(event_id=e.id,row_id=i,component=c,amount=str(n)) for e in ordered for i,c,n in result["allocations"][e.id]],
        paid={c:str(n) for c,n in result["paid"].items()},
        outstanding={c:str(n) for c,n in result["outstanding"].items()},
        received=str(result["received"]),status="settled" if result["status"]=="closed" else "open",
        past_due=str(result["arrears"]))
    return dict(priority=list(t.priority),input=dict(startDay=t.day,businessDay=day,rows=rows,events=events),
                expected=expected,delta=None if before is None else {k:str(v) for k,v in journal_delta(before,result).items()})

def emit(t,commands,day):
    history=[];before=replay(t,history,day)
    print(json.dumps(case(t,history,day)))
    for cmd in commands:
        history.append(cmd)
        print(json.dumps(case(t,history,day,before)))
        before=replay(t,history,day)

for priority in PRIORITIES:
    t=Terms(10001,3,30,100,50,priority,100)
    emit(t,[Payment("A",140,1,200),Payment("B",110,2,100),Payment("C",110,3,50),
            Reversal("R",150,4,"A")],150)
    emit(t,[Payment("PAYOFF",150,1,10251),Reversal("REOPEN",151,2,"PAYOFF")],151)

rng=Random(311208)
for k in range(100):
    t=Terms(rng.randint(1,10**12),rng.randint(1,60),rng.randint(1,90),
            rng.randint(0,1000),rng.randint(0,10**8),PRIORITIES[k%2],100)
    history=[];active=[];day=1000
    result=replay(t,history,day)
    print(json.dumps(case(t,history,day)))
    for seq in range(1,21):
        if active and (rng.randrange(4)==0 or result["status"]=="closed"):
            target=active.pop(rng.randrange(len(active)));cmd=Reversal(f"R{seq}",day,seq,target.id)
        else:
            left=sum(result["outstanding"].values())
            cmd=Payment(f"P{seq}",rng.randint(100,day),seq,rng.randint(1,left))
            active.append(cmd)
        history.append(cmd)
        print(json.dumps(case(t,history,day,result)))
        result=replay(t,history,day)

#!/usr/bin/env python3
import json
from collections import Counter
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def check(root):
    d=json.loads((root/"data/vm_research.json").read_text(encoding="utf-8"))
    w=json.loads((root/"data/world.json").read_text(encoding="utf-8"))
    assert set(d["transitions"])=={t["transition_id"] for t in w["transition_candidates"]}
    assert Counter(r[0] for r in d["transitions"].values())==d["summary"]["transition_status"]
    assert sum(p["entries"] for p in d["pack_summary"].values())==d["summary"]["entries"]
    assert sum(p["decoded_sites"] for p in d["pack_summary"].values())==d["summary"]["decoded_instruction_sites_entry_weighted"]
    assert sum(p["bounded"] for p in d["pack_summary"].values())==d["summary"]["entry_status"]["bounded_no_blocker"]
    assert sum(sum(c.values()) for c in d["actor_condition_by_map"].values())==817
    ab=d["ab_actor_alternatives"];assert ab["wram"]=="$1255" and ab["bit"]==7
    assert [(p["flag_value"],p["xy"]) for p in ab["positions"]]==[(0,[4,23]),(1,[3,23])]
    assert len(w["maps"])==149 and len(w["transition_edges"])==77 and len(w["transition_candidates"])==1314
    return {"entries":d["summary"]["entries"],"transitions":len(d["transitions"]),"actor_conditions":817}
if __name__=="__main__":print(json.dumps({"source":check(ROOT/"viewer"),"bundle":check(ROOT/"dist/viewer-site")}))

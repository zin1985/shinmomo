import json
from pathlib import Path
from collections import Counter
R=Path(__file__).resolve().parents[1]
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def check(root):
    d=read(root/"data/spatial_vm_research.json");w=read(root/"data/world.json")
    rows=[dict(zip(d["columns"],r)) for r in d["rows"]];maps={m["config_id"]:m for m in w["maps"]}
    assert len(rows)==len({r["terminal"] for r in rows})==552
    assert sum(bool(r["catalog_id"]) for r in rows)==549
    assert Counter(r["opcode"] for r in rows)=={"69":483,"5D":69}
    assert sum(bool(r["display_configs"]) for r in rows)==541
    counts=Counter()
    for r in rows:
        assert set(r["display_configs"])<=set(r["selector_configs"])
        for cid in r["display_configs"]:
            m=maps[cid];x,y,X,Y=r["rect"];assert 0<=x<=X<m["grid_width"] and 0<=y<=Y<m["grid_height"];counts[cid]+=1
        if r["catalog_id"]:
            c=next(c for c in w["transition_candidates"] if c["transition_id"]==r["catalog_id"])
            assert (c["trigger_addr"],c["script_pack"],c["script_entry"],c["destination_pack"],c["destination_entry_id"])==(r["terminal"],"0x"+r["pack"],"0x"+r["entry"],"0x"+r["destination_pack"],"0x"+r["destination_entry"])
    assert dict(counts)==d["map_counts"] and len(counts)==57
    assert Counter(r["status"] for r in rows)["existing_edge_source"]==3
    assert len(w["maps"])==149 and len(w["transition_edges"])==77 and len(w["transition_candidates"])==1314
    ab=next(r for r in rows if r["terminal"]=="CD:30CC")
    assert ab["rect"]==[4,23,4,23] and ab["prior_dungeon_status"]=="intervention_only"
    c=read(root/"data/spatial_caller_research.json")
    cs=[dict(zip(c["columns"],r)) for r in c["rows"]]
    assert {r["terminal"] for r in cs}=={r["terminal"] for r in rows}
    assert Counter(r["caller_family"] for r in cs)=={"terrain_low_nibble_1_dispatch":524,"current_pack_seed79":15,"entry89_dispatch_family":13}
    assert sum(bool(r["projected_attributes"]) for r in cs)==468
    assert sum(bool(r["low_nibble1_configs"]) for r in cs)==459
    for r in cs:
        assert r["low_nibble1_configs"]==[cid for cid,a in r["projected_attributes"] if int(a,16)&15==1]
    ex=read(root/"data/spatial_exception_research.json")
    assert len(ex["exceptions"])==9
    assert {r["terminal"] for r in ex["exceptions"]}=={r["terminal"] for r in cs if r["projected_attributes"] and not r["low_nibble1_configs"]}
    assert len(ex["map_writes"])==397 and len(ex["page_copies"])==127
    assert len({(r["pack"],r["site"]) for r in ex["map_writes"]})==397
    assert len({(r["pack"],r["site"]) for r in ex["page_copies"]})==127
    assert Counter(r["opcode"] for r in ex["map_writes"])=={"63":297,"67":100}
    assert ex["summary"]["map_write_packs"]==len({r["pack"] for r in ex["map_writes"]})
    assert sum(bool(r["matching_primary_write_candidates"]) for r in ex["exceptions"])==2
    for terminal,site,wram,bit in [("CD:026E","CD:024C","1252",7),("CD:150D","CD:14EB","1253",5)]:
        r=next(r for r in ex["exceptions"] if r["terminal"]==terminal)
        q=r["matching_primary_write_candidates"][0]
        assert q["site"]==site and q["projected_new_attribute"]=="51"
        assert (q["local_flag_guard"]["wram"],q["local_flag_guard"]["bit"],q["local_flag_guard"]["expected"])==(wram,bit,1)
    assert ex["summary"]["secondary_match"]==ex["summary"]["direction_match"]==0
    return {"rows":len(rows),"maps":len(counts),"displayable":541,"edges_unchanged":77,"terrain77_matches":459,"map_writes":397,"page_copies":127,"exception_explanations":2}
if __name__=="__main__":print(json.dumps({"source":check(R/"viewer"),"bundle":check(R/"dist/viewer-site")}))

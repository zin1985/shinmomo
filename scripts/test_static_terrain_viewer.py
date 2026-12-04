#!/usr/bin/env python3
"""ROM-independent viewer consistency test for the static terrain research layer."""
import json
from pathlib import Path
from collections import Counter
R=Path(__file__).resolve().parents[1]
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def check(root):
    d=read(root/"data/terrain_research.json");w=read(root/"data/world.json")
    assert set(d["configs"])=={m["config_id"] for m in w["maps"]}
    totals=Counter();classes=Counter();normal=0;mode7=0
    for m in w["maps"]:
        c=d["configs"][m["config_id"]]
        if m["render_kind"]=="mode7_primary":
            assert c["status"]=="mode7_separate";mode7+=1;continue
        assert c["status"]=="rom_join_verified";normal+=1
        a=d["layers"][c["layer"]];l=read(root/"data"/c["layer"])
        assert (a["width"],a["height"])==(m["grid_width"],m["grid_height"])==(l["metatile_width"],l["metatile_height"])
        prop=d["tileset_properties"][c["tileset"]]
        h=Counter(prop[str(i)] for i in l["metatile_ids"])
        assert h==a["attribute_counts"]
        totals.update(h);classes.update(a["class_counts"])
    assert totals==d["summary"]["attribute_counts"]
    assert classes==d["summary"]["class_counts"]
    assert sum(totals.values())==d["summary"]["cells_config_weighted"]
    assert normal==d["summary"]["normal_joined"] and mode7==d["summary"]["mode7_separate"]
    assert set(d["actor_seed_ids"])<={e["entity_id"] for e in w["entities"]}
    assert len(d["actor_seed_ids"])==d["summary"]["actor_seed_joins"]
    assert {h["id"] for h in d["hotspots"]}<={h["hotspot_id"] for h in w["source_transition_hotspots"]}
    assert {a["id"] for a in d["arrivals"]}<={a["arrival_id"] for a in w["transition_arrivals"]}
    assert len(d["dungeon_guards"])==19
    g=next(g for g in d["dungeon_guards"] if g["terminal"]=="CD:30CC")
    assert g["status"]=="intervention_only" and g["attribute_counts"]=={"51":1}
    assert g["arrival"]==[4,55]
    assert sum(g["status"]=="normal_runtime_match" for g in d["dungeon_guards"])==3
    return {"normal_maps":normal,"mode7_separate":mode7,"cells":sum(totals.values()),"actor_seeds":len(d["actor_seed_ids"]),"guards":len(d["dungeon_guards"]),"edges":len(w["transition_edges"]),"candidates":len(w["transition_candidates"])}
if __name__=="__main__":
    print(json.dumps({"source":check(R/"viewer"),"bundle":check(R/"dist/viewer-site")},ensure_ascii=False))

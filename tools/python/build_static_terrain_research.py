#!/usr/bin/env python3
"""Derive terrain research classes from a user-supplied canonical ROM.
No ROM, pixel assets or raw table dumps are emitted. Normal map only.
"""
import argparse, collections, hashlib, json
from pathlib import Path
from decode_map_layout import parse_layout, u16_at, hirom_offset
ROOT=Path(__file__).resolve().parents[2]
SHA="f6a345e2f07f0cbc4eff7d4ff06ae88a814a98fdf100c7bf7351168c73916a98"
def read(p): return json.loads(p.read_text(encoding="utf-8-sig"))
def classify(a):
    return {0x40:"likely_blocked",0x50:"likely_floor",0x51:"special_candidate"}.get(a,"unresolved")
def build(rom,world):
    if hashlib.sha256(rom).hexdigest()!=SHA: raise ValueError("canonical ROM mismatch")
    layers={}; configs={}; cache={}; tile_properties={}; counts=collections.Counter(); classes=collections.Counter()
    for m in world["maps"]:
        cid=m["config_id"]; t=int(m["tileset_id"]); l=int(m["layout_id"])
        if m["render_kind"]=="mode7_primary":
            configs[cid]={"status":"mode7_separate","reason":"Mode7 property semantics not validated"}
            continue
        layer=next(x["data"] for x in m["layers"] if x["kind"]=="structural_metatile")
        d=read(ROOT/"viewer/data"/layer); ids=d["metatile_ids"]; w,h=d["metatile_width"],d["metatile_height"]
        if (w,h)!=(m["grid_width"],m["grid_height"]) or len(ids)!=w*h: raise ValueError(cid+" dimensions")
        if l not in cache:
            grid=parse_layout(rom,l)["grid"];cache[l]=[x for row in grid for x in row]
        if ids!=cache[l]: raise ValueError(cid+" ROM layout mismatch")
        lo=u16_at(rom,0xcf,2*(t-1));hi=u16_at(rom,0xcf,2*t)
        if not 0<lo<hi<=0x10000 or not ids or min(ids)<0 or max(ids)>=hi-lo: raise ValueError(cid+" attribute bounds")
        if layer not in layers:
            byid={str(i):{"attribute":f"{rom[hirom_offset(0xcf,lo+i)]:02X}","class":classify(rom[hirom_offset(0xcf,lo+i)])} for i in sorted(set(ids))}
            hist=collections.Counter(byid[str(i)]["attribute"] for i in ids)
            cls=collections.Counter(byid[str(i)]["class"] for i in ids)
            # Connected components on ordinary-floor hypothesis only; no story or NPC assumptions.
            seen=bytearray(len(ids)); components=[]
            floor={int(i) for i,v in byid.items() if v["class"]=="likely_floor"}
            for i,mid in enumerate(ids):
                if seen[i] or mid not in floor:continue
                seen[i]=1;stack=[i];size=0
                while stack:
                    j=stack.pop();size+=1;x=j%w
                    for k in ((j-1 if x else -1),(j+1 if x+1<w else -1),j-w,j+w):
                        if 0<=k<len(ids) and not seen[k] and ids[k] in floor:
                            seen[k]=1;stack.append(k)
                components.append(size)
            layers[layer]={"width":w,"height":h,"property_base":f"CF:{lo:04X}","metatile_attributes":byid,"attribute_counts":dict(sorted(hist.items())),"class_counts":dict(cls),"floor_components":len(components),"largest_floor_component":max(components,default=0),"layout_match":True}
        q=layers[layer];configs[cid]={"status":"rom_join_verified","layer":layer,"tileset":str(t)};counts.update(q["attribute_counts"]);classes.update(q["class_counts"])
        table=tile_properties.setdefault(str(t),{})
        for mid,value in q["metatile_attributes"].items():
            previous=table.setdefault(mid,value["attribute"])
            if previous!=value["attribute"]:raise ValueError("tileset property conflict")
    # Join existing grounded coordinates only; no new source binding.
    actors=[]; hotspots=[]; arrivals=[]; guards=[]
    def at(cid,x,y):
        if cid not in configs or configs[cid]["status"]!="rom_join_verified" or not isinstance(x,int) or not isinstance(y,int):return None
        layer=configs[cid]["layer"];q=layers[layer]
        if not (0<=x<q["width"] and 0<=y<q["height"]):return None
        if layer not in layerids:layerids[layer]=read(ROOT/"viewer/data"/layer)["metatile_ids"]
        return q["metatile_attributes"][str(layerids[layer][y*q["width"]+x])]
    layerids={}
    for e in world["entities"]:
        if e.get("entity_type")!="static_actor_candidate":continue
        cid=e.get("map_config_id");x=e.get("grid_x_seed");y=e.get("grid_y_seed")
        v=at(cid,x,y)
        if v:actors.append(e["entity_id"])
    def region(cid,rect):
        if not rect or len(rect)!=4 or any(not isinstance(i,int) for i in rect):return None
        x0,y0,x1,y1=rect
        if x1<x0 or y1<y0 or (x1-x0+1)*(y1-y0+1)>65536:return None
        values=[at(cid,x,y) for y in range(y0,y1+1) for x in range(x0,x1+1)]
        if not values or any(v is None for v in values):return None
        return dict(sorted(collections.Counter(v["attribute"] for v in values).items()))
    for h in world["source_transition_hotspots"]:
        x,y,w,hg=(h.get(k) for k in ("source_grid_x","source_grid_y","source_width","source_height"))
        if not all(isinstance(v,int) for v in (x,y,w,hg)):continue
        hist=region(h.get("source_config_id"),[x,y,x+w-1,y+hg-1])
        if hist:hotspots.append({"id":h["hotspot_id"],"attribute_counts":hist})
    for a in world["transition_arrivals"]:
        v=at(a.get("map_config_id"),a.get("grid_x"),a.get("grid_y"))
        if v:arrivals.append({"id":a["arrival_id"],"attribute":v["attribute"]})
    frontier=read(ROOT/"data/maps/transitions/dungeon_three_pack_static_frontier_20261204.json")
    for g in frontier["rows"]:
        cid=g["observed_source_config"];hist=region(cid,g["source_rect"])
        if hist is None:raise ValueError("guard outside decoded layout: "+g["terminal_addr"])
        status="normal_runtime_match" if g["terminal_addr"] in ("CD:5E12","CD:5E39","CD:5E87") else "intervention_only" if g["terminal_addr"]=="CD:30CC" else "static_candidate"
        guards.append({"config_id":cid,"pack":g["script_pack"],"rect":g["source_rect"],"terminal":g["terminal_addr"],"destination_pack":g["destination_pack"],"destination_entry":g["destination_entry"],"arrival":g["destination"]["xy"],"attribute_counts":hist,"status":status})
    for q in layers.values():q.pop("metatile_attributes")
    # Proven local AB obstruction is pack-specific and separately labeled.
    observed=[{"config_id":"cfg_t49_l176_v2","pack":"0xAB","x":4,"y":23,"slot":8,"flag":"10","status":"runtime_observed_obstruction","intervention_arrival":{"pack":"0xAC","entry":2,"x":4,"y":55},"normal_release":"unresolved","source":"docs/analysis/actor_collision_bit5_control_20261205.md"}]
    return {"schema_version":1,"kind":"static_terrain_research","rom_sha256":SHA,"policy":"Attribute join is verified; classes are hypotheses from limited movement controls, not universal passability. Actor seeds are not live state; Mode7 separate.","summary":{"configs":len(configs),"normal_joined":sum(v["status"]=="rom_join_verified" for v in configs.values()),"mode7_separate":sum(v["status"]=="mode7_separate" for v in configs.values()),"unique_layers":len(layers),"cells_config_weighted":sum(counts.values()),"attribute_counts":dict(sorted(counts.items())),"class_counts":dict(classes),"actor_seed_joins":len(actors),"hotspot_joins":len(hotspots),"arrival_joins":len(arrivals),"dungeon_guards":len(guards)},"configs":configs,"layers":layers,"tileset_properties":tile_properties,"actor_seed_ids":actors,"hotspots":hotspots,"arrivals":arrivals,"dungeon_guards":guards,"observed_obstructions":observed}
def main():
    p=argparse.ArgumentParser();p.add_argument("--rom",type=Path,required=True);p.add_argument("--out",type=Path,default=ROOT/"viewer/data/terrain_research.json");a=p.parse_args()
    d=build(a.rom.read_bytes(),read(ROOT/"viewer/data/world.json"))
    a.out.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(json.dumps(d["summary"],ensure_ascii=False))
if __name__=="__main__":main()

#!/usr/bin/env python3
"""Join overnight spatial CFG witnesses to existing viewer metadata. No edge promotion."""
import argparse,csv,json,hashlib,collections
from pathlib import Path
R=Path(__file__).resolve().parents[2]
SHA="f6a345e2f07f0cbc4eff7d4ff06ae88a814a98fdf100c7bf7351168c73916a98"
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def offset(a):
    b,x=(int(x,16) for x in a.split(":"));return (b-0xc0)*65536+x
def build(rom,night,w,terrain):
    assert hashlib.sha256(rom).hexdigest()==SHA and night["rom_sha256"]==SHA
    assert rom[0x4908d:0x490a7]==bytes.fromhex("ad7315d798901dc8ad7d15d7989015c8b798cd7315900dc8b798")
    maps={m["config_id"]:m for m in w["maps"]}
    selector=collections.defaultdict(set)
    with (R/"data/maps/selectors/primary_map_selector_catalog.csv").open(encoding="utf-8-sig",newline="") as f:
        for s in csv.DictReader(f):
            if s["normal_mode_confirmed"]!="True":continue
            cid=f"cfg_t{int(s['primary_tileset_id']):02}_l{int(s['primary_layout_id']):03}_v{int(s['map_variant'])}"
            if cid in maps:selector[s["pack_id_hex"]].add(cid)
    existing=collections.defaultdict(list)
    for c in w["transition_candidates"]:existing[c.get("trigger_addr")].append(c)
    known={g["terminal"]:g for g in terrain["dungeon_guards"]}
    edges=collections.defaultdict(list)
    for e in w["transition_edges"]:
        if e.get("source_config_id"):edges[e.get("trigger_addr")].append(e)
    rows=[];counts=collections.Counter();permap=collections.Counter()
    def fits(cid,rect):
        m=maps[cid];x0,y0,x1,y1=rect
        return 0<=x0<=x1<m["grid_width"] and 0<=y0<=y1<m["grid_height"]
    def key(g,c):
        return (c.get("script_pack"),c.get("script_record"),c.get("script_entry"),c.get("destination_pack"),c.get("destination_entry_id"))==("0x"+g["pack"],g["record"],"0x"+g["entry"],"0x"+g["destination_pack"],"0x"+g["destination_entry"])
    for g in night["spatial_guards"]:
        p,j,t=map(offset,(g["site"],g["branch"],g["terminal"]))
        op=int(g["predicate_opcode"],16);rect=g["operands"];n=3 if op==0x69 else 5
        assert op in (0x69,0x5d) and rom[p]==op and list(rom[p+1:p+n])==(rect[:2] if n==3 else rect) and j==p+n
        branch=rom[j];assert branch in (0xb3,0xb4)
        assert (j+2 if branch==0xb3 else j+int.from_bytes(rom[j+1:j+2],"little",signed=True))==t
        assert rom[t:t+3]==bytes([0x56,int(g["destination_pack"],16),int(g["destination_entry"],16)])
        exact=[c for c in existing[g["terminal"]] if key(g,c)]
        assert len(exact)<=1
        c=exact[0] if exact else {}
        counts["catalog_matched" if exact else "catalog_new_site"]+=1
        # Existing source edges and previous dungeon evidence have higher provenance.
        src=[e["source_config_id"] for e in edges[g["terminal"]] if key(g,e)]
        k=known.get(g["terminal"])
        if src:
            status="existing_edge_source";cids=sorted(set(src))
        elif k and k["rect"]==rect and k["pack"]=="0x"+g["pack"]:
            status="observed_dungeon_context";cids=[k["config_id"]]
        else:
            cids=sorted(selector["0x"+g["pack"]])
            status="selector_context_only" if len(cids)==1 else "multiple_selector_contexts" if cids else "no_selector_context"
        compatible=[cid for cid in cids if fits(cid,rect)]
        if not compatible and cids:status+="_outside_grid"
        dest=c.get("destination_config_id")
        arrival=[c.get("destination_x"),c.get("destination_y")]
        if k and k.get("arrival"):arrival=k["arrival"]
        counts[status]+=1
        counts["coordinate_displayable" if compatible else "not_displayable"]+=1
        for cid in compatible:permap[cid]+=1
        rows.append([g["terminal"],g["pack"],g["record"],g["entry"],g["site"],g["predicate_opcode"],rect,g["destination_pack"],g["destination_entry"],c.get("transition_id"),status,compatible,cids,dest,arrival if all(v is not None for v in arrival) else None,k.get("status") if k else None])
    assert len(rows)==552 and len({r[0] for r in rows})==552
    return {"schema_version":1,"rom_sha256":SHA,"policy":"ROM-verified immediate conditional 56 sites. Selector-context projection is not source ownership. 69 alternate coordinate transform and normal mode/state remain conditional; rectangles use inclusive raw operands. No graph changes.","columns":["terminal","pack","record","entry","guard","opcode","rect","destination_pack","destination_entry","catalog_id","status","display_configs","selector_configs","destination_config","arrival","prior_dungeon_status"],"summary":dict(counts),"map_counts":dict(permap),"rows":rows}
def main():
    a=argparse.ArgumentParser();a.add_argument("--rom",type=Path,required=True);a.add_argument("--night",type=Path,required=True);q=a.parse_args()
    w=read(R/"viewer/data/world.json");d=build(q.rom.read_bytes(),read(q.night),w,read(R/"viewer/data/terrain_research.json"))
    (R/"viewer/data/spatial_vm_research.json").write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(json.dumps({"summary":d["summary"],"maps":len(d["map_counts"]),"top":sorted(d["map_counts"].items(),key=lambda x:-x[1])[:10]},ensure_ascii=False))
if __name__=="__main__":main()

#!/usr/bin/env python3
"""Derive three dungeon VM trigger/arrival candidates and compare past route coverage."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import catalog_map_selectors as cms
from catalog_source_transition_hotspots import verify_handlers

EXPECTED = "f6a345e2f07f0cbc4eff7d4ff06ae88a814a98fdf100c7bf7351168c73916a98"
ROOT = Path(__file__).resolve().parents[2]
ROUTES = "data/maps/transitions/dungeon_three_pack_24_controller_turn_routes_20261011.json"
CATALOG = "data/maps/transitions/map_transition_candidates.csv"
OUT = "data/maps/transitions/dungeon_three_pack_static_frontier_20261204.json"

def require(value, message):
    if not value:
        raise ValueError(message)

def entries(rom, pack):
    parsed = cms.parse_pack(rom, pack)
    require(parsed, f"pack {pack:02X} invalid")
    for rec in parsed["records"]:
        h = cms.parse_record_header(rom, rec)
        if h:
            for e in h["entries"]:
                yield rec["record_index"], e, rom[e["start"]:e["end"]]

def addr(off):
    return cms.cpu_from_file(off)

def arrival(rom, pack, entry_id):
    matches = [(e, body) for i,e,body in entries(rom,pack) if e["entry_id"] == entry_id]
    require(len(matches)==1, f"ambiguous arrival {pack:02X}/{entry_id:02X}")
    e,b = matches[0]
    pos = 0
    setup = []
    while pos < len(b) and b[pos] == 0x52:
        n = 6 if b[pos+1] >= 0xFE else 5
        require(pos+n <= len(b),"truncated 52")
        setup.append(n)
        pos += n
    require(b[pos:pos+1] == b"\x58" and pos+5<=len(b), "unaligned 58")
    return {"entry_start":addr(e["start"]),"coordinate_opcode":addr(e["start"]+pos),
            "setup_52_lengths":setup,"xy":list(b[pos+1:pos+3]),
            "secondary_xy":list(b[pos+3:pos+5]),"requires_normal_mode_and_nonzero_13B8":True}

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("rom",type=Path)
    ap.add_argument("--out",type=Path,default=ROOT/OUT)
    args=ap.parse_args()
    rom=args.rom.read_bytes()
    require(len(rom)==2097152 and hashlib.sha256(rom).hexdigest()==EXPECTED,"wrong ROM")
    verify_handlers(rom)
    # Exact normal opcode handler mapping and instruction-length anchors.
    for op,target,sig in [
      (0x52,0x8B16,"B798C9FEB00DB79899C915C8C00590F64C0F8429010A0A6904AAC8B7989DAC13E8C8C00690F54C0F84"),
      (0x58,0x8BE2,"ADB813F018B7988D7315C8B7988D7D15C8B7988DC315C8B7988DC415C8A9054C1084"),
      (0x56,0x8B6A,"A001B7988DD015AD05038DCF15A001B7988D0503C8B7988DB8138DB913"),
      ]:
        require(int.from_bytes(rom[0x487D4+2*op:0x487D6+2*op],"little")==target,"dispatch mismatch")
        s=bytes.fromhex(sig)
        require(rom[0x40000+target:0x40000+target+len(s)]==s,"handler mismatch")
    require(rom[0x48215:0x48215+14]==bytes.fromhex("204284869E059EF005A9024C1084"),"B3 mismatch")
    routes=json.loads((ROOT/ROUTES).read_text(encoding="utf-8-sig"))["routes"]
    with (ROOT/CATALOG).open(encoding="utf-8-sig",newline="") as f:
        cat={r["trigger_addr"]:r for r in csv.DictReader(f) if r["trigger_type"]=="vm_opcode_0x56_terminal"}
    rows=[]
    for pack, expected_count in [(0xAB,1),(0xB9,12),(0xBD,6)]:
        pack_hex=f"0x{pack:02X}"
        rs=[r for r in routes if r["source_scene_pack"]==pack_hex]
        require(len(rs)==8 and all(r["source_pack_unchanged_in_all_observed_frames"] for r in rs),"unexpected route corpus")
        cells={(c["x"],c["y"]) for r in rs for c in r["observed_position_trace_grid"]}
        found=[]
        for idx,e,b in entries(rom,pack):
            if len(b)<4 or b[-4]!=0x56 or b[-1]!=0xB0:
                continue
            trigger=addr(e["end"]-4)
            if trigger not in cat or cat[trigger]["script_pack"]!=pack_hex:
                continue
            if len(b)==9 and b[0]==0x69 and b[3:5]==bytes([0xB3,5]):
                x,y=b[1:3]; rect=[x,y,x,y]; shape="exact_point"
            elif len(b)==11 and b[0]==0x5D and b[5:7]==bytes([0xB3,5]):
                rect=list(b[1:5]); shape="inclusive_rectangle"
            elif len(b)==13 and b[0]==0x69 and b[3:6]==bytes([0xB3,9,0xA0]):
                x,y=b[1:3];rect=[x,y,x,y];shape="exact_point_nested_A0_return_unproven"
            else:
                raise ValueError(f"unexpected bounded shape {trigger}")
            dp,di=b[-3:-1]
            c=cat[trigger]
            require(int(c["destination_pack"],16)==dp and int(c["destination_entry_id"],16)==di,"catalog mismatch")
            dest=arrival(rom,dp,di)
            if c["destination_x"]:
                require(dest["xy"]==[int(c["destination_x"]),int(c["destination_y"])],"known coordinate mismatch")
            x,y,x2,y2=rect
            def dist(p):
                return max(x-p[0],0,p[0]-x2)+max(y-p[1],0,p[1]-y2)
            ranked=sorted((dist((r["arrived_at_grid"]["x"],r["arrived_at_grid"]["y"])),r["route_index"]) for r in rs)
            row={"script_pack":pack_hex,"observed_source_config":rs[0]["source_config_id"],
                 "record":idx,"entry":f"0x{e['entry_id']:02X}","guard_addr":addr(e["start"]),
                 "terminal_addr":trigger,"guard_kind":shape,"source_rect":rect,
                 "destination_pack":f"0x{dp:02X}","destination_entry":f"0x{di:02X}",
                 "destination":dest,"previous_catalog_xy_missing":not bool(c["destination_x"]),
                 "guard_observed_in_prior_routes":any(dist(p)==0 for p in cells),
                 "nearest_prior_endpoint_manhattan":ranked[0][0],
                 "nearest_prior_route_indices":[i for d,i in ranked if d==ranked[0][0]],
                 "confidence":"strong_candidate","runtime_activation_proven":False}
            if shape.endswith("unproven"):
                row["nested_target"]=addr(int.from_bytes(b[6:9],"little")-0xC00000)
            found.append(row)
        require(len(found)==expected_count,f"unexpected count {pack_hex}: {len(found)}")
        require(not any(r["guard_observed_in_prior_routes"] for r in found),"guard previously observed")
        rows.extend(found)
    require(sum(r["previous_catalog_xy_missing"] for r in rows)==17,"unexpected arrival gap count")
    result={"schema_version":1,"kind":"static_dungeon_frontier_not_runtime_edges",
            "rom_sha256":EXPECTED,"route_evidence":ROUTES,"existing_catalog":CATALOG,
            "count":len(rows),"new_conditional_arrival_operands":17,"new_runtime_edges":0,
            "prior_guard_intersections":0,"rows":rows}
    args.out.write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
    print(f"PASS: {len(rows)} guard candidates, 17 catalog XY gaps with aligned conditional setters, 0 prior intersections, 0 runtime edges")
if __name__=="__main__":
    main()

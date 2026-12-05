#!/usr/bin/env python3
"""Static research on map metatile writes and nine terrain trigger discrepancies."""
import argparse,hashlib,json,collections
from pathlib import Path
import catalog_map_selectors as cms
from audit_vm56_entry_cfg import make_reachability,cpu_addr
from decode_map_layout import parse_layout,u16_at,hirom_offset
R=Path(__file__).resolve().parents[2]
SHA="f6a345e2f07f0cbc4eff7d4ff06ae88a814a98fdf100c7bf7351168c73916a98"
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def build(b):
    assert hashlib.sha256(b).hexdigest()==SHA
    signatures={0x49240:"20809222b0d5804c0f84",0x4924a:"208092b7988d0f03c8b7988d1003",0x49280:"b7988dbb13c8b79848100622d1cd8080042285cd8068297f8dbc13c8b7988d0b03c8b7988d0d03c860",0xd5b0:"5adaad0b0385d9ad0d0385db201ad0ada413f0028062208fd1a8adbb1397c9ada913f007e6caadbc1397c9",0x49320:"b798cd7315d00dc8b798cd7d15d0052087838003208c83a9034c1084",0x181d3:"000001000001ff0000ff",0x488a0:"ba8b",0x48bba:"b7988506c8b7988507c822dc8281b798f0042229ce80c84c0f84",0x18335:"8b5adac230a506eb2900ffaaa507eb2900ffa8a9ff00547f7fe230",0x196f2:"ad73158dc515ad7d158dc615a988228d85842229ce80"}
    for p,v in signatures.items():
        v=bytes.fromhex(v);assert b[p:p+len(v)]==v,hex(p)
    d=read(R/"viewer/data/spatial_caller_research.json");s=read(R/"viewer/data/spatial_vm_research.json")
    ss={r[0]:dict(zip(s["columns"],r)) for r in s["rows"]};world=read(R/"viewer/data/world.json")
    maps={m["config_id"]:m for m in world["maps"]};terrain=read(R/"viewer/data/terrain_research.json")
    entries=[];counts=collections.Counter()
    for pk in range(cms.FIRST_REAL_PACK,cms.LAST_REAL_PACK+1):
        p=cms.parse_pack(b,pk)
        if not p:continue
        for rec in p["records"]:
            if (pk,rec["record_index"]) in cms.EXCLUDED_NON_VM_RECORDS:continue
            h=cms.parse_record_header(b,rec)
            if h:entries.extend((e["start"],e["end"],pk,rec["record_index"],e["entry_id"]) for e in h["entries"])
    reach,oplen,ret=make_reachability(b,entries,include_return_checker=True)
    writes={};copies={};ambiguous=0
    for start,end,pk,rec,eid in entries:
        body=b[start:end];todo=[0];seen=set();valid={}
        while todo:
            p=todo.pop()
            if p in seen or not 0<=p<len(body):continue
            seen.add(p);op=body[p];ns=[]
            if op in (0xb0,0xb5,0x7d,0x8c):n=1
            elif op in (0xb2,0xb3,0xb4):
                n=2
                if p+n>len(body):continue
                ns=[p+int.from_bytes(body[p+1:p+2],"little",signed=True)]
                if op!=0xb2:ns.append(p+2)
            elif op in (0xa0,0xb1):
                n=4
                if p+n>len(body):continue
                ptr=int.from_bytes(body[p+1:p+4],"little");off=ptr-0xc00000
                if op==0xb1:
                    if start<=off<end:ns=[off-start]
                else:
                    ok,returned,_=ret(ptr)
                    if ok and returned:ns=[p+4]
            else:
                n=oplen(body,p)
                if n is None or p+n>len(body):continue
                ns=[p+n]
            valid[p]=n;todo.extend(ns)
        last=-1;overlap=False
        for p,n in sorted(valid.items()):
            if p<last:overlap=True
            last=max(last,p+n)
        if overlap:ambiguous+=1;continue
        for p,n in valid.items():
            op=body[p]
            guard=None
            if p>=4 and valid.get(p-4)==2 and valid.get(p-2)==2 and body[p-4]==0xa3 and body[p-2] in (0xb3,0xb4):
                target=p-2+int.from_bytes(body[p-1:p],"little",signed=True)
                if target>=p+n:
                    f=body[p-3];guard={"flag":f"{f:02X}","wram":f"{0x1246+(f>>3):04X}","bit":f&7,"expected":int(body[p-2]==0xb3),"scope":"local fallthrough condition; other paths and entry invocation not proven"}
            if (op,n)==(0x66,4):
                copies[(pk,start+p)]={"site":cpu_addr(start+p),"pack":f"{pk:02X}","record":rec,"entry":f"{eid:02X}","source_page_index":body[p+1],"destination_page_index":body[p+2],"refresh_operand":body[p+3],"local_flag_guard":guard}
            if (op,n) not in ((0x63,5),(0x67,7)):continue
            lo,hi,x,y=body[p+1:p+5];width,height=(1,1) if op==0x63 else tuple(body[p+5:p+7])
            # Native loops execute at least once even for zero operand.
            width=max(1,width);height=max(1,height)
            row={"site":cpu_addr(start+p),"pack":f"{pk:02X}","record":rec,"entry":f"{eid:02X}","opcode":f"{op:02X}","layer":"secondary" if hi&0x80 else "primary","metatile":lo+((hi&0x7f)<<8),"rect":[x,y,x+width-1,y+height-1],"entry_start":cpu_addr(start),"local_flag_guard":guard}
            writes[(pk,start+p)]=row
    bypack=collections.defaultdict(list)
    for q in writes.values():bypack[q["pack"]].append(q)
    layers={}
    def grid(lid):
        if lid not in layers:layers[lid]=parse_layout(b,lid)["grid"]
        return layers[lid]
    def prop(t,mid):
        p=u16_at(b,0xcf,2*(t-1));n=u16_at(b,0xcf,2*t)-p
        return f"{b[hirom_offset(0xcf,p+mid)]:02X}" if 0<=mid<n else None
    def raw(l,x,y):
        g=grid(l["layout_id"]);return (g[y][x],prop(l["tileset_id"],g[y][x])) if 0<=y<len(g) and 0<=x<len(g[0]) else (None,None)
    import csv
    selector_packs=collections.defaultdict(set)
    with (R/"data/maps/selectors/primary_map_selector_catalog.csv").open(encoding="utf-8-sig",newline="") as f:
        for row in csv.DictReader(f):
            if row["normal_mode_confirmed"]=="True":
                cid=f"cfg_t{int(row['primary_tileset_id']):02}_l{int(row['primary_layout_id']):03}_v{int(row['map_variant'])}"
                selector_packs[cid].add(row["pack_id_hex"][2:])
    rows=[]
    for r in d["rows"]:
        if not r[-2] or r[-1]:continue
        g=ss[r[0]];x,y=g["rect"][:2];cid=g["display_configs"][0];m=maps[cid]
        primary={"tileset_id":m["tileset_id"],"layout_id":m["layout_id"]}
        secondary=next((l for l in m["layers"] if l.get("role")=="secondary"),None)
        assert secondary
        a=raw(primary,x,y);sa=raw(secondary,x,y)
        # 69 alternative compares expected coordinate minus direction vector.
        # Only direct + four orthogonal alternatives are represented by ROM table.
        dirs=[]
        for i,(dx,dy) in enumerate(((0,0),(1,0),(0,1),(-1,0),(0,-1))):
            px,py=x-dx,y-dy;mid,attr=raw(primary,px,py)
            dirs.append([i,px,py,mid,attr])
        hits=[]
        for q in bypack[g["pack"]]:
            X,Y,X2,Y2=q["rect"]
            if not X<=x<=X2 or not Y<=y<=Y2:continue
            lay=primary if q["layer"]=="primary" else secondary
            attr=prop(lay["tileset_id"],q["metatile"])
            hits.append({**q,"projected_new_attribute":attr})
        primary51=[h for h in hits if h["layer"]=="primary" and h["projected_new_attribute"] and int(h["projected_new_attribute"],16)&15==1]
        shared=[]
        for pk in selector_packs[cid]-{g["pack"]}:
            for q in bypack[pk]:
                X,Y,X2,Y2=q["rect"]
                if X<=x<=X2 and Y<=y<=Y2:
                    lay=primary if q["layer"]=="primary" else secondary
                    shared.append({**q,"projected_new_attribute":prop(lay["tileset_id"],q["metatile"])})
        shared.sort(key=lambda q:(q["pack"],q["site"]))
        counts["shared_other_pack_write_overlap"]+=bool(shared)
        counts["exceptions"]+=1
        counts["secondary_match"]+=bool(sa[1] and int(sa[1],16)&15==1)
        counts["direction_match"]+=any(v[4] and int(v[4],16)&15==1 for v in dirs)
        counts["same_pack_write_overlap"]+=bool(hits)
        counts["same_pack_primary_nibble1_candidate"]+=bool(primary51)
        rows.append({"terminal":r[0],"pack":g["pack"],"config_id":cid,"xy":[x,y],"primary":{"metatile":a[0],"attribute":a[1]},"secondary":{"tileset":secondary["tileset_id"],"layout":secondary["layout_id"],"metatile":sa[0],"attribute":sa[1]},"direction_alternatives":dirs,"same_pack_write_candidates":hits,"matching_primary_write_candidates":primary51,"shared_other_pack_write_candidates":shared,"same_pack_page_copy_sites":[q["site"] for q in copies.values() if q["pack"]==g["pack"]],"status":"dynamic_write_candidate" if primary51 else "unresolved"})
    assert len(rows)==9
    return {"schema_version":1,"rom_sha256":SHA,"summary":dict(counts)|{"entries_scanned":len(entries),"overlap_entries_excluded":ambiguous,"map_write_sites":len(writes),"map_write_packs":len(set(q["pack"] for q in writes.values())),"page_copy_sites":len(copies),"page_copy_packs":len(set(q["pack"] for q in copies.values())),"opcodes":dict(collections.Counter(q["opcode"] for q in writes.values()))},"exceptions":rows,"map_writes":sorted(writes.values(),key=lambda x:(x["pack"],x["site"])),"page_copies":sorted(copies.values(),key=lambda q:(q["pack"],q["site"])),"policy":"Normal VM CFG possible paths only; same script pack is not actual map ownership. 63/67 can write a metatile into staged map data; reachability, execution order, and active layout unresolved. 66 copies 256-byte WRAM pages (wide-id handling may copy additional pages and secondary layer); page indices are not asserted to be logical chunk coordinates. No source or route promotion."}
def main():
    p=argparse.ArgumentParser();p.add_argument("--rom",type=Path,required=True);a=p.parse_args()
    d=build(a.rom.read_bytes())
    (R/"viewer/data/spatial_exception_research.json").write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(json.dumps(d["summary"]))
    for r in d["exceptions"]:print(r["terminal"],r["primary"],r["secondary"],[(h["site"],h["layer"],h["projected_new_attribute"],h["rect"]) for h in r["same_pack_write_candidates"]])
if __name__=="__main__":main()

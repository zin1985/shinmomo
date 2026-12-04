#!/usr/bin/env python3
"""Classify spatial VM caller families and resolve direct record-0 arrival setters.
Caller-family witnesses are conditional, not proof of active source ownership."""
import argparse,csv,hashlib,json,collections
from pathlib import Path
import catalog_map_selectors as cms
from catalog_map_transition_candidates import coordinate_setter
from audit_vm56_entry_cfg import file_offset,cpu_addr
R=Path(__file__).resolve().parents[2]
SHA="f6a345e2f07f0cbc4eff7d4ff06ae88a814a98fdf100c7bf7351168c73916a98"
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def build(b,d,w):
    assert hashlib.sha256(b).hexdigest()==SHA
    signatures={
        "81:896B":"ad68120d63150d5019f0034cfd89ad62158902d07a8904d04d",
        "81:8989":"22c288818d5515290fcd5615f0268d5615c901d01fa977228d8584",
        "81:8B14":"a989228d8584",
        "83:BE54":"a989228d8584",
        "84:C26E":"5adaad05033ac23029ff000aaabff4c2ca",
        "84:858D":"8b5ada4bab229a8584fa7aab6b",
        "81:98DC":"ad050322088584a901228d8584",
    }
    for a,s in signatures.items():
        bank,low=(int(x,16) for x in a.split(":"));p=((bank-0x80)<<16)+low
        v=bytes.fromhex(s)
        if b[p:p+len(v)]!=v:raise ValueError("signature mismatch "+a)
    packs={};entries=collections.defaultdict(list)
    for pk in range(cms.FIRST_REAL_PACK,cms.LAST_REAL_PACK+1):
        p=cms.parse_pack(b,pk)
        if not p:continue
        packs[pk]=p
        for rec in p["records"]:
            if (pk,rec["record_index"]) in cms.EXCLUDED_NON_VM_RECORDS:continue
            h=cms.parse_record_header(b,rec)
            if h:
                for e in h["entries"]:entries[(pk,e["entry_id"])].append((rec["record_index"],e))
    seeds=set()
    with (R/"data/maps/selectors/map_pack_entry79_seed_catalog.csv").open(encoding="utf-8-sig",newline="") as f:
        for s in csv.DictReader(f):seeds.add((int(s["pack_id_hex"],16),file_offset(s["seed_script_addr"])))
    rows=[];counts=collections.Counter()
    terrain=read(R/"viewer/data/terrain_research.json");layer_cache={}
    def attr_at(cid,x,y):
        c=terrain["configs"].get(cid,{})
        if c.get("status")!="rom_join_verified":return None
        l=c["layer"]
        if l not in layer_cache:layer_cache[l]=read(R/"viewer/data"/l)
        q=layer_cache[l];mid=q["metatile_ids"][y*q["metatile_width"]+x]
        return terrain["tileset_properties"][c["tileset"]][str(mid)]
    for r in (dict(zip(d["columns"],r)) for r in d["rows"]):
        pk=int(r["pack"],16);eid=int(r["entry"],16);t=file_offset(r["terminal"])
        host=[e for n,e in entries[pk,eid] if n==r["record"] and e["start"]<=t<e["end"]]
        assert len(host)==1
        e=host[0];direct=e["start"]==file_offset(r["guard"])
        if eid==0x77:
            family="terrain_low_nibble_1_dispatch";caller=["81:89A0","84:858D"]
        elif eid==0x79 and (pk,e["start"]) in seeds:
            # Validate exact seed pointer in the ROM, not just CSV.
            p=0xac2f4+2*(pk-1);lo=int.from_bytes(b[p:p+2],"little");addr=0xa0000+lo
            target=e["start"]+0xc00000
            found=False
            for i in range(256):
                v=int.from_bytes(b[addr+3*i:addr+3*i+3],"little")
                if not v:break
                if v==target:found=True
            assert found
            family="current_pack_seed79";caller=["84:C26E"]
        elif eid==0x79:
            family="entry79_not_seed_linked";caller=[]
        else:
            family="entry89_dispatch_family";caller=["81:8B16","83:BE56"]
        counts[family]+=1;counts["entry_starts_at_guard"]+=direct
        # direct entry-level arrival using proven coordinate_setter helper only;
        # no guessing if multiple matching entries or bounds don't fit.
        dest=int(r["destination_pack"],16);deid=int(r["destination_entry"],16)
        ds=entries[dest,deid]
        xy=None;site=None
        if len(ds)==1:
            _,de=ds[0];co=coordinate_setter(b,de)
            if co:xy=[co["x"],co["y"]];site=co["addr"]
        if xy is not None:
            counts["direct_destination_setter"]+=1
            if r["arrival"] is None:counts["new_destination_xy"]+=1
            elif r["arrival"]!=xy:counts["destination_conflict"]+=1
        matches=[];tested=[]
        if eid==0x77 and r["opcode"]=="69":
            x,y,_,_=r["rect"]
            for cid in r["display_configs"]:
                a=attr_at(cid,x,y)
                if a is None:continue
                tested.append([cid,a])
                if int(a,16)&15==1:matches.append(cid)
            if tested:counts["terrain77_testable"]+=1
            if matches:counts["terrain77_low_nibble1_match"]+=1
            elif tested:counts["terrain77_no_low_nibble1_match"]+=1
        rows.append([r["terminal"],family,caller,cpu_addr(e["start"]),direct,xy,site,len(ds),tested,matches])
    return {"schema_version":1,"rom_sha256":SHA,"summary":dict(counts),"columns":["terminal","caller_family","caller_sites","entry_start","guard_at_entry_start","direct_destination_xy","destination_setter","destination_entry_count","projected_attributes","low_nibble1_configs"],"rows":rows,"policy":"Caller families are ROM-backed potential entry dispatch paths. VM slot pack context is not proven equal to active map pack; 77 gate requires change of low-nibble property to 1 plus earlier conditions. 79 exact seed link uses current $0305. 89 has two callsites; no individual runtime caller claimed. Coordinate setters are direct entry-local candidates only. Projected raw attribute low nibble match is corroboration, not proof: runtime map, actor and attribute processing can differ."}
def main():
    p=argparse.ArgumentParser();p.add_argument("--rom",type=Path,required=True);a=p.parse_args()
    d=build(a.rom.read_bytes(),read(R/"viewer/data/spatial_vm_research.json"),read(R/"viewer/data/world.json"))
    (R/"viewer/data/spatial_caller_research.json").write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(json.dumps(d["summary"]))
if __name__=="__main__":main()

#!/usr/bin/env python3
"""Fail-closed normal-VM static census, using the existing verified grammar.
Entry reachability is not runtime state, source map ownership, or story truth.
"""
import argparse, collections, hashlib, json, re
from pathlib import Path
import catalog_map_selectors as cms
from audit_vm56_entry_cfg import make_reachability, cpu_addr, file_offset
ROOT=Path(__file__).resolve().parents[2]
SHA="f6a345e2f07f0cbc4eff7d4ff06ae88a814a98fdf100c7bf7351168c73916a98"
def read(p):return json.loads(p.read_text(encoding="utf-8-sig"))
def build(rom,world):
    if hashlib.sha256(rom).hexdigest()!=SHA:raise ValueError("ROM identity")
    entries=[];skipped=collections.Counter();packs=0
    for pk in range(cms.FIRST_REAL_PACK,cms.LAST_REAL_PACK+1):
        p=cms.parse_pack(rom,pk)
        if not p:continue
        packs+=1
        for rec in p["records"]:
            if (pk,rec["record_index"]) in cms.EXCLUDED_NON_VM_RECORDS:skipped["excluded_non_vm"]+=1;continue
            h=cms.parse_record_header(rom,rec)
            if not h:skipped["unparsed_header"]+=1;continue
            for e in h["entries"]:entries.append((e["start"],e["end"],pk,rec["record_index"],e["entry_id"]))
    reach,oplen,ret=make_reachability(rom,entries,include_return_checker=True)
    bykey=collections.defaultdict(list)
    for e in entries:bykey[e[2:]].append(e)
    allops=collections.Counter();blocked=collections.Counter();entry_status=collections.Counter()
    sites={};records={};actor_sites=[];terminal_sites=[];ab_sites=[];flag_sites=collections.Counter();guarded_actor_sites=[];ab_flag_references=[]
    def addr(p):return cpu_addr(p)
    def ptr(b,p):return int.from_bytes(b[p+1:p+4],"little")
    for start,end,pk,rec,eid in entries:
        body=rom[start:end];todo=[0];seen=set();valid={};stops=collections.Counter();branches=0;calls=0;deferred=0
        while todo:
            pos=todo.pop()
            if pos in seen:continue
            seen.add(pos)
            if not 0<=pos<len(body):stops["outside_entry"]+=1;continue
            op=body[pos];n=None;nexts=[]
            if op in {0xb0,0xb5,0x7d,0x8c}:n=1
            elif op in {0xb2,0xb3,0xb4}:
                if pos+2>len(body):stops["truncated_branch"]+=1;continue
                n=2;branches+=1;delta=int.from_bytes(body[pos+1:pos+2],"little",signed=True);nexts=[pos+delta]
                if op!=0xb2:nexts.append(pos+2)
            elif op in {0xa0,0xb1}:
                if pos+4>len(body):stops["truncated_call"]+=1;continue
                n=4;calls+=1;child=ptr(body,pos);off=((child>>16)-0xc0)*65536+(child&65535)
                if op==0xb1:
                    if start<=off<end:nexts=[off-start]
                    else:stops["B1_external"]+=1
                else:
                    ok,returned,why=ret(child)
                    if ok and returned:nexts=[pos+4]
                    elif returned or why:stops["A0_unresolved"]+=1
            else:
                n=oplen(body,pos)
                if n is None:stops[f"op:{op:02X}"]+=1;continue
                if pos+n>len(body):stops["truncated"]+=1;continue
                nexts=[pos+n]
                if op==0x25:deferred+=1
            valid[pos]=n;allops[f"{op:02X}"]+=1
            todo.extend(nexts)
            if op in (0xa1,0xa2,0xa3) and n==2:
                spec=body[pos+1];flag_sites[(f"{op:02X}",f"{spec:02X}")]+=1
                if spec==0x7f:ab_flag_references.append({"pack":f"0x{pk:02X}","record":rec,"entry":f"0x{eid:02X}","site":addr(start+pos),"opcode":f"{op:02X}"})
            if op in (0x53,0x55,0x56,0x57):
                terminal_sites.append((pk,rec,eid,start+pos,op))
            if op==0x59 and n==6:
                x,y,flag=body[pos+2],body[pos+3],body[pos+5]
                actor_sites.append((pk,rec,eid,start+pos,x,y,flag))
                if pk==0xab and (x,y)==(4,23):ab_sites.append({"site":addr(start+pos),"record":rec,"entry":f"0x{eid:02X}","seed_flag":f"{flag:02X}","coordinate":[x,y]})
        # Detect competing boundaries; do not promote ambiguous entries.
        overlap=False;last=-1
        for pos,n in sorted(valid.items()):
            if pos<last:overlap=True
            last=max(last,pos+n)
        if overlap:stops["overlapping_decode"]+=1
        if not overlap:
            for pos,n in valid.items():
                if body[pos]!=0x59 or n!=6:continue
                # Exact two-instruction guard immediately before 59; branch must skip it.
                if pos>=4 and valid.get(pos-4)==2 and valid.get(pos-2)==2 and body[pos-4]==0xa3 and body[pos-2] in (0xb3,0xb4) and int.from_bytes(body[pos-1:pos],"little",signed=True)==8:
                    spec=body[pos-3];guarded_actor_sites.append({"pack":f"{pk:02X}","site":addr(start+pos),"flag":f"{spec:02X}","expected":int(body[pos-2]==0xb3)})
        blocked.update(stops);status="partial" if stops else "bounded_no_blocker"
        entry_status[status]+=1
        sites[(start,end,pk,rec,eid)]=(valid,stops,overlap,deferred)
        key=f"{pk:02X}"
        q=records.setdefault(key,{"entries":0,"bounded":0,"decoded_sites":0,"branches":0,"calls":0,"deferred_sites":0,"actor_seed_sites":0,"transition_opcode_sites":0,"blockers":collections.Counter()})
        q["entries"]+=1;q["bounded"]+=status=="bounded_no_blocker";q["decoded_sites"]+=len(valid);q["branches"]+=branches;q["calls"]+=calls;q["deferred_sites"]+=deferred;q["blockers"].update(stops)
    for pk,*_ in actor_sites:records[f"{pk:02X}"]["actor_seed_sites"]+=1
    for pk,*_ in terminal_sites:records[f"{pk:02X}"]["transition_opcode_sites"]+=1
    ab_alternatives=None
    for e in bykey[(0xab,3,0x7a)]:
        start,end,*_=e;valid,stops,overlap,deferred=sites[e];b=rom[start:end]
        if b==bytes.fromhex("a3 7f b4 0a 59 40 04 17 02 10 b2 08 59 40 03 17 02 10 b0") and not overlap and all(i in valid for i in (0,2,4,10,12,18)):
            ab_alternatives={"pack":"0xAB","config_id":"cfg_t49_l176_v2","entry":"CD:30DA","flag_spec":"0x7F","wram":"$1255","bit":7,"condition_status":"static_exact_branch","positions":[{"flag_value":0,"xy":[4,23],"site":"CD:30DE","selector":"0x40","seed_flag":"10"},{"flag_value":1,"xy":[3,23],"site":"CD:30E6","selector":"0x40","seed_flag":"10"}],"scope":"Actor spawn branch only; when and whether entry is rerun after flag changes unresolved"}
    if not ab_alternatives:raise ValueError("AB branch proof failed")
    rows={};status_counts=collections.Counter()
    for c in world["transition_candidates"]:
        cid=c["transition_id"];a=c.get("trigger_addr")
        try:
            pk=int(c["script_pack"],16);rec=int(c["script_record"]);eid=int(c["script_entry"],16);off=file_offset(a)
        except (ValueError,TypeError,KeyError,AttributeError):
            status="not_vm_entry_anchored";rows[cid]={"status":status};status_counts[status]+=1;continue
        es=[e for e in bykey[(pk,rec,eid)] if e[0]<=off<e[1]]
        if len(es)!=1:
            status="entry_bound_unresolved";rows[cid]={"status":status};status_counts[status]+=1;continue
        e=es[0];valid,stops,overlap,deferred=sites[e];pos=off-e[0]
        want=re.search(r"vm_opcode_0x([0-9a-fA-F]{2})",c.get("trigger_type") or "")
        if not want or rom[off]!=int(want.group(1),16):status="opcode_mismatch_or_unclassified"
        elif pos not in valid:status="not_reached_in_supported_cfg"
        elif overlap:status="ambiguous_decode"
        else:status="possible_cfg_path"
        rows[cid]={"status":status,"entry":addr(e[0]),"end_exclusive":addr(e[1]),"site":a,"pack":f"0x{pk:02X}","blocker_types":sorted(stops)[:12],"entry_has_deferred_resume":bool(deferred)}
        status_counts[status]+=1
    # Existing actor condition statuses and source ownership; do not infer live actor identity.
    actor_counts=collections.Counter();actor_by_map=collections.defaultdict(collections.Counter)
    for e in world["entities"]:
        if e.get("entity_type")!="static_actor_candidate":continue
        s=(e.get("spawn_condition") or {}).get("condition_status","unknown");actor_counts[s]+=1;actor_by_map[e["map_config_id"]][s]+=1
    return {"schema_version":1,"kind":"static_vm_census","rom_sha256":SHA,"policy":"Only bounded entry CFG under existing grammar; both conditional branches considered. Deferred callbacks possible only. No runtime or source map promotion. Missing reachability is not impossibility.","summary":{"packs":packs,"entries":len(entries),"entry_status":dict(entry_status),"skipped_records":dict(skipped),"decoded_instruction_sites_entry_weighted":sum(allops.values()),"opcode_counts":dict(sorted(allops.items())),"blockers":dict(blocked),"transition_status":dict(status_counts),"actor_seed_opcode_sites":len(actor_sites),"simple_flag_guarded_actor_sites":len(guarded_actor_sites),"flag_7f_reference_sites":len(ab_flag_references),"transition_opcode_sites":len(terminal_sites),"actor_condition_counts":dict(actor_counts)},"pack_summary":records,"transition_columns":["status","entry","end_exclusive","site","pack","blocker_types","entry_has_deferred_resume"],"transitions":{k:[v.get(c) for c in ("status","entry","end_exclusive","site","pack","blocker_types","entry_has_deferred_resume")] for k,v in rows.items()},"actor_condition_by_map":actor_by_map,"ab_guard_actor_seed_sites":ab_sites,"ab_actor_alternatives":ab_alternatives,"flag_7f_references":ab_flag_references,"flag_opcode_counts":[[op,spec,n] for (op,spec),n in sorted(flag_sites.items())]}
def main():
    p=argparse.ArgumentParser();p.add_argument("--rom",type=Path,required=True);p.add_argument("--out",type=Path,default=ROOT/"viewer/data/vm_research.json");a=p.parse_args()
    d=build(a.rom.read_bytes(),read(ROOT/"viewer/data/world.json"))
    a.out.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(json.dumps({"summary":d["summary"],"ab_sites":d["ab_guard_actor_seed_sites"]},ensure_ascii=False))
if __name__=="__main__":main()

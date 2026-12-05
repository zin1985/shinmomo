const world=await fetch('./data/world.json').then(r=>r.json());
const semanticOverrideDoc=await fetch('./data/actor_semantics.json').then(r=>r.ok?r.json():null).catch(()=>null);
if(semanticOverrideDoc?.actor_overrides){
  const semanticOverrideByKey=new Map(semanticOverrideDoc.actor_overrides.map(x=>[
    [x.config_id,x.record_id,x.selector_hex].join('|'),x.sprite_semantics
  ]));
  for(const e of world.entities||[]){
    if(e.entity_type!=='static_actor_candidate')continue;
    const sem=semanticOverrideByKey.get([e.map_config_id,e.record_id,e.selector_hex].join('|'));
    if(sem)e.sprite_semantics=sem;
  }
}
const actorBehaviorDoc=await fetch('./data/actor_behavior.json').then(r=>r.ok?r.json():null).catch(()=>null);
if(actorBehaviorDoc?.actor_behavior){
  const actorBehaviorByKey=new Map(actorBehaviorDoc.actor_behavior.map(x=>[
    [x.config_id,x.record_id,x.selector_hex].join('|'),x.behavior
  ]));
  for(const e of world.entities||[]){
    if(e.entity_type!=='static_actor_candidate')continue;
    const behavior=actorBehaviorByKey.get([e.map_config_id,e.record_id,e.selector_hex].join('|'));
    if(behavior)e.actor_behavior=behavior;
  }
}
const byId=new Map(world.maps.map(m=>[m.config_id,m]));
const entityById=new Map(world.entities.map(e=>[e.entity_id,e]));
const arrivalById=new Map((world.transition_arrivals||[]).map(a=>[a.arrival_id,a]));
const dialogueById=new Map((world.dialogue_sequences||[]).map(d=>[d.dialogue_sequence_id,d]));
const locationDialogueById=new Map((world.location_dialogues||[]).map(d=>[d.location_dialogue_id,d]));
const hotspotById=new Map((world.source_transition_hotspots||[]).map(h=>[h.hotspot_id,h]));
const q=s=>document.querySelector(s);
const list=q('#maps'), edges=q('#edges'), unbound=q('#unbound'), detail=q('#detail');
const stage=q('#mapStage'), sizer=q('#mapSizer'), mapImage=q('#mapImage'), viewport=q('#mapViewport');
const actorLayer=q('#actorLayer'), arrivalLayer=q('#arrivalLayer'), hotspotLayer=q('#hotspotLayer');
const focusLayer=q('#focusLayer'), dialogueLayer=q('#dialogueLayer'), gridLayer=q('#gridLayer');
const routeLayer=q('#routeLayer'), routePanel=q('#routePanel'), routeList=q('#routeList');
let selectedMap=null;
let selectedFocus=null;
let selectedPack=null;
let selectedRouteId=null;


const vmDoc=await fetch('./data/vm_research.json').then(r=>r.ok?r.json():null).catch(()=>null);
const vmStatusLabels={possible_cfg_path:'静的CFG到達候補',not_reached_in_supported_cfg:'既知文法では未到達',not_vm_entry_anchored:'VMエントリ未対応',entry_bound_unresolved:'エントリ境界未解決',opcode_mismatch_or_unclassified:'命令未分類',ambiguous_decode:'命令境界競合'};
function vmForTransition(e){
  const row=vmDoc?.transitions?.[e.transition_id];
  if(!row)return null;
  return Object.fromEntries(vmDoc.transition_columns.map((key,i)=>[key,row[i]]));
}
function vmInspectTransition(e){
  return {...e,static_vm_research:vmForTransition(e),static_vm_note:'CFG到達可能性は物語条件・現在地・実行可能性の証明ではありません'};
}
function renderVMResearch(m){
  const host=q('#vmResearchSummary'),panel=q('#abFlagPanel');
  if(!vmDoc){host.textContent='VM解析データ未収録';panel.hidden=true;return;}
  const s=vmDoc.summary,counts=vmDoc.actor_condition_by_map[m.config_id]||{};
  const related=catalogCandidates.filter(e=>e.source_config_id===m.config_id||e.destination_config_id===m.config_id);
  const matched=related.filter(e=>vmForTransition(e)?.status==='possible_cfg_path').length;
  const packKey=selectedPack?.replace(/^0x/i,'').toUpperCase(),p=vmDoc.pack_summary[packKey];
  const lines=['全体: '+s.packs+'パック / '+s.entries.toLocaleString()+'エントリ / '+s.decoded_instruction_sites_entry_weighted.toLocaleString()+'命令位置（エントリ別集計）',
    'このマップに既存の接続/到着情報がある候補: '+related.length+'件 / CFG到達候補 '+matched+'件',
    '静的アクター条件: 無条件 '+(counts.confirmed_static_unconditional||0)+' / 既知フラグ・ビット集合 '+((counts.confirmed_static_flag||0)+(counts.confirmed_static_bitset_expression||0))+' / その他 '+(Object.entries(counts).filter(([k])=>!['confirmed_static_unconditional','confirmed_static_flag','confirmed_static_bitset_expression'].includes(k)).reduce((n,[,v])=>n+v,0))];
  if(p)lines.push('選択スクリプトパック: '+p.entries+'エントリ / 既知文法上の停止理由なし '+p.bounded+' / アクター生成命令位置 '+p.actor_seed_sites+' / 遷移関連命令位置 '+p.transition_opcode_sites);
  host.textContent=lines.join('\n');
  panel.hidden=!(m.config_id===vmDoc.ab_actor_alternatives.config_id&&(!selectedPack||selectedPack===vmDoc.ab_actor_alternatives.pack));
}
function abPreview(m){
  if(!vmDoc||m.config_id!==vmDoc.ab_actor_alternatives.config_id||selectedPack&&selectedPack!==vmDoc.ab_actor_alternatives.pack)return [];
  const v=q('#abFlagState').value;
  return vmDoc.ab_actor_alternatives.positions.filter(p=>v===''||Number(v)===p.flag_value);
}

const spatialDoc=await fetch('./data/spatial_vm_research.json').then(r=>r.ok?r.json():null).catch(()=>null);
const exceptionDoc=await fetch('./data/spatial_exception_research.json').then(r=>r.ok?r.json():null).catch(()=>null);
const exceptionByTerminal=new Map((exceptionDoc?.exceptions||[]).map(r=>[r.terminal,r]));
function exceptionNote(g){
  const e=exceptionByTerminal.get(g.terminal);if(!e)return '';
  if(!e.matching_primary_write_candidates.length)return ' / 副レイヤー・方向補正・既知書換候補でも未解決';
  return ' / 動的書換候補: '+e.matching_primary_write_candidates.map(w=>w.site+' → 0x'+w.projected_new_attribute+(w.local_flag_guard?' / $'+w.local_flag_guard.wram+' bit'+w.local_flag_guard.bit+'='+w.local_flag_guard.expected:'')).join('; ')+'（実行順序未確認）';
}
function renderMapWriteResearch(m){
  const info=q('#mapWriteSummary'),host=q('#mapWriteResults');host.replaceChildren();
  if(!exceptionDoc){info.textContent='動的地形研究データ未収録';return;}
  const term=q('#mapWriteSearch').value.trim().toLowerCase(),scope=q('#mapWriteScope').value;
  const packs=new Set(spatialForMap(m).map(g=>g.pack));
  if(selectedPack)packs.add(selectedPack.replace(/^0x/i,'').toUpperCase());
  const all=[...exceptionDoc.map_writes,...exceptionDoc.page_copies.map(w=>({...w,opcode:'66'}))];
  const rows=all.filter(w=>(scope==='all'||packs.has(w.pack))&&(!term||JSON.stringify(w).toLowerCase().includes(term)));
  info.textContent='全 '+all.length+' 命令位置 / 一覧 '+rows.length+' 件。パック一致は元マップ証明ではありません。';
  for(const w of rows){
    const d=document.createElement('details'),h=document.createElement('summary'),pre=document.createElement('pre');
    h.textContent=w.site+' / pack '+w.pack+' / 0x'+w.opcode+(w.rect?' / '+w.layer+' ('+w.rect.join(',')+') / metatile '+w.metatile:' / page '+w.source_page_index+' → '+w.destination_page_index)+(w.local_flag_guard?' / $'+w.local_flag_guard.wram+' bit'+w.local_flag_guard.bit+'='+w.local_flag_guard.expected:'');
    pre.textContent=JSON.stringify(w,null,2);d.append(h,pre);host.append(d);
  }
}
const callerDoc=await fetch('./data/spatial_caller_research.json').then(r=>r.ok?r.json():null).catch(()=>null);
const callerByTerminal=new Map((callerDoc?.rows||[]).map(r=>[r[0],Object.fromEntries(callerDoc.columns.map((k,i)=>[k,r[i]]))]));
const spatialRows=(spatialDoc?.rows||[]).map(r=>({...Object.fromEntries(spatialDoc.columns.map((k,i)=>[k,r[i]])),caller_research:callerByTerminal.get(r[0])||null}));
function callerNote(g,cid){
  const c=g.caller_research;if(!c)return '';
  if(c.caller_family==='terrain_low_nibble_1_dispatch'){
    const attr=c.projected_attributes.find(a=>a[0]===cid);
    return ' / 0x77 地形属性変化→81:89A0'+(attr?' / 静的属性 0x'+attr[1]+(c.low_nibble1_configs.includes(cid)?'（下位4bit一致）':'（下位4bit不一致・要調査）'):'');
  }
  if(c.caller_family==='current_pack_seed79')return ' / 0x79 現在パックのシード表に一致';
  if(c.caller_family==='entry89_dispatch_family')return ' / 0x89 呼び出し経路2種';
  return '';
}

const spatialLabels={existing_edge_source:'既存リンクの元マップ',observed_dungeon_context:'既存ダンジョン観測文脈',selector_context_only:'初期構成候補・元マップ未証明',multiple_selector_contexts:'複数構成候補・元マップ未証明',selector_context_only_outside_grid:'座標範囲外・元マップ未証明',multiple_selector_contexts_outside_grid:'全構成で座標範囲外',no_selector_context:'構成未特定'};
function spatialForMap(m){return spatialRows.filter(g=>g.display_configs.includes(m.config_id)&&(!selectedPack||selectedPack==='0x'+g.pack||g.status==='existing_edge_source'));}
function spatialLine(g){return g.terminal+' / pack '+g.pack+' entry '+g.entry+' / '+g.opcode+' ('+g.rect.join(',')+') → '+g.destination_pack+' entry '+g.destination_entry+' / '+(spatialLabels[g.status]||g.status)+(g.catalog_id?' / '+g.catalog_id:' / 新規カタログ候補');}
function renderSpatialResearch(m){
  const host=q('#spatialResults'),info=q('#spatialSummary');host.replaceChildren();
  if(!spatialDoc){info.textContent='座標条件データ未収録';return;}
  const scoped=q('#spatialScope').value==='map'?spatialForMap(m):spatialRows;
  const term=q('#spatialSearch').value.trim().toLowerCase();
  const results=scoped.filter(g=>!term||JSON.stringify(g).toLowerCase().includes(term));
  info.textContent='全552命令位置 / このマップへの投影 '+spatialForMap(m).length+'件 / 一覧 '+results.length+'件（元マップ未証明の候補を含む）';
  if(callerDoc){const t=callerDoc.summary;info.textContent+=' / 地形条件照合 '+t.terrain77_low_nibble1_match+'/'+t.terrain77_testable+'件一致（静的裏付けのみ）';}

  for(const g of results){
    const d=document.createElement('details'),h=document.createElement('summary'),pre=document.createElement('pre');h.textContent=spatialLine(g)+callerNote(g,m.config_id)+exceptionNote(g);pre.textContent=JSON.stringify({...g,exception_research:exceptionByTerminal.get(g.terminal)||null},null,2);d.append(h,pre);
    for(const cid of g.display_configs){const btn=document.createElement('button');btn.textContent='投影先 '+cid;btn.onclick=()=>{const m=world.maps.find(x=>x.config_id===cid);if(m){q('#terrainToggle').checked=true;q('#spatialToggle').checked=true;selectMap(m,null,'0x'+g.pack);}};d.append(btn);}
    host.append(d);
  }
}

const terrainDoc=await fetch('./data/terrain_research.json').then(r=>r.ok?r.json():null).catch(()=>null);
const terrainCanvas=q('#terrainCanvas'), terrainStatus=q('#terrainStatus'), terrainInspect=q('#terrainInspect');
const terrainCache=new Map();
let terrainEpoch=0, terrainActive=null;
const terrainLabels={'40':'障害物候補','50':'通常床候補','51':'特殊地形候補'};
const terrainColors={'40':[187,68,76,125],'50':[33,166,116,110],'51':[255,184,30,225]};
const terrainDefault=[124,139,160,155];
function terrainGuards(m){
  return (terrainDoc?.dungeon_guards||[]).filter(g=>g.config_id===m.config_id&&(!selectedPack||g.pack===selectedPack));
}
async function renderTerrain(m){
  const epoch=++terrainEpoch;
  terrainActive=null;terrainCanvas.hidden=true;terrainInspect.textContent='座標をクリックして調査';
  if(!terrainDoc){terrainStatus.textContent='地形属性データ未収録';return;}
  const conf=terrainDoc.configs[m.config_id];
  if(!conf||conf.status!=='rom_join_verified'){terrainStatus.textContent='Mode 7 / 未検証: 通常マップの通行属性を適用しません';return;}
  const layer=terrainDoc.layers[conf.layer];
  terrainStatus.textContent='ROM照合済み '+(layer.width*layer.height).toLocaleString()+'マス / 通常床候補の連結領域 '+layer.floor_components+' / 最大 '+layer.largest_floor_component.toLocaleString()+'マス。通行可否は仮説。';
  if(!q('#terrainToggle').checked)return;
  try{
    if(!terrainCache.has(conf.layer)){
      const res=await fetch('./data/'+conf.layer);if(!res.ok)throw Error('layer HTTP '+res.status);
      const d=await res.json();if(d.metatile_width!==layer.width||d.metatile_height!==layer.height||d.metatile_ids.length!==layer.width*layer.height)throw Error('layer size mismatch');
      terrainCache.set(conf.layer,d.metatile_ids);
    }
    if(epoch!==terrainEpoch||selectedMap!==m||!q('#terrainToggle').checked)return;
    const ids=terrainCache.get(conf.layer),props=terrainDoc.tileset_properties[conf.tileset];
    terrainCanvas.width=layer.width;terrainCanvas.height=layer.height;
    const ctx=terrainCanvas.getContext('2d'),img=ctx.createImageData(layer.width,layer.height);
    for(let i=0;i<ids.length;i++){
      const a=props[String(ids[i])],c=terrainColors[a]||terrainDefault;img.data.set(c,i*4);
    }
    ctx.putImageData(img,0,0);
    if(q('#spatialToggle').checked)for(const g of spatialForMap(m)){
      const [x0,y0,x1,y1]=g.rect;
      ctx.fillStyle=g.status==='existing_edge_source'?'#63dbe9':'#c89cff';
      ctx.fillRect(x0,y0,x1-x0+1,y1-y0+1);
    }
    // Redrawn markers do not create map edges. Pack/phase status remains explicit.
    for(const g of terrainGuards(m)){
      const [x0,y0,x1,y1]=g.rect;
      ctx.fillStyle=g.status==='normal_runtime_match'?'#21e8ff':g.status==='intervention_only'?'#ff8a36':'#ffe56e';
      ctx.fillRect(x0,y0,x1-x0+1,y1-y0+1);
    }
    for(const e of sceneActors(m)){
      const x=e.grid_x_seed,y=e.grid_y_seed;
      if(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<layer.width&&y>=0&&y<layer.height){
        ctx.fillStyle=evaluateActorSpawn(e)===true?'#bd86ff':'#9470b4';ctx.fillRect(x,y,1,1);
      }
    }
    for(const e of terrainDoc.observed_obstructions||[]){
      if(e.config_id===m.config_id&&(!selectedPack||selectedPack===e.pack)){ctx.fillStyle='#ff4688';ctx.fillRect(e.x,e.y,1,1);}
    }
    for(const pos of abPreview(m)){ctx.fillStyle='#bd86ff';ctx.fillRect(pos.xy[0],pos.xy[1],1,1);}
    terrainActive={m,layer,props,ids};terrainCanvas.hidden=false;
  }catch(e){if(epoch===terrainEpoch)terrainStatus.textContent='地形レイヤー読込エラー: '+e.message;}
}
function inspectTerrain(ev){
  if(!terrainActive||!q('#terrainToggle').checked)return;
  if(ev.target!==stage&&ev.target!==mapImage)return;
  const {m,layer,props,ids}=terrainActive;
  const box=stage.getBoundingClientRect(),x=Math.floor((ev.clientX-box.left)/box.width*layer.width),y=Math.floor((ev.clientY-box.top)/box.height*layer.height);
  if(x<0||x>=layer.width||y<0||y>=layer.height)return;
  const mid=ids[y*layer.width+x],attr=props[String(mid)];
  const actors=sceneActors(m).filter(e=>e.grid_x_seed===x&&e.grid_y_seed===y);
  const guards=terrainGuards(m).filter(g=>x>=g.rect[0]&&x<=g.rect[2]&&y>=g.rect[1]&&y<=g.rect[3]);
  const obstructions=(terrainDoc.observed_obstructions||[]).filter(e=>e.config_id===m.config_id&&e.x===x&&e.y===y&&(!selectedPack||selectedPack===e.pack));
  const rows=['('+x+','+y+') metatile '+mid+' / 属性 0x'+(attr||'??')+' / '+(terrainLabels[attr]||'意味未確定')+' / '+layer.property_base];
  for(const h of mapHotspots(m)){
    if(x>=h.source_grid_x&&x<h.source_grid_x+h.source_width&&y>=h.source_grid_y&&y<h.source_grid_y+h.source_height)
      rows.push('既存の発火範囲 '+h.trigger_addr+' / '+h.confidence+' / 現在の成立条件は未確定');
  }
  for(const a of mapArrivals(m)){
    if(a.grid_x===x&&a.grid_y===y)rows.push('既存の到着点 '+a.arrival_id+' / '+(a.destination_packs||[]).join(',')+' / '+(a.confidence_classes||[]).join(','));
  }

  for(const e of actors)rows.push('配置候補 '+e.record_id+' / '+e.pack_id_hex+' / '+(evaluateActorSpawn(e)===true?'静的出現条件成立':'出現条件未確定')+' (実際の位置ではない)');
  for(const g of guards)rows.push('遷移 '+g.terminal+' / '+g.pack+' → '+g.destination_pack+' Entry '+g.destination_entry+' ('+g.arrival.join(',')+') / '+({normal_runtime_match:'通常操作の確認あり',intervention_only:'RAM介入のみ',static_candidate:'静的候補'}[g.status]));
  for(const e of obstructions)rows.push('実機観測 '+e.pack+' actor slot '+e.slot+' flag '+e.flag+' / 通常解除条件未解明');
  for(const pos of abPreview(m)){
    if(pos.xy[0]===x&&pos.xy[1]===y)rows.push('静的配置分岐: $1255 bit7='+pos.flag_value+' / '+pos.site+' / selector '+pos.selector+' (再配置の実行条件は未確定)');
  }
  if(q('#spatialToggle').checked)for(const g of spatialForMap(m)){
    if(x>=g.rect[0]&&x<=g.rect[2]&&y>=g.rect[1]&&y<=g.rect[3])rows.push('静的座標条件: '+spatialLine(g)+callerNote(g,m.config_id)+exceptionNote(g)+' / 実行・現在地は未確定');
  }
  terrainInspect.textContent=rows.join('\n');
}
stage.addEventListener('click',inspectTerrain);


const staticActors=world.entities.filter(e=>e.entity_type==='static_actor_candidate');
const catalogEdges=world.transition_edges||[];
const catalogCandidates=world.transition_candidates||[];
const transitionSummary=world.transition_catalog_summary||{};
const dialogueSummary=world.dialogue_summary||{};
const hotspotSummary=world.source_transition_hotspot_summary||{};
const audit=world.actor_seed_position_audit||{};
const sceneRequirementById=new Map(((world.scene_state_requirements||{}).scenes||[]).map(s=>[s.scene_id,s]));
const sceneStateValues=new Map();
function renderProjectProgress(){
  const p=world.project_progress||null;
  const panel=q('#projectProgress');
  if(!p){if(panel)panel.hidden=true;return;}
  q('#overallProgress').textContent=p.overall_percent!=null?`${p.overall_percent}% official baseline`:'baseline unavailable';
  const goals=q('#goalProgress'); goals.replaceChildren();
  for(const g of p.top_goals||[]){
    const card=document.createElement('div');card.className='goalCard';
    const title=document.createElement('strong');title.textContent=`${g.id} ${g.name}: ${g.percent??'?'}%`;
    const bar=document.createElement('progress');bar.max=100;bar.value=Number(g.percent||0);
    card.append(title,bar);goals.append(card);
  }
  const m=p.viewer_metrics||{};
  q('#projectMetrics').textContent=`integrated: ${m.map_count??'?'} maps / ${m.static_actor_count??'?'} actors / ${m.dialogue_sequence_count??'?'} dialogue branches / ${m.confirmed_transition_count??'?'} confirmed transitions`;
  const head=p.source_head?String(p.source_head).slice(0,7):'?';
  q('#progressMeta').textContent=`baseline ${p.official_baseline_updated_at||'?'} | main ${head} | ${p.percent_status||''}`;
  const ul=q('#progressMilestones');ul.replaceChildren();
  for(const x of p.recent_verified||[]){const li=document.createElement('li');li.textContent=`${x.area}: ${x.text}`;ul.append(li);}
}

renderProjectProgress();

q('#summary').textContent=
  String(world.maps.length)+' maps / '+String(transitionSummary.candidate_count||0)+' transition candidates ('+
  String(transitionSummary.confirmed_count||0)+' confirmed / '+String(transitionSummary.strong_candidate_count||0)+' strong) / '+
  String(staticActors.length)+' static actors / '+String(dialogueSummary.sequence_count||0)+' dialogue branches / '+
  String(hotspotSummary.hotspot_count||0)+' source hotspots / '+String((world.transition_arrivals||[]).length)+' grouped arrival points';
q('#positionNotice').textContent=
  `Actor coordinates are statically confirmed for the opcode 0x59 actor renderer: field0659/0699 -> $030B/$030D -> 81:B10F -> 16px render coordinates. `+
  `Corpus bounds check: ${audit.in_bounds??'?'} / ${audit.rows??'?'} in bounds. Sprite artwork uses a viewer bottom-center anchor approximation. `+
  `Scene-state controls are raw machine-state inputs; unknown values keep conditional actors/dialogue as candidates, while fully known values can filter actors and select a unique branch. `+
  `Click an actor to open linked event/dialogue branches above the character. Dialogue page splits are decoder-derived candidates unless separately confirmed. `+
  `Transition hotspots use independently resolved source-map coordinates; unknown source maps are never guessed from script-pack identity.`;

async function layerSummary(m){
  const out=[];
  for(const layer of m.layers){
    const d=await fetch('./data/'+layer.data).then(r=>r.json());
    out.push({
      bg:layer.bg||null,role:layer.role||'primary',
      tileset_id:d.tileset_id,layout_id:d.layout_id,
      metatile_size:[d.metatile_width,d.metatile_height],
      used_metatiles:Object.keys(d.metatile_definitions).length,
      pixel_data_included:d.pixel_data_included
    });
  }
  return out;
}

function mapEntities(m){
  return (m.entities||[]).map(id=>entityById.get(id)).filter(Boolean);
}

function mapLocationDialogues(m,pack=selectedPack){
  const rows=(m.location_dialogues||[]).map(id=>locationDialogueById.get(id)).filter(Boolean);
  if(!pack)return rows;
  return rows.filter(d=>!d.runtime_map_pack_hex||d.runtime_map_pack_hex===pack);
}

function renderLocationDialogues(m){
  const panel=q('#locationDialoguePanel');
  const host=q('#locationDialogue');
  if(!panel||!host)return;
  const allRows=mapLocationDialogues(m);
  const showCandidates=!!q('#dialogueCandidatesToggle')?.checked;
  const rows=showCandidates?allRows:allRows.filter(d=>d.viewer_default);
  panel.hidden=!allRows.length;
  host.replaceChildren();
  if(!allRows.length)return;

  const notice=document.createElement('div');
  notice.className='locationDialogueNotice';
  const hidden=allRows.length-rows.length;
  notice.textContent='場所に属する会話アーカイブです。時期候補は解析用で、正確なフラグと発話NPCが未確定の行は「現在のセリフ」として扱いません。'+(hidden?' 同familyの場所未確定候補 '+hidden+'件は analysis dialogue candidates をONにすると表示します。':'');
  host.append(notice);

  for(const d of rows){
    const item=document.createElement('details');
    item.className='locationDialogueRow';
    const summary=document.createElement('summary');
    const source=[d.dialogue_family_hex,d.subindex_hex].filter(Boolean).join(':');
    summary.textContent=(d.phase_hint||'時期未分類')+' | '+source;
    item.append(summary);

    const body=document.createElement('div');
    body.className='locationDialogueText';
    body.textContent=d.decoded_text||'';
    item.append(body);

    const meta=document.createElement('div');
    meta.className='locationDialogueMeta';
    meta.textContent=[
      d.location_label||null,
      d.runtime_map_pack_hex?'runtime map '+d.runtime_map_pack_hex:null,
      d.text_pointer||null,
      d.script_callsite||null,
      d.source_selection_status||null,
      d.phase_status||null,
      d.flag_binding_status||null,
      d.location_binding_status||null,
      d.confidence||null
    ].filter(Boolean).join(' | ');
    item.append(meta);

    item.onclick=ev=>{
      ev.stopPropagation();
      detail.textContent=JSON.stringify(d,null,2);
    };
    host.append(item);
  }
}

function realControllerRoutes(m){
  const groups=m.runtime_controller_route_contexts||[];
  const scoped=selectedPack
    ?groups.filter(g=>g.scene_pack===selectedPack)
    :(groups.length===1?groups:[]);
  return scoped.flatMap(g=>g.routes||[]);
}
function renderControllerTrail(m){
  if(!routeLayer)return;
  routeLayer.replaceChildren();
  if(!q('#routesToggle')?.checked)return;
  const route=realControllerRoutes(m).find(r=>r.id===selectedRouteId);
  if(!route)return;
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 '+m.pixel_width+' '+m.pixel_height);
  svg.setAttribute('width',String(m.pixel_width));
  svg.setAttribute('height',String(m.pixel_height));
  svg.setAttribute('aria-label','実機で確認した通行経路');
  const points=(route.observed_position_trace_grid||[])
    .map(p=>(p.x*m.grid_cell_px_x)+','+(p.y*m.grid_cell_px_y)).join(' ');
  const line=document.createElementNS(ns,'polyline');
  line.setAttribute('points',points);
  line.setAttribute('class','routeTrail');
  svg.append(line);
  for(const p of [route.source_original_scene_xy,route.arrived_at_grid]){
    const circle=document.createElementNS(ns,'circle');
    circle.setAttribute('cx',String(p.x*m.grid_cell_px_x));
    circle.setAttribute('cy',String(p.y*m.grid_cell_px_y));
    circle.setAttribute('r','5');
    circle.setAttribute('class','routePin');
    svg.append(circle);
  }
  routeLayer.append(svg);
}
function renderControllerRoutes(m){
  if(!routePanel||!routeList)return;
  const routes=realControllerRoutes(m);
  routePanel.hidden=!routes.length;
  routeList.replaceChildren();
  if(!routes.length){selectedRouteId=null;renderControllerTrail(m);return;}
  if(!routes.some(r=>r.id===selectedRouteId))selectedRouteId=routes[0].id;
  for(const r of routes){
    const button=document.createElement('button');
    button.type='button';
    button.className='nativeRouteRow'+(r.id===selectedRouteId?' active':'');
    button.textContent=r.held_button_sequence.join(' → ')+
      ' | ('+r.source_original_scene_xy.x+','+r.source_original_scene_xy.y+
      ') → ('+r.arrived_at_grid.x+','+r.arrived_at_grid.y+')';
    const note=document.createElement('small');
    note.textContent='実機72フレーム×3＋無入力120 | 通過'+
      r.observed_position_trace_grid.length+'座標 | マップ切替なし';
    button.append(note);
    button.onclick=()=>{
      selectedRouteId=r.id;
      selectedFocus={map_config_id:m.config_id,grid_x:r.arrived_at_grid.x,grid_y:r.arrived_at_grid.y};
      renderControllerRoutes(m);
      renderFocus(m);
      detail.textContent=JSON.stringify(r,null,2);
    };
    routeList.append(button);
  }
  renderControllerTrail(m);
}

function mapActorPacks(m){
  return [...new Set([
    ...mapEntities(m)
      .filter(e=>e.entity_type==='static_actor_candidate'&&e.pack_id_hex)
      .map(e=>e.pack_id_hex),
    ...(m.runtime_pack_location_contexts||[]).map(c=>c.pack_id_hex).filter(Boolean)
  ])].sort();
}

function sceneIdFor(m=selectedMap,pack=selectedPack){
  return m&&pack?`${m.config_id}@${pack}`:null;
}

function stateInputKey(input){
  if(!input)return '';
  if(input.kind==='flag'||input.kind==='bitset_bit')return `bit:${input.wram}:${input.bit}`;
  if(input.kind==='relation_resolver_condition')return `relation:${input.key}:${input.subkey||'0x00'}`;
  return `${input.kind||'state'}:${input.wram||input.key||input.operand||''}:${input.bit??''}`;
}

function stateInputLabel(input){
  if(input.kind==='flag')return `flag ${input.spec||''} ${input.wram}.bit${input.bit}`;
  if(input.kind==='bitset_bit')return `bitset ${input.wram}.bit${input.bit}`;
  if(input.kind==='relation_resolver_condition')return `relation ${input.key}/${input.subkey||'0x00'}`;
  return input.kind||'state';
}

function stateStore(sceneId){
  if(!sceneId)return null;
  if(!sceneStateValues.has(sceneId))sceneStateValues.set(sceneId,new Map());
  return sceneStateValues.get(sceneId);
}

function stateValue(input,sceneId=null){
  sceneId=sceneId||sceneIdFor();
  const store=sceneId?sceneStateValues.get(sceneId):null;
  const key=stateInputKey(input);
  return store&&store.has(key)?store.get(key):null;
}

function sceneActorCandidates(m,pack=selectedPack){
  const actors=mapEntities(m).filter(e=>e.entity_type==='static_actor_candidate');
  const packs=mapActorPacks(m);
  if(pack)return actors.filter(e=>e.pack_id_hex===pack);
  if(packs.length===1)return actors.filter(e=>e.pack_id_hex===packs[0]);
  return [];
}

function evaluateActorSpawn(e){
  const spawn=e.spawn_condition||null;
  if(!spawn)return null;
  if(spawn.condition_status==='confirmed_static_unconditional')return true;
  if(spawn.condition_status==='confirmed_static_flag'&&spawn.flag_wram!=null){
    const v=stateValue({kind:'flag',wram:spawn.flag_wram,bit:spawn.flag_bit},e.scene_id);
    if(v==null)return null;
    return spawn.branch_opcode==='B4'?v===0:v!==0;
  }
  if(spawn.condition_status==='confirmed_static_bitset_expression'){
    const terms=spawn.terms||[];
    if(!terms.length)return null;
    for(const term of terms){
      const v=stateValue({kind:'bitset_bit',wram:term.wram,bit:term.bit},e.scene_id);
      if(v==null)return null;
      if(v!==Number(term.expected_value))return false;
    }
    return true;
  }
  return null;
}

function sceneActors(m,pack=selectedPack){
  return sceneActorCandidates(m,pack).filter(e=>evaluateActorSpawn(e)!==false);
}

function populateScenePack(m,requestedPack=null){
  const sel=q('#scenePack');
  const packs=mapActorPacks(m);
  const options=[...packs];
  if(requestedPack&&!options.includes(requestedPack))options.push(requestedPack);
  sel.replaceChildren();
  const placeholder=document.createElement('option');
  placeholder.value='';
  placeholder.textContent=packs.length>1?'select scene pack':'auto';
  sel.append(placeholder);
  for(const pack of options.sort()){
    const o=document.createElement('option');
    o.value=pack;
    const count=mapEntities(m).filter(e=>e.entity_type==='static_actor_candidate'&&e.pack_id_hex===pack).length;
    const named=(m.runtime_pack_location_contexts||[]).find(c=>c.pack_id_hex===pack);
    o.textContent=pack+(named?' | '+named.label:count?' ('+count+' actors)':' (no mapped actor set)');
    sel.append(o);
  }
  sel.value=requestedPack||'';
}

function populateStateControls(m,pack=selectedPack){
  const controls=q('#stateControls'),status=q('#stateStatus'),reset=q('#stateReset');
  controls.replaceChildren();
  const sceneId=sceneIdFor(m,pack);
  if(!sceneId){
    status.textContent='scene pack is unresolved; state evaluation is unavailable';
    reset.disabled=true;
    return;
  }
  const req=sceneRequirementById.get(sceneId);
  if(!req){
    status.textContent=sceneId+' | state requirement not registered';
    reset.disabled=true;
    return;
  }
  const unique=new Map();
  for(const input of req.state_inputs||[]){
    const key=stateInputKey(input);
    if(key&&!unique.has(key))unique.set(key,input);
  }
  const store=stateStore(sceneId);
  for(const [key,input] of unique){
    const lab=document.createElement('label');lab.className='stateField';
    const name=document.createElement('span');name.textContent=stateInputLabel(input);
    const sel=document.createElement('select');
    for(const [value,label] of [['?','?'],['0','0'],['1','1']]){
      const opt=document.createElement('option');opt.value=value;opt.textContent=label;sel.append(opt);
    }
    sel.value=store.has(key)?String(store.get(key)):'?';
    sel.title=JSON.stringify(input);
    sel.onchange=()=>{
      if(sel.value==='?')store.delete(key);else store.set(key,Number(sel.value));
      clearDialogue();
      renderActors(m);
      populateStateControls(m,pack);
    };
    lab.append(name,sel);controls.append(lab);
  }
  const assigned=[...unique.keys()].filter(k=>store.has(k)).length;
  const unresolved=(req.unresolved_predicates||[]).length;
  status.textContent=`${sceneId} | raw state ${assigned}/${unique.size} set${unresolved?' | unresolved predicate '+unresolved:''}`;
  reset.disabled=store.size===0;
  reset.onclick=()=>{
    store.clear();clearDialogue();renderActors(m);populateStateControls(m,pack);
  };
}

function mapDisplayName(m,pack=null){
  const titles=(m.runtime_pack_location_contexts||[])
    .filter(c=>c.pack_id_hex===pack&&c.identity_status==='confirmed_onscreen_title_runtime_scene');
  if(titles.length===1)return titles[0].label+' ('+m.config_id+')';
  const actors=pack
    ? mapEntities(m).filter(e=>e.entity_type==='static_actor_candidate'&&e.pack_id_hex===pack)
    : mapEntities(m).filter(e=>e.entity_type==='static_actor_candidate');
  const labels=[...new Set(actors.map(e=>e.location_label).filter(Boolean))];
  if(labels.length===1)return labels[0];
  if(labels.length>1)return m.config_id+' ('+labels.join(' / ')+')';
  if(pack){
    const archiveLabels=[...new Set(mapLocationDialogues(m,pack).map(d=>d.location_label).filter(Boolean))];
    if(archiveLabels.length===1)return archiveLabels[0]+' ('+m.config_id+')';
  }
  // Guard against the stale render-catalog label that was formerly injected
  // into the shared t04/l008 configuration. Location identity is pack/instance
  // context, not layout identity.
  if(m.config_id==='cfg_t04_l008_v2'){
    return m.config_id+' (location unresolved / shared village layout)';
  }
  return m.display_name||m.config_id;
}

function mapArrivals(m){
  return (m.transition_arrivals||[]).map(id=>arrivalById.get(id)).filter(Boolean);
}

function mapHotspots(m){
  return (m.source_transition_hotspots||[]).map(id=>hotspotById.get(id)).filter(Boolean);
}

function applyZoom(){
  if(!selectedMap)return;
  const z=Number(q('#zoom').value);
  q('#zoomValue').textContent=Math.round(z*100)+'%';
  stage.style.width=selectedMap.pixel_width+'px';
  stage.style.height=selectedMap.pixel_height+'px';
  stage.style.transform=`scale(${z})`;
  sizer.style.width=(selectedMap.pixel_width*z)+'px';
  sizer.style.height=(selectedMap.pixel_height*z)+'px';
}

function clearDialogue(){
  dialogueLayer.replaceChildren();
}

function actorSpeaker(e){
  const s=e.sprite_semantics||{};
  if(s.character_name)return s.character_name;
  if(s.appearance_class)return s.appearance_class;
  if(s.semantic_role&&s.semantic_role!=='unknown')return s.semantic_role;
  return e.record_id||e.selector_hex||'actor';
}

function evaluateDialogueCondition(seq){
  const c=seq.condition_detail||null;
  if(!c){
    if(!seq.condition||seq.condition==='single validated source selection')return true;
    return null;
  }
  const id=c.condition_id||'';
  if(id==='always'||c.status==='confirmed_static_single_path')return true;
  if(!id.startsWith('common_'))return null;
  const primary=(c.flag_tests||[]).find(x=>x.spec==='0x65')||(c.flag_tests||[])[0];
  const rel=c.relation_test||null;
  if(!primary||!rel)return null;
  const flag=stateValue({kind:'flag',wram:primary.wram,bit:primary.bit},seq.scene_id);
  const relation=stateValue({kind:'relation_resolver_condition',key:rel.key,subkey:rel.subkey},seq.scene_id);
  // Three-valued evaluation with short-circuiting.
  let common=null;
  if(flag===0)common=false;
  else if(flag!=null&&relation!=null)common=(flag!==0)&&(relation===0);
  if(id==='common_true')return common;
  if(id==='common_false')return common==null?null:!common;
  if(id==='common_false_flag0B_clear'||id==='common_false_flag0B_set'){
    if(common===true)return false;
    if(common==null)return null;
    const secondary=(c.flag_tests||[]).find(x=>x.spec==='0x0B');
    if(!secondary)return null;
    const v=stateValue({kind:'flag',wram:secondary.wram,bit:secondary.bit},seq.scene_id);
    if(v==null)return null;
    return id.endsWith('_clear')?v===0:v!==0;
  }
  return null;
}

function openDialogue(e){
  clearDialogue();
  const spawn=e.spawn_condition||null;
  const sequences=(e.dialogue_refs||[]).map(id=>dialogueById.get(id)).filter(Boolean);
  const win=document.createElement('div');
  win.className='dialogueWindow'+(e.y<140?' below':'');
  win.style.left=e.x+'px'; win.style.top=e.y+'px';
  win.onclick=ev=>ev.stopPropagation();

  const header=document.createElement('div'); header.className='dialogueHeader';
  const speaker=document.createElement('strong'); speaker.textContent=actorSpeaker(e);
  header.append(speaker);

  const branch=document.createElement('select'); branch.className='dialogueBranch';
  const sequenceState=sequences.map(evaluateDialogueCondition);
  const allBranchStateKnown=sequenceState.length>0&&sequenceState.every(v=>v!==null);
  const matchedBranches=sequenceState.map((v,i)=>v===true?i:-1).filter(i=>i>=0);
  const showUnresolvedCandidates=!!q('#dialogueCandidatesToggle')?.checked;
  const visibleBranchIndexes=sequenceState.map((v,i)=>(v===true||(showUnresolvedCandidates&&v===null))?i:-1).filter(i=>i>=0);
  if(sequences.length>1){
    const unresolved=document.createElement('option');
    unresolved.value='';
    unresolved.textContent=matchedBranches.length?'resolved branch':(showUnresolvedCandidates?'analysis candidates':'state unresolved; dialogue hidden');
    branch.append(unresolved);
    for(const i of visibleBranchIndexes){
      const seq=sequences[i];
      const opt=document.createElement('option');
      const cond=seq.condition&&seq.condition!=='single validated source selection'?seq.condition:'';
      const mark=sequenceState[i]===true?'OK ':'? ';
      opt.value=String(i);
      opt.textContent=mark+(seq.text_record_id||seq.event_source||('branch '+(i+1)))+(cond?' | conditional':'');
      if(cond)opt.title=cond;
      branch.append(opt);
    }
    header.append(branch);
  }else if(sequences.length===1){
    const tag=document.createElement('span');
    tag.textContent=sequences[0].text_record_id||sequences[0].event_source||'dialogue';
    header.append(tag);
  }

  const actorMeta=document.createElement('div'); actorMeta.className='dialogueMeta actorSpriteMeta';
  const sem=e.sprite_semantics||{}, dir=e.directional_sprite||{}, beh=e.actor_behavior||{};
  const actorBits=[
    e.record_id,e.selector_hex,
    e.sprite_group!=null?'group '+e.sprite_group:null,
    sem.semantic_role&&sem.semantic_role!=='unknown'?'role '+sem.semantic_role:null,
    sem.confidence?'semantic '+sem.confidence:null,
    beh.behavior_class?'behavior '+beh.behavior_class:null,
    beh.record_body_shape?'body '+beh.record_body_shape:null,
    beh.initial_facing_candidate?'facing? '+beh.initial_facing_candidate:null,
    dir.direction_binding_status||null,
    spawn?.condition_status?'spawn '+spawn.condition_status:null,
  ].filter(Boolean);
  actorMeta.textContent=actorBits.join(' | ');
  actorMeta.title=[
    sem.appearance_class?'appearance: '+sem.appearance_class:null,
    sem.character_name?'identity: '+sem.character_name:null,
    dir.right_frames?'RIGHT '+dir.right_frames:null,
    dir.front_frames?'FRONT '+dir.front_frames:null,
    dir.left_frames?'LEFT '+dir.left_frames:null,
    dir.back_frames?'BACK '+dir.back_frames:null,
    dir.walk_animation?'walk '+dir.walk_animation:null,
    beh.controller_pointer?'controller: '+beh.controller_pointer:null,
    beh.controller_dispatch_grammar?'dispatch: '+beh.controller_dispatch_grammar:null,
    beh.record_body_size!=null?'body size: '+beh.record_body_size:null,
    beh.body_prefix_size!=null?'body prefix: '+beh.body_prefix_size:null,
    beh.body_suffix_size!=null?'body suffix: '+beh.body_suffix_size:null,
    beh.body_suffix_hex?'body suffix bytes: '+beh.body_suffix_hex:null,
    beh.field_0719_seed_hex?'field0719: '+beh.field_0719_seed_hex:null,
    beh.validated_event_source_count!=null?'validated sources: '+beh.validated_event_source_count:null,
    beh.decoded_dialogue_source_count!=null?'decoded dialogue sources: '+beh.decoded_dialogue_source_count:null,
    beh.evidence?'behavior evidence: '+beh.evidence:null,
    sem.evidence?'semantic evidence: '+sem.evidence:null,
    spawn?.condition_expr?'spawn condition: '+spawn.condition_expr:null,
    spawn?.predicate_bytecode?'spawn bytecode: '+spawn.predicate_bytecode:null,
    spawn?.evidence?'spawn evidence: '+spawn.evidence:null,
  ].filter(Boolean).join('\n');
  const text=document.createElement('div'); text.className='dialogueText';
  const meta=document.createElement('div'); meta.className='dialogueMeta';
  const controls=document.createElement('div'); controls.className='dialogueControls';
  const prev=document.createElement('button'); prev.textContent='隨ｳﾂ';
  const next=document.createElement('button'); next.textContent='隹ｺ・｡邵ｺ・ｸ';
  const close=document.createElement('button'); close.textContent='Close';
  const page=document.createElement('span'); page.className='dialoguePage';
  controls.append(prev,next,close,page);
  win.append(header,actorMeta,text,meta,controls);
  dialogueLayer.append(win);

  let branchIndex=sequences.length===1
    ? (sequenceState[0]===true?0:(showUnresolvedCandidates&&sequenceState[0]===null?0:-1))
    : (matchedBranches.length===1?matchedBranches[0]:-1);
  let pageIndex=0;
  if(branch.options.length)branch.value=branchIndex>=0?String(branchIndex):'';

  function currentSequence(){
    return branchIndex>=0?(sequences[branchIndex]||null):null;
  }

  function renderPage(){
    const seq=currentSequence();
    if(!seq){
      if(sequences.length){
        text.textContent=allBranchStateKnown
          ? 'No dialogue branch matches the current raw state.'
          : (showUnresolvedCandidates
              ? 'Story state is unresolved. Analysis candidates are enabled.'
              : 'Story state is unresolved. Dialogue is hidden until the state is resolved. Enable analysis candidates only when inspecting alternate branches.');
        meta.textContent=`${e.record_id||''} | ${e.selector_hex||''} | branch state ${allBranchStateKnown?'evaluated':'unresolved'}`;
        detail.textContent=JSON.stringify({actor:e,dialogue_candidates:sequences,condition_results:sequenceState},null,2);
      }else{
        text.textContent='No dialogue data is linked to this actor yet.';
        meta.textContent=`${e.record_id||''} | ${e.selector_hex||''}`;
      }
      prev.disabled=true; next.disabled=true; page.textContent='0/0';
      return;
    }
    const pages=seq.pages||[];
    const p=pages[pageIndex];
    text.textContent=p?.text||'Event is linked, but dialogue text is not decoded yet.';
    const stateResult=sequenceState[branchIndex];
    const bits=[seq.text_record_id,seq.event_source,seq.confidence,seq.condition,stateResult===true?'state:match':stateResult===false?'state:not-match':'state:unknown'].filter(Boolean);
    meta.textContent=bits.join(' | ');
    prev.disabled=pageIndex<=0;
    next.disabled=pages.length===0;
    next.textContent=pageIndex+1<pages.length?'Next':'Close';
    page.textContent=pages.length?`${pageIndex+1}/${pages.length}`:'0/0';
    detail.textContent=JSON.stringify({actor:e,dialogue_sequence:seq},null,2);
  }

  branch.onchange=()=>{branchIndex=branch.value===''?-1:Number(branch.value);pageIndex=0;renderPage();};
  prev.onclick=ev=>{ev.stopPropagation();if(pageIndex>0){pageIndex--;renderPage();}};
  next.onclick=ev=>{
    ev.stopPropagation();
    const pages=currentSequence()?.pages||[];
    if(!pages.length)return;
    if(pageIndex+1<pages.length){pageIndex++;renderPage();}else clearDialogue();
  };
  close.onclick=ev=>{ev.stopPropagation();clearDialogue();};
  text.onclick=ev=>{
    ev.stopPropagation();
    const pages=currentSequence()?.pages||[];
    if(!pages.length)return;
    if(pageIndex+1<pages.length){pageIndex++;renderPage();}else clearDialogue();
  };
  renderPage();
}

function renderFocus(m){
  focusLayer.replaceChildren();
  if(!selectedFocus||selectedFocus.map_config_id!==m.config_id)return;
  if(selectedFocus.grid_x==null||selectedFocus.grid_y==null)return;
  const marker=document.createElement('div'); marker.className='focusMarker';
  marker.style.left=(selectedFocus.grid_x*m.grid_cell_px_x)+'px';
  marker.style.top=(selectedFocus.grid_y*m.grid_cell_px_y)+'px';
  focusLayer.append(marker);
  requestAnimationFrame(()=>{
    const z=Number(q('#zoom').value);
    const x=selectedFocus.grid_x*m.grid_cell_px_x*z;
    const y=selectedFocus.grid_y*m.grid_cell_px_y*z;
    viewport.scrollTo({left:Math.max(0,x-viewport.clientWidth/2),top:Math.max(0,y-viewport.clientHeight/2),behavior:'smooth'});
  });
}

function renderArrivals(m){
  arrivalLayer.replaceChildren();
  if(!q('#arrivalsToggle').checked)return;
  const labels=q('#labelsToggle').checked;
  for(const a of mapArrivals(m)){
    const b=document.createElement('button');
    b.className='arrival'+(a.confidence_classes.includes('confirmed')?' confirmed':'');
    b.style.left=a.x+'px'; b.style.top=a.y+'px';
    const entries=a.destination_entry_ids||[];
    b.title=`${(a.destination_packs||[]).join(',')} entries ${entries.join(',')} grid(${a.grid_x},${a.grid_y}) x${a.candidate_row_count}`;
    if(labels){
      const lab=document.createElement('span'); lab.className='arrivalLabel';
      lab.textContent=entries.length<=2?`遶翫・{entries.join('/')}`:`遶翫・{entries.length} entries`; b.append(lab);
    }
    b.onclick=ev=>{ev.stopPropagation(); detail.textContent=JSON.stringify(a,null,2);};
    arrivalLayer.append(b);
  }
}

function renderHotspots(m){
  hotspotLayer.replaceChildren();
  if(!q('#transitionsToggle').checked)return;
  for(const h of mapHotspots(m)){
    if(h.source_grid_x==null||h.source_grid_y==null)continue;
    const b=document.createElement('button');
    b.className='hotspot'+((h.confidence||'').startsWith('confirmed')?' confirmed':'');
    b.style.left=(h.source_grid_x*m.grid_cell_px_x)+'px';
    b.style.top=(h.source_grid_y*m.grid_cell_px_y)+'px';
    b.style.width=((h.source_width||1)*m.grid_cell_px_x)+'px';
    b.style.height=((h.source_height||1)*m.grid_cell_px_y)+'px';
    const dest=h.destination_config_id?(byId.has(h.destination_config_id)?mapDisplayName(byId.get(h.destination_config_id)):h.destination_config_id):'destination unresolved';
    b.title=`${dest} | ${h.trigger_type||h.hotspot_type||'transition'} | ${h.confidence}`;
    b.onclick=ev=>{
      ev.stopPropagation(); clearDialogue(); detail.textContent=JSON.stringify(h,null,2);
      if(h.destination_config_id&&byId.has(h.destination_config_id)){
        selectMap(byId.get(h.destination_config_id),{
          map_config_id:h.destination_config_id,
          grid_x:h.destination_x,
          grid_y:h.destination_y,
          source_hotspot_id:h.hotspot_id
        },h.destination_pack||null);
      }
    };
    hotspotLayer.append(b);
  }
}

function addDot(button){
  const dot=document.createElement('span'); dot.className='dot'; button.prepend(dot);
}

function addTransparentSprite(button,e){
  const img=new Image();
  img.onload=()=>{
    const c=document.createElement('canvas');
    c.width=img.naturalWidth; c.height=img.naturalHeight;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0);
    const frame=ctx.getImageData(0,0,c.width,c.height), d=frame.data;
    const bg=[d[0],d[1],d[2]], seen=new Uint8Array(c.width*c.height), stack=[];
    for(let x=0;x<c.width;x++){stack.push(x,(c.height-1)*c.width+x);}
    for(let y=0;y<c.height;y++){stack.push(y*c.width,y*c.width+c.width-1);}
    while(stack.length){
      const i=stack.pop(); if(i<0||i>=seen.length||seen[i])continue; seen[i]=1;
      const o=i*4; if(d[o]!==bg[0]||d[o+1]!==bg[1]||d[o+2]!==bg[2])continue;
      d[o+3]=0; const x=i%c.width, y=Math.floor(i/c.width);
      if(x)stack.push(i-1); if(x+1<c.width)stack.push(i+1);
      if(y)stack.push(i-c.width); if(y+1<c.height)stack.push(i+c.width);
    }
    ctx.putImageData(frame,0,0); c.title=e.selector_hex; button.prepend(c);
  };
  img.onerror=()=>addDot(button);
  img.src=e.sprite_asset;
}

function renderActors(m){
  actorLayer.replaceChildren();
  const show=q('#actorsToggle').checked;
  const labels=q('#labelsToggle').checked;
  if(!show)return;
  const canonical=q('#profile').value==='canonical';
  for(const e of sceneActors(m)){
    const b=document.createElement('button');
    const spawn=e.spawn_condition||null;
    const spawnEval=evaluateActorSpawn(e);
    const spawnNeedsState=spawn?.visibility_when_state_unknown==='candidate';
    const spawnConditional=spawnNeedsState&&spawnEval===null;
    const spawnResolved=spawnNeedsState&&spawnEval===true;
    b.className='actor candidate'+(spawnConditional?' stateConditional':'')+(spawnResolved?' stateResolved':'');
    b.style.left=e.x+'px'; b.style.top=e.y+'px';
    const role=e.sprite_semantics?.semantic_role&&e.sprite_semantics.semantic_role!=='unknown'?' '+e.sprite_semantics.semantic_role:'';
    b.title=`${e.record_id} ${e.selector_hex}${role} grid(${e.grid_x_seed},${e.grid_y_seed}) dialogue:${(e.dialogue_refs||[]).length} spawn:${spawn?.condition_status||'unknown'} eval:${spawnEval==null?'?':spawnEval}`;
    if(canonical&&e.sprite_asset){
      addTransparentSprite(b,e);
    }else{
      addDot(b);
    }
    if(labels){
      const lab=document.createElement('span'); lab.className='actorLabel';
      lab.textContent=`${spawnConditional?'? ':''}${e.selector_hex} ${e.record_id}`; b.append(lab);
    }
    b.onclick=ev=>{ev.stopPropagation(); openDialogue(e);};
    actorLayer.append(b);
  }
}

function renderMap(m){
  const canonical=q('#profile').value==='canonical';
  stage.style.width=m.pixel_width+'px'; stage.style.height=m.pixel_height+'px';
  gridLayer.classList.toggle('on',q('#gridToggle').checked);
  gridLayer.style.backgroundSize=`${m.grid_cell_px_x}px ${m.grid_cell_px_y}px`;
  if(canonical&&m.canonical_image){
    mapImage.hidden=false; mapImage.src=m.canonical_image;
    q('#assetStatus').textContent='canonical local map image + static actor / event / transition overlays';
    mapImage.onerror=()=>{
      mapImage.hidden=true;
      q('#assetStatus').textContent='canonical map PNG not found locally; structural overlays remain available';
    };
  }else{
    mapImage.hidden=true; mapImage.removeAttribute('src');
    q('#assetStatus').textContent='canonical assets disabled for this profile';
  }
  renderHotspots(m); renderArrivals(m); renderActors(m); renderControllerTrail(m); renderFocus(m); applyZoom(); renderTerrain(m);
}

function renderAnalysisEvidence(m){ const actors=sceneActorCandidates(m), visible=sceneActors(m), dialogues=visible.flatMap(e=>(e.dialogue_refs||[]).map(id=>dialogueById.get(id)).filter(Boolean)), unresolved=dialogues.filter(d=>d.condition_status==="predicate_unresolved_static"||d.branch_selection_policy==="preserve_all_candidates_until_state_resolved"), conditional=actors.filter(e=>(e.spawn_condition||{}).visibility_when_state_unknown==="candidate"), hotspots=mapHotspots(m), arrivals=mapArrivals(m), related=catalogEdges.filter(e=>e.source_config_id===m.config_id||e.destination_config_id===m.config_id); const cards=[["Scene / pack",selectedPack||"unresolved",mapActorPacks(m).length+" actor pack(s)",selectedPack?"confidenceConfirmed":"confidenceUnresolved"],["NPC actors",String(visible.length),conditional.length+" conditional/unresolved",conditional.length?"confidenceCandidate":"confidenceConfirmed"],["Dialogue",String(dialogues.length),unresolved.length+" unresolved branch(es)",unresolved.length?"confidenceUnresolved":"confidenceConfirmed"],["Transitions",String(related.length),hotspots.length+" hotspots / "+arrivals.length+" arrivals",related.length?"confidenceConfirmed":"confidenceCandidate"]]; const host=q("#analysisSummary"); host.replaceChildren(); for(const [title,value,note,cls] of cards){const d=document.createElement("div"),st=document.createElement("strong"),sm=document.createElement("small");d.className="analysisCard "+cls;st.textContent=title+": "+value;sm.textContent=note;d.append(st,sm);host.append(d);} q("#analysisDetail").textContent=JSON.stringify({map_config_id:m.config_id,active_scene_pack:selectedPack,available_actor_packs:mapActorPacks(m),evidence:{opcode59_coordinate_binding:"statically confirmed for opcode 0x59 actor renderer",actor_seed_position_audit:audit,active_actor_count:visible.length,conditional_actor_candidates:conditional.map(e=>({record_id:e.record_id,selector_hex:e.selector_hex,spawn_condition:e.spawn_condition})),dialogue_branch_count:dialogues.length,unresolved_dialogue_branches:unresolved.map(d=>({id:d.dialogue_sequence_id,condition_status:d.condition_status,policy:d.branch_selection_policy,event_source:d.event_source})),source_transition_hotspots:hotspots,transition_arrivals:arrivals,bound_transition_edges:related},interpretation_rule:"confirmed evidence and unresolved candidates are displayed separately; unresolved state is never promoted to current game state"},null,2); }

async function selectMap(m,focus=null,pack=undefined){
  const packs=mapActorPacks(m);
  const lastMapAndPack=(selectedMap?.config_id||'')+'@'+(selectedPack||'');
  selectedMap=m;
  selectedFocus=focus;
  selectedPack=(pack!==undefined&&pack!==null&&pack!=='') ? pack : (packs.length===1?packs[0]:null);
  if(lastMapAndPack!==m.config_id+'@'+(selectedPack||''))selectedRouteId=null;
  populateScenePack(m,selectedPack);
  populateStateControls(m,selectedPack);
  clearDialogue();
  document.querySelectorAll('.mapButton').forEach(b=>b.classList.toggle('active',b.dataset.id===m.config_id));
  q('#title').textContent=mapDisplayName(m,selectedPack)+(selectedPack?' ['+selectedPack+']':(packs.length>1?' [scene pack unresolved]':''));
  renderMap(m);
  renderAnalysisEvidence(m); renderVMResearch(m); renderSpatialResearch(m); renderMapWriteResearch(m);
  renderLocationDialogues(m);
  renderControllerRoutes(m);
  detail.textContent='loading structural layers...';
  detail.textContent=JSON.stringify({
    ...m,
    entity_count:mapEntities(m).length,
    active_scene_pack:selectedPack,
    available_actor_packs:mapActorPacks(m),
    static_actor_count:sceneActors(m).length,
    catalog_scene_actor_count:sceneActorCandidates(m).length,
    conditional_actor_candidate_count:sceneActorCandidates(m).filter(e=>e.spawn_condition?.visibility_when_state_unknown==='candidate'&&evaluateActorSpawn(e)==null).length,
    state_resolved_conditional_actor_count:sceneActorCandidates(m).filter(e=>e.spawn_condition?.visibility_when_state_unknown==='candidate'&&evaluateActorSpawn(e)===true).length,
    state_hidden_actor_count:sceneActorCandidates(m).filter(e=>evaluateActorSpawn(e)===false).length,
    unconditional_actor_count:sceneActorCandidates(m).filter(e=>e.spawn_condition?.visibility_when_state_unknown==='visible').length,
    all_static_actor_count:mapEntities(m).filter(e=>e.entity_type==='static_actor_candidate').length,
    dialogue_branch_count:sceneActors(m).reduce((n,e)=>n+(e.dialogue_refs||[]).length,0),
    location_dialogue_archive_count:mapLocationDialogues(m).length,
    source_transition_hotspot_count:mapHotspots(m).length,
    transition_arrival_count:mapArrivals(m).length,
    layer_summary:await layerSummary(m)
  },null,2);
  edges.replaceChildren();
  unbound.replaceChildren();
  const showTransitions=q('#transitionsToggle').checked;
  if(!showTransitions){ q('#unboundCount').textContent=''; return; }
  const es=catalogEdges.filter(e=>e.source_config_id===m.config_id||e.destination_config_id===m.config_id);
  for(const e of es){
    const div=document.createElement('div');
    div.className='edge '+(e.confidence==='confirmed'?'confirmed':'strong');
    const forward=e.source_config_id===m.config_id;
    const other=forward?e.destination_config_id:e.source_config_id;
    const otherName=byId.has(other)?mapDisplayName(byId.get(other)):other;
    const coordVariants=e.native_boundary_context?.coordinate_variants||[];
    const arrival=coordVariants.length>1
      ?' | 座標別：'+coordVariants.map(v=>'('+v.source_cell.x+','+v.source_cell.y+')→('+v.arrival.x+','+v.arrival.y+')').join(' / ')
      :(e.destination_x!=null&&e.destination_y!=null)?' @ ('+e.destination_x+','+e.destination_y+')':'';
    div.append(document.createTextNode((forward?'遶翫・':'遶翫・')+otherName+' | '+(e.trigger_type||'transition')+arrival+' | '+e.confidence));
    const go=document.createElement('button'); go.className='edgeGo'; go.textContent='inspect map'; go.title='Analysis preview only: story conditions and player state are not verified.';
    go.onclick=ev=>{
      ev.stopPropagation();
      if(byId.has(other)){
        let focus=forward&&e.destination_x!=null&&e.destination_y!=null?{map_config_id:other,grid_x:e.destination_x,grid_y:e.destination_y}:null;
        if(forward&&coordVariants.length>1){
          // Dynamic return: never silently select the representative
          // destination when the investigated source cell is unknown.
          const matched=selectedFocus?.map_config_id===m.config_id
            ?coordVariants.find(v=>v.source_cell.x===selectedFocus.grid_x&&v.source_cell.y===selectedFocus.grid_y)
            :null;
          focus=matched?{map_config_id:other,grid_x:matched.arrival.x,grid_y:matched.arrival.y}:null;
        }
        const targetPack=forward?(e.destination_pack||null):(e.source_pack||null);
        selectMap(byId.get(other),focus,targetPack);
      }
    };
    const evidenceHint = document.createElement('small');
    const nb = e.native_boundary_context;
    const boundaryLabel = nb
      ? ((nb.source_region.evidence_status === 'confirmed_exact_cell' ? ' | 出口座標確認済み' : ' | 出口範囲は候補')
        +(coordVariants.length>1?' | 座標別到着先 '+coordVariants.length+'件':''))
      : '';
    // selectedFocus is a viewer research coordinate, NOT a live player state.
    const spatial=e.activation_gate?.spatial_condition;
    let researchPosition='';
    if(forward&&spatial&&selectedFocus?.map_config_id===m.config_id&&
       Number.isInteger(selectedFocus.grid_x)&&Number.isInteger(selectedFocus.grid_y)){
      const x=selectedFocus.grid_x, y=selectedFocus.grid_y;
      const inside=x>=spatial.x_min&&x<=spatial.x_max&&y>=spatial.y_min&&y<=spatial.y_max;
      researchPosition=inside?' | 参照座標は発生範囲内（発火未証明）':' | 参照座標は発生範囲外';
    }
    const measuredPath=e.runtime_spatial_proof;
    const measuredNote=measuredPath?.runtime_path_confirmed
      ?' | 実機移動・到着座標を確認（命令PCは未確認）'
      :'';
    const cheatNote=e.runtime_cheat_entry_proof?.observed_in_game_transition
      ?' | 解析用座標ワープ後に入口を実機確認（徒歩経路は未確認）'
      :'';
    const savedReturnNote=e.runtime_saved_origin_context?.source_stepped_by_real_controller
      ?' | 洞窟出口を実機確認（世界の帰還座標はセーブ状態依存）'
      :'';
    const dungeonFloorNote=e.runtime_floor_transition_proof?.source_movement_confirmed
      ?' | 縦穴を降りて別区画へ実機移動（起点は解析ワープ・命令PC未確認）'
      :'';
    const reverseStairNote=e.runtime_reverse_stair_proof?.returned_via_real_gamepad
      ?' | 階段から前区画へ戻る実機イベント（元の世界入場は座標ワープ）'
      :'';
    const worldBatchNote=e.runtime_world_entry_batch_probe?.actual_SNES_gamepad_triggered_event
      ?' | 世界の入口直前から実機入場を確認（手前までは解析用座標ワープ）'
      :'';
    const sceneWorldReturnNote=e.runtime_scene_saved_world_return_proof?.observed_runtime_map_switch
      ?' | 出発場面から世界へ通常操作で帰還（帰還先は元の保存マップ情報に依存）'
      :'';
    const pack96ModalReturnNote=e.runtime_pack96_modal_world_return_proof?.title_modal_A_button_cleared
      ?' | 音無しの洞窟：地名表示A解除後Upで世界へ実機帰還（初期座標39,7は一時値）'
      :'';
    const pack82DialogueReturnNote=e.runtime_pack82_dialogue_saved_world_return_proof?.observed_runtime_map_switch
      ?' | 村の会話をAで進めた後、Downで保存済み世界に実機帰還（別の進行状態は未検証）'
      :'';
    const pack60EventReturnNote=e.runtime_pack60_village_phase_world_return_proof?.observed_runtime_map_switch
      ?' | 村の会話・景観変化の後に実機で世界へ帰還（物語の状態に依存）'
      :'';
    evidenceHint.textContent = (e.activation_gate?.evaluation === 'unknown' ? '実行条件未確定' : '条件検証済み') + boundaryLabel + measuredNote + cheatNote  + savedReturnNote  + dungeonFloorNote + reverseStairNote + worldBatchNote + sceneWorldReturnNote + pack96ModalReturnNote + pack82DialogueReturnNote + pack60EventReturnNote + researchPosition;
    div.append(evidenceHint);
    div.append(go);
    div.onclick=()=>{detail.textContent=JSON.stringify(vmInspectTransition(e),null,2);};
    edges.append(div);
  }
  // A phase-ambiguous destination is not an executable edge. Present all
  // candidates as inspectable evidence without choosing an arbitrary map.
  const phaseRows=catalogCandidates.filter(e=>e.source_config_id===m.config_id&&e.phase_destination_ambiguity);
  for(const e of phaseRows){
    const phase=e.phase_destination_ambiguity;
    const row=document.createElement('div');
    row.className='edge strong';
    const lead=document.createElement('strong');
    lead.textContent='遷移先が複数候補：'+(e.trigger_addr||e.transition_id);
    const note=document.createElement('small');
    note.textContent=phase.candidate_config_ids.join(' / ')+' | 分岐条件未解読、現在の遷移先は未確定';
    row.append(lead,note);
    row.title='候補集合を表示します。いずれかへの移動が成立することは証明していません。';
    row.onclick=()=>{detail.textContent=JSON.stringify(e,null,2);};
    edges.append(row);
  }
  if(!es.length&&!phaseRows.length){ const p=document.createElement('div'); p.className='muted'; p.textContent='No bound transition edge for this map yet.'; edges.append(p); }
  const us=catalogCandidates.filter(e=>!e.source_config_id&&e.destination_config_id===m.config_id);
  q('#unboundCount').textContent='('+us.length+')';
  for(const e of us){
    const div=document.createElement('div'); div.className='unboundRow';
    const arrival=(e.destination_x!=null&&e.destination_y!=null)?' @ ('+e.destination_x+','+e.destination_y+')':'';
    div.textContent=(e.destination_pack||'?')+' entry '+(e.destination_entry_id||'?')+arrival+' | '+(e.trigger_type||'transition')+' | '+e.confidence+(vmForTransition(e)?' | '+vmStatusLabels[vmForTransition(e).status]:'');
    div.onclick=()=>{detail.textContent=JSON.stringify(vmInspectTransition(e),null,2);};
    unbound.append(div);
  }
  if(!us.length){ const p=document.createElement('div'); p.className='muted'; p.textContent='No destination-bound/source-unresolved rows for this map.'; unbound.append(p); }
}

for(const m of world.maps){
  const b=document.createElement('button'); b.className='mapButton'; b.dataset.id=m.config_id;
  const actors=(m.entities||[]).map(id=>entityById.get(id)).filter(e=>e?.entity_type==='static_actor_candidate');
  const count=actors.length;
  const dialogueCount=actors.reduce((n,e)=>n+(e.dialogue_refs||[]).length,0);
  const routeCount=(m.runtime_controller_route_contexts||[]).reduce((sum,g)=>sum+(g.route_count||0),0);
  const arrivals=(m.transition_arrivals||[]).length;
  const hotspots=(m.source_transition_hotspots||[]).length;
  const locationDialogueCount=(m.location_dialogues||[]).length;
  b.textContent=mapDisplayName(m)+(count?` [A:${count}]`:'')+(dialogueCount?` [D:${dialogueCount}]`:'')+(locationDialogueCount?` [L:${locationDialogueCount}]`:'')+(hotspots?` [H:${hotspots}]`:'')+(arrivals?` [T:${arrivals}]`:'')+(routeCount?` [R:${routeCount}]`:'');
  b.onclick=()=>selectMap(m); list.append(b);
}
for(const id of ['transitionsToggle','actorsToggle','arrivalsToggle','labelsToggle','gridToggle','routesToggle','terrainToggle','profile']){
  q('#'+id).addEventListener('change',()=>selectedMap&&(id==='transitionsToggle'?selectMap(selectedMap,selectedFocus,selectedPack):renderMap(selectedMap)));
}
q('#scenePack').addEventListener('change',()=>{
  if(selectedMap)selectMap(selectedMap,selectedFocus,q('#scenePack').value||null);
});
q('#dialogueCandidatesToggle').addEventListener('change',()=>{
  if(selectedMap)selectMap(selectedMap,selectedFocus,selectedPack);
});
q('#zoom').addEventListener('input',()=>{applyZoom();if(selectedMap)renderFocus(selectedMap);});
stage.addEventListener('click',()=>clearDialogue());
q('#mapWriteScope').addEventListener('change',()=>{if(selectedMap)renderMapWriteResearch(selectedMap);});
q('#mapWriteSearch').addEventListener('input',()=>{if(selectedMap)renderMapWriteResearch(selectedMap);});
q('#spatialToggle').addEventListener('change',()=>{if(selectedMap)renderTerrain(selectedMap);});
q('#spatialScope').addEventListener('change',()=>{if(selectedMap)renderSpatialResearch(selectedMap);});
q('#spatialSearch').addEventListener('input',()=>{if(selectedMap)renderSpatialResearch(selectedMap);});
q('#abFlagState').addEventListener('change',()=>{if(selectedMap)renderTerrain(selectedMap);});
if(world.maps[0])selectMap(world.maps[0]);
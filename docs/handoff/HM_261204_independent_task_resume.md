# 新桃太郎伝説解析：独立スレッド・毎時解析再開ガイド

2026-12-04 JST 作成。GitHub main が正本。本資料は補助ガイドであり、現在のタスクや進捗を置換しない。

## 解析開始時に読む順序
1. 最新 main HEAD
2. `progress/current_task.json`（最優先、next_actions、do_not_redo、runtime_only_artifacts）
3. `docs/handoff/CURRENT.md`
4. `progress/project_progress.json`（正式進捗・rom_source）
5. `docs/project/PROJECT_GOALS_V2.md` と `docs/project/ROLLING_WORK_PROTOCOL.md`
6. `docs/analysis/rom_addressing_hirom.md`、監査・矛盾台帳・関連証拠
7. `docs/handoff/HM_261009_analysis_resume.md`、`scripts/preflight_shinmomo_resume.py`

## 確認時点の状態
基準HEAD `32be2c90daa98f089b0744b6244247d3cb7dfcaa`（2026-10-11）。Project CI and release run 38148926994、Deploy map viewer run 38148927009 は成功。正式進捗51.4%（G1=47、G2=63、G3=49、G4=49、G5=49）。旧workstream成熟度78%とは区別する。149 maps / 77 bound edges / 1314 transition candidates。旧69.4%やGoal13=99%に戻さない。現在のNPC/OAMは96%。

## 入力と実行環境
- 正本ROMは `progress/project_progress.json` の `rom_source` で指定される非公開の取得経路に従う。2,097,152 bytes、FastROM HiROM、header 0xFFC0、map-mode 0x31。信頼済み正本ハッシュを照合すること。別ROMを使用しない。
- C0:0000..DF:FFFF の file offset = ((bank - 0xC0) << 16) | address。旧LoROM補正CPUラベルは失効。file offsetは再利用可。0x41A10=C4:1A10、0x39850=C3:9850、0x39993=C3:9993、0x49D4D=C4:9D4D、0x70000=C7:0000。
- 独立タスクから本線添付ROMやローカル実験状態にアクセスできるとは仮定しない。Drive/承認済みリモート環境の利用可否を毎回確認する。今回、独立タスクのアクセスは未検証。
- hidden BizHawkは `tools/remote_lab/README.md` と現行タスクのruntime_only_artifactsを参照。決定的フレーム実行、schema v2 WRAM、前後pack/config/XY、画面ハッシュ、独立した到着安定確認、元状態復元。ROM・SRAM・savestate・raw VRAM/CGRAM/OAM・raw screenshotは非公開ローカルに留める。

## 再開優先順（10月11日snapshot、最新current_taskを優先）
1. BD/B9/ABの24実証済み経路終端から未訪問分岐・階段を探索。実際の別pack遷移のみ新edgeへ昇格。24経路・72方向segmentで遷移0件、固有観測cellは35/57/57。全出口がないという証明ではない。
2. 3packのVM terminal destination/sourceとruntime trigger/phaseの対応。
3. story-phaseとNPC/event/dialogueを経路に結合。configとpackを同一視しない。
4. 飛燕の行先一覧、実際の発動、MP無制限を検証。
5. ROMが利用可能ならpack96 CC:DBF2..CC:DC5C、entry02 B7 CD:5409、9E CC:FFF7、AE CD:3639、BD CD:6CBD、B9を解読。近傍packのXYから推定しない。event-gap manifest 11件 vs narrative 10件は要照合。
6. context-specific native boundary、event predicates、全map/passability、tileset5/32/42/58 setup、2/3 mode7の残件。
7. G1〜G5に従い会話・sprite・戦闘・save/audio・ROM再構築へ展開。

証拠: `docs/analysis/dungeon_three_pack_24_verified_routes_20261011.md`、`docs/analysis/pack60_dialogue_phase_world_return_20261011.md`、`docs/analysis/five_scene_A_pack82_return_20261011.md`、`docs/analysis/pack96_fiveway_modal_escape_world_return_20261011.md`、`docs/analysis/pack95_reverse_stair_and_second_ladder_20261011.md`。元のworld進入はcheat隣接座標起点。ダンジョン内の当該経路ではXY書換なし。通常歩行での全体到達、全story条件、CPU handler PCは未証明。

## 毎時実行指示
毎時、最新mainとcurrent_taskを取得し、終了条件を定めた具体的な作業単位を実行する。ROM/remote環境が利用できない場合は既存証拠による静的整合検証、xref、schema、再現ツールを優先し、それも不可ならblockedとする。未確認を捏造しない。confirmed / strong_candidate / unconfirmed / rejectedを区別する。結果・根拠・再現方法・次の作業をGitHubに保存、current_taskとCURRENTを更新する。進捗は実証・根拠ある再評価のみ。新解析・既存証拠復元・再分類を区別する。コミット前にHEADを再確認し、並行成果とdirty worktreeを保全、force-push/reset/clean禁止。CI成功後だけDrive反映。生ROM・生著作物・秘密情報をコミットしない。同一labやworktreeの同時利用を避ける。報告は実施・結果・根拠・G1〜G5と正式進捗の前後差・阻害・次の具体作業・commit SHA・CI。割合を増やすこと自体を目的にしない。

この資料の作成では既存canonical task、進捗、解析結果を変更していない。毎時設定、独立環境のROM取得、リモートラボ接続は別途実行確認が必要。

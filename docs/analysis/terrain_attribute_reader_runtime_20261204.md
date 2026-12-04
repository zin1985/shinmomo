# Terrain attribute reader: runtime proof (2026-12-04)

The selected tileset index ($139C minus one) selects CF:0000 via C0:D47A, storing the pointer at DP D6 with bank CF in D8. C0:D6E2 reads candidate coordinates $030B/$030D; D01A resolves the grid page. D70D/D715 retrieve the metatile ID from the staged grid, D71F reads [$D6],Y and D721 stores the byte to $13BA. This is a concrete property reader, not yet a universal collision predicate.

In isolated BSNES lab shinmomo-trace, load bsnes_village_loaded_20261204, Down74. A bounded execution watch at 80:D6E2..D728 delivered 288 instruction callbacks, each of 36 instruction addresses eight times, zero dropped. A separate replay watched CF:069C..069E: eight reads, all 0x50, all canonical ROM matches, callback PC 80:D721 (next instruction). Both experiments restored the pretest state. These are village movement witnesses, not direct dungeon CPU execution proofs.

Static ROM calls at 81:B232 and 81:E498/E4B3/E4C9 immediately test bit 0x10. Four attempted execution watches at 81:B232/E498/A353/A3A0 in the village replay returned zero events; they do not establish non-execution in other contexts or a universal rule. The direct decision consumer for this specific movement path is still open.

BD terrain-guided resume bd_terrain_01 performed 48 further trials, 47 cumulative observed cells (previous 35), best Manhattan distance 22 unchanged, no new candidate match. Restored state. B9/BD/AB task queue created locally; queue registration is not autonomous execution.

Derived metadata: data/maps/transitions/terrain_attribute_reader_runtime_20261204.json. Local captures and ROM remain local. Official progress 51.4%, Viewer 149/77/1314 unchanged.

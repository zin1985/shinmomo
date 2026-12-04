# B9 reciprocal same-pack transitions (2026-12-04)

## Result
Two existing static candidates now have context-scoped runtime traversal evidence, not new cross-pack Viewer edges. Source state copied into a separately registered MR Snes9x lab, `shinmomo-legacy-sae`; original state and canonical ROM untouched. The BSNES `shinmomo-trace` lab remains separate. The prior world entrance was cheat-positioned; this experiment used only genuine SNES directional input, no scene XY writes.

| Guard | Static terminal candidate | Runtime destination | Reproducibility |
|---|---|---|---|
| B9 (58,29) | CD:5E39 | B9 entry 0C (106,29) | 2 runs, 6/6 trace segment hashes equal |
| B9 (106,29) | CD:5E87 | B9 entry 06 (58,29) | 2 runs, 3/3 hashes equal, additional 120 frames stable |

Forward: start B9 entry02 (68,25), Left72 Down72 Left72 neutral120 Down24 neutral120, 480 frames. At frame663750 (58,29); entry0C at663765; map phase 1/2 then arrival (106,29) at663853; mode6 by663882. Reverse: from arrival, Up20 Down20 neutral120, 160 frames; entry06 at (58,29) by664052, mode5; 120 additional neutral frames remain at (58,29), mode6 by end664172.

The exact same pack ID is preserved. Static guard and conditional arrival coordinates agree in both directions. Snes9x frame sampling does not prove execution of the specific opcode PC, and the condition is not generalized to other story states. Do not equate initial entry02 with reverse arrival entry06.

Derived metadata and hashes: `data/maps/transitions/b9_same_pack_reciprocal_runtime_20261204.json`. Raw traces, ROM, states, screenshots stay local. Local proof files: b9_replay_proof_20261204.json and b9_reverse_proof_20261204.json in the isolated lab. Official project progress 51.4% and Viewer 149/77/1314 unchanged. Next: test remaining terminal-56 guards, prioritize BD/AB cross-pack transitions, and connect configurable BSNES traces to fresh compatible states.

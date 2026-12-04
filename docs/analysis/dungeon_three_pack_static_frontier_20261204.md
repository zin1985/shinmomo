# Three dungeon static transition frontier | 2026-12-04

Base main: 75469c2e97d344a2b9b526fb9fc7e8b44b6b7654. Canonical ROM SHA-256 verified in both independent container and approved main-PC worktree. Hidden BizHawk was not running; no new runtime execution performed. Existing 24 routes are derived evidence, not newly captured frames.

## New analysis

19 already-cataloged bounded terminal opcode 56 candidates are joined to source guards at substream entry, and to unique destination entry coordinate setters. 17 previously blank catalog XY fields have aligned 58 operands after exactly three 52 commands (lengths 5,6,6). The remaining two previously known coordinates agree. Normal VM 52/58/56 and B3 signatures were checked against ROM; 69 and 5D checked via the existing hotspot verifier. All 19 guards are outside the 149 previously observed pack-scoped cells. The 19 are not additional catalog candidates or runtime edges.

| Script pack | Guard rectangle (inclusive) | Terminal | Destination pack/entry | Conditional arrival XY | Nearest prior endpoint Manhattan distance |
|---|---|---|---|---|---:|
| 0xAB | [4, 23, 4, 23] | CD:30CC | 0xAC/0x02 | [4, 55] | 22 |
| 0xB9 | [60, 12, 60, 12] | CD:5E12 | 0xB9/0x09 | [108, 12] | 13 |
| 0xB9 | [85, 13, 85, 13] | CD:5E1F | 0xB9/0x0A | [133, 13] | 19 |
| 0xB9 | [83, 25, 83, 25] | CD:5E2C | 0xB9/0x0B | [131, 25] | 12 |
| 0xB9 | [58, 29, 58, 29] | CD:5E39 | 0xB9/0x0C | [106, 29] | 1 |
| 0xB9 | [89, 41, 89, 41] | CD:5E46 | 0xB9/0x0D | [137, 41] | 24 |
| 0xB9 | [64, 42, 64, 42] | CD:5E53 | 0xB9/0x0E | [112, 42] | 11 |
| 0xB9 | [108, 12, 108, 12] | CD:5E60 | 0xB9/0x03 | [60, 12] | 43 |
| 0xB9 | [133, 13, 133, 13] | CD:5E6D | 0xB9/0x04 | [85, 13] | 67 |
| 0xB9 | [131, 25, 131, 25] | CD:5E7A | 0xB9/0x05 | [83, 25] | 60 |
| 0xB9 | [106, 29, 106, 29] | CD:5E87 | 0xB9/0x06 | [58, 29] | 35 |
| 0xB9 | [137, 41, 137, 41] | CD:5E94 | 0xB9/0x07 | [89, 41] | 72 |
| 0xB9 | [112, 42, 112, 42] | CD:5EA1 | 0xB9/0x08 | [64, 42] | 48 |
| 0xBD | [15, 4, 15, 4] | CD:6D90 | 0xBD/0x04 | [7, 62] | 29 |
| 0xBD | [7, 62, 7, 62] | CD:6D9D | 0xBD/0x03 | [15, 5] | 29 |
| 0xBD | [10, 55, 10, 55] | CD:6DAA | 0xBD/0x06 | [23, 53] | 19 |
| 0xBD | [23, 53, 23, 53] | CD:6DB7 | 0xBD/0x05 | [10, 55] | 20 |
| 0xBD | [23, 59, 23, 59] | CD:6DC4 | 0xBE/0x03 | [54, 149] | 26 |
| 0xBD | [4, 54, 6, 56] | CD:6DD3 | 0xBE/0x02 | [43, 131] | 22 |

## Interpretation and limits

B9 has six paired reciprocal same-pack destinations: the paired coordinates differ by +48 or -48 in X and preserve Y. This is a static link pattern, not a proof of reachable stairs, passability, visual identity or actual reload. BD has four same-pack and two cross-pack candidates; AB has one cross-pack candidate. CD:6D90 has an intervening A0 call to CD:6E26; return/activation is not established. The 58 normal coordinate write requires nonzero $13B8; the alternate path is not modeled. The three previously visited 54 return candidates are separate from the 19 terminal 56 rows; their nonactivation cannot be explained by the 19-guard disjointness. Pack identity does not universally establish script ownership or story-phase activation. No viewer edges, canonical candidate counts, or formal G1-G5 percentages are changed.

## Next action / reproduction

Run python tools/python/audit_three_dungeon_static_frontier.py <canonical ROM path>. It emits derived metadata only; no raw ROM bytes or raw runtime artifacts. Reproduction passed on the approved main PC with its hash-verified original ROM. Prioritize B9 route 4 endpoint (58,28) -> guard (58,29); check real controller motion, same-pack reload/XY (106,29), raw VM context and phase, neutral stability and reverse guard. Then test BD rectangle [4,54,6,56], BD (23,59) and AB (4,23) via real controller routes, with source and destination capture and state rollback. Treat Manhattan distances as ordering hints only, never path proofs. Hidden lab must be safely restarted with verified isolated saved state before trials.

Unresolved: CPU PC, runtime activation, exact source ownership across phases, A0 return, full collision paths, pack96 entry boundaries and 11-vs-10 gap reconciliation. Preserve earlier deferred work.

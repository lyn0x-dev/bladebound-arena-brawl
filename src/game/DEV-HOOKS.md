# Dev hooks (development builds only)

`window.__game` exists while the game is mounted in dev:

- `sim(seconds, auto?)` — advances the simulation at 60 steps/second without drawing; `auto(i)` runs before each step (use it to script input).
- `press("light" | "heavy" | "block" | "roll")`, `skill(0..4)`, `ult()`, `keys` (the live key map; set `keys.KeyL = true` to hold block).
- Read-only: `P` (player), `E` (enemies), `state`, `wave`, `momentum`, `score`, `rage` (also settable), `stats` (enemy action and hit counts), `info()` (renderer draw calls and triangles).

The sandbox browser has no GPU, so real-time play is several times slower than a real device; use `sim` for behaviour checks.

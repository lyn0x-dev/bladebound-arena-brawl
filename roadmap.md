# Roadmap — ساحة السيف overhaul (from the user's "Game Director" brief)

Constraints kept from the brief: three r128, no extra libraries, no external assets, RTL Arabic, touch controls,
pointer lock, pause, reduced motion, safe areas, internal API names (knight, damage, spawn, cast, skill), short Arabic
comment on each new system, performance wins over a feature when they conflict.

- [x] Stage 1 — Combat AI: utility + behaviour tree + GOAP planner, telegraphs, momentum, influence map, adaptive director, 3-phase boss
- [x] Stage 2 — Skills: combo tree, rage gauge + ultimate, five reworked skills with synergies, variable hitstop
- [ ] Stage 3 — Rendering: post chain (bloom, god rays, chromatic aberration, vignette/grain, ACES), slash arcs, ground decals to texture, materials
- [ ] Stage 4 — Animation: head look-at, arm aim, cape spring, hit reactions, roll cancel
- [ ] Before → After table and summary for the user
- [ ] Standalone single-HTML copy of the upgraded game in the user's Files (user chose "App plus HTML file"); needs ai.ts inlined and three r128 from the CDN

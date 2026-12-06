# Long-Term Roadmap — Tiny Dungeon RPG

Horizon chosen by the user: finish the current polish list, then one further tier focused on
**platform & technical polish** rather than more content breadth (more zones/bosses, endgame
systems, and build variety were explicitly deprioritized for this horizon - they remain good
candidates for a *future* roadmap once this one is done).

This is a **sequencing document, not a commitment** - per CLAUDE.md's Development Loop, every
phase below still gets proposed as its own concrete plan, scoped, and confirmed before any code
is written. Nothing here is pre-approved.

## Phase 0 — Foundation (do this first, blocks nothing else but de-risks everything)

**The project currently has zero version control** (`git status` confirms no repo at all). Three
milestones' worth of multi-agent work have landed with no rollback safety net - if anything ever
needs to be reverted, there is currently no way to do it short of manual undo. This should happen
before, or alongside, anything else in this document:
- `git init`, a sensible `.gitignore` (`node_modules/`, `dist/`, etc.), and an initial commit of
  the current state.
- Going forward, a commit after each completed milestone (matches the existing
  propose→build→playtest→feedback loop - a natural commit boundary already exists).

## Phase 1 — Finish the quality-over-quantity content/polish roadmap (already agreed, in progress)

See [[project_quality_over_quantity_roadmap]] for full detail - restated briefly here for
sequencing context only:
4. **Boss fight** - a fully-designed boss floor, telegraphed attacks, phases, unique arena.
5. **Audio pass** - music + layered SFX.
6. **UI/visual polish** - real icon art, custom font, intentional menus.

## Phase 2 — Platform & Technical Polish (the chosen "one tier beyond polish")

### 2a. Persistence / save system
Right now progress doesn't survive a reload - level, loot, talents, and depth all live only in
memory for the current tab session. Before building this, a design decision is needed (flag for
a future propose step, not decided here): does a "run" persist fully across reloads (resume
exactly where you left off), or does progress reset per run with only some meta-progression
(e.g., unlocked classes, a stat) carrying over between runs? Either way, `localStorage` is enough
- no backend needed for a single-player offline-first PWA.

### 2b. Automated regression safety net
No test framework exists yet. The procedural systems have grown fast across 3 milestones (room
shapes, wall autotiling, column/trap/fountain placement) and each one added its own placement-
safety invariants (never block the only path, never overlap spawn/stairs/crates). A lightweight
Vitest suite covering just the generator invariants - map connectivity, no out-of-bounds/illegal
placements, loot rarity distribution sanity - would catch regressions before they ever reach a
human playtest. Cheap to run repeatedly given the dev machine's headroom (i9-12900K/RTX 4090, see
[[dev_machine_specs]]).

### 2c. Performance profiling
Every milestone so far has layered more rendering work (autotiled walls, 4-frame character
animation, props, torch-flicker lights, particles) and QA has so far only eyeballed smoothness,
never measured real frame times. Worth a real profiling pass - especially since this project's
stated target devices include mobile/touch, where hardware is nowhere near the RTX 4090 dev box.

### 2d. PWA/offline hardening
The `vite-plugin-pwa` manifest/workbox config is already reasonable, but hasn't been re-verified
since the asset count grew a lot (90+ animation frames, ~50 wall/prop tiles added across
milestones 1-3). Worth a dedicated pass: confirm true offline play end-to-end, confirm
service-worker precaching covers every new asset, check maskable icon support, run a Lighthouse
PWA audit.

### 2e. (Stretch) A real deploy target
Currently everything is tested via `npm run dev` on localhost. If mobile/touch is a real target
(it's a stated goal from this project's original scope), being able to open the game on an actual
phone over the internet - not just localhost - would let that get tested for real, not assumed.

---
*Written 2026-12-06. Revisit/re-scope this document as each phase is actually reached - it's a
map, not a contract.*

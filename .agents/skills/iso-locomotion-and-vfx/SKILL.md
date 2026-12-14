---
name: iso-locomotion-and-vfx
description: >-
  Runbook for 2:1 isometric locomotion feel, multi-directional sprite animation,
  distance-synced stride cadence, biome-matched footstep particles/SFX, enemy
  anticipation/lunge, and layered isometric combat VFX in Canvas 2D.
---

# Isometric Locomotion Feel & Combat VFX Runbook

Use this guide when working on character/enemy movement smoothness (`Player.ts`, `Enemy.ts`), multi-directional sprite rendering (`IsoSprites.ts`, `IsoPaladinGear.ts`), footstep particles/audio (`Particles.ts`, `Audio.ts`), or isometric ability VFX (`Vfx.ts`, `GroundZone.ts`, `GameplayScene.ts`).

## 1. True 2:1 Isometric Math Reference
- Tile constants in `src/core/Grid.ts`: `ISO_TILE_W = 96`, `ISO_TILE_H = 48`, `ISO_HALF_W = 48`, `ISO_HALF_H = 24`.
- World-space circle of radius `r` projects to a `2:1` screen-space ellipse:
  - `Rx = r * ISO_HALF_W * Math.SQRT2`
  - `Ry = Rx * 0.5`
- **Floating Text Rule:** Always call `camera.worldToScreen(col, row)` first, then subtract vertical rise in **screen pixels (`y -= risePx`)** — never subtract from `row` before projection (which causes diagonal drift).
- **Depth Sorting:** `GameplayScene.ts` sorts drawables by isometric depth (`col + row`). Ground-layer VFX (`layer: 'under'`) render before entities; slashes/flashes (`layer: 'over'`) render after entities.

## 2. Multi-Directional Facing & Smooth Stride Cycles
- **8-Direction Mapping from Screen Velocity (`camera.worldDirToScreen(vx, vy)`):**
  - Compute `angle = Math.atan2(sy, sx)` and quantize with small hysteresis (`~8°`) into 8 cardinal/diagonal directions (`E, SE, S, SW, W, NW, N, NE`) so diagonal movement never flickers between adjacent facings.
  - Gracefully fall back to 2-direction (`facingLeft` horizontal mirror) for any sprite set that does not yet provide multi-direction strips.
- **Distance-Synced Stride (Zero Foot-Sliding):**
  - Advance `walkDistance` by actual world displacement (`Math.hypot(dCol, dRow)`) instead of raw `dt`, and map `stridePhase = (walkDistance / STRIDE_LENGTH) % 1` to frame index `Math.floor(stridePhase * frameCount)`.
  - This guarantees boots lock to the ground whether the hero is walking slowly with Shield Wall up or sprinting with Haste/move-speed gear.
- **Footstep Contact Triggers:**
  - Trigger a footstep event whenever `stridePhase` crosses `0.0` (left plant) and `0.5` (right plant).
  - Spawn biome-matched particles at the foot contact point:
    - `plains`: tiny dirt puff + occasional green grass blade flick
    - `forest`: mossy puff + falling leaf fleck
    - `cave`: slate dust + faint cyan crystal sparkle
    - `dungeon`: subtle stone dust puff
  - Play a low-volume, pitch-varied soft procedural footstep tick in `Audio.ts` (rate-limited so crowds never clip audio).

## 3. Weight, Momentum & Enemy Aliveness
- **Acceleration & Turn Lean:** Maintain smoothed screen-space velocity for rendering lean (`walkTilt` / subtle lean into turns) and micro squash-stretch on sudden stops or direction reversals, without adding sluggish input lag to actual gameplay position.
- **Idle Breathing:** When standing still (`!isMoving`), keep a gentle cyclic idle animation (or subtle vertical breathing scale `1 ± 0.015` when idle frames are sparse) so characters never look frozen.
- **Enemy Melee Anticipation & Lunge:** Before a melee hit lands, give enemies a brief visible wind-up squash + lunge along `worldDirToScreen(dx, dy)` and crisp recovery, matching ranged enemies' pre-shot aim-glint telegraph.

## 4. Isometric Combat VFX Standards (Phase C.6+)
- Align all ground decals, shockwaves, runes, and sweeping slash arcs to the `2:1` isometric ellipse (`isoFlatten ≈ 0.5`).
- Layer effects across `under` (scorch marks, holy sigils, ground cracks, parted dust wakes) + `over` (bright core crescent, additive outer bloom, four-point star sparks, shatter shards) + subtle hit-stop/micro-shake on heavy impacts.
- Keep `MAX_EFFECTS` bounded and cache tinted silhouettes via `WeakMap` so 60 FPS holds rock-solid even in dense swarms.

## 5. Verification
Always finish code changes with `npm run build` (`BypassSandbox: true` if needed on Windows) and give the user a short, concrete playtest checklist (what to move, cast, and watch for in `npm run dev`). Never launch `qa-playtester` automatically.

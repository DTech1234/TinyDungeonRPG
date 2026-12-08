# Telemetry Plan — Tiny Dungeon RPG playtest

Status: PLAN ONLY (no game code changed). Written 2026-12-08. Pricing and limits were checked on vendor sites that day.
Scope: one milestone. Collect anonymous gameplay telemetry from a small friends playtest (about 5–50 players) on the free static Render deploy, so the owner and the AI assistant can see where the game should go.
Added the same day: a public **Deepest Descent leaderboard** (player-chosen unique name, deepest floor reached, time taken), meant as a replay hook. See Section 8. It needs a small readable database, because PostHog can only receive data, not serve it back to the game.

---

## 1. Recommendation

### Primary: PostHog Cloud (free tier), called directly over HTTP with no SDK

We write a small `Telemetry.ts` module. It keeps events in a queue in `localStorage` and POSTs them in batches to PostHog's public `/batch/` capture endpoint. We do **not** use the `posthog-js` SDK, because it is heavy, it loads remote config and recorder scripts (which fights offline-first), and we don't need autocapture or session replay.

Why PostHog:
| Criterion | PostHog free tier (checked 2026-12-08, posthog.com/pricing) |
|---|---|
| Volume | 1,000,000 events/month free. Expected use is about 50 players × 10 sessions × ~150 events ≈ **75k/month (~7%)**. |
| Retention | 1 year on Free. 1 project. |
| Backend work | **None.** The capture endpoint is POST-only and public, and it takes a write-only project token. That token is designed to ship in client code. |
| AI-friendly export | SQL (HogQL) through `POST /api/projects/:id/query/` (up to 50k rows per query with `LIMIT`). There is also an **official PostHog MCP server** (`https://mcp.posthog.com/mcp`), so Claude Code can run SQL against the events directly. CSV export works from the UI, and batch exports are free for the first 1M rows/month. |
| Dashboards for the owner | Built-in funnels, trends and retention. The owner gets charts without writing SQL. |
| Privacy | Choose EU or US hosting at signup. Events can be sent as anonymous (`$process_person_profile: false`). The project setting "Discard client IP data" stops IP storage. |
| Bonus | Error tracking (100k exceptions/month free). We only use our own `js_error` event, though. |

Weak spots: ad-blockers (uBlock and similar) block `*.posthog.com`, so some friends will be under-counted (see Risks). The query API's free-plan budget isn't spelled out, but it's ample for ad-hoc analysis at this scale.

### Alternative A: Supabase (free Postgres + REST insert)
Create an `events` table (jsonb `props`) with RLS that allows `INSERT` only for the `anon` role and no `SELECT`. The client POSTs to `/rest/v1/events` with the anon key. Analysis is raw Postgres SQL, or `psql`/CSV with the service key kept locally.
Free tier (supabase.com/pricing, 2026-12-08): 500 MB DB, 5 GB egress, 2 active projects, unlimited API requests, **paused after 1 week of inactivity**.
Pick it if we want a plain SQL database we fully own. Downsides: there are no dashboards, and a quiet week pauses the project. Inserts then fail until the owner un-pauses it. The queue would hold those events, but only on devices that come back.

### Alternative B: Cloudflare Worker + D1
A ~40-line Worker validates the payload and inserts rows into D1 (SQLite). Free tier (developers.cloudflare.com/d1/platform/pricing, 2026-12-08): 100k rows written/day, 5M rows read/day, 5 GB storage. Analysis uses `wrangler d1 execute --command "SELECT ..."` or `wrangler d1 export` to a `.sql` file.
Pick it if PostHog is blocked too often or we want full control. Downside: we own the endpoint code, the CORS setup and abuse protection.

### Rejected
- **Render free web service + Render Postgres**: the free Postgres **expires 30 days after creation** and the web service spins down after 15 minutes. A cold start of about 1 minute would drop beacons. (render.com/docs/free)
- **Google Apps Script → Sheets**: no backend cost, but `doPost` answers with a 302 redirect, which is awkward with CORS and sendBeacon. It is also slow and limited by cell counts, and it's poor for SQL.
- **Umami Cloud Hobby**: 100k events/month and 6-month retention, but **no API access on free**. That fails the "AI pulls the data" requirement. (umami.is/pricing)
- **Plausible**: no free plan (30-day trial, then from $9/month).

### Who does what
**Owner (about 15 minutes, done once):**
1. Sign up at posthog.com and choose **EU** or **US** cloud. Pick the one nearer most friends; the region can't be changed later.
2. Create a project called "Tiny Dungeon RPG". Copy the **Project API key** (starts with `phc_`) and the **project ID**.
3. In Project settings, turn ON **"Discard client IP data"**. Optional: under Product analytics, turn off autocapture and heatmaps, since we don't use the SDK anyway.
4. Give the engineer the `phc_` key and the region host. This key is public by design and fine to commit.
5. Later, for analysis: create a **Personal API key** with read-only scopes (Query Read; the "MCP Server" preset is enough). Keep it **only on the dev machine** (an env var or `claude mcp add` config). Never commit it.
6. Optional: connect Claude Code to PostHog. Run `npx @posthog/wizard mcp add`, or manually add the server `https://mcp.posthog.com/mcp` with that personal key.

**Engineer (engine-programmer):** implements Sections 4–5 below, adds the env vars, adds the consent line on the menu, and verifies `npm run build`. Before wiring any hooks, they send one test batch from a production preview build to confirm ingestion (see Risks: content-type).

---

## 2. Event taxonomy

**Context properties attached to every event** (set with `setContext`):
`v` (build version), `sid` (session id), `run_id`, `class`, `depth` (current floor, or null), `device` (`mobile`/`tablet`/`desktop`), `input` (`touch`/`mouse`), `standalone` (installed PWA), `host` (`render`/`pages`/`other`).
Each event also carries `distinct_id` = the anonymous player id, `timestamp` = client ISO time (so queued offline events keep their real time), and `$process_person_profile: false`.

M = must-have (this milestone). N = nice-to-have (add if cheap or later).

| Event | When | Properties | Pri |
|---|---|---|---|
| `session_start` | Assets loaded (main.ts) | `load_ms`, `viewport` "WxH", `dpr`, `os`, `browser`, `cores`, `mem_gb`, `sw_controlled`, `returning` (bool), `sessions_total` | M |
| `session_end` | `pagehide` or `visibilitychange→hidden` (best effort) | `duration_s`, `active_s`, `scene`, `max_depth`, `run_active` | M |
| `screen` | Each scene change | `name` (menu/creator/gameplay/inventory/skills/pause/gameover) | M |
| `creator_open` | Menu confirm | `class` | M |
| `run_start` | `CreatorScene.start()` | `class`, `body`, `skin`, `hair`, `clothing`, `randomized` (bool), `creator_s` | M |
| `floor_enter` | New `GameplayScene` built | `depth`, `modifier`, `boss_floor`, `dark`, `room_count`, `run_time_s`, `level` | M |
| `floor_complete` | `descend()` | `depth`, `modifier`, `duration_s`, `kills`, `elite_kills`, `dmg_taken`, `potions`, `fountain_used`, `trap_hits`, `level`, `hp_pct`, `drops` {common,magic,rare,legendary,mythic,potion}, `auto_salvaged`, `map_opens`, `minimap_toggles`, `pauses`, `inv_opens`, `skills_opens` | M |
| `player_death` | `!player.isAlive` in `GameplayScene.update` | `depth`, `modifier`, `killer` (enemy kind / `boss_demon` / `trap` / `projectile` / `elite_explosion`), `killer_elite` (affix or null), `level`, `time_on_floor_s`, `run_time_s`, `atk`, `armor`, `max_hp`, `gear_avg_depth`, `gear_rarities` {..}, `ability_ranks` {q,w,e,r}, `boss_hp_pct` (boss floor) | M |
| `boss_fight` | Boss dies, or player dies on a boss floor | `depth`, `boss`, `outcome` (win/loss), `duration_s` (from first hit), `phase_reached`, `boss_hp_pct`, `level`, `dmg_taken` | M |
| `dark_wave` | `startWave(i)` | `wave`, `depth`, `hp_pct` | M |
| `level_up` | `Player.gainXP` loop | `level`, `run_time_s` | M |
| `ability_rank_up` | `Player.levelAbility` | `slot`, `rank`, `via` (hud/skills) | M |
| `skill_node` | `Player.spendSkillNode` success | `slot`, `node` | M |
| `talent_spent` | `Player.spendTalent` | `branch`, `points_in_branch` | M |
| `craft_action` | `Player.craft` success, `restorePrevious`, `empowerItem` | `action` (empower/reroll/rerollProc/reforge/ascend/deepen/undo), `rarity`, `slot`, `item_depth` | M |
| `inventory_session` | `InventoryScene.exit` | `open_s`, `equips`, `salvaged`, `bulk_salvaged`, `crafts`, `sorts`, `marks`, `filter` (final), `filter_changed` | M |
| `settings_changed` | `PauseScene.exit` if values changed | `music`, `sfx` (0..1) | M |
| `perf_sample` | Every 60 s while in gameplay | `avg_fps`, `p5_fps`, `long_frames` (>50 ms), `enemies`, `particles` | M |
| `js_error` | `window.onerror` / `unhandledrejection` | `msg` (≤200 chars), `src_line`, `hash`, `scene`, `count_in_session` | M |
| `lb_name_claimed` | Leaderboard name accepted by the server | `attempts` (how many names were already taken first), `renamed` (bool). Never the name itself. | M |
| `lb_submit` | A new personal best is sent (Section 8) | `depth`, `run_time_s`, `new_best` (bool), `rank` (returned by the server), `offline_queued` (bool) | M |
| `lb_view` | Leaderboard screen opened | `from` (menu/gameover), `had_name` (bool) | M |
| `item_equipped` | `toggleEquip` | `slot`, `rarity`, `item_depth`, `was_upgrade` | N |
| `skills_session` | `SkillsScene` exit | `tab`, `open_s`, `spent` | N |
| `run_end` | Death or tab close mid-run | `reason`, `max_depth`, `level`, `run_time_s` | N (derive from death/session_end) |

That's about 18 must-have events. Per-floor counters fold into `floor_complete` and `player_death` instead of firing one event per kill, drop or salvage. A typical one-hour session should produce about 100–200 events.

Funnel steps (drop-off): `session_start → creator_open → run_start → floor_complete(depth=1) → floor_enter(depth=5) → boss_fight(win, depth=5) → floor_enter(depth=6)`.

---

## 3. Identity & privacy

- **Player id:** `crypto.randomUUID()` stored in `localStorage['tdr.tm.pid']` on first launch. It is never linked to a name, email or account.
- **Session id:** a new UUID on each app launch, or after 30+ minutes hidden (`lastSeen` in `localStorage`). **run_id:** a new UUID in `CreatorScene.start()`.
- **No PII:** no names, emails or free text in telemetry. The one exception is the leaderboard name (Section 8). The player types it on purpose to be shown publicly, it lives only in the leaderboard database, and it is **never** attached to PostHog events. Error messages are truncated, and URLs in them are stripped to the path. PostHog's "Discard client IP data" is ON, so no IP is stored. Events are sent as anonymous (`$process_person_profile: false`).
- **Notice + opt-out:** one small line at the bottom of `MenuScene`: *"Anonymous gameplay stats help improve the game — Stats: ON (press S / tap to toggle)"*. The choice is stored in `localStorage['tdr.tm.optout']`. Opting out clears the queue and stops all sending immediately.
- **Disabled when:** `import.meta.env.DEV`, or `VITE_TELEMETRY_KEY` is missing, or the player opted out. Optional: if `navigator.doNotTrack === '1'` or `navigator.globalPrivacyControl`, default to OFF, but the player can still opt in.
- Retention follows PostHog Free (1 year). The owner can delete the project at any time.

---

## 4. Batching & performance rules

- **No network per frame and no per-frame allocation.** `track()` only pushes a small object into an in-memory array. Perf stats use a preallocated `Float32Array` ring buffer of frame times. Sorting for the 5th percentile happens once every 60 s.
- **Persisting the queue:** write the queue to `localStorage['tdr.tm.q']` at most every 5 s, and on `visibilitychange→hidden` or `pagehide`. Cap it at **500 events** and drop the oldest first. Use `localStorage`, not IndexedDB: it's synchronous and simple, and 500 small events is about 150 KB.
- **Flush:** every **30 s** if `navigator.onLine` and the queue isn't empty, on `online`, and on hidden/pagehide.
  - Normal flush: `fetch(host + '/batch/', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } })`. Text/plain avoids a CORS preflight. Remove the sent events only after a 2xx response. On failure, keep them and back off (30 s → 60 s → 5 min).
  - Unload flush: `navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))`. **Both keepalive and beacon payloads must be ≤ 64 KB**, so chunk at about 50 KB (roughly 150 events). Since beacon success can't be confirmed, we can't know if beaconed events arrived. Either keep them and accept rare duplicates, or delete them and accept rare loss. **Recommendation: delete**, and give each event a `uuid` so PostHog dedupes the duplicates.
- **Never throw into the game:** every public method is wrapped in `try/catch`, and failures are swallowed silently. Telemetry must never block the loop or an `await`.
- **Error capture:** deduplicate by `hash` (djb2 of message + first stack frame). Send at most 3 per hash and 20 in total per session.
- **Size hygiene:** round numbers (fps to 1 decimal place, seconds to integers). Don't send nested objects beyond the small `drops`, `gear_rarities` and `ability_ranks` maps.

---

## 5. Architecture sketch (for engine-programmer)

### `src/core/Telemetry.ts` (one module, ~200 LOC)
```ts
export const Telemetry = {
  init(): void;                          // read ids/opt-out, restore queue, attach error/pagehide/online listeners, start 30s timer
  track(event: string, props?: Record<string, unknown>): void; // no-op when disabled; merges context + uuid + timestamp
  setContext(patch: Partial<Ctx>): void; // depth, class, run_id... merged into every event
  newRun(): string;                      // new run_id, also sets context
  frame(rawMs: number, scene: string): void; // feeds perf ring buffer; emits perf_sample every 60s in gameplay
  flush(useBeacon?: boolean): void;
  get enabled(): boolean;
  setOptOut(v: boolean): void;
};
```
Also add a tiny `FloorStats` counter object, owned by `GameplayScene` and reset in its constructor, to fill `floor_complete` and `player_death`.

### Build config
- `vite.config.ts`: `define: { __APP_VERSION__: JSON.stringify(pkg.version + '+' + sha) }`, where `sha = (process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || execSync('git rev-parse HEAD')).slice(0,7)`. Wrap it in try/catch and fall back to `'local'`. Declare it in `src/vite-env.d.ts`.
- Env vars (both public): `VITE_TELEMETRY_KEY=phc_...` and `VITE_TELEMETRY_HOST=https://eu.i.posthog.com` (or `us.`). Add them under `envVars` in `render.yaml`, and to `release-pages.yml` if Pages should report too. When the key is missing, telemetry is a no-op.
- The service worker must **not** cache or intercept POSTs to the telemetry host. Workbox only precaches same-origin GETs, so no change is needed, but verify it.

### Hook points (file → function)
| Event | Where |
|---|---|
| init, `session_start` (`load_ms = performance.now()`), `frame()` | `src/main.ts`: `Telemetry.init()` before `Promise.all`; `session_start` in the `.then`; `Telemetry.frame(now - lastTime, scenes.currentName)` in `loop` (use the **unclamped** delta) |
| `screen` | `src/core/SceneManager.ts` `change()`. Scenes need an explicit `readonly name` string, because class names are minified in production. |
| `creator_open` | `MenuScene.update()` where it changes to `CreatorScene` |
| opt-out toggle + notice line | `MenuScene.update()` / `render()` (bottom line, above the attribution) |
| `run_start`, `newRun()` | `CreatorScene.start()`. `randomized` is set by `randomize()`; `creator_s` comes from `enter()`. |
| `floor_enter`, `setContext({depth})` | end of the `GameplayScene` constructor (**not** `enter()`, which also runs when returning from Pause/Inventory/Skills) |
| `floor_complete` | `GameplayScene.descend()` before `scenes.change` |
| `player_death`, `boss_fight` (loss) | `GameplayScene.update()`, the `if (!this.player.isAlive)` block. Guard with a `deathTracked` flag. |
| killer attribution | `GameplayScene.update()`: set `this.currentAttacker = enemy` before each `enemy.update(...)` / `boss.update(...)`, and have `onEnemyHitPlayer` record `lastHit = {kind, elite}`. Enemy projectile loop → `'projectile'` (or the boss kind on boss floors). Trap callback → `'trap'`. The `enemy.isVolatile` block → `'elite_explosion'`. |
| `dmg_taken` | `Player.takeDamage()`: add `reduced` to a `player.runStats.dmgTaken` counter. The scene diffs it per floor. |
| `kills`, `elite_kills` | `GameplayScene.update()` spawn-point loop, inside `if (enemy.xpReward > 0)`. Also `spawnHordeEnemy` kills (same loop if horde enemies live there; otherwise their own update loop). |
| `drops` by rarity | `GameplayScene.maybeDropLoot()` / `createItemPickup()`. Chests are handled in the chest loop. |
| `auto_salvaged` | `GameplayScene.autoSalvagePickup()` |
| `potions`, `fountain_used`, `trap_hits` | `collectPickup()` potion branch; the fountain `tryHeal` loop; the trap callback |
| `map_opens`, `minimap_toggles` | `GameplayScene.update()`: KeyM, corner `hitTestCorner` click, KeyN |
| `pauses`, `inv_opens`, `skills_opens` | `GameplayScene.update()` where it changes to `PauseScene` / `InventoryScene` / `SkillsScene` |
| `boss_fight` (win) | `GameplayScene.update()`, the `!boss.isAlive && !this.bossDefeatedHandled` block. Start the timer on the boss's first damage taken or dealt. Phase comes from `Enemy.phase`. |
| `dark_wave` | `GameplayScene.startWave(index)` |
| `level_up` | `Player.gainXP()` inside the while loop |
| `ability_rank_up` | `Player.levelAbility(slot)`. For `via`: `GameplayScene` HUD "+" click (around line 403) vs `SkillsScene.upgradeAbility()`. Pass it as an optional argument, or set context before the call. |
| `skill_node` | `Player.spendSkillNode()` when it returns true |
| `talent_spent` | `Player.spendTalent(branch)` |
| `craft_action` | `Player.craft()` success path (after the cost is paid), `Player.restorePrevious()` (undo), `Player.empowerItem()` |
| `inventory_session` counters | `InventoryScene`: `toggleEquip`, `salvageEntry`, `bulkSalvage`, `craftAction`, `cycleSort`, `cycleMark`, `cycleFilter`. Emit in `exit()`. |
| `settings_changed` | `PauseScene`: snapshot `audioSettings` in `enter()`, compare in `exit()` |
| `perf_sample` extras | `Telemetry.frame` reads the enemy and particle counts through a getter the scene registers (`Telemetry.setPerfProbe(() => ({enemies, particles}))`) |
| `session_end`, final flush | inside `Telemetry` (`pagehide` / `visibilitychange`) |
| `js_error` | inside `Telemetry.init()` (`error`, `unhandledrejection`) |

---

## 6. Analysis — how the AI assistant pulls the data

Preferred: **PostHog MCP** in Claude Code. It provides SQL execution and a schema-listing tool (the docs name them `query-run`/`execute-sql` and `read-data-schema`; check which names the installed server exposes).

Fallback: the HogQL API with the personal key from a local env var:
```bash
curl -s -H "Authorization: Bearer $POSTHOG_PERSONAL_API_KEY" -H 'Content-Type: application/json' \
  https://eu.posthog.com/api/projects/$POSTHOG_PROJECT_ID/query/ \
  -d '{"query":{"kind":"HogQLQuery","query":"SELECT event, count() FROM events GROUP BY event LIMIT 100"}}'
```
Limits: 100 rows by default and up to 50k with `LIMIT`; 240 requests/minute; 10 s per query. This route is for ad-hoc analysis, not bulk export. For a full dump, use the UI's CSV export or a batch export.

Example questions (HogQL):
1. **Where do players die?** (heatmap by depth × killer)
   `SELECT toInt(properties.depth) d, properties.killer k, count() n FROM events WHERE event='player_death' GROUP BY d,k ORDER BY d, n DESC LIMIT 500`
2. **Difficulty spikes.** Death rate and time per floor by depth:
   `SELECT toInt(properties.depth) d, countIf(event='player_death') / countIf(event='floor_enter') death_rate, avgIf(toFloat(properties.duration_s), event='floor_complete') avg_s, avgIf(toFloat(properties.dmg_taken), event='floor_complete') avg_dmg FROM events WHERE event IN ('floor_enter','floor_complete','player_death') GROUP BY d ORDER BY d LIMIT 100`
3. **How far do runs get? What % reach the depth-5 boss?**
   `SELECT quantile(0.5)(m) median_depth, countIf(m>=5)/count() pct_reach_5, countIf(m>=6)/count() pct_beat_5 FROM (SELECT properties.run_id r, max(toInt(properties.depth)) m FROM events WHERE event='floor_enter' GROUP BY r)`
4. **Median session length** (robust even when `session_end` is lost):
   `SELECT quantile(0.5)(dur) FROM (SELECT properties.sid s, dateDiff('second', min(timestamp), max(timestamp)) dur FROM events GROUP BY s)`
5. **Boss win rate by depth:**
   `SELECT toInt(properties.depth) d, countIf(properties.outcome='win')/count() win_rate, avg(toFloat(properties.duration_s)) FROM events WHERE event='boss_fight' GROUP BY d ORDER BY d`
6. **Feature usage: crafting and inventory.**
   `SELECT properties.action, count() n, uniq(distinct_id) players FROM events WHERE event='craft_action' GROUP BY 1 ORDER BY n DESC`. Plus the % of runs with ≥1 craft, and the % of floors with `map_opens>0`, `inv_opens>0` or `minimap_toggles>0` (from `floor_complete`).
7. **Drop-off funnel** (distinct players per step):
   `SELECT uniqIf(distinct_id, event='session_start') s, uniqIf(distinct_id, event='creator_open') c, uniqIf(distinct_id, event='run_start') r, uniqIf(distinct_id, event='floor_complete' AND toInt(properties.depth)=1) f1, uniqIf(distinct_id, event='boss_fight' AND properties.outcome='win') boss FROM events`
8. **Performance by device:**
   `SELECT properties.device, quantile(0.5)(toFloat(properties.avg_fps)) med_fps, quantile(0.1)(toFloat(properties.p5_fps)) worst_p5, avg(toFloat(properties.long_frames)) FROM events WHERE event='perf_sample' GROUP BY 1`. Also `load_ms` from `session_start` grouped by `device`/`sw_controlled`.
9. **Crashes:** `SELECT properties.hash, any(properties.msg), count(), uniq(distinct_id) FROM events WHERE event='js_error' GROUP BY 1 ORDER BY 3 DESC LIMIT 20`
10. **Talent/ability choices:** `SELECT properties.slot, max(toInt(properties.rank)), count() FROM events WHERE event='ability_rank_up' GROUP BY 1`, plus the `talent_spent` breakdown by `branch`.

Always filter by `properties.v` when comparing before and after a balance change.

---

## 7. Effort & risks

**Effort:** one milestone, about 1 focused engineer session. `Telemetry.ts` is ~200 LOC. There are ~30 one-line hooks across `main.ts`, `SceneManager`, the Menu/Creator/Gameplay/Inventory/Pause/Skills scenes and `Player`, plus `FloorStats`, the menu notice/toggle, and the vite define + env vars. The owner needs about 15 minutes for signup and settings, then installs MCP later.

**Risks / mitigations**
| Risk | Mitigation |
|---|---|
| Ad-blockers block `*.i.posthog.com`, so some friends are under-counted | Accept it at this scale, or ask friends to allowlist the site. Optional: add a same-origin proxy with a Render static-site rewrite `/ingest/* → https://eu.i.posthog.com/*`. Render's docs allow full-URL rewrite destinations but don't confirm POST forwarding, so **test before relying on it**. |
| `text/plain` body accepted? | Run a smoke test first (one `curl`/fetch with `Content-Type: text/plain` to `/batch/`, then check it appears in PostHog's Activity tab). If it's rejected, use `application/json` for normal flushes (one preflight per 30 s is fine) and keep beacon `text/plain`. |
| Data lost when a mobile tab is killed | The queue persists in `localStorage` every 5 s and on hidden, and is sent on the next launch (the client `timestamp` keeps the real time). |
| PostHog says the legacy `/batch/` capture endpoint will eventually be retired (with notice) in favour of Capture v1 | Keep the endpoint path in one constant in `Telemetry.ts`. |
| Public key abuse (someone spams events) | Low risk at this scale. The owner can rotate the project key, and the free tier hard-caps so there's no surprise bill (keep billing limits at $0). |
| Minified scene class names | Use explicit `name` strings, never `constructor.name`. |
| Telemetry harming FPS | No network or allocation per frame; the p5 sort runs once a minute. Verify the FPS readout is unchanged with telemetry on and off. |
| Small, biased sample (friends) | Treat the numbers as directional. Pair them with the owner's own playtest notes. |
| Privacy expectations / local law | Anonymous ids, IP discarded, a visible notice and a one-tap opt-out. Nothing personal is ever sent. |

Sources (checked 2026-12-08): posthog.com/pricing, posthog.com/docs/api/capture, posthog.com/docs/api/queries, posthog.com/docs/model-context-protocol, supabase.com/pricing, developers.cloudflare.com/d1/platform/pricing, render.com/docs/free, render.com/docs/redirects-rewrites, umami.is/pricing, plausible.io, developers.google.com/apps-script/guides/services/quotas.

---

## 8. Leaderboard — "Deepest Descent"

**Why:** a public ranking gives a strong reason to start another run ("I got to floor 12 — can I beat Ana's 14?"). Ranking on **depth first, time second** rewards two different skills. Pushing deeper is about survival and build, and a faster time at the same depth is about clearing speed. That is how a top run stays beatable even after someone matches its depth.

### 8.1 What is recorded

| Field | Meaning |
|---|---|
| `name` | Free name chosen by the player. 3–16 characters: letters, digits, space, `_` and `-`. Spaces are trimmed and collapsed. **Unique, ignoring case** ("Dan" and "dan" are the same name). |
| `depth` | Deepest floor reached in a single run. A floor counts when the player **arrives on it** (`floor_enter`), not when it is cleared. |
| `time_ms` | Run clock when that depth was reached (see 8.2). |
| `class` | `paladin` for now. Stored so per-class boards are possible once Mage and Archer are released. |
| `achieved_at`, `v`, `run_id` | Date, build version and run id, used for auditing and for resetting a season after big balance changes. |

**One row per name, holding that name's best run.** A run replaces the stored row only if it is better.

**Sort order:** `depth DESC, time_ms ASC, achieved_at ASC`. A deeper floor always wins. At the same depth the faster time wins. If both are equal, whoever got there first wins.

### 8.2 The run clock (new; nothing like it exists in the code yet)
- It starts at 0 in `CreatorScene.start()`, when the run starts on floor 1.
- It is stored on the run, like `depth` or `run_id`, and carried across `descend()`.
- It **counts** while the run is active, **including** the Inventory and Skills screens. If it didn't, players could plan their builds in a frozen world for free.
- It **stops** on the Pause screen and while the tab is hidden (`visibilitychange`), so a phone in a pocket doesn't wreck a run.
- It accumulates the **clamped** frame `dt`, the same value the game logic uses, so time always matches simulated play.
- The HUD shows it as a small `mm:ss` under the minimap, so players race against it knowingly. The game-over screen shows "Floor 9 in 14:32 — your best: Floor 8 in 12:10" and the player's rank.
- **Future persistence milestone:** if boss floors become waypoints, a run that starts from a waypoint skips floors. Such runs must be marked `eligible: false` and kept off the board. Otherwise they need their own board.

### 8.3 Claiming a unique name (no accounts, no email)
1. The first time the player opens the leaderboard, or reaches floor 2 without a name, a prompt asks: *"Choose a name for the leaderboard (public)"*, with a **Skip** option. Skipping keeps playing and asks again only from the game-over screen.
2. The canvas can't receive typed text on mobile, so the engineer adds a real HTML `<input>` overlaid on the canvas. That brings up the phone keyboard; `maxlength=16`, `autocomplete=off`, `enterkeyhint=done`.
3. The client checks the format and a small blocklist of offensive words, then calls `claim_name(name)`.
   - If the name is free, the server returns a random **secret token**. The game stores it in `localStorage['tdr.lb.token']`, with the name in `tdr.lb.name`.
   - If the name is taken, the server replies "name taken" and the prompt asks for another one, suggesting `Name2` / `Name_07`.
4. Only someone holding the token can submit scores for that name, so nobody can post under someone else's name. Renaming uses the same token and keeps the best score.
5. Clearing browser data loses the token, and with it the name. That's acceptable for a friends playtest. If a friend asks, the owner can delete or free a name from the database dashboard.

### 8.4 Backend: Supabase (Alternative A from Section 1, used only for this)
PostHog can't serve the board back to the game: its key is write-only by design. The leaderboard therefore needs a small database the game can **read**, which enforces unique names and checks tokens. Supabase's free tier fits:
- Postgres gives a real case-insensitive unique index.
- Read-only access can be public.
- Writes go only through two server functions.
- No server code to host.

```sql
create extension if not exists pgcrypto;

create table lb_players (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 3 and 16 and name ~ '^[A-Za-z0-9 _-]+$'),
  token_hash  text not null,                 -- sha256 of the secret; the token itself is never stored
  created_at  timestamptz not null default now()
);
create unique index lb_players_name_ci on lb_players (lower(name));

create table lb_scores (
  player_id   uuid primary key references lb_players(id) on delete cascade,
  depth       int  not null check (depth between 1 and 999),
  time_ms     int  not null check (time_ms > 0),
  class       text not null default 'paladin',
  run_id      uuid,
  v           text,
  achieved_at timestamptz not null default now()
);

alter table lb_players enable row level security;   -- no policies = anon can't touch tables directly
alter table lb_scores  enable row level security;

-- Public, read-only view (no tokens). Rank computed server-side.
create view leaderboard with (security_invoker = false) as
  select rank() over (order by s.depth desc, s.time_ms asc, s.achieved_at asc) as rank,
         p.name, s.depth, s.time_ms, s.class, s.achieved_at
  from lb_scores s join lb_players p on p.id = s.player_id;
grant select on leaderboard to anon;

-- claim_name(name) -> token | raises 'name_taken'
-- submit_score(token, depth, time_ms, class, run_id, v) -> { rank, best_depth, best_time_ms, new_best }
--   * security definer; looks up player by sha256(token)
--   * plausibility: rejects time_ms < depth * 20000 (20 s/floor minimum; tune from telemetry floor durations)
--   * rate limit: ignore submits < 5 s apart per player
--   * upsert only if depth > old.depth or (depth = old.depth and time_ms < old.time_ms)
-- rename(token, new_name) -> ok | 'name_taken'
```
(The engineer writes the bodies of the three functions. Each one is about 15 lines of PL/pgSQL.)

**Client calls** (plain `fetch`, no SDK, with the public anon key as `apikey`):
- **Read:** `GET {SUPABASE_URL}/rest/v1/leaderboard?select=*&order=rank&limit=50`.
- **"Around me":** `...&rank=gte.{myRank-3}&rank=lte.{myRank+3}`, so a player at rank 40 still sees their neighbours.
- **Write:** `POST {SUPABASE_URL}/rest/v1/rpc/submit_score` (and `claim_name`, `rename`).

**Env vars (public):** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, in `render.yaml`. The anon key is safe to ship *because* the tables are locked behind RLS and every write goes through the functions. The **service_role key stays on the dev machine only** and is never committed.

**Fallback:** Cloudflare Worker + D1 (Alternative B), the same design with a `UNIQUE COLLATE NOCASE` name column. Choose it if the Supabase pause (8.6) turns out to be annoying.

### 8.5 When scores are sent, and offline behaviour
- **When:** on each `floor_enter` where `depth > this run's previous best depth`, so at most one submit per new floor. The client already knows the player's stored best and only sends if this run can beat it. Death doesn't need a submit, since progress was saved floor by floor. This also means a closed tab or crash never loses a record.
- **Offline:** an unsent best is kept in `localStorage['tdr.lb.pending']` (only the single best is kept) and retried on `online`, on the next launch and when the leaderboard opens.
- **Viewing:** the last fetched board is cached in `localStorage`. Offline, it is shown with "last updated 2 h ago", so the PWA's offline-first promise holds.
- **Never blocks the game:** like Telemetry, every call is wrapped in `try/catch` with a 5 s timeout, and failures are silent apart from a small "offline" tag on the board.

### 8.6 Where it shows up (UI)
- **Main menu:** a "Leaderboard" button that shows the top 10, the player's own row highlighted, and "around me" when they are outside the top 10.
- **Game over:** the run's result, the personal best, the current rank, and a "Your run would rank #7!" teaser if the player has no name yet. That is the best moment to ask for one.
- **HUD:** the run clock (8.2). Optional: "Next: beat #6 Ana — Floor 11" as a small line. That's a strong motivator; add it if cheap.

### 8.7 Cheating & moderation (honest expectations)
The game runs fully in the browser, so a determined player can fake any score: there is no server-side game simulation. For a friends playtest, the following is enough:
- The token stops impersonation.
- The plausibility floor (minimum time per depth) and the rate limit block casual console tampering.
- The owner can delete a row or a name in the Supabase table editor in seconds.
- `v` lets us **reset the board (a new "season")** after big balance changes, so old easier runs don't stay on top forever.

### 8.8 Owner setup (about 10 minutes, once)
1. Sign up at supabase.com, create a project called "tiny-dungeon-lb" and pick the region nearest the friends.
2. Paste the SQL from 8.4, plus the function bodies the engineer provides, into the SQL editor and run it.
3. Send the engineer the **Project URL** and the **anon public key**. Keep the service_role key private.
4. Note: free projects **pause after 7 days with no activity**. While friends are playing, the daily reads and writes keep it awake. After a quiet week, press "Restore" in the dashboard. While paused, the game shows the cached board and queues the player's best.

### 8.9 Analysis
- Leaderboard data is a direct SQL table, so the assistant can query it from the Supabase SQL editor or the REST API with the service key kept locally.
  - Depth distribution: `select depth, count(*) from lb_scores group by 1 order by 1`.
  - Time per floor at the top: `select name, depth, time_ms/1000/depth as s_per_floor from leaderboard limit 20`.
- Replay effect, in PostHog: compare runs per player and return rate (`sessions_total`) for players with `lb_name_claimed` vs without, and check whether `lb_view` precedes a new `run_start` within 2 minutes.

### 8.10 Effort
About half an engineer session on top of the telemetry milestone:
- `src/core/Leaderboard.ts` (~150 LOC: claim, submit, fetch, cache, pending queue)
- the run clock
- the HTML name-input overlay
- the leaderboard panel (menu and game over)
- the HUD clock
- the SQL and functions

# Telemetry Plan — Tiny Dungeon RPG playtest

Status: PLAN ONLY (no game code changed). Written 2026-12-08. Pricing and limits were checked on vendor sites that day.
Scope: one milestone. Collect anonymous gameplay telemetry from a small friends playtest (about 5–50 players) on the free static Render deploy, so the owner and the AI assistant can see where the game should go.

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
| `item_equipped` | `toggleEquip` | `slot`, `rarity`, `item_depth`, `was_upgrade` | N |
| `skills_session` | `SkillsScene` exit | `tab`, `open_s`, `spent` | N |
| `run_end` | Death or tab close mid-run | `reason`, `max_depth`, `level`, `run_time_s` | N (derive from death/session_end) |

That's about 18 must-have events. Per-floor counters fold into `floor_complete` and `player_death` instead of firing one event per kill, drop or salvage. A typical one-hour session should produce about 100–200 events.

Funnel steps (drop-off): `session_start → creator_open → run_start → floor_complete(depth=1) → floor_enter(depth=5) → boss_fight(win, depth=5) → floor_enter(depth=6)`.

---

## 3. Identity & privacy

- **Player id:** `crypto.randomUUID()` stored in `localStorage['tdr.tm.pid']` on first launch. It is never linked to a name, email or account.
- **Session id:** a new UUID on each app launch, or after 30+ minutes hidden (`lastSeen` in `localStorage`). **run_id:** a new UUID in `CreatorScene.start()`.
- **No PII:** no names, emails or free text. Error messages are truncated, and URLs in them are stripped to the path. PostHog's "Discard client IP data" is ON, so no IP is stored. Events are sent as anonymous (`$process_person_profile: false`).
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

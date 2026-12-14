import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { Camera } from '../core/Camera';
import {
  collectIsoTileDrawables,
  computeStairsTrail,
  createDungeonMap,
  findNearestWalkable,
  positionHash,
  renderIsoGround,
  type IsoDrawable,
  type TileMap,
} from '../world/TileMap';
import { roomCenter, type Room } from '../world/DungeonGenerator';
import { biomeForDepth } from '../world/Biomes';
import { Player } from '../entities/Player';
import {
  Enemy,
  ELITE_EXPLOSION_DAMAGE_MULT,
  ELITE_EXPLOSION_RADIUS,
  BASE_ENEMY_SPEED,
  type EliteAffix,
  type EnemyKind,
} from '../entities/Enemy';
import { Chest } from '../entities/Chest';
import { Pickup, type PickupKind } from '../entities/Pickup';
import { DamageNumber } from '../entities/DamageNumber';
import { LevelUpBanner } from '../entities/LevelUpBanner';
import { Stairs } from '../entities/Stairs';
import { Projectile } from '../entities/Projectile';
import { EnemyProjectile } from '../entities/EnemyProjectile';
import { Trap } from '../entities/Trap';
import { Fountain } from '../entities/Fountain';
import type { Appearance } from '../core/HeroRenderer';
import { TILE_SIZE } from '../core/Grid';
import { drawContained } from '../core/renderUtils';
import { drawOrb, drawAbilitySlot } from '../core/Hud';
import { backpackIcon } from '../core/BackpackIcon';
import { itemIcon, newIconSeed, skillIcon } from '../core/Icons';
import { ParticleSystem } from '../core/Particles';
import { VfxSystem } from '../core/Vfx';
import { SFX } from '../core/Audio';
import { Ambience } from '../core/Ambience';
import { Music } from '../core/Music';
import { Minimap } from '../core/Minimap';
import {
  rollAffixes,
  salvageYield,
  rollRarity,
  depthMultiplier,
  RARITY_BASE_MULT,
  rollMythicEffect,
  ELITE_ESSENCE_CHANCE,
  ELITE_CORE_CHANCE,
  BOSS_ESSENCE_REWARD,
  bossCoreReward,
} from '../world/Loot';
import { buildSpawnBlueprints, eliteChance, type SpawnBlueprint } from '../world/Encounters';
import {
  isBossFloor,
  bossHealth,
  bossXP,
  bossAttackDamage,
  bossKindForDepth,
  BOSS_SLAM_BASE_DAMAGE,
  BOSS_CHARGE_BASE_DAMAGE,
  BOSS_VOLLEY_BASE_DAMAGE,
} from '../world/Encounters';
import { rollFloorModifier, type FloorModifier } from '../world/FloorModifiers';
import { ARMOR_SLOTS, ARMOR_SLOT_BASE_VALUE, type ArmorSlot } from '../entities/Equipment';
import { buildItemName } from '../entities/ItemCatalog';
import type { ClassId } from '../entities/Classes';
import type { AbilitySlot } from '../core/InputManager';
import { PauseScene } from './PauseScene';
import { GameOverScene } from './GameOverScene';
import { VictoryScene } from './VictoryScene';
import { InventoryScene } from './InventoryScene';
import { SkillsScene } from './SkillsScene';

const ABILITY_SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

type WorldEntityDrawable = { col: number; row: number; render(ctx: CanvasRenderingContext2D, camera: Camera): void };

const POTION_HEAL = 15;
const PICKUP_COLLECT_RANGE = 0.6;
const POTION_DROP_CHANCE = 0.3;
const WEAPON_DROP_CHANCE = 0.1;
const ARMOR_DROP_CHANCE = 0.1;
const RUBY_DROP_SHARE = 0.2; // of the weapon-drop roll
const MIN_RESPAWN_DISTANCE_FROM_PLAYER = 6;

// Spawn packs (floor start and respawn): [maxDepth, min, max] bands, first band whose maxDepth >= depth applies.
const PACK_BANDS: [number, number, number][] = [
  [2, 1, 1],
  [4, 1, 2],
  [7, 2, 3],
  [11, 2, 4],
  [Infinity, 3, 5],
];
const MAX_PACK_SIZE = 6;
/** The first dungeon ends with the boss on this floor. */
const FINAL_DEPTH = 50;
const PACK_SPREAD = 2; // pack members land within this many tiles of the spawn point
const PACK_MIXED_KIND_CHANCE = 0.15;
const LIVING_ENEMIES_BASE = 40;
const LIVING_ENEMIES_PER_DEPTH = 5;
const LIVING_ENEMIES_MAX = 110;
const DARK_LIVING_ENEMIES_BONUS = 15;

function respawnPackSize(depth: number, rng: () => number = Math.random): number {
  const [, min, max] = PACK_BANDS.find(([maxDepth]) => depth <= maxDepth)!;
  return Math.min(MAX_PACK_SIZE, min + Math.floor(rng() * (max - min + 1)));
}

const ARMOR_PICKUP_KIND: Record<ArmorSlot, PickupKind> = {
  helmet: 'armor_helmet',
  chest: 'armor_chest',
  gloves: 'armor_gloves',
  boots: 'armor_boots',
};

interface SpawnPointConfig {
  col: number;
  row: number;
  kind: EnemyKind;
  opts: SpawnBlueprint['opts'];
  respawnTime: number;
  depth: number;
  /** Monsters this spot spawns at floor start AND on every respawn (rolled once per floor). */
  packSize?: number;
}

const ELITE_AFFIXES: EliteAffix[] = ['shielded', 'enraged', 'volatile'];

/** Warm amber/orange torch-flicker glow anchor (Part 6 of the level-dressing spec) - one per
 * placed column, one per fountain, one per room entrance. Purely cosmetic, no depth scaling
 * (it's 1:1 with prop placement, which is already depth-scaled upstream). */
interface TorchLight {
  col: number;
  row: number;
  radius: number;
  peakAlpha: number;
}

// Hit-stop governor: each hit asks for a tiny gameplay freeze for impact. At high attack
// speed those freezes stacked until the whole game ran in slow motion, so a freeze can
// only start once HITSTOP_MIN_GAP seconds of real time have passed since the last one,
// and never lasts longer than HITSTOP_MAX. Worst case: ~0.08s frozen per ~0.43s.
const HITSTOP_MAX = 0.08;
const HITSTOP_MIN_GAP = 0.35;
// Floating text cap - at very high attack speed, the oldest numbers are dropped first.
const MAX_DAMAGE_NUMBERS = 50;
/** Same test the CSS uses to show the HTML touch controls. */
const IS_TOUCH_DEVICE = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
const TORCH_COLOR = '255, 224, 130'; // same warm palette as the player's attack-flash effect
const TORCH_BREATHE_PERIOD = 1.1; // seconds, per the spec's "slow breathing" brief
const TORCH_JITTER_INTERVAL = 0.08; // seconds between jitter re-rolls, per the spec

/** Cheap deterministic hash -> [0,1), used only for the fast "candle in a draft" jitter layer -
 * not cryptographic, just needs to look irregular frame to frame. */
function pseudoRandom01(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

// --- Dark Descent (the floor after each boss): darkness grows and hordes arrive as the player
// nears the stairs. ---
const HORDE_THRESHOLDS = [0.15, 0.35, 0.55, 0.75, 0.9];
const HORDE_SIZES = [4, 6, 8, 10, 14];
const HORDE_SIZE_MULT = 1.35; // base boost over the original sizes
const HORDE_DEPTH_GROWTH = 0.04; // extra size per floor beyond the first Dark Descent (floor 6)
const HORDE_MAX_WAVE = 30;
const HORDE_STAGGER = 1.5; // seconds over which one wave's spawns are spread
const HORDE_MIN_PLAYER_DISTANCE = 2.5;
const HORDE_DETECT_RANGE = 80;
const DARK_MIN_VISIBILITY = 0.2; // fraction of normal vision left at the stairs (80% reduced)
const DARK_MAX_ALPHA = 0.92;
const DARK_RAMP_PROGRESS = 0.3; // darkness fades in over the first 30% of progress
const DARK_BANNER_TIME = 3.5;
const LIGHT_MASK_SIZE = 256;

let lightMask: HTMLCanvasElement | null = null;
/** Pre-rendered once: transparent center easing to opaque at the rim, scaled per frame instead
 * of building a full-screen radial gradient every frame. */
function getLightMask(): HTMLCanvasElement {
  if (lightMask) return lightMask;
  const c = document.createElement('canvas');
  c.width = c.height = LIGHT_MASK_SIZE;
  const g = c.getContext('2d')!;
  const half = LIGHT_MASK_SIZE / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(2,1,6,0)');
  grad.addColorStop(0.3, 'rgba(2,1,6,0)');
  grad.addColorStop(0.6, 'rgba(2,1,6,0.35)');
  grad.addColorStop(0.85, 'rgba(2,1,6,0.75)');
  grad.addColorStop(1, 'rgba(2,1,6,1)');
  g.fillStyle = grad;
  g.fillRect(0, 0, LIGHT_MASK_SIZE, LIGHT_MASK_SIZE);
  lightMask = c;
  return c;
}

interface PendingHordeSpawn {
  delay: number;
  blueprint: SpawnBlueprint;
  elite?: EliteAffix;
}

class SpawnPoint {
  timer = 0;
  enemy: Enemy | null = null;

  constructor(public config: SpawnPointConfig, enemy?: Enemy) {
    if (enemy) this.enemy = enemy;
    else this.spawn();
  }

  /** Re-rolled on every respawn (not fixed per spawn point) so a given room keeps being a
   * mixed bag of plain and Elite fights across a floor instead of always-or-never. */
  spawn() {
    const isElite = Math.random() < eliteChance(this.config.depth);
    const elite = isElite ? ELITE_AFFIXES[Math.floor(Math.random() * ELITE_AFFIXES.length)] : undefined;
    this.enemy = new Enemy(this.config.col, this.config.row, { ...this.config.opts, kind: this.config.kind, elite });
  }
}

export class GameplayScene implements Scene {
  private map: TileMap;
  private camera: Camera;
  readonly player: Player;
  private stairs: Stairs;
  private backExit: Stairs | null = null;
  private readonly zoneCache: Map<number, GameplayScene>;
  private exitCooldown = 0.6;
  private zoneBannerTimer = 2.6;
  private spawnPoints: SpawnPoint[];
  private chests: Chest[];
  private traps: Trap[];
  private fountains: Fountain[];
  private torchLights: TorchLight[];
  private pickups: Pickup[] = [];
  private damageNumbers: DamageNumber[] = [];
  private bagFullTimer = 0;
  private levelUpBanners: LevelUpBanner[] = [];
  private particles = new ParticleSystem();
  private vfx: VfxSystem;
  private projectiles: Projectile[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private hitStopTimer = 0;
  /** Screen rect of the HUD backpack button, set each render (null when hidden on touch). */
  private bagButton: { x: number; y: number; size: number } | null = null;
  /** HUD skill-bar slots that currently show a "+" (a spare ability point can upgrade them),
   * set each render - clicking one spends the point right there, no need to open B. */
  private upgradeSlots: { slot: AbilitySlot; x: number; y: number; size: number }[] = [];
  /** Real seconds left before another hit-stop may start (see HITSTOP_MIN_GAP). */
  private hitStopGap = 0;
  private minimap: Minimap;
  private readonly modifier: FloorModifier;

  // --- Boss floor (milestone 4, "A Real Boss Fight") - every 5th depth. `boss` is a single
  // hand-placed enemy, entirely separate from the respawning SpawnPoint pool above. ---
  private boss: Enemy | null = null;
  private bossDefeatedHandled = false;
  /** Counts down after the final (floor-50) boss dies, then shows the end screen. */
  private victoryTimer = 0;
  private sealedHintCooldown = 0;

  // --- Dark Descent state (only used when modifier.id === 'dark') ---
  private readonly isDark: boolean;
  private distToStairs: Int32Array | null = null;
  private startDist = 1;
  private darkProgress = 0;
  private nextWave = 0;
  private pendingHorde: PendingHordeSpawn[] = [];
  private hordeBlueprints: SpawnBlueprint[] = [];
  private darkBannerTimer = 0;

  constructor(
    private game: Game,
    private depth: number = 1,
    carryPlayer?: Player,
    classId: ClassId = 'paladin',
    appearance?: Appearance,
    zoneCache?: Map<number, GameplayScene>,
  ) {
    this.zoneCache = zoneCache ?? new Map<number, GameplayScene>();
    this.zoneCache.set(depth, this);
    const onBossFloor = isBossFloor(depth);
    const { map, rooms, columns, fountains, traps, roomEntrances, backPoint, forwardPoint, roadMarkers } =
      createDungeonMap(depth, onBossFloor);
    this.map = map;
    this.traps = traps.map((t) => new Trap(t.col, t.row, depth));
    this.fountains = fountains.map((f) => new Fountain(f.basinCol, f.basinRow));
    this.torchLights = [
      ...columns.map((c) => ({ col: c.col, row: c.row - 0.3, radius: 2.5, peakAlpha: 0.4 })),
      ...fountains.map((f) => ({
        col: f.basinCol,
        row: (f.wallRow + f.basinRow) / 2,
        radius: 3.5,
        peakAlpha: 0.45,
      })),
      ...roomEntrances.map((e) => ({ col: e.col, row: e.row, radius: 2.4, peakAlpha: 0.35 })),
    ];
    this.camera = new Camera(game.canvas);
    this.vfx = new VfxSystem(this.camera, this.particles);
    this.modifier = rollFloorModifier(depth);
    this.isDark = this.modifier.id === 'dark';

    const startRoom = rooms[0] ?? { x: 2, y: 2, w: 4, h: 4 };
    const startCenter = backPoint ?? roomCenter(startRoom);
    const backPos = findNearestWalkable(this.map, startCenter.col, startCenter.row);
    // When arriving from a previous zone (depth > 1), place a West return-road exit and step slightly inside
    if (depth > 1) {
      this.backExit = new Stairs(backPos.col, backPos.row, depth, 'back');
    }
    const start = depth > 1 ? findNearestWalkable(this.map, backPos.col + 2, backPos.row) : backPos;
    if (carryPlayer) {
      carryPlayer.teleportTo(start.col, start.row);
      this.player = carryPlayer;
    } else {
      this.player = new Player(start.col, start.row, classId, appearance);
    }
    this.player.vfx = this.vfx;
    this.player.depth = depth;
    this.camera.x = this.player.col;
    this.camera.y = this.player.row;

    // On a boss floor, this last room is the forced arena / courtyard -
    // the forward exit sits just past the boss and stays locked until the boss falls.
    const stairsRoom = rooms[rooms.length - 1] ?? startRoom;
    const stairsCenter = forwardPoint ?? roomCenter(stairsRoom);
    const stairsAnchor = onBossFloor
      ? { col: stairsCenter.col + Math.max(2, Math.floor(stairsRoom.w / 3)), row: stairsCenter.row }
      : stairsCenter;
    const stairsPos = findNearestWalkable(this.map, stairsAnchor.col, stairsAnchor.row);
    this.stairs = new Stairs(stairsPos.col, stairsPos.row, depth, 'forward');
    this.stairs.locked = onBossFloor;
    this.minimap = new Minimap(this.map);
    this.minimap.update(0, this.player.col, this.player.row);
    // Wayfinding breadcrumb trail: road markers on open-world maps, BFS wall trail in dungeons.
    if (roadMarkers && roadMarkers.length > 0) {
      this.map.setTrail(new Set(roadMarkers.map((m) => `${m.col},${m.row}`)));
    } else {
      this.map.setTrail(computeStairsTrail(this.map, start, stairsPos));
    }
    if (this.isDark) {
      this.distToStairs = this.computeDistanceField(stairsPos);
      this.startDist = Math.max(1, this.distanceToStairs(this.player.col, this.player.row));
      this.hordeBlueprints = buildSpawnBlueprints(depth);
      this.darkBannerTimer = DARK_BANNER_TIME;
    }

    if (onBossFloor) {
      const bossPos = findNearestWalkable(this.map, stairsCenter.col, stairsCenter.row);
      const kind = bossKindForDepth(depth);
      this.boss = new Enemy(bossPos.col, bossPos.row, {
        kind,
        maxHealth: bossHealth(depth),
        xpReward: bossXP(depth),
        speed: BASE_ENEMY_SPEED,
        slamDamage: bossAttackDamage(depth, BOSS_SLAM_BASE_DAMAGE),
        chargeDamage: bossAttackDamage(depth, BOSS_CHARGE_BASE_DAMAGE),
        volleyDamage: bossAttackDamage(depth, BOSS_VOLLEY_BASE_DAMAGE),
      });
    }

    const encounterRooms = rooms.length > 1 ? rooms.slice(1) : rooms;
    // Boss floors skip the normal spawn-point loop entirely (Part 1 of the spec) - the boss is
    // the floor's only real fight.
    const blueprints = onBossFloor ? [] : buildSpawnBlueprints(depth);
    this.spawnPoints = blueprints.map((cfg, i) => {
      const room = encounterRooms[i % encounterRooms.length];
      const center = roomCenter(room);
      const jitterCol = Math.max(1, Math.floor(room.w / 3));
      const jitterRow = Math.max(1, Math.floor(room.h / 3));
      // Jitter can land on a wall/crate/column (odd room shapes), so snap to open floor.
      const { col, row } = findNearestWalkable(
        this.map,
        center.col + (((i * 7) % (jitterCol * 2 + 1)) - jitterCol),
        center.row + (((i * 5) % (jitterRow * 2 + 1)) - jitterRow),
      );
      const opts = {
        ...cfg.opts,
        damage: Math.round(cfg.opts.damage * (this.modifier.enemyDamageMult ?? 1)),
        maxHealth: Math.round(cfg.opts.maxHealth * (this.modifier.enemyHealthMult ?? 1)),
        speed: cfg.opts.speed * (this.modifier.enemySpeedMult ?? 1),
        xpReward: Math.round(cfg.opts.xpReward * (this.modifier.enemyXpMult ?? 1)),
      };
      const respawnTime = Math.round(cfg.respawnTime * (this.modifier.respawnMult ?? 1));
      return new SpawnPoint({ col, row, kind: cfg.kind, opts, respawnTime, depth, packSize: respawnPackSize(depth) });
    });
    // Build marker (until real versioning exists): on floor 1 the spawn spot closest to the
    // player is always a pair, so it's easy to see the latest build is live.
    if (depth === 1 && this.spawnPoints.length > 0) {
      const d = (sp: SpawnPoint) => Math.hypot(sp.config.col - this.player.col, sp.config.row - this.player.row);
      const closest = this.spawnPoints.reduce((a, b) => (d(b) < d(a) ? b : a));
      closest.config.packSize = Math.max(closest.config.packSize ?? 1, 2);
    }
    // Floor-start packs match what each spot will respawn later.
    const startPacks: SpawnPoint[] = [];
    for (const sp of this.spawnPoints) this.spawnPackMembers(sp, startPacks);
    this.spawnPoints.push(...startPacks);

    // Loot rooms are picked from the middle of the run (excluding the first and the
    // stairs room) so chests never land in the same spot as the descent trigger.
    const lootCandidates = rooms.length > 3 ? rooms.slice(1, rooms.length - 1) : encounterRooms;
    const chestRoomA = lootCandidates[Math.floor(lootCandidates.length / 3)] ?? startRoom;
    const chestRoomB = lootCandidates[Math.floor((lootCandidates.length * 2) / 3)] ?? chestRoomA;
    const chestA = findNearestWalkable(this.map, roomCenter(chestRoomA).col, roomCenter(chestRoomA).row);
    const chestBCenter = roomCenter(chestRoomB);
    const chestB = findNearestWalkable(this.map, chestBCenter.col + 1, chestBCenter.row);
    this.chests = [new Chest(chestA.col, chestA.row, 'iron_sword'), new Chest(chestB.col, chestB.row, 'ruby_blade')];
  }

  get depthLevel(): number {
    return this.depth;
  }

  private get livingEnemies(): Enemy[] {
    const normal = this.spawnPoints.map((sp) => sp.enemy).filter((e): e is Enemy => !!e && e.isAlive);
    return this.boss && this.boss.isAlive ? [...normal, this.boss] : normal;
  }

  /** Includes enemies still playing their death-fade animation, so corpses don't vanish instantly. */
  private get visibleEnemies(): Enemy[] {
    const normal = this.spawnPoints.map((sp) => sp.enemy).filter((e): e is Enemy => !!e && e.isVisible);
    return this.boss && this.boss.isVisible ? [...normal, this.boss] : normal;
  }

  enter() {
    document.body.classList.add('scene-gameplay');
    Music.playBiome(this.map.biome, !!this.boss?.isAlive);
    Ambience.setBiome(this.map.biome);
    if (this.isDark) SFX.preloadMonsterSfx();
  }

  exit() {
    document.body.classList.remove('scene-gameplay');
  }

  update(dt: number) {
    const input = this.game.input;
    if (this.minimap.expanded) {
      const clicked = input.consumeClick() !== null;
      if (clicked || input.wasJustPressed('KeyM') || input.wasJustPressed('Escape')) this.minimap.expanded = false;
      this.minimap.update(dt, this.player.col, this.player.row);
      return;
    }
    if (input.wasJustPressed('KeyM')) {
      this.minimap.expanded = true;
      return;
    }
    if (input.wasJustPressed('KeyN')) this.minimap.visible = !this.minimap.visible;

    if (this.game.input.wasPausePressed()) {
      this.game.scenes.change(new PauseScene(this.game, this));
      return;
    }
    if (this.game.input.wasInventoryTogglePressed()) {
      this.game.scenes.change(new InventoryScene(this.game, this));
      return;
    }
    if (this.game.input.wasTalentTogglePressed()) {
      this.game.scenes.change(new SkillsScene(this.game, this, 'talents'));
      return;
    }
    if (this.game.input.wasAbilityScreenTogglePressed()) {
      this.game.scenes.change(new SkillsScene(this.game, this, 'abilities'));
      return;
    }

    Pickup.showAllLabels = this.game.input.isDown('AltLeft', 'AltRight');
    this.layoutPickupLabels();

    const click = this.game.input.consumeClick();
    const upgradeHit = click && this.upgradeSlots.find((u) => click.x >= u.x - 6 && click.x <= u.x + u.size + 6 && click.y >= u.y - 6 && click.y <= u.y + u.size);
    if (upgradeHit && !this.player.canLevelAbility(upgradeHit.slot)) {
      // Rank is maxed but a perk is affordable: perks need a choice, so open the Skills screen.
      this.game.scenes.change(new SkillsScene(this.game, this, 'abilities'));
      return;
    }
    if (upgradeHit) {
      this.player.levelAbility(upgradeHit.slot);
      SFX.levelUp();
      const r = this.player.abilityRanks[upgradeHit.slot];
      const name = this.player.classDef.abilities.find((a) => a.slot === upgradeHit.slot)!.name;
      this.damageNumbers.push(
        new DamageNumber(this.player.col, this.player.row - 1, r === 1 ? `${name} unlocked!` : `${name} rank ${r}`, '#8be9a8'),
      );
      return;
    }
    const bag = this.bagButton;
    if (click && bag && click.x >= bag.x && click.x <= bag.x + bag.size && click.y >= bag.y && click.y <= bag.y + bag.size) {
      this.game.scenes.change(new InventoryScene(this.game, this));
      return;
    } else if (click && this.minimap.hitTestCorner(click.x, click.y, this.game.canvas.clientWidth)) {
      this.minimap.expanded = true;
    } else if (click) {
      const world = this.camera.screenToWorld(click.x, click.y);
      this.player.setClickTarget(world.col, world.row, this.livingEnemies);
    }

    if (import.meta.env.DEV && input.wasJustPressed('Backslash')) {
      // Dev shortcut: jump to the next Dark Descent floor (depth 6, 11, 16...).
      const next = (Math.floor((this.depth - 1) / 5) + 1) * 5 + 1;
      this.game.scenes.change(new GameplayScene(this.game, next, this.player));
      return;
    }

    this.camera.updateShake(dt);
    if (this.hitStopGap > 0 && this.hitStopTimer <= 0) this.hitStopGap = Math.max(0, this.hitStopGap - dt);
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    const spawnDamageNumber = (col: number, row: number, amount: number, color?: string) => {
      this.damageNumbers.push(new DamageNumber(col, row, amount, color));
    };

    const grantMaterial = (col: number, row: number, type: 'essence' | 'core', amount: number, rowOffset: number) => {
      this.player.materials[type] += amount;
      const color = type === 'core' ? '#ffd54a' : '#7fd8ff';
      const label = type === 'core' ? 'Core' : 'Essence';
      this.damageNumbers.push(new DamageNumber(col, row + rowOffset, `+${amount} ${label}${type === 'core' && amount > 1 ? 's' : ''}`, color));
      this.particles.burst(col, row, 8, color, { speed: 2.4, life: 0.5, size: 4, gravity: -1.5 });
    };

    const onPlayerHit = (col: number, row: number, amount: number, isCrit?: boolean) => {
      spawnDamageNumber(col, row, amount, isCrit ? '#ff8a3d' : '#ffe082');
      this.particles.burst(col, row, isCrit ? 10 : 5, isCrit ? '#ffd54f' : '#ffe9b0', {
        speed: isCrit ? 3.5 : 2.4,
        life: 0.3,
        size: isCrit ? 4 : 3,
      });
      this.camera.shake(isCrit ? 5 : 2, isCrit ? 0.14 : 0.08);
      this.requestHitStop(isCrit ? 0.06 : 0.03);
    };

    // Shared by every regular enemy's melee hit below and by the boss's own attacks (Ground
    // Slam/Charge/Volley all land through this exact same hook) - one damage-number/particle/
    // shake treatment for "something hit the player," regardless of the source.
    const onEnemyHitPlayer = (col: number, row: number, amount: number) => {
      spawnDamageNumber(col, row, amount, '#ff5252');
      this.particles.burst(col, row, 6, '#ff5252', { speed: 2.4, life: 0.3, size: 3 });
      this.camera.shake(6, 0.15);
    };

    this.player.softHit = (col, row, amount, color) => spawnDamageNumber(col, row, amount, color);
    const biome = this.map.biome;
    this.player.onFootstep = (col, row, moveX, moveY, heavy) => {
      this.particles.footstep(col, row, biome, moveX, moveY, heavy);
      SFX.footstep(biome, heavy);
    };
    const onEnemyFootstep = (col: number, row: number, dirX: number, dirY: number, heavy: boolean) => {
      this.particles.footstep(col, row, biome, dirX, dirY, heavy);
      if (heavy) SFX.footstep(biome, true);
    };
    const onBleedTick = (enemy: Enemy, amount: number, healFraction: number) => {
      spawnDamageNumber(enemy.col, enemy.row, amount, '#e0505a');
      if (healFraction > 0) this.player.heal(amount * healFraction);
    };

    const pointer = this.game.input.pointer;
    this.player.aimPoint =
      pointer && this.game.input.pointerIsMouse ? this.camera.screenToWorld(pointer.x, pointer.y) : null;

    this.player.update(dt, this.game.input, this.map, this.livingEnemies, onPlayerHit, (dirX, dirY, opts) => {
      this.projectiles.push(new Projectile(this.player.col, this.player.row, dirX, dirY, opts));
    });

    for (const p of this.projectiles) {
      p.update(dt, this.livingEnemies, onPlayerHit);
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);

    for (const ep of this.enemyProjectiles) {
      ep.update(dt, this.player, this.map, onEnemyHitPlayer);
    }
    this.enemyProjectiles = this.enemyProjectiles.filter((ep) => !ep.dead);

    for (const trap of this.traps) {
      trap.update(dt, this.player, (col, row, amount) => {
        spawnDamageNumber(col, row, amount, '#ff5252');
        this.particles.burst(col, row, 6, '#ff5252', { speed: 2.2, life: 0.3, size: 3 });
        this.camera.shake(5, 0.12);
      });
    }

    for (const fountain of this.fountains) {
      if (fountain.tryHeal(this.player)) {
        SFX.fountainHeal();
        this.particles.burst(fountain.col, fountain.row, 16, '#8be9a8', { speed: 2.4, life: 0.5, size: 4, gravity: -2 });
      }
    }

    // On a boss floor the forward exit stays gated (this.stairs.locked) until the boss is dead.
    this.exitCooldown = Math.max(0, this.exitCooldown - dt);
    this.zoneBannerTimer = Math.max(0, this.zoneBannerTimer - dt);
    this.sealedHintCooldown = Math.max(0, this.sealedHintCooldown - dt);
    if (this.exitCooldown === 0 && this.stairs.isPlayerOnIt(this.player)) {
      if (!this.stairs.locked) {
        this.travelToZone(this.depth + 1, 'back');
        return;
      }
      if (this.sealedHintCooldown === 0) {
        this.sealedHintCooldown = 2;
        this.damageNumbers.push(
          new DamageNumber(this.stairs.col, this.stairs.row - 0.8, 'Sealed - defeat the boss', '#ff8a80'),
        );
      }
    }
    if (this.exitCooldown === 0 && this.backExit && this.backExit.isPlayerOnIt(this.player)) {
      this.travelToZone(this.depth - 1, 'forward');
      return;
    }

    if (this.boss) {
      const boss = this.boss;
      boss.tickStatuses(dt, onBleedTick);
      boss.update(
        dt,
        this.player,
        this.map,
        onEnemyHitPlayer,
        (dirX, dirY, opts) => {
          this.enemyProjectiles.push(new EnemyProjectile(boss.col, boss.row, dirX, dirY, opts));
        },
        (col, row) => {
          this.camera.shake(10, 0.3);
          this.particles.burst(col, row, 30, '#ff6b35', { speed: 4, life: 0.6, size: 6 });
        },
        onEnemyFootstep,
      );

      if (!boss.isAlive && !this.bossDefeatedHandled) {
        this.bossDefeatedHandled = true;
        Music.playBiome(this.map.biome, false);
        // Floor 50 ends the first dungeon: no stairs, the end screen follows the celebration.
        if (this.depth >= FINAL_DEPTH) this.victoryTimer = 4;
        else this.stairs.locked = false;
        this.particles.burst(this.stairs.col, this.stairs.row, 24, '#ffe082', { speed: 3, life: 0.6, size: 5, gravity: -1.5 });
        this.particles.burst(boss.col, boss.row, 40, '#ff6b35', { speed: 4.5, life: 0.8, size: 7, gravity: -1 });
        this.camera.shake(10, 0.35);
        this.player.gainXP(boss.xpReward, () => {
          this.levelUpBanners.push(new LevelUpBanner(this.player.col, this.player.row));
          this.particles.burst(this.player.col, this.player.row, 24, '#ffe082', {
            speed: 4,
            life: 0.7,
            size: 5,
            gravity: -1.5,
          });
        });
        // Boss reward (Part 5 of the spec): the same forced-drop path an Elite kill already uses,
        // plus a rarity floor raised to at least legendary.
        this.maybeDropLoot(boss.col, boss.row, true, true);
        grantMaterial(boss.col, boss.row, 'essence', BOSS_ESSENCE_REWARD, -0.6);
        grantMaterial(boss.col, boss.row, 'core', bossCoreReward(this.depth), -1.2);
      }
    }

    if (this.victoryTimer > 0) {
      this.victoryTimer -= dt;
      if (this.victoryTimer <= 0) {
        this.game.scenes.change(new VictoryScene(this.game, this.player.level, this.player.classDef.name));
        return;
      }
    }

    const packExtras: SpawnPoint[] = [];
    for (const sp of this.spawnPoints) {
      const enemy = sp.enemy;
      if (!enemy) continue;

      // Enemy.update() internally no-ops combat/movement once dead (it only ticks its
      // death-fade timer), so it's always safe - and necessary - to call it unconditionally,
      // including the frame the player's attack (resolved earlier this same frame) just killed it.
      enemy.tickStatuses(dt, onBleedTick);
      enemy.update(
        dt,
        this.player,
        this.map,
        onEnemyHitPlayer,
        (dirX, dirY, opts) => {
          this.enemyProjectiles.push(new EnemyProjectile(enemy.col, enemy.row, dirX, dirY, opts));
        },
        undefined,
        onEnemyFootstep,
      );

      if (!enemy.isAlive) {
        if (enemy.xpReward > 0) {
          this.particles.burst(enemy.col, enemy.row, 12, '#b89cff', { speed: 2.8, life: 0.5, size: 5, gravity: 5 });
          this.player.gainXP(enemy.xpReward, () => {
            this.levelUpBanners.push(new LevelUpBanner(this.player.col, this.player.row));
            this.particles.burst(this.player.col, this.player.row, 24, '#ffe082', {
              speed: 4,
              life: 0.7,
              size: 5,
              gravity: -1.5,
            });
          });

          if (this.player.mythicEffects.includes('lifeNova')) {
            this.player.heal(this.player.maxHealth * 0.08);
            const NOVA_RADIUS = 1.5;
            const NOVA_DAMAGE = 15;
            for (const other of this.livingEnemies) {
              if (Math.hypot(other.col - enemy.col, other.row - enemy.row) > NOVA_RADIUS) continue;
              other.takeDamage(NOVA_DAMAGE, enemy.col, enemy.row);
              spawnDamageNumber(other.col, other.row, NOVA_DAMAGE, '#8be9a8');
            }
            this.particles.burst(enemy.col, enemy.row, 14, '#8be9a8', { speed: 2.6, life: 0.4, size: 4 });
          }

          if (enemy.isVolatile) {
            const dist = Math.hypot(this.player.col - enemy.col, this.player.row - enemy.row);
            if (dist <= ELITE_EXPLOSION_RADIUS) {
              const amount = Math.round(enemy.damage * ELITE_EXPLOSION_DAMAGE_MULT);
              this.player.takeDamage(amount, enemy.col, enemy.row);
              spawnDamageNumber(this.player.col, this.player.row, amount);
            }
            this.particles.burst(enemy.col, enemy.row, 24, '#ff9e42', { speed: 4.2, life: 0.5, size: 5, gravity: 2 });
            this.camera.shake(7, 0.2);
          }

          if (enemy.elite) {
            if (Math.random() < ELITE_ESSENCE_CHANCE) grantMaterial(enemy.col, enemy.row, 'essence', 1, -0.5);
            if (Math.random() < ELITE_CORE_CHANCE) grantMaterial(enemy.col, enemy.row, 'core', 1, -1);
          }
          this.maybeDropLoot(enemy.col, enemy.row, !!enemy.elite);
          enemy.xpReward = 0;
          sp.timer = sp.config.respawnTime;
        }
        sp.timer -= dt;
        if (sp.timer <= 0) {
          const dist = Math.hypot(this.player.col - sp.config.col, this.player.row - sp.config.row);
          // packExtras are spawned this frame but not in spawnPoints yet, so count them too.
          if (dist >= MIN_RESPAWN_DISTANCE_FROM_PLAYER && this.livingCount() + packExtras.length < this.livingCap()) {
            sp.spawn();
            this.spawnPackMembers(sp, packExtras);
          }
        }
      }
    }
    if (packExtras.length > 0) this.spawnPoints.push(...packExtras);
    // Drop finished one-shot spawns (pack members, horde) once their death fade is over.
    if (this.spawnPoints.some((sp) => sp.config.respawnTime === Infinity && sp.enemy && !sp.enemy.isVisible)) {
      this.spawnPoints = this.spawnPoints.filter(
        (sp) => !(sp.config.respawnTime === Infinity && sp.enemy && !sp.enemy.isVisible),
      );
    }

    if (this.isDark) this.updateDarkDescent(dt);

    for (const chest of this.chests) {
      chest.update(dt);
      const loot = chest.tryOpen(this.player);
      if (loot) {
        this.pickups.push(this.createItemPickup(chest.col, chest.row, loot));
        SFX.chestOpen();
        this.particles.burst(chest.col, chest.row, 14, '#ffe27a', { speed: 2.4, life: 0.55, size: 4.5, gravity: -1.4 });
      }
    }

    this.bagFullTimer = Math.max(0, this.bagFullTimer - dt);
    const collectRange = PICKUP_COLLECT_RANGE + this.player.pickupRadiusBonus;
    this.pickups = this.pickups.filter((pickup) => {
      const dist = Math.hypot(this.player.col - pickup.col, this.player.row - pickup.row);
      if (dist > collectRange) return true;
      if (pickup.loot && this.player.isLootHidden(pickup.loot.rarity)) {
        this.autoSalvagePickup(pickup);
        return false;
      }
      if (pickup.loot && this.player.bagFull) {
        if (this.bagFullTimer <= 0) {
          this.bagFullTimer = 1.5;
          this.damageNumbers.push(new DamageNumber(this.player.col, this.player.row - 0.8, 'Bag full', '#ff8a80'));
        }
        return true;
      }
      SFX.pickup();
      this.particles.burst(pickup.col, pickup.row, 6, '#8be9a8', { speed: 1.6, life: 0.4, size: 3, gravity: -2 });
      this.collectPickup(pickup);
      return false;
    });

    for (const dn of this.damageNumbers) dn.update(dt);
    this.damageNumbers = this.damageNumbers.filter((dn) => !dn.isDone);
    if (this.damageNumbers.length > MAX_DAMAGE_NUMBERS) {
      this.damageNumbers.splice(0, this.damageNumbers.length - MAX_DAMAGE_NUMBERS);
    }

    for (const banner of this.levelUpBanners) banner.update(dt);
    this.levelUpBanners = this.levelUpBanners.filter((b) => !b.isDone);

    this.particles.update(dt);
    this.vfx.update(dt);
    this.requestHitStop(this.vfx.takeHitStop());

    this.camera.follow(this.player.col, this.player.row);
    this.minimap.update(dt, this.player.col, this.player.row);

    if (!this.player.isAlive) {
      this.game.scenes.change(new GameOverScene(this.game, this.player.level, this.depth));
    }
  }

  private livingCount(): number {
    let n = 0;
    for (const sp of this.spawnPoints) if (sp.enemy?.isAlive) n++;
    return n;
  }

  private livingCap(): number {
    const base = Math.min(LIVING_ENEMIES_MAX, LIVING_ENEMIES_BASE + this.depth * LIVING_ENEMIES_PER_DEPTH);
    return this.isDark ? base + DARK_LIVING_ENEMIES_BONUS : base;
  }

  /** Adds the rest of a respawn pack around the anchor as one-shot spawn points (they fight,
   * pay out XP/loot through the normal death path, and never respawn on their own). */
  private spawnPackMembers(anchor: SpawnPoint, out: SpawnPoint[]) {
    const room = this.livingCap() - this.livingCount() - out.length;
    const extra = Math.min((anchor.config.packSize ?? 1) - 1, room);
    if (extra <= 0) return;
    const others = this.spawnPoints.filter((s) => s !== anchor && s.config.respawnTime !== Infinity);
    const taken: { col: number; row: number }[] = [];
    for (const sp of this.spawnPoints) if (sp.enemy?.isAlive) taken.push(sp.enemy);
    taken.push(...out.map((o) => o.config));
    let placed = 0;
    for (let attempt = 0; attempt < extra * 8 && placed < extra; attempt++) {
      const col = anchor.config.col + Math.round((Math.random() * 2 - 1) * PACK_SPREAD);
      const row = anchor.config.row + Math.round((Math.random() * 2 - 1) * PACK_SPREAD);
      if (!this.map.isWalkable(col, row)) continue;
      if (Math.hypot(col - this.player.col, row - this.player.row) < MIN_RESPAWN_DISTANCE_FROM_PLAYER) continue;
      if (taken.some((t) => Math.hypot(t.col - col, t.row - row) < 0.9)) continue;
      const src =
        others.length > 0 && Math.random() < PACK_MIXED_KIND_CHANCE
          ? others[Math.floor(Math.random() * others.length)].config
          : anchor.config;
      const config: SpawnPointConfig = { ...src, col, row, respawnTime: Infinity, packSize: 1 };
      const member = new Enemy(col, row, { ...config.opts, kind: config.kind });
      out.push(new SpawnPoint(config, member));
      taken.push({ col, row });
      placed++;
    }
  }

  /** BFS distance (in walkable tiles) from `from` to every tile; -1 where unreachable. */
  private computeDistanceField(from: { col: number; row: number }): Int32Array {
    const { width, height } = this.map;
    const dist = new Int32Array(width * height).fill(-1);
    const queue: number[] = [from.row * width + from.col];
    dist[queue[0]] = 0;
    for (let qi = 0; qi < queue.length; qi++) {
      const idx = queue[qi];
      const col = idx % width;
      const row = (idx - col) / width;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = col + dc;
        const r = row + dr;
        if (!this.map.isWalkable(c, r)) continue;
        const n = r * width + c;
        if (dist[n] !== -1) continue;
        dist[n] = dist[idx] + 1;
        queue.push(n);
      }
    }
    return dist;
  }

  /** Path distance to the stairs from a world position (a table lookup, no search). */
  private distanceToStairs(col: number, row: number): number {
    const c = Math.round(col);
    const r = Math.round(row);
    if (!this.distToStairs || c < 0 || r < 0 || c >= this.map.width || r >= this.map.height) return this.startDist;
    const d = this.distToStairs[r * this.map.width + c];
    return d < 0 ? this.startDist : d;
  }

  private rawDarkProgress(): number {
    return Math.min(1, Math.max(0, 1 - this.distanceToStairs(this.player.col, this.player.row) / this.startDist));
  }

  /** Full-vision radius in screen pixels, shrinking to DARK_MIN_VISIBILITY of that at the stairs. */
  private visionRadiusPx(progress: number, w: number, h: number): number {
    return (Math.hypot(w, h) / 2) * (1 - (1 - DARK_MIN_VISIBILITY) * progress);
  }

  private updateDarkDescent(dt: number) {
    this.darkBannerTimer = Math.max(0, this.darkBannerTimer - dt);
    const raw = this.rawDarkProgress();
    this.darkProgress += (raw - this.darkProgress) * Math.min(1, dt * 3);

    while (this.nextWave < HORDE_THRESHOLDS.length && raw >= HORDE_THRESHOLDS[this.nextWave]) {
      this.startWave(this.nextWave++);
    }

    for (const p of this.pendingHorde) p.delay -= dt;
    if (this.pendingHorde.some((p) => p.delay <= 0)) {
      for (const p of this.pendingHorde) if (p.delay <= 0) this.spawnHordeEnemy(p);
      this.pendingHorde = this.pendingHorde.filter((p) => p.delay > 0);
    }
  }

  private startWave(index: number) {
    SFX.preloadMonsterSfx();
    SFX.hordeRoar();
    this.camera.shake(4, 0.3);
    const depthMult = HORDE_SIZE_MULT * (1 + Math.max(0, this.depth - 6) * HORDE_DEPTH_GROWTH);
    const count = Math.min(HORDE_MAX_WAVE, Math.round(HORDE_SIZES[index] * depthMult));
    const eliteCount = index >= 4 ? 2 : index >= 3 ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const blueprint = this.hordeBlueprints[Math.floor(Math.random() * this.hordeBlueprints.length)];
      const elite = i < eliteCount ? ELITE_AFFIXES[Math.floor(Math.random() * ELITE_AFFIXES.length)] : undefined;
      this.pendingHorde.push({ delay: (i / count) * HORDE_STAGGER, blueprint, elite });
    }
  }

  private spawnHordeEnemy(p: PendingHordeSpawn) {
    if (this.livingCount() >= this.livingCap()) return;
    const pos = this.findHordeSpawnTile();
    if (!pos) return;
    const { blueprint } = p;
    const enemy = new Enemy(pos.col, pos.row, {
      ...blueprint.opts,
      xpReward: Math.round(blueprint.opts.xpReward * (this.modifier.enemyXpMult ?? 1)),
      kind: blueprint.kind,
      elite: p.elite,
    });
    enemy.detectRange = HORDE_DETECT_RANGE;
    this.spawnPoints.push(
      new SpawnPoint(
        { col: pos.col, row: pos.row, kind: blueprint.kind, opts: blueprint.opts, respawnTime: Infinity, depth: this.depth },
        enemy,
      ),
    );
    this.particles.burst(pos.col, pos.row, 14, '#1a1226', { speed: 1.4, life: 0.9, size: 8, gravity: -0.8 });
    this.particles.burst(pos.col, pos.row, 6, '#6a3d8f', { speed: 1.8, life: 0.5, size: 4, gravity: -1.2 });
    SFX.monsterCry();
  }

  /** A walkable tile with a clear straight line to the player, in a ring just outside the lit
   * area (enemies chase in straight lines, so line of sight keeps them from getting stuck). */
  private findHordeSpawnTile(): { col: number; row: number } | null {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const lightTiles = this.visionRadiusPx(this.darkProgress, w, h) / (TILE_SIZE * this.camera.zoom);
    let ring = Math.min(11, Math.max(4, lightTiles * 0.85));
    const px = this.player.col;
    const py = this.player.row;
    for (let attempt = 0; attempt < 80; attempt++) {
      if (attempt > 0 && attempt % 20 === 0) ring = Math.max(HORDE_MIN_PLAYER_DISTANCE + 0.5, ring * 0.75);
      const angle = Math.random() * Math.PI * 2;
      const d = ring + Math.random() * 1.5;
      const col = Math.round(px + Math.cos(angle) * d);
      const row = Math.round(py + Math.sin(angle) * d);
      if (!this.map.isWalkable(col, row)) continue;
      if (Math.hypot(col - px, row - py) < HORDE_MIN_PLAYER_DISTANCE) continue;
      if (this.hasLineOfSight(px, py, col, row)) return { col, row };
    }
    return null;
  }

  private hasLineOfSight(c0: number, r0: number, c1: number, r1: number): boolean {
    const steps = Math.ceil(Math.hypot(c1 - c0, r1 - r0) / 0.4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (!this.map.isWalkable(Math.round(c0 + (c1 - c0) * t), Math.round(r0 + (r1 - r0) * t))) return false;
    }
    return true;
  }

  /** Screen-space darkness: a pre-rendered soft light mask around the player, solid dark outside. */
  private renderDarkness(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const ramp = Math.min(1, this.darkProgress / DARK_RAMP_PROGRESS);
    const alpha = DARK_MAX_ALPHA * ramp * ramp * (3 - 2 * ramp);
    if (alpha <= 0.005) return;
    const r = this.visionRadiusPx(this.darkProgress, w, h);
    const pScreen = this.camera.worldToScreen(this.player.col, this.player.row);
    const px = w / 2 + pScreen.x * this.camera.zoom;
    const py = h / 2 + pScreen.y * this.camera.zoom;
    const x0 = px - r;
    const y0 = py - r;
    const x1 = px + r;
    const y1 = py + r;

    ctx.save();
    ctx.fillStyle = `rgba(2,1,6,${alpha})`;
    ctx.fillRect(0, 0, w, Math.max(0, y0));
    ctx.fillRect(0, y1, w, Math.max(0, h - y1));
    ctx.fillRect(0, y0, Math.max(0, x0), y1 - y0);
    ctx.fillRect(x1, y0, Math.max(0, w - x1), y1 - y0);
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(getLightMask(), x0, y0, r * 2, r * 2);
    ctx.restore();
  }

  private renderDarkBanner(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (this.darkBannerTimer <= 0) return;
    const age = DARK_BANNER_TIME - this.darkBannerTimer;
    const alpha = Math.min(1, age / 0.5, this.darkBannerTimer / 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillStyle = '#000';
    ctx.fillText('The darkness stirs...', w / 2 + 2, h * 0.28 + 2);
    ctx.fillStyle = '#b89cff';
    ctx.fillText('The darkness stirs...', w / 2, h * 0.28);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#c9b8e0';
    ctx.fillText('Reach the stairs - the closer you get, the more come for you.', w / 2, h * 0.28 + 26);
    ctx.restore();
  }

  /** Places the player safely just inside the West ('back') or East ('forward') road when revisiting a cached zone. */
  arriveFrom(side: 'back' | 'forward', carryPlayer: Player) {
    carryPlayer.vfx = this.vfx;
    carryPlayer.depth = this.depth;
    const anchor = side === 'forward' ? this.stairs : (this.backExit ?? { col: carryPlayer.col, row: carryPlayer.row });
    const offsetCol = side === 'forward' ? anchor.col - 2 : anchor.col + 2;
    const dest = findNearestWalkable(this.map, offsetCol, anchor.row);
    carryPlayer.teleportTo(dest.col, dest.row);
    this.camera.x = dest.col;
    this.camera.y = dest.row;
    this.projectiles = [];
    this.enemyProjectiles = [];
    this.exitCooldown = 0.75;
    this.zoneBannerTimer = 2.2;
  }

  private travelToZone(targetDepth: number, arriveSide: 'back' | 'forward') {
    SFX.descendFloor();
    this.zoneCache.set(this.depth, this);
    const existing = this.zoneCache.get(targetDepth);
    if (existing) {
      existing.arriveFrom(arriveSide, this.player);
      this.game.scenes.change(existing);
      return;
    }
    const next = new GameplayScene(this.game, targetDepth, this.player, undefined, undefined, this.zoneCache);
    if (arriveSide === 'forward') next.arriveFrom('forward', this.player);
    this.game.scenes.change(next);
  }

  /** `forceDrop` (Elite and boss kills) skips the "nothing" outcome and the potion branch,
   * guaranteeing a weapon or armor piece. `forceLegendary` (boss kills only) additionally
   * clamps the roll up to at least legendary - a boss drop should never roll common/magic/rare. */
  private maybeDropLoot(col: number, row: number, forceDrop = false, forceLegendary = false) {
    const lootMult = this.modifier.lootChanceMult ?? 1;
    const roll = Math.random();
    if (!forceDrop && roll < POTION_DROP_CHANCE * lootMult) {
      this.pickups.push(new Pickup(col, row, 'potion'));
      return;
    }
    let kind: PickupKind | null = null;
    if (forceDrop || roll < POTION_DROP_CHANCE * lootMult + WEAPON_DROP_CHANCE * lootMult + ARMOR_DROP_CHANCE * lootMult) {
      const isArmorRoll = Math.random() < ARMOR_DROP_CHANCE / (WEAPON_DROP_CHANCE + ARMOR_DROP_CHANCE);
      if (isArmorRoll) {
        const slot = ARMOR_SLOTS[Math.floor(Math.random() * ARMOR_SLOTS.length)];
        kind = ARMOR_PICKUP_KIND[slot];
      } else {
        kind = Math.random() < RUBY_DROP_SHARE ? 'ruby_blade' : 'iron_sword';
      }
    }
    if (!kind) return;

    const pickup = this.createItemPickup(col, row, kind, forceLegendary);
    this.pickups.push(pickup);
    if (pickup.loot?.rarity === 'legendary' || pickup.loot?.rarity === 'mythic') {
      const color = pickup.loot.rarity === 'mythic' ? '#ff3df0' : '#ff6b35';
      this.particles.burst(col, row, 30, color, { speed: 3.5, life: 0.8, size: 6, gravity: -2 });
      this.camera.shake(4, 0.2);
      SFX.rareDrop(pickup.loot.rarity === 'mythic');
    }
  }

  /** Rolls a rarity + affixes for a weapon/armor drop, scaled by the current depth so loot
   * found deeper is objectively stronger, not just randomly different (a legendary or Mythic
   * rolls near the top of every affix's range instead of anywhere in it). `forceLegendary` bumps
   * a common/magic/rare roll up to legendary (used only for the boss's guaranteed drop) - it
   * never clamps a roll that already came back legendary or mythic down, so the existing
   * depth-gated Mythic chance still applies on top, unchanged. */
  private createItemPickup(col: number, row: number, kind: PickupKind, forceLegendary = false): Pickup {
    let { rarity, affixCount } = rollRarity(this.depth);
    if (forceLegendary && rarity !== 'legendary' && rarity !== 'mythic') {
      rarity = 'legendary';
      affixCount = 4;
    }
    const depthMult = depthMultiplier(this.depth);
    const quality = rarity === 'legendary' || rarity === 'mythic' ? 0.85 + Math.random() * 0.15 : undefined;
    const affixes = rollAffixes(affixCount, depthMult, quality);
    const mythicEffect = rarity === 'mythic' ? rollMythicEffect() : undefined;
    const armorSlot = (Object.keys(ARMOR_PICKUP_KIND) as ArmorSlot[]).find((s) => ARMOR_PICKUP_KIND[s] === kind);
    const iconSeed = newIconSeed();
    const classId = this.player.classDef.id;
    const icon = itemIcon({ id: '', rarity, slot: armorSlot, iconSeed }, classId);
    const name = buildItemName({ id: '', rarity, classId, slot: armorSlot, iconSeed, affixes });
    return new Pickup(col, row, kind, { rarity, affixes, mythicEffect, name, icon, iconSeed });
  }

  /** Stacks the labels of item drops lying close together so their plates don't overlap. */
  private layoutPickupLabels() {
    this.applyLootFilter();
    for (let i = 0; i < this.pickups.length; i++) {
      const a = this.pickups[i];
      a.labelStack = 0;
      if (!a.loot || a.hidden) continue;
      for (let j = 0; j < i; j++) {
        const b = this.pickups[j];
        if (b.loot && !b.hidden &&Math.abs(a.col - b.col) < 2.2 && Math.abs(a.row - b.row) < 0.5) a.labelStack++;
      }
    }
  }

  /** Marks ground items the player's loot filter hides; the inventory calls this right after changing the filter. */
  applyLootFilter() {
    for (const p of this.pickups) p.hidden = !!p.loot && this.player.isLootHidden(p.loot.rarity);
  }

  /** A filtered drop is salvaged straight into materials the moment the player walks over it. */
  private autoSalvagePickup(pickup: Pickup) {
    if (!pickup.loot) return;
    const { scrap, essence, core } = salvageYield(pickup.loot.rarity, this.depth);
    this.player.materials.scrap += scrap;
    this.player.materials.essence += essence;
    this.player.materials.core += core;
    const parts = [scrap > 0 ? `+${scrap} Scrap` : '', essence > 0 ? `+${essence} Essence` : '', core > 0 ? `+${core} Core` : ''].filter(Boolean);
    if (parts.length > 0) this.damageNumbers.push(new DamageNumber(pickup.col, pickup.row - 0.3, parts.join(' '), '#b8b8c8'));
  }

  private collectPickup(pickup: Pickup) {
    const depthMult = depthMultiplier(this.depth);
    const rarity = pickup.loot?.rarity ?? 'common';
    const rarityMult = RARITY_BASE_MULT[rarity];
    const affixes = pickup.loot?.affixes ?? [];
    const mythicEffect = pickup.loot?.mythicEffect;
    const iconSeed = pickup.loot?.iconSeed;
    const classId = this.player.classDef.id;

    if (pickup.kind === 'potion') {
      this.player.heal(POTION_HEAL * (this.modifier.potionHealMult ?? 1));
    } else if (pickup.kind === 'iron_sword') {
      const bonus = Math.round(6 * depthMult * rarityMult);
      const name = pickup.loot?.name ?? buildItemName({ id: '', rarity, classId, iconSeed, affixes });
      this.player.addWeapon('iron', name, bonus, affixes, rarity, mythicEffect, this.depth, iconSeed);
    } else if (pickup.kind === 'ruby_blade') {
      const bonus = Math.round(14 * depthMult * rarityMult);
      const name = pickup.loot?.name ?? buildItemName({ id: '', rarity, classId, iconSeed, affixes });
      this.player.addWeapon('ruby', name, bonus, affixes, rarity, mythicEffect, this.depth, iconSeed);
    } else {
      const slot = (Object.keys(ARMOR_PICKUP_KIND) as ArmorSlot[]).find((s) => ARMOR_PICKUP_KIND[s] === pickup.kind);
      if (!slot) return;
      const armorValue = Math.round(ARMOR_SLOT_BASE_VALUE[slot] * depthMult * rarityMult);
      const name = pickup.loot?.name ?? buildItemName({ id: '', rarity, classId, slot, iconSeed, affixes });
      this.player.addArmor(slot, name, armorValue, affixes, rarity, mythicEffect, this.depth, iconSeed);
    }
  }

  /** Starts a hit-stop freeze unless one ran too recently (see HITSTOP_MIN_GAP). */
  private requestHitStop(seconds: number) {
    if (seconds <= 0 || this.hitStopGap > 0 || this.hitStopTimer > 0) return;
    this.hitStopTimer = Math.min(seconds, HITSTOP_MAX);
    this.hitStopGap = HITSTOP_MIN_GAP;
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const view = { w, h };

    const biomeCfg = biomeForDepth(this.depth);
    ctx.fillStyle = this.isDark ? biomeCfg.darkBgFill : biomeCfg.bgFill;
    ctx.fillRect(0, 0, w, h);

    this.camera.beginFrame(ctx);

    // Pass 1: flat isometric 2:1 ground diamonds & biome decals, viewport-culled back-to-front.
    renderIsoGround(ctx, this.camera, this.map, w, h);
    for (const trap of this.traps) trap.render(ctx, this.camera);
    this.renderTorchLights(ctx);
    this.player.renderZones(ctx, this.camera);
    this.vfx.render(ctx, 'under', view);

    // Pass 2: unified isometric depth-sorted layer (biome walls/trees/houses, landmarks,
    // player, monsters, chests, pickups, forward & back road exits, projectiles).
    const entities: WorldEntityDrawable[] = [
      this.player,
      ...this.visibleEnemies,
      ...this.chests,
      ...this.pickups,
      this.stairs,
      ...(this.backExit ? [this.backExit] : []),
      ...this.projectiles,
      ...this.enemyProjectiles,
    ];
    const drawables: IsoDrawable[] = [
      ...collectIsoTileDrawables(this.camera, this.map, w, h, this.player.col, this.player.row),
      ...entities.map((e) => ({
        depth: e.col + e.row,
        render: (c: CanvasRenderingContext2D, cam: Camera) => e.render(c, cam),
      })),
    ];
    drawables.sort((a, b) => a.depth - b.depth);
    for (const d of drawables) d.render(ctx, this.camera);
    for (const pickup of this.pickups) pickup.renderLabel(ctx, this.camera);

    this.vfx.render(ctx, 'over', view);
    this.particles.render(ctx, this.camera);
    for (const dn of this.damageNumbers) dn.render(ctx, this.camera);
    for (const banner of this.levelUpBanners) banner.render(ctx, this.camera);

    this.camera.endFrame(ctx);

    this.vfx.render(ctx, 'screen', view);
    this.renderVignette(ctx, w, h);
    if (this.isDark) this.renderDarkness(ctx, w, h);
    this.renderHUD(ctx);
    this.renderZoneBanner(ctx, w, h);
    if (this.isDark) this.renderDarkBanner(ctx, w, h);
    this.minimap.render(ctx, w, h, {
      playerCol: this.player.col,
      playerRow: this.player.row,
      facingCol: this.player.facing.x,
      facingRow: this.player.facing.y,
      classId: this.player.classDef.id,
      stairs: this.stairs,
      backExit: this.backExit,
      boss: this.boss && this.boss.isAlive ? this.boss : null,
      enemies: this.livingEnemies,
    });
  }

  /** Code-driven torch-flicker glow (Part 6 of the level-dressing spec) - a warm additive pool
   * of light anchored at every placed column, fountain, and room entrance. Rendered after
   * renderWallShadows and before the depth-sorted drawables pass, so it sits under creatures
   * and loot but above the floor/wall tiles. Two flicker layers combined so it never reads as
   * a mechanical pulse: a slow "breathing" sine wave for the base brightness, plus a small fast
   * jitter re-rolled every ~0.08s for the "candle in a draft" character - each torch gets its
   * own phase offset seeded from its tile position so a room with several torches never
   * flickers in unison. */
  private renderTorchLights(ctx: CanvasRenderingContext2D) {
    const time = performance.now() / 1000;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const light of this.torchLights) {
      const seed = positionHash(Math.round(light.col * 4), Math.round(light.row * 4)) / 100;
      const breathing = Math.sin(time * ((2 * Math.PI) / TORCH_BREATHE_PERIOD) + seed * Math.PI * 2) * 0.5 + 0.5;
      const jitterBucket = Math.floor(time / TORCH_JITTER_INTERVAL);
      const jitter = (pseudoRandom01(jitterBucket + seed * 9973) - 0.5) * 0.12;
      const flicker = Math.max(0, Math.min(1, breathing * 0.75 + 0.25 + jitter));

      const { x, y } = this.camera.worldToScreen(light.col, light.row);
      const radiusPx = light.radius * TILE_SIZE * 1.25;
      const alpha = light.peakAlpha * 0.55 * flicker;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.5);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, radiusPx);
      grad.addColorStop(0, `rgba(${TORCH_COLOR}, ${alpha})`);
      grad.addColorStop(1, `rgba(${TORCH_COLOR}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /** Subtle biome-tinted edge framing so sunlit Plains stay bright while Caves/Dungeons feel atmospheric. */
  private renderVignette(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const biomeCfg = biomeForDepth(this.depth);
    const cx = w / 2;
    const cy = h / 2;
    const innerR = Math.min(w, h) * 0.36;
    const outerR = Math.min(w, h) * 0.78;
    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(${biomeCfg.vignetteRgb},${biomeCfg.vignetteAlpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private renderZoneBanner(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (this.zoneBannerTimer <= 0 || this.isDark) return;
    const alpha = Math.min(1, this.zoneBannerTimer / 0.7, (2.6 - this.zoneBannerTimer) / 0.35 + 0.25);
    const biomeCfg = biomeForDepth(this.depth);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.textAlign = 'center';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillText(biomeCfg.name, w / 2 + 2, h * 0.19 + 2);
    ctx.fillStyle = '#fff0b8';
    ctx.fillText(biomeCfg.name, w / 2, h * 0.19);
    ctx.font = 'bold 13px system-ui, sans-serif';
    const sub = isBossFloor(this.depth) ? `Zone ${this.depth} — Boss Territory` : `Zone ${this.depth}`;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillText(sub, w / 2 + 1, h * 0.19 + 22);
    ctx.fillStyle = '#c8e4ff';
    ctx.fillText(sub, w / 2, h * 0.19 + 21);
    ctx.restore();
  }

  private renderHUD(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const player = this.player;

    // --- Top-left: level / XP / zone / weapon (compact) ---
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(12, 12, 290, 78);

    ctx.fillStyle = '#f5e6c8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const biomeCfg = biomeForDepth(this.depth);
    const modifierSuffix = this.modifier.id !== 'calm' ? ` · ${this.modifier.name}` : '';
    ctx.fillText(`${player.classDef.name} Lv.${player.level} · ${biomeCfg.name} Z${this.depth}${modifierSuffix}`, 22, 32);

    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(22, 40, 176, 6);
    ctx.fillStyle = '#64b5f6';
    ctx.fillRect(22, 40, 176 * (player.xp / player.xpToNext), 6);

    drawContained(ctx, itemIcon(player.equippedItem, player.classDef.id), 22, 54, 20, 20);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#c9b8e0';
    ctx.fillText(`Dmg ${player.attackDamage}`, 48, 68);

    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.fillText('Click to move/attack - I or bag: inventory - B/T: skills - M: map - N: minimap', 22, 82);

    // --- Bottom-center: Diablo-style health orb + ability bar ---
    const barY = h - 86;
    const centerX = w / 2;

    drawOrb(ctx, centerX - 140, barY, 46, player.health / player.maxHealth, '#d33a3a', '#2a1010');
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(player.health)}`, centerX - 140, barY + 5);

    const slotSize = 46;
    const slotGap = 10;
    const totalSlotsWidth = ABILITY_SLOTS.length * slotSize + (ABILITY_SLOTS.length - 1) * slotGap;
    let slotX = centerX - totalSlotsWidth / 2;
    this.upgradeSlots = [];
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 220);
    for (const slot of ABILITY_SLOTS) {
      const def = player.classDef.abilities.find((a) => a.slot === slot)!;
      const rank = player.abilityRanks[slot];
      const ratio = player.getAbilityCooldownRatio(slot);
      drawAbilitySlot(
        ctx,
        slotX,
        barY - slotSize / 2,
        slotSize,
        player.classDef.id,
        skillIcon(player.classDef.id, slot),
        ratio,
        slot,
        rank === 0,
      );
      if (player.canLevelAbility(slot) || player.canBuyPerk(slot)) {
        const sy = barY - slotSize / 2;
        this.upgradeSlots.push({ slot, x: slotX, y: sy, size: slotSize });
      }
      slotX += slotSize + slotGap;
    }

    drawOrb(ctx, centerX + 140, barY, 46, player.xp / player.xpToNext, '#3a66d3', '#101420');
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('XP', centerX + 140, barY + 5);

    // Upgrade "+" badges and hint are drawn after both orbs so neither covers them.
    for (const u of this.upgradeSlots) {
      ctx.strokeStyle = `rgba(139,233,168,${0.4 + 0.6 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(u.x - 2, u.y - 2, u.size + 4, u.size + 4, u.size * 0.24);
      ctx.stroke();
      const bx = u.x + u.size - 3;
      const by = u.y + 3;
      ctx.beginPath();
      ctx.arc(bx, by, 9 + pulse * 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#2e9e5b';
      ctx.fill();
      ctx.strokeStyle = '#d8ffe4';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(bx - 5, by - 1.5, 10, 3);
      ctx.fillRect(bx - 1.5, by - 5, 3, 10);
    }
    if (player.abilityPoints > 0) {
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const text = `${player.abilityPoints} ability point${player.abilityPoints === 1 ? '' : 's'} - click + to upgrade a skill or perk`;
      const tw = ctx.measureText(text).width;
      ctx.fillRect(centerX - tw / 2 - 8, barY - 46 - 30, tw + 16, 20);
      ctx.fillStyle = `rgba(139,233,168,${0.7 + 0.3 * pulse})`;
      ctx.fillText(text, centerX, barY - 46 - 15);
    }

    this.renderBagButton(ctx, centerX + 200, barY - slotSize / 2, slotSize);
  }

  /** Backpack button right of the XP orb: opens the inventory, with a badge counting
   * unseen new items. Touch devices use the HTML touch button instead (same icon). */
  private renderBagButton(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
    if (IS_TOUCH_DEVICE) {
      this.bagButton = null;
      return;
    }
    this.bagButton = { x, y, size };
    const p = this.game.input.pointer;
    const hover = !!p && p.x >= x && p.x <= x + size && p.y >= y && p.y <= y + size;
    const r = size * 0.22;
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, r);
    ctx.fillStyle = hover ? 'rgba(60,40,30,0.92)' : 'rgba(20,14,22,0.85)';
    ctx.fill();
    const prev = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    const iconSize = 32;
    ctx.drawImage(backpackIcon, x + (size - iconSize) / 2, y + (size - iconSize) / 2 - (hover ? 1 : 0), iconSize, iconSize);
    ctx.imageSmoothingEnabled = prev;
    ctx.strokeStyle = hover ? '#ffe082' : '#c9a84c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, size - 2, size - 2, r);
    ctx.stroke();
    ctx.fillStyle = '#f5e6c8';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('I', x + size / 2, y + size + 12);

    const newCount =
      this.player.inventory.filter((i) => i.isNew).length + this.player.armorItems.filter((a) => a.isNew).length;
    if (newCount > 0) {
      const bx = x + size - 4;
      const by = y + 4;
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#d33a3a';
      ctx.fill();
      ctx.strokeStyle = '#1a1326';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(newCount > 9 ? '9+' : String(newCount), bx, by + 3.5);
    }
  }
}

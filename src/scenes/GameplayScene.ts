import type { Game } from '../core/Game';
import type { Scene } from '../core/SceneManager';
import { Camera } from '../core/Camera';
import {
  computeStairsTrail,
  createDungeonMap,
  findNearestWalkable,
  positionHash,
  renderTileAt,
  renderWallShadows,
  type TileMap,
} from '../world/TileMap';
import { roomCenter } from '../world/DungeonGenerator';
import { Player } from '../entities/Player';
import {
  Enemy,
  ELITE_EXPLOSION_DAMAGE_MULT,
  ELITE_EXPLOSION_RADIUS,
  type EliteAffix,
  type EnemyKind,
} from '../entities/Enemy';
import { Chest } from '../entities/Chest';
import { Pickup, type PickupKind } from '../entities/Pickup';
import { DamageNumber } from '../entities/DamageNumber';
import { LevelUpBanner } from '../entities/LevelUpBanner';
import { Stairs } from '../entities/Stairs';
import { Projectile } from '../entities/Projectile';
import { Trap } from '../entities/Trap';
import { Fountain } from '../entities/Fountain';
import { Sprites } from '../core/Sprites';
import { TILE_SIZE } from '../core/Grid';
import { drawContained } from '../core/renderUtils';
import { drawOrb, drawAbilitySlot, AbilityIcons, type AbilityShapeIcon } from '../core/Hud';
import { ParticleSystem } from '../core/Particles';
import { SFX } from '../core/Audio';
import { rollAffixes, rollRarity, depthMultiplier, rollMythicEffect } from '../world/Loot';
import { buildSpawnBlueprints, eliteChance, type SpawnBlueprint } from '../world/Encounters';
import { rollFloorModifier, type FloorModifier } from '../world/FloorModifiers';
import { ARMOR_SLOTS, ARMOR_SLOT_BASE_NAME, ARMOR_SLOT_BASE_VALUE, type ArmorSlot } from '../entities/Equipment';
import type { ClassId } from '../entities/Classes';
import type { AbilitySlot } from '../core/InputManager';
import { PauseScene } from './PauseScene';
import { GameOverScene } from './GameOverScene';
import { InventoryScene } from './InventoryScene';
import { TalentScene } from './TalentScene';
import { AbilityScene } from './AbilityScene';

const ABILITY_SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

type Drawable = { row: number; render(ctx: CanvasRenderingContext2D, camera: Camera): void };

const POTION_HEAL = 15;
const PICKUP_COLLECT_RANGE = 0.6;
const POTION_DROP_CHANCE = 0.3;
const WEAPON_DROP_CHANCE = 0.1;
const ARMOR_DROP_CHANCE = 0.1;
const RUBY_DROP_SHARE = 0.2; // of the weapon-drop roll
const MIN_RESPAWN_DISTANCE_FROM_PLAYER = 4;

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

const TORCH_COLOR = '255, 224, 130'; // same warm palette as the player's attack-flash effect
const TORCH_BREATHE_PERIOD = 1.1; // seconds, per the spec's "slow breathing" brief
const TORCH_JITTER_INTERVAL = 0.08; // seconds between jitter re-rolls, per the spec

/** Cheap deterministic hash -> [0,1), used only for the fast "candle in a draft" jitter layer -
 * not cryptographic, just needs to look irregular frame to frame. */
function pseudoRandom01(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

class SpawnPoint {
  timer = 0;
  enemy: Enemy | null = null;

  constructor(public config: SpawnPointConfig) {
    this.spawn();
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
  private spawnPoints: SpawnPoint[];
  private chests: Chest[];
  private traps: Trap[];
  private fountains: Fountain[];
  private torchLights: TorchLight[];
  private pickups: Pickup[] = [];
  private damageNumbers: DamageNumber[] = [];
  private levelUpBanners: LevelUpBanner[] = [];
  private particles = new ParticleSystem();
  private projectiles: Projectile[] = [];
  private hitStopTimer = 0;
  private readonly modifier: FloorModifier;

  constructor(private game: Game, private depth: number = 1, carryPlayer?: Player, classId: ClassId = 'paladin') {
    const { map, rooms, columns, fountains, traps, roomEntrances } = createDungeonMap(depth);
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
    this.modifier = rollFloorModifier(depth);

    const startRoom = rooms[0] ?? { x: 2, y: 2, w: 4, h: 4 };
    const startCenter = roomCenter(startRoom);
    const start = findNearestWalkable(this.map, startCenter.col, startCenter.row);
    if (carryPlayer) {
      carryPlayer.teleportTo(start.col, start.row);
      this.player = carryPlayer;
    } else {
      this.player = new Player(start.col, start.row, classId);
    }

    const stairsRoom = rooms[rooms.length - 1] ?? startRoom;
    const stairsCenter = roomCenter(stairsRoom);
    const stairsPos = findNearestWalkable(this.map, stairsCenter.col, stairsCenter.row);
    this.stairs = new Stairs(stairsPos.col, stairsPos.row);
    // Stairs breadcrumb trail (wayfinding/balance milestone) - computed once per floor load,
    // never per frame.
    this.map.setTrail(computeStairsTrail(this.map, start, stairsPos));

    const encounterRooms = rooms.length > 1 ? rooms.slice(1) : rooms;
    const blueprints = buildSpawnBlueprints(depth);
    this.spawnPoints = blueprints.map((cfg, i) => {
      const room = encounterRooms[i % encounterRooms.length];
      const center = roomCenter(room);
      const jitterCol = Math.max(1, Math.floor(room.w / 3));
      const jitterRow = Math.max(1, Math.floor(room.h / 3));
      const col = center.col + (((i * 7) % (jitterCol * 2 + 1)) - jitterCol);
      const row = center.row + (((i * 5) % (jitterRow * 2 + 1)) - jitterRow);
      const opts = {
        ...cfg.opts,
        damage: Math.round(cfg.opts.damage * (this.modifier.enemyDamageMult ?? 1)),
        maxHealth: Math.round(cfg.opts.maxHealth * (this.modifier.enemyHealthMult ?? 1)),
        speed: cfg.opts.speed * (this.modifier.enemySpeedMult ?? 1),
      };
      const respawnTime = Math.round(cfg.respawnTime * (this.modifier.respawnMult ?? 1));
      return new SpawnPoint({ col, row, kind: cfg.kind, opts, respawnTime, depth });
    });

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
    return this.spawnPoints.map((sp) => sp.enemy).filter((e): e is Enemy => !!e && e.isAlive);
  }

  /** Includes enemies still playing their death-fade animation, so corpses don't vanish instantly. */
  private get visibleEnemies(): Enemy[] {
    return this.spawnPoints.map((sp) => sp.enemy).filter((e): e is Enemy => !!e && e.isVisible);
  }

  enter() {
    document.body.classList.add('scene-gameplay');
  }

  exit() {
    document.body.classList.remove('scene-gameplay');
  }

  update(dt: number) {
    if (this.game.input.wasPausePressed()) {
      this.game.scenes.change(new PauseScene(this.game, this));
      return;
    }
    if (this.game.input.wasInventoryTogglePressed()) {
      this.game.scenes.change(new InventoryScene(this.game, this));
      return;
    }
    if (this.game.input.wasTalentTogglePressed()) {
      this.game.scenes.change(new TalentScene(this.game, this));
      return;
    }
    if (this.game.input.wasAbilityScreenTogglePressed()) {
      this.game.scenes.change(new AbilityScene(this.game, this));
      return;
    }

    const click = this.game.input.consumeClick();
    if (click) {
      const world = this.camera.screenToWorld(click.x, click.y);
      this.player.setClickTarget(world.col, world.row, this.livingEnemies);
    }

    this.camera.updateShake(dt);
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    const spawnDamageNumber = (col: number, row: number, amount: number, color?: string) => {
      this.damageNumbers.push(new DamageNumber(col, row, amount, color));
    };

    const onPlayerHit = (col: number, row: number, amount: number, isCrit?: boolean) => {
      spawnDamageNumber(col, row, amount, isCrit ? '#ff8a3d' : '#ffe082');
      this.particles.burst(col, row, isCrit ? 10 : 5, isCrit ? '#ffd54f' : '#ffe9b0', {
        speed: isCrit ? 3.5 : 2.4,
        life: 0.3,
        size: isCrit ? 4 : 3,
      });
      this.camera.shake(isCrit ? 5 : 2, isCrit ? 0.14 : 0.08);
      this.hitStopTimer = isCrit ? 0.06 : 0.03;
    };

    this.player.update(dt, this.game.input, this.map, this.livingEnemies, onPlayerHit, (dirX, dirY, opts) => {
      this.projectiles.push(new Projectile(this.player.col, this.player.row, dirX, dirY, opts));
    });

    for (const p of this.projectiles) {
      p.update(dt, this.livingEnemies, onPlayerHit);
    }
    this.projectiles = this.projectiles.filter((p) => !p.dead);

    for (const trap of this.traps) {
      trap.update(dt, this.player, (col, row, amount) => {
        spawnDamageNumber(col, row, amount, '#ff5252');
        this.particles.burst(col, row, 6, '#ff5252', { speed: 2.2, life: 0.3, size: 3 });
        this.camera.shake(5, 0.12);
      });
    }

    for (const fountain of this.fountains) {
      if (fountain.tryHeal(this.player)) {
        SFX.pickup();
        this.particles.burst(fountain.col, fountain.row, 16, '#8be9a8', { speed: 2.4, life: 0.5, size: 4, gravity: -2 });
      }
    }

    if (this.stairs.isPlayerOnIt(this.player)) {
      this.descend();
      return;
    }

    for (const sp of this.spawnPoints) {
      const enemy = sp.enemy;
      if (!enemy) continue;

      // Enemy.update() internally no-ops combat/movement once dead (it only ticks its
      // death-fade timer), so it's always safe - and necessary - to call it unconditionally,
      // including the frame the player's attack (resolved earlier this same frame) just killed it.
      enemy.update(dt, this.player, this.map, (col, row, amount) => {
        spawnDamageNumber(col, row, amount, '#ff5252');
        this.particles.burst(col, row, 6, '#ff5252', { speed: 2.4, life: 0.3, size: 3 });
        this.camera.shake(6, 0.15);
      });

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

          this.maybeDropLoot(enemy.col, enemy.row, !!enemy.elite);
          enemy.xpReward = 0;
          sp.timer = sp.config.respawnTime;
        }
        sp.timer -= dt;
        if (sp.timer <= 0) {
          const dist = Math.hypot(this.player.col - sp.config.col, this.player.row - sp.config.row);
          if (dist >= MIN_RESPAWN_DISTANCE_FROM_PLAYER) sp.spawn();
        }
      }
    }

    for (const chest of this.chests) {
      const loot = chest.tryOpen(this.player);
      if (loot) {
        this.pickups.push(this.createItemPickup(chest.col, chest.row, loot));
        SFX.chestOpen();
        this.particles.burst(chest.col, chest.row, 10, '#e8c766', { speed: 2.2, life: 0.5, size: 4, gravity: -1 });
      }
    }

    const collectRange = PICKUP_COLLECT_RANGE + this.player.pickupRadiusBonus;
    this.pickups = this.pickups.filter((pickup) => {
      const dist = Math.hypot(this.player.col - pickup.col, this.player.row - pickup.row);
      if (dist > collectRange) return true;
      SFX.pickup();
      this.particles.burst(pickup.col, pickup.row, 6, '#8be9a8', { speed: 1.6, life: 0.4, size: 3, gravity: -2 });
      this.collectPickup(pickup);
      return false;
    });

    for (const dn of this.damageNumbers) dn.update(dt);
    this.damageNumbers = this.damageNumbers.filter((dn) => !dn.isDone);

    for (const banner of this.levelUpBanners) banner.update(dt);
    this.levelUpBanners = this.levelUpBanners.filter((b) => !b.isDone);

    this.particles.update(dt);

    this.camera.follow(this.player.col, this.player.row);

    if (!this.player.isAlive) {
      this.game.scenes.change(new GameOverScene(this.game, this.player.level, this.depth));
    }
  }

  private descend() {
    SFX.descendFloor();
    this.game.scenes.change(new GameplayScene(this.game, this.depth + 1, this.player));
  }

  /** `forceDrop` (Elite kills) skips the "nothing" outcome and the potion branch, guaranteeing
   * a weapon or armor piece - the standing reward for taking on a tougher fight. */
  private maybeDropLoot(col: number, row: number, forceDrop = false) {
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

    const pickup = this.createItemPickup(col, row, kind);
    this.pickups.push(pickup);
    if (pickup.loot?.rarity === 'legendary' || pickup.loot?.rarity === 'mythic') {
      const color = pickup.loot.rarity === 'mythic' ? '#ff3df0' : '#ff6b35';
      this.particles.burst(col, row, 30, color, { speed: 3.5, life: 0.8, size: 6, gravity: -2 });
      this.camera.shake(4, 0.2);
    }
  }

  /** Rolls a rarity + affixes for a weapon/armor drop, scaled by the current depth so loot
   * found deeper is objectively stronger, not just randomly different (a legendary or Mythic
   * rolls near the top of every affix's range instead of anywhere in it). */
  private createItemPickup(col: number, row: number, kind: PickupKind): Pickup {
    const { rarity, affixCount } = rollRarity(this.depth);
    const depthMult = depthMultiplier(this.depth);
    const quality = rarity === 'legendary' || rarity === 'mythic' ? 0.85 + Math.random() * 0.15 : undefined;
    const affixes = rollAffixes(affixCount, depthMult, quality);
    const mythicEffect = rarity === 'mythic' ? rollMythicEffect() : undefined;
    return new Pickup(col, row, kind, { rarity, affixes, mythicEffect });
  }

  private collectPickup(pickup: Pickup) {
    const depthMult = depthMultiplier(this.depth);
    const rarity = pickup.loot?.rarity ?? 'common';
    const rarityMult = rarity === 'mythic' ? 1.5 : rarity === 'legendary' ? 1.3 : 1;
    const namePrefix = rarity === 'mythic' ? 'Mythic ' : rarity === 'legendary' ? 'Ancient ' : '';
    const affixes = pickup.loot?.affixes ?? [];
    const mythicEffect = pickup.loot?.mythicEffect;

    if (pickup.kind === 'potion') {
      this.player.heal(POTION_HEAL * (this.modifier.potionHealMult ?? 1));
    } else if (pickup.kind === 'iron_sword') {
      const bonus = Math.round(6 * depthMult * rarityMult);
      this.player.addWeapon('iron', `${namePrefix}Iron Sword`, bonus, affixes, rarity, mythicEffect);
    } else if (pickup.kind === 'ruby_blade') {
      const bonus = Math.round(14 * depthMult * rarityMult);
      this.player.addWeapon('ruby', `${namePrefix}Ruby Blade`, bonus, affixes, rarity, mythicEffect);
    } else {
      const slot = (Object.keys(ARMOR_PICKUP_KIND) as ArmorSlot[]).find((s) => ARMOR_PICKUP_KIND[s] === pickup.kind);
      if (!slot) return;
      const armorValue = Math.round(ARMOR_SLOT_BASE_VALUE[slot] * depthMult * rarityMult);
      this.player.addArmor(slot, `${namePrefix}${ARMOR_SLOT_BASE_NAME[slot]}`, armorValue, affixes, rarity, mythicEffect);
    }
  }

  render(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;

    ctx.fillStyle = '#0d0a14';
    ctx.fillRect(0, 0, w, h);

    this.camera.beginFrame(ctx);

    // Flat ground has no height, so it never needs depth-sorting against characters -
    // draw it all first, unconditionally. Only "stuff on the ground" needs relative
    // ordering (by continuous row position) so closer-to-camera things draw on top.
    this.map.forEachTile((col, row, type) => {
      renderTileAt(ctx, this.camera, this.map, col, row, type);
    });
    renderWallShadows(ctx, this.camera, this.map);
    this.renderTorchLights(ctx);

    const drawables: Drawable[] = [
      this.player,
      ...this.visibleEnemies,
      ...this.chests,
      ...this.traps,
      ...this.pickups,
      this.stairs,
      ...this.projectiles,
    ];
    drawables.sort((a, b) => a.row - b.row);
    for (const d of drawables) d.render(ctx, this.camera);

    this.particles.render(ctx, this.camera);
    for (const dn of this.damageNumbers) dn.render(ctx, this.camera);
    for (const banner of this.levelUpBanners) banner.render(ctx, this.camera);

    this.camera.endFrame(ctx);

    this.renderVignette(ctx, w, h);
    this.renderHUD(ctx);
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
      const radiusPx = light.radius * TILE_SIZE;
      const alpha = light.peakAlpha * flicker;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, radiusPx);
      grad.addColorStop(0, `rgba(${TORCH_COLOR}, ${alpha})`);
      grad.addColorStop(1, `rgba(${TORCH_COLOR}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Screen-space torch-lit-radius darkness so the dungeon feels enclosed/atmospheric
   * instead of a flat lit box, and softens the hard edges of the rectangular rooms. */
  private renderVignette(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const cx = w / 2;
    const cy = h / 2;
    const innerR = Math.min(w, h) * 0.28;
    const outerR = Math.min(w, h) * 0.65;
    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(4,2,8,0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private renderHUD(ctx: CanvasRenderingContext2D) {
    const w = this.game.canvas.clientWidth;
    const h = this.game.canvas.clientHeight;
    const player = this.player;

    // --- Top-left: level / XP / weapon (compact) ---
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(12, 12, 230, 76);

    ctx.fillStyle = '#f5e6c8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const modifierSuffix = this.modifier.id !== 'calm' ? ` (${this.modifier.name})` : '';
    ctx.fillText(`${player.classDef.name} Lv.${player.level} - D${this.depth}${modifierSuffix}`, 22, 32);

    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(22, 40, 176, 6);
    ctx.fillStyle = '#64b5f6';
    ctx.fillRect(22, 40, 176 * (player.xp / player.xpToNext), 6);

    const weaponSprite =
      player.weaponTier === 'ruby' ? Sprites.swordRuby : player.weaponTier === 'iron' ? Sprites.swordIron : Sprites.dagger;
    drawContained(ctx, weaponSprite, 22, 54, 20, 20);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#c9b8e0';
    ctx.fillText(`Dmg ${player.attackDamage}`, 48, 68);

    ctx.font = '10px system-ui, sans-serif';
    ctx.fillStyle = '#8a7a9a';
    ctx.fillText('Click to move/attack - I: inventory - T: talents - B: abilities', 22, 82);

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
    for (const slot of ABILITY_SLOTS) {
      const def = player.classDef.abilities.find((a) => a.slot === slot)!;
      const rank = player.abilityRanks[slot];
      const ratio = player.getAbilityCooldownRatio(slot);
      drawAbilitySlot(
        ctx,
        slotX,
        barY - slotSize / 2,
        slotSize,
        AbilityIcons[def.effect.shape as AbilityShapeIcon],
        ratio,
        slot,
        rank === 0,
      );
      slotX += slotSize + slotGap;
    }

    drawOrb(ctx, centerX + 140, barY, 46, player.xp / player.xpToNext, '#3a66d3', '#101420');
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('XP', centerX + 140, barY + 5);
  }
}

import { Entity } from './Entity';
import type { TileMap } from '../world/TileMap';
import type { Enemy } from './Enemy';
import type { InputManager } from '../core/InputManager';
import type { AbilitySlot } from '../core/InputManager';
import type { Camera } from '../core/Camera';
import { drawHealthBar, drawTelegraphRing } from '../core/renderUtils';
import { SFX } from '../core/Audio';
import type { Affix, AffixStat, MythicEffectId, ItemSnapshot } from '../world/Loot';
import {
  salvageYield,
  empowerCost,
  rollAffixes,
  rollAffixValue,
  topQuality,
  topTierFloor,
  depthMultiplier,
  rollMythicEffect,
  rollOtherMythicEffect,
  affixLabel,
  MYTHIC_EFFECT_LABEL,
  MYTHIC_MIN_DEPTH,
} from '../world/Loot';
import type { Rarity } from '../core/UiPanel';
import { ARMOR_SLOTS, type ArmorItem, type ArmorSlot } from './Equipment';
import { CLASSES, MAX_ABILITY_RANK, type ClassId, type ClassDef } from './Classes';
import { PLAYER_ANIM } from '../core/Animation';

// Hero sprites are natively 16x28 (DungeonTilesetII) - scaled up, not stretched square.
const SPRITE_SCALE = 2.6;
const SPRITE_WIDTH = 16 * SPRITE_SCALE;
const SPRITE_HEIGHT = 28 * SPRITE_SCALE;
const GROUND_OFFSET = 10; // how far below the tile-center point the hero's feet sit

const BASE_SPEED = 3; // tiles per second
const ATTACK_RANGE = 1.1; // tiles
const ATTACK_COOLDOWN = 0.45; // seconds
const BASE_XP_TO_LEVEL = 10;
const BASE_CRIT_CHANCE = 0.05;
const CRIT_MULTIPLIER = 1.6;
const SPEED_TOGGLE_LOCKOUT = 1; // seconds before an off/on speed-toggle can flip again

export type WeaponTier = 'dagger' | 'iron' | 'ruby';

export interface InventoryItem {
  id: string;
  tier: WeaponTier;
  name: string;
  bonusDamage: number;
  affixes: Affix[];
  rarity: Rarity;
  mythicEffect?: MythicEffectId;
  depth: number;
  crafts: number;
  undo?: ItemSnapshot;
  iconSeed?: number;
}

export type CraftAction = 'reroll' | 'rerollProc' | 'reforge' | 'ascend' | 'deepen';
export interface MaterialCost {
  scrap: number;
  essence: number;
  core: number;
}

type CraftItem = InventoryItem | ArmorItem;

const RARITY_ORDER: Rarity[] = ['common', 'magic', 'rare', 'legendary', 'mythic'];
const RARITY_MULT: Record<Rarity, number> = { common: 1, magic: 1, rare: 1, legendary: 1.3, mythic: 1.5 };
const RARITY_PREFIX: Record<Rarity, string> = { common: '', magic: '', rare: '', legendary: 'Ancient ', mythic: 'Mythic ' };
const DEEPEN_RARITY_FACTOR: Record<Rarity, number> = { common: 1, magic: 1, rare: 1.5, legendary: 2, mythic: 3 };

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export type TalentBranch = 'offense' | 'defense' | 'utility';
/** The 4 milestone nodes per branch - ranks beyond this keep being purchasable forever,
 * each granting a smaller version of that branch's bonus, so talent points never run dry. */
export const TALENT_BRANCH_MILESTONE_RANKS = 4;

export type DamageHook = (col: number, row: number, amount: number, isCrit?: boolean) => void;
export type SpawnProjectileHook = (
  dirX: number,
  dirY: number,
  opts: { speed: number; range: number; damage: number; isCrit: boolean; pierce: number },
) => void;

const ABILITY_SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

let nextItemId = 1;

export class Player extends Entity {
  health: number;
  level = 1;
  xp = 0;
  xpToNext = BASE_XP_TO_LEVEL;
  facing = { x: 0, y: 1 };

  readonly classDef: ClassDef;

  inventory: InventoryItem[] = [
    { id: 'starter-dagger', tier: 'dagger', name: 'Dagger', bonusDamage: 0, affixes: [], rarity: 'common', depth: 1, crafts: 0 },
  ];
  equippedItemId = 'starter-dagger';

  armorItems: ArmorItem[] = [];
  equipment: Partial<Record<ArmorSlot, ArmorItem>> = {};

  /** Crafting currency, earned only by salvaging unwanted items - every drop is worth
   * something, even a plain common one that'll never get equipped. */
  materials = { scrap: 0, essence: 0, core: 0 };

  talentPoints = 0;
  talentRanks: Record<TalentBranch, number> = { offense: 0, defense: 0, utility: 0 };

  /** Spent on the class's 4 Q/W/E/R abilities (rank 0 = locked/unusable, max 3). The starting
   * point is auto-invested in Q (below, in the constructor) so a fresh character can press Q
   * and see something happen immediately, without first having to discover the Abilities (B)
   * screen - requiring a menu trip before any key did anything read as "abilities don't work". */
  abilityPoints = 0;
  abilityRanks: Record<AbilitySlot, number> = { Q: 1, W: 0, E: 0, R: 0 };
  private abilityCooldownTimers: Record<AbilitySlot, number> = { Q: 0, W: 0, E: 0, R: 0 };

  private baseDamage: number;
  private baseMaxHealth: number;
  private attackCooldownTimer = 0;
  private attackFlashTimer = 0;

  private guardTimer = 0;
  private guardReduction = 0;
  private invulnerableTimer = 0;
  private abilityRingTimer = 0;
  private speedToggleActive = false;
  private speedToggleBonus = 0;
  private speedToggleCooldownTimer = 0;

  private knockbackX = 0;
  private knockbackY = 0;
  private hurtFlashTimer = 0;
  private walkTimer = 0;
  /** Always advancing (unlike walkTimer, which freezes while idle) so idle animations keep
   * playing their breathe-loop even while the player stands still. */
  private animTimer = 0;
  private isMoving = false;
  private lastSafeCol: number;
  private lastSafeRow: number;

  /** Click-to-move destination (cleared once reached, or once arrow keys/joystick are used). */
  private moveTarget: { col: number; row: number } | null = null;
  /** Click-to-attack target - walked into range automatically, then auto-attacked while in
   * range and alive, matching the "click an enemy to walk up and attack it" request. */
  private attackTarget: Enemy | null = null;

  constructor(col: number, row: number, classId: ClassId = 'paladin') {
    super(col, row);
    this.classDef = CLASSES[classId];
    this.baseDamage = Math.round(6 * this.classDef.baseDamageMult);
    this.baseMaxHealth = Math.round(30 * this.classDef.baseHealthMult);
    this.health = this.maxHealth;
    this.lastSafeCol = col;
    this.lastSafeRow = row;
  }

  get isAlive() {
    return this.health > 0;
  }

  /** Moves the player outright to a new spot - e.g. a new floor's spawn point - and resets
   * the "last known safe" fallback to match. Without this, carrying the player object over to
   * a new (differently-shaped) floor left lastSafeCol/Row pointing at the previous floor's
   * coordinates; if the new spawn ever landed on something unwalkable, the safety net would
   * "recover" to that stale, equally-invalid spot and permanently wedge the player in place. */
  teleportTo(col: number, row: number) {
    this.col = col;
    this.row = row;
    this.lastSafeCol = col;
    this.lastSafeRow = row;
    this.moveTarget = null;
    this.attackTarget = null;
  }

  get equippedItem(): InventoryItem {
    return this.inventory.find((i) => i.id === this.equippedItemId) ?? this.inventory[0];
  }

  get weaponTier(): WeaponTier {
    return this.equippedItem.tier;
  }

  /** Sums every affix of a given stat across the equipped weapon and all equipped armor
   * (an item can roll the same stat twice). */
  private affixValue(stat: AffixStat): number {
    const sources = [this.equippedItem.affixes, ...Object.values(this.equipment).map((a) => a?.affixes ?? [])];
    return sources.flat().filter((a) => a.stat === stat).reduce((sum, a) => sum + a.value, 0);
  }

  /** Flat armor from every equipped piece's base value plus any rolled 'armor' affixes. */
  get totalArmor(): number {
    const base = Object.values(this.equipment).reduce((sum, item) => sum + (item?.armorValue ?? 0), 0);
    return base + this.affixValue('armor');
  }

  /** Every Mythic proc currently active - from the equipped weapon and all equipped armor.
   * Multiple pieces with the same effect just stack as repeated entries (callers that care
   * about a single on/off check use .includes(), stacking ones can use the count). */
  get mythicEffects(): MythicEffectId[] {
    const sources = [this.equippedItem.mythicEffect, ...Object.values(this.equipment).map((a) => a?.mythicEffect)];
    return sources.filter((e): e is MythicEffectId => !!e);
  }

  // --- Talent + equipped-item-affix derived stats ---

  get bonusDamagePercent(): number {
    let bonus = 0;
    if (this.talentRanks.offense >= 1) bonus += 0.15;
    if (this.talentRanks.offense >= 4) bonus += 0.2;
    // Soft-capped at 10 ranks past the milestone (rank 14 total) - the +0.30 ceiling here
    // narrows the uncapped-forever compounding gap flagged by the wayfinding/balance milestone.
    bonus += Math.min(10, Math.max(0, this.talentRanks.offense - 4)) * 0.03;
    return bonus;
  }

  get critChance(): number {
    return BASE_CRIT_CHANCE + (this.talentRanks.offense >= 2 ? 0.08 : 0) + this.affixValue('crit') / 100;
  }

  get critMultiplier(): number {
    return CRIT_MULTIPLIER + this.affixValue('critDamage') / 100;
  }

  get attackSpeedBonus(): number {
    return (this.talentRanks.offense >= 3 ? 0.15 : 0) + this.affixValue('attackSpeed') / 100;
  }

  get lifestealPercent(): number {
    return (this.talentRanks.offense >= 4 ? 0.1 : 0) + this.affixValue('lifesteal') / 100;
  }

  get bonusMaxHealth(): number {
    let bonus = 0;
    if (this.talentRanks.defense >= 1) bonus += 20;
    if (this.talentRanks.defense >= 3) bonus += 30;
    if (this.talentRanks.defense >= 4) bonus += 15;
    // Same soft-cap rationale as bonusDamagePercent above: +40 ceiling instead of forever.
    bonus += Math.min(10, Math.max(0, this.talentRanks.defense - 4)) * 4;
    return bonus + this.affixValue('maxHealth');
  }

  get damageReduction(): number {
    let bonus = 0;
    if (this.talentRanks.defense >= 2) bonus += 0.1;
    if (this.talentRanks.defense >= 4) bonus += 0.15;
    const armor = this.totalArmor;
    const armorReduction = armor / (armor + 100); // diminishing returns, never trivializes damage
    return Math.min(0.75, bonus + armorReduction);
  }

  get moveSpeedBonus(): number {
    let bonus = 0;
    if (this.talentRanks.utility >= 1) bonus += 0.15;
    if (this.talentRanks.utility >= 4) bonus += 0.15;
    // Same soft-cap rationale as bonusDamagePercent above: +0.20 ceiling instead of forever.
    bonus += Math.min(10, Math.max(0, this.talentRanks.utility - 4)) * 0.02;
    return bonus + this.affixValue('moveSpeed') / 100 + this.speedToggleBonus;
  }

  get cooldownReduction(): number {
    const base = this.talentRanks.utility >= 2 ? 0.2 : 0;
    return Math.min(0.75, base + this.affixValue('cooldownReduction') / 100);
  }

  get pickupRadiusBonus(): number {
    return this.talentRanks.utility >= 3 ? 1.0 : 0;
  }

  get maxHealth(): number {
    return this.baseMaxHealth + this.bonusMaxHealth;
  }

  get attackDamage(): number {
    const raw = this.baseDamage + this.equippedItem.bonusDamage;
    return Math.round(raw * (1 + this.bonusDamagePercent));
  }

  canSpendTalent(branch: TalentBranch): boolean {
    return this.talentPoints > 0;
  }

  spendTalent(branch: TalentBranch) {
    if (!this.canSpendTalent(branch)) return;
    const healthBefore = this.maxHealth;
    this.talentPoints--;
    this.talentRanks[branch]++;
    const healthAfter = this.maxHealth;
    this.health += healthAfter - healthBefore;
  }

  // --- Abilities (Q/W/E/R) ---

  canLevelAbility(slot: AbilitySlot): boolean {
    return this.abilityPoints > 0 && this.abilityRanks[slot] < MAX_ABILITY_RANK;
  }

  levelAbility(slot: AbilitySlot) {
    if (!this.canLevelAbility(slot)) return;
    this.abilityPoints--;
    this.abilityRanks[slot]++;
  }

  getAbilityCooldownRatio(slot: AbilitySlot): number {
    const def = this.classDef.abilities.find((a) => a.slot === slot);
    if (!def) return 0;
    return Math.min(1, this.abilityCooldownTimers[slot] / (def.cooldown * (1 - this.cooldownReduction)));
  }

  get isBlocking() {
    return this.guardTimer > 0;
  }

  get isInvulnerable() {
    return this.invulnerableTimer > 0;
  }

  get isSpeedToggleActive() {
    return this.speedToggleActive;
  }

  /** Resolves a click/tap (already converted to world tile coordinates) into either a
   * walk-and-attack target (if it landed on a living enemy) or a plain move destination. */
  setClickTarget(col: number, row: number, enemies: Enemy[]) {
    const CLICK_TARGET_RADIUS = 0.7;
    const enemy = enemies.find(
      (e) => e.isAlive && Math.hypot(e.col - col, e.row - row) <= CLICK_TARGET_RADIUS,
    );
    if (enemy) {
      this.attackTarget = enemy;
      this.moveTarget = null;
    } else {
      this.attackTarget = null;
      this.moveTarget = { col, row };
    }
  }

  update(
    dt: number,
    input: InputManager,
    map: TileMap,
    enemies: Enemy[],
    onDamageDealt?: DamageHook,
    onSpawnProjectile?: SpawnProjectileHook,
  ) {
    // Safety net: if last frame's move (walk or dash) somehow left us on a non-walkable
    // tile - e.g. a dash clipping a thin wall corner - snap back to the last known-good
    // spot instead of leaving the player permanently stuck inside geometry.
    if (map.isWalkable(Math.round(this.col), Math.round(this.row))) {
      this.lastSafeCol = this.col;
      this.lastSafeRow = this.row;
    } else {
      this.col = this.lastSafeCol;
      this.row = this.lastSafeRow;
    }

    if (this.attackTarget && !this.attackTarget.isAlive) this.attackTarget = null;

    let move = input.getMoveVector();
    const manualMove = move.x !== 0 || move.y !== 0;
    if (manualMove) {
      // Manual control always takes priority over a pending click destination.
      this.moveTarget = null;
      this.attackTarget = null;
    } else if (this.attackTarget) {
      const dx = this.attackTarget.col - this.col;
      const dy = this.attackTarget.row - this.row;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > ATTACK_RANGE * 0.85) {
        move = { x: dx / dist, y: dy / dist };
      } else {
        this.facing = { x: dx / dist, y: dy / dist };
      }
    } else if (this.moveTarget) {
      const dx = this.moveTarget.col - this.col;
      const dy = this.moveTarget.row - this.row;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.12) {
        this.moveTarget = null;
      } else {
        move = { x: dx / dist, y: dy / dist };
      }
    }

    this.isMoving = move.x !== 0 || move.y !== 0;
    if (this.isMoving) {
      this.facing = move;
      this.walkTimer += dt;
    }
    const sprintMultiplier = input.isSprintHeld() ? 2 : 1;
    const step = BASE_SPEED * (1 + this.moveSpeedBonus) * sprintMultiplier * dt;
    const nextCol = this.col + move.x * step;
    const nextRow = this.row + move.y * step;

    if (map.isWalkable(Math.round(nextCol), Math.round(this.row))) this.col = nextCol;
    if (map.isWalkable(Math.round(this.col), Math.round(nextRow))) this.row = nextRow;

    this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    this.attackFlashTimer = Math.max(0, this.attackFlashTimer - dt);
    this.guardTimer = Math.max(0, this.guardTimer - dt);
    this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    this.abilityRingTimer = Math.max(0, this.abilityRingTimer - dt);
    this.speedToggleCooldownTimer = Math.max(0, this.speedToggleCooldownTimer - dt);
    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    this.animTimer += dt;
    for (const slot of ABILITY_SLOTS) {
      this.abilityCooldownTimers[slot] = Math.max(0, this.abilityCooldownTimers[slot] - dt);
    }
    const kbDecay = Math.max(0, 1 - dt * 10);
    this.knockbackX *= kbDecay;
    this.knockbackY *= kbDecay;

    const effectiveAttackCooldown = ATTACK_COOLDOWN * (1 - this.attackSpeedBonus);
    const manualAttackPressed = input.consumeAttackPressed();
    const inRangeOfClickTarget =
      !!this.attackTarget &&
      Math.hypot(this.attackTarget.col - this.col, this.attackTarget.row - this.row) <= ATTACK_RANGE;
    if ((manualAttackPressed || inRangeOfClickTarget) && this.attackCooldownTimer === 0) {
      SFX.swing();
      this.performAttack(enemies, onDamageDealt);
      this.attackCooldownTimer = effectiveAttackCooldown;
      this.attackFlashTimer = 0.12;
    }

    for (const slot of ABILITY_SLOTS) {
      if (!input.wasAbilityPressed(slot)) continue;
      if (this.abilityRanks[slot] <= 0) continue; // not unlocked yet
      if (this.abilityCooldownTimers[slot] > 0) continue;
      const def = this.classDef.abilities.find((a) => a.slot === slot);
      if (!def) continue;
      this.performAbility(slot, enemies, map, onDamageDealt, onSpawnProjectile);
      this.abilityCooldownTimers[slot] = def.cooldown * (1 - this.cooldownReduction);
    }
  }

  private rollDamage(): { amount: number; isCrit: boolean } {
    const isCrit = Math.random() < this.critChance;
    const amount = Math.round(this.attackDamage * (isCrit ? this.critMultiplier : 1));
    return { amount, isCrit };
  }

  private applyLifesteal(amount: number) {
    if (this.lifestealPercent > 0) this.heal(amount * this.lifestealPercent);
  }

  private performAttack(enemies: Enemy[], onDamageDealt?: DamageHook) {
    const hasChainLightning = this.mythicEffects.includes('chainLightning');
    const hitEnemies = new Set<Enemy>();
    for (const enemy of enemies) {
      if (!enemy.isAlive) continue;
      const dx = enemy.col - this.col;
      const dy = enemy.row - this.row;
      if (Math.hypot(dx, dy) <= ATTACK_RANGE) {
        const { amount, isCrit } = this.rollDamage();
        enemy.takeDamage(amount, this.col, this.row);
        this.applyLifesteal(amount);
        SFX.hit(isCrit);
        onDamageDealt?.(enemy.col, enemy.row, amount, isCrit);
        hitEnemies.add(enemy);
        if (isCrit && hasChainLightning) {
          this.chainLightning(enemy, enemies, hitEnemies, amount, onDamageDealt);
        }
      }
    }
  }

  /** Mythic "Chain Lightning" proc - a crit arcs to nearby enemies the main swing didn't
   * already reach, for a cut of the crit's damage. */
  private chainLightning(
    from: Enemy,
    enemies: Enemy[],
    alreadyHit: Set<Enemy>,
    sourceDamage: number,
    onDamageDealt?: DamageHook,
  ) {
    const CHAIN_RADIUS = 3;
    const CHAIN_TARGETS = 2;
    const CHAIN_DAMAGE_PERCENT = 0.4;
    const targets = enemies
      .filter((e) => e.isAlive && !alreadyHit.has(e) && Math.hypot(e.col - from.col, e.row - from.row) <= CHAIN_RADIUS)
      .slice(0, CHAIN_TARGETS);
    for (const target of targets) {
      const amount = Math.max(1, Math.round(sourceDamage * CHAIN_DAMAGE_PERCENT));
      target.takeDamage(amount, from.col, from.row);
      alreadyHit.add(target);
      SFX.hit(false);
      onDamageDealt?.(target.col, target.row, amount, false);
    }
  }

  /** Mythic "Thorns" proc - reflects a cut of a melee attacker's own damage back at it,
   * called by Enemy right after it lands a hit on the player. */
  applyThorns(attacker: Enemy) {
    if (!this.mythicEffects.includes('thorns')) return;
    const reflect = Math.max(1, Math.round(attacker.damage * 0.3));
    attacker.takeDamage(reflect, this.col, this.row);
  }

  /** Runs whichever of the 5 shared ability "shapes" this slot's class ability uses, scaled
   * by its current rank. See Classes.ts for why abilities share a small set of mechanics. */
  private performAbility(
    slot: AbilitySlot,
    enemies: Enemy[],
    map: TileMap,
    onDamageDealt?: DamageHook,
    onSpawnProjectile?: SpawnProjectileHook,
  ) {
    const def = this.classDef.abilities.find((a) => a.slot === slot)!;
    const rank = this.abilityRanks[slot];
    const effect = def.effect;

    switch (effect.shape) {
      case 'dash': {
        const distance = effect.baseDistance + (rank - 1) * effect.perRankDistance;
        SFX.dash();
        this.performDash(map, distance);
        this.invulnerableTimer = effect.invulnTime;
        this.abilityRingTimer = 0.25;
        break;
      }
      case 'guard': {
        const duration = effect.baseDuration + (rank - 1) * effect.perRankDuration;
        const reduction = effect.baseReduction + (rank - 1) * effect.perRankReduction;
        SFX.block();
        this.guardTimer = duration;
        this.guardReduction = reduction;
        break;
      }
      case 'nova': {
        const dmgMult = effect.baseDamageMult + (rank - 1) * effect.perRankDamageMult;
        this.abilityRingTimer = 0.3;
        SFX.swing();
        for (const enemy of enemies) {
          if (!enemy.isAlive) continue;
          const dist = Math.hypot(enemy.col - this.col, enemy.row - this.row);
          if (dist > effect.radius) continue;
          const { amount, isCrit } = this.rollDamage();
          const novaAmount = Math.round(amount * dmgMult);
          enemy.takeDamage(novaAmount, this.col, this.row);
          this.applyLifesteal(novaAmount);
          SFX.hit(isCrit);
          onDamageDealt?.(enemy.col, enemy.row, novaAmount, isCrit);
        }
        if (effect.baseHealPercent) {
          const healPercent = effect.baseHealPercent + (rank - 1) * (effect.perRankHealPercent ?? 0);
          this.heal(this.maxHealth * healPercent);
        }
        break;
      }
      case 'projectile': {
        const dmgMult = effect.baseDamageMult + (rank - 1) * effect.perRankDamageMult;
        const { amount, isCrit } = this.rollDamage();
        SFX.swing();
        onSpawnProjectile?.(this.facing.x, this.facing.y, {
          speed: effect.speed,
          range: effect.range,
          damage: Math.round(amount * dmgMult),
          isCrit,
          pierce: effect.pierce,
        });
        break;
      }
      case 'speedToggle': {
        if (this.speedToggleCooldownTimer > 0) break;
        this.speedToggleActive = !this.speedToggleActive;
        const bonus = effect.baseBonus + (rank - 1) * effect.perRankBonus;
        this.speedToggleBonus = this.speedToggleActive ? bonus : 0;
        this.speedToggleCooldownTimer = SPEED_TOGGLE_LOCKOUT;
        SFX.dash();
        break;
      }
    }
  }

  private performDash(map: TileMap, distance: number) {
    const dirLen = Math.hypot(this.facing.x, this.facing.y) || 1;
    const dirX = this.facing.x / dirLen;
    const dirY = this.facing.y / dirLen;
    const steps = 20;
    for (let i = 1; i <= steps; i++) {
      const t = (distance * i) / steps;
      const testCol = this.col + dirX * t;
      const testRow = this.row + dirY * t;
      const targetCol = Math.round(testCol);
      const targetRow = Math.round(testRow);
      if (!map.isWalkable(targetCol, targetRow)) break;

      // No corner-cutting: a diagonal step that changes both col and row must have both
      // orthogonal "waypoint" tiles open too, or a fast dash can clip straight through a
      // single-tile wall corner (e.g. a chamfered room corner) into disconnected territory.
      const prevCol = Math.round(this.col);
      const prevRow = Math.round(this.row);
      if (targetCol !== prevCol && targetRow !== prevRow) {
        if (!map.isWalkable(targetCol, prevRow) || !map.isWalkable(prevCol, targetRow)) break;
      }

      this.col = testCol;
      this.row = testRow;
    }
  }

  gainXP(amount: number, onLevelUp?: () => void) {
    this.xp += amount;
    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level++;
      this.baseMaxHealth += 8;
      this.health = this.maxHealth;
      this.baseDamage += 2;
      this.talentPoints++;
      this.abilityPoints++;
      this.xpToNext = Math.round(this.xpToNext * 1.35);
      SFX.levelUp();
      onLevelUp?.();
    }
  }

  takeDamage(amount: number, fromCol?: number, fromRow?: number) {
    if (this.invulnerableTimer > 0) return;
    const blockMult = this.isBlocking ? 1 - this.guardReduction : 1;
    const reduced = amount * (1 - this.damageReduction) * blockMult;
    this.health = Math.max(0, this.health - reduced);
    this.hurtFlashTimer = 0.15;
    if (fromCol !== undefined && fromRow !== undefined) {
      const dx = this.col - fromCol;
      const dy = this.row - fromRow;
      const dist = Math.hypot(dx, dy) || 1;
      this.knockbackX += (dx / dist) * 10;
      this.knockbackY += (dy / dist) * 10;
    }
    SFX.playerHurt();
  }

  heal(amount: number) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  /** Adds a found weapon to the inventory - it does NOT auto-equip, open the inventory menu to choose it. */
  addWeapon(
    tier: WeaponTier,
    name: string,
    bonusDamage: number,
    affixes: Affix[] = [],
    rarity: Rarity = 'common',
    mythicEffect?: MythicEffectId,
    depth = 1,
    iconSeed?: number,
  ) {
    this.inventory.push({ id: `item-${nextItemId++}`, tier, name, bonusDamage, affixes, rarity, mythicEffect, depth, crafts: 0, iconSeed });
  }

  /** Adds a found armor piece to the bag - it does NOT auto-equip. */
  addArmor(
    slot: ArmorSlot,
    name: string,
    armorValue: number,
    affixes: Affix[] = [],
    rarity: Rarity = 'common',
    mythicEffect?: MythicEffectId,
    depth = 1,
    iconSeed?: number,
  ) {
    this.armorItems.push({ id: `armor-${nextItemId++}`, slot, name, armorValue, affixes, rarity, mythicEffect, depth, crafts: 0, iconSeed });
  }

  equip(itemId: string) {
    if (this.inventory.some((i) => i.id === itemId)) this.equippedItemId = itemId;
  }

  /** Equips an armor piece from the bag, swapping whatever was in that slot back into the bag. */
  equipArmor(itemId: string) {
    const item = this.armorItems.find((a) => a.id === itemId);
    if (!item) return;
    this.armorItems = this.armorItems.filter((a) => a.id !== itemId);
    const previous = this.equipment[item.slot];
    if (previous) this.armorItems.push(previous);
    this.equipment[item.slot] = item;
  }

  /** Is this item (weapon or armor) safe to destroy - not equipped, not the starter dagger. */
  canSalvage(itemId: string): boolean {
    if (itemId === 'starter-dagger' || itemId === this.equippedItemId) return false;
    return this.inventory.some((i) => i.id === itemId) || this.armorItems.some((a) => a.id === itemId);
  }

  /** Destroys an unwanted weapon or armor piece for crafting materials - the fix for
   * "old stuff just becomes a useless mess": every item is worth salvaging. */
  salvageItem(itemId: string) {
    if (!this.canSalvage(itemId)) return;
    const weapon = this.inventory.find((i) => i.id === itemId);
    const armor = this.armorItems.find((a) => a.id === itemId);
    const rarity = weapon?.rarity ?? armor?.rarity;
    if (!rarity) return;
    const { scrap, essence, core } = salvageYield(rarity);
    this.materials.scrap += scrap;
    this.materials.essence += essence;
    this.materials.core += core;
    this.inventory = this.inventory.filter((i) => i.id !== itemId);
    this.armorItems = this.armorItems.filter((a) => a.id !== itemId);
  }

  /** Cost to add one more affix to this item (weapon or armor, equipped or not) via Empower. */
  empowerCostFor(itemId: string): { scrap: number; essence: number } | null {
    const item = this.findItem(itemId);
    if (!item || item.affixes.length >= 4) return null;
    return empowerCost(item.affixes.length);
  }

  /** Spends materials to add a random new affix to an item - the sink that makes a pile of
   * scrap/essence feel worthwhile instead of just clutter. */
  empowerItem(itemId: string, rollAffix: () => Affix) {
    const item = this.findItem(itemId);
    const cost = this.empowerCostFor(itemId);
    if (!item || !cost) return;
    if (this.materials.scrap < cost.scrap || this.materials.essence < cost.essence) return;
    this.materials.scrap -= cost.scrap;
    this.materials.essence -= cost.essence;
    item.affixes.push(rollAffix());
    item.undo = undefined;
  }

  canAfford(cost: MaterialCost): boolean {
    return (
      this.materials.scrap >= cost.scrap && this.materials.essence >= cost.essence && this.materials.core >= cost.core
    );
  }

  /** Cost of a crafting action on this item, or null when the action doesn't apply to it right now. */
  craftCost(action: CraftAction, itemId: string, currentDepth: number): MaterialCost | null {
    const item = this.findItem(itemId);
    if (!item) return null;
    const n = item.affixes.length;
    switch (action) {
      case 'reroll': {
        if (n === 0) return null;
        const mult = Math.min(3, 1 + 0.25 * item.crafts);
        return { scrap: Math.ceil(8 * mult), essence: Math.ceil(1 * mult), core: 0 };
      }
      case 'rerollProc':
        return item.mythicEffect ? { scrap: 10, essence: 2, core: 2 } : null;
      case 'reforge':
        return n > 0 ? { scrap: 6 + 2 * n, essence: 0, core: 0 } : null;
      case 'ascend':
        switch (item.rarity) {
          case 'common':
            return { scrap: 6, essence: 0, core: 0 };
          case 'magic':
            return { scrap: 12, essence: 1, core: 0 };
          case 'rare':
            return { scrap: 20, essence: 3, core: 1 };
          case 'legendary':
            return currentDepth >= MYTHIC_MIN_DEPTH ? { scrap: 30, essence: 6, core: 6 } : null;
          case 'mythic':
            return null;
        }
        return null;
      case 'deepen': {
        const levels = currentDepth - item.depth;
        if (levels <= 0) return null;
        const rf = DEEPEN_RARITY_FACTOR[item.rarity];
        return { scrap: 2 * levels * rf, essence: Math.ceil((levels * rf) / 3), core: 0 };
      }
    }
  }

  /** Performs a crafting action and returns a short result line for the UI. `affixIndex` picks
   * the line for a Reroll Affix. Spends materials only on success. */
  craft(action: CraftAction, itemId: string, currentDepth: number, affixIndex = 0): string {
    const item = this.findItem(itemId);
    const cost = this.craftCost(action, itemId, currentDepth);
    if (!item || !cost) return 'Not available for this item';
    if (this.materials.scrap < cost.scrap) return 'Not enough Scrap';
    if (this.materials.essence < cost.essence) return 'Not enough Essence';
    if (this.materials.core < cost.core) return 'Not enough Cores';

    const itemMult = depthMultiplier(item.depth);
    const topTier = item.rarity === 'legendary' || item.rarity === 'mythic';
    let result: string;

    switch (action) {
      case 'reroll': {
        const index = Math.min(affixIndex, item.affixes.length - 1);
        const old = item.affixes[index];
        const fresh = rollAffixes(1, itemMult, topTier ? topQuality() : undefined, item.affixes.map((a) => a.stat))[0];
        if (!fresh) return 'No other stat available';
        item.undo = this.snapshot(item);
        item.affixes[index] = fresh;
        item.crafts++;
        result = `Rerolled: ${affixLabel(old)} -> ${affixLabel(fresh)}`;
        break;
      }
      case 'rerollProc': {
        item.undo = this.snapshot(item);
        const old = item.mythicEffect;
        item.mythicEffect = rollOtherMythicEffect(old);
        result = `Proc: ${old ? MYTHIC_EFFECT_LABEL[old].split(':')[0] : '?'} -> ${MYTHIC_EFFECT_LABEL[item.mythicEffect].split(':')[0]}`;
        break;
      }
      case 'reforge': {
        item.undo = this.snapshot(item);
        item.affixes = item.affixes.map((a) => {
          const q1 = topTier ? topQuality() : undefined;
          const q2 = topTier ? topQuality() : undefined;
          return { stat: a.stat, value: Math.max(rollAffixValue(a.stat, itemMult, q1), rollAffixValue(a.stat, itemMult, q2)) };
        });
        result = `Reforged: ${item.affixes.length} values (Z to restore)`;
        break;
      }
      case 'ascend': {
        item.undo = undefined;
        const from = item.rarity;
        const to = RARITY_ORDER[RARITY_ORDER.indexOf(from) + 1];
        const targetCount = to === 'magic' ? 1 : to === 'rare' ? 3 : 4;
        const missing = Math.max(0, targetCount - item.affixes.length);
        const quality = to === 'legendary' ? topQuality() : undefined;
        const existing = item.affixes.map((a) => a.stat);
        if (to === 'legendary') {
          item.affixes = item.affixes.map((a) => ({ stat: a.stat, value: Math.max(a.value, topTierFloor(a.stat, itemMult)) }));
        }
        item.affixes.push(...rollAffixes(missing, itemMult, quality, existing));
        if (to === 'mythic') item.mythicEffect = rollMythicEffect();
        this.setRarity(item, to);
        result = `Ascended: ${capitalize(from)} -> ${capitalize(to)}!`;
        break;
      }
      case 'deepen': {
        item.undo = undefined;
        const ratio = depthMultiplier(currentDepth) / itemMult;
        item.affixes = item.affixes.map((a) => ({ stat: a.stat, value: Math.max(1, Math.round(a.value * ratio)) }));
        const base = this.baseOf(item);
        if (base > 0) this.setBase(item, Math.max(1, Math.round(base * ratio)));
        item.depth = currentDepth;
        result = `Deepened to depth ${currentDepth}: +${Math.round((ratio - 1) * 100)}% stats`;
        break;
      }
    }

    this.materials.scrap -= cost.scrap;
    this.materials.essence -= cost.essence;
    this.materials.core -= cost.core;
    return result;
  }

  /** Swaps the item with its saved pre-craft state; the replaced state becomes the new undo, so
   * pressing it again flips back. Materials are never refunded. */
  restorePrevious(itemId: string): string {
    const item = this.findItem(itemId);
    if (!item?.undo) return 'Nothing to restore';
    const current = this.snapshot(item);
    const saved = item.undo;
    item.affixes = saved.affixes;
    item.mythicEffect = saved.mythicEffect;
    this.setBase(item, saved.base);
    item.rarity = saved.rarity;
    item.name = saved.name;
    item.depth = saved.depth;
    item.undo = current;
    return 'Restored previous version (Z to flip back)';
  }

  private baseOf(item: CraftItem): number {
    return 'bonusDamage' in item ? item.bonusDamage : item.armorValue;
  }

  private setBase(item: CraftItem, value: number) {
    if ('bonusDamage' in item) item.bonusDamage = value;
    else item.armorValue = value;
  }

  private snapshot(item: CraftItem): ItemSnapshot {
    return {
      affixes: item.affixes.map((a) => ({ ...a })),
      mythicEffect: item.mythicEffect,
      base: this.baseOf(item),
      rarity: item.rarity,
      name: item.name,
      depth: item.depth,
    };
  }

  private setRarity(item: CraftItem, to: Rarity) {
    const from = item.rarity;
    this.setBase(item, Math.round((this.baseOf(item) * RARITY_MULT[to]) / RARITY_MULT[from]));
    const bare = item.name.startsWith(RARITY_PREFIX[from]) ? item.name.slice(RARITY_PREFIX[from].length) : item.name;
    item.name = RARITY_PREFIX[to] + bare;
    item.rarity = to;
  }

  private findItem(itemId: string): CraftItem | undefined {
    return (
      this.inventory.find((i) => i.id === itemId) ??
      this.armorItems.find((a) => a.id === itemId) ??
      Object.values(this.equipment).find((a) => a?.id === itemId)
    );
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    const { x: baseX, y: baseY } = camera.worldToScreen(this.col, this.row);

    const bob = this.isMoving ? Math.sin(this.walkTimer * 10) * 2 : 0;
    const lungeT = this.attackFlashTimer / 0.12;
    const lungeX = this.facing.x * lungeT * 6;
    const lungeY = this.facing.y * lungeT * 6;
    const x = baseX + this.knockbackX + lungeX;
    const feetY = baseY + this.knockbackY + lungeY + bob + GROUND_OFFSET;
    const bodyY = feetY - SPRITE_HEIGHT / 2;

    if (this.attackFlashTimer > 0) {
      ctx.fillStyle = 'rgba(255, 224, 130, 0.55)';
      ctx.beginPath();
      ctx.arc(x, bodyY, SPRITE_WIDTH * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.abilityRingTimer > 0) {
      drawTelegraphRing(ctx, x, bodyY, SPRITE_WIDTH * 1.1, `rgba(140, 220, 255, ${this.abilityRingTimer / 0.3})`);
    }

    if (this.isBlocking) {
      ctx.strokeStyle = 'rgba(100, 180, 255, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, bodyY, SPRITE_WIDTH * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (this.speedToggleActive) {
      ctx.strokeStyle = 'rgba(140, 255, 170, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, bodyY, SPRITE_WIDTH * 0.95, 0, Math.PI * 2);
      ctx.stroke();
    }

    const anim = PLAYER_ANIM[this.classDef.id];
    const frameImg =
      this.hurtFlashTimer > 0 && anim.hit ? anim.hit.frames[0] : (this.isMoving ? anim.run : anim.idle).frameAt(this.animTimer);

    // Attack squash-stretch: subtle scale pulse along the facing axis during the 0.12s attack
    // window, relaxing back to normal - same technique as Enemy's death squash/stretch.
    const attackPulse = lungeT > 0 ? Math.sin(Math.PI * lungeT) * 0.14 : 0;
    const stretchVertical = Math.abs(this.facing.y) >= Math.abs(this.facing.x);
    const scaleX = 1 + attackPulse * (stretchVertical ? -0.6 : 1);
    const scaleY = 1 + attackPulse * (stretchVertical ? 1 : -0.6);

    ctx.save();
    ctx.globalAlpha = this.isInvulnerable ? 0.55 : 1;
    ctx.translate(x, feetY);
    if (this.facing.x < -0.1) ctx.scale(-1, 1);
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(frameImg, -SPRITE_WIDTH / 2, -SPRITE_HEIGHT, SPRITE_WIDTH, SPRITE_HEIGHT);
    if (this.hurtFlashTimer > 0) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(255,60,60,${Math.min(0.7, (this.hurtFlashTimer / 0.15) * 0.7)})`;
      ctx.fillRect(-SPRITE_WIDTH / 2, -SPRITE_HEIGHT, SPRITE_WIDTH, SPRITE_HEIGHT);
    }
    ctx.restore();

    drawHealthBar(ctx, x, feetY - SPRITE_HEIGHT - 8, this.health / this.maxHealth);
  }
}

import { Entity } from './Entity';
import type { TileMap } from '../world/TileMap';
import type { Enemy } from './Enemy';
import type { InputManager } from '../core/InputManager';
import type { AbilitySlot } from '../core/InputManager';
import type { Camera } from '../core/Camera';
import { drawHealthBar, drawTelegraphRing, getTintedSilhouette } from '../core/renderUtils';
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
  statMult,
  RARITY_BASE_MULT,
  rollMythicEffect,
  rollOtherMythicEffect,
  affixLabel,
  MYTHIC_EFFECT_LABEL,
  MYTHIC_MIN_DEPTH,
} from '../world/Loot';
import type { Rarity } from '../core/UiPanel';
import { ARMOR_SLOTS, type ArmorItem, type ArmorSlot, type ItemMark } from './Equipment';
import { CLASSES, MAX_ABILITY_RANK, type ClassId, type ClassDef, type AbilityDef, type RankDef } from './Classes';
import { SKILL_TREES, SKILL_NODE_MIN_RANK, type SkillNodeId } from './SkillNodes';
import { zoneContains, distToSegment, renderZone, type GroundZone } from './GroundZone';
import { getHeroFrames, heroFrame, heroGearFromEquipment, defaultAppearance, type Appearance, type HeroFrameSet } from '../core/HeroRenderer';
import { itemIcon, itemIconVariant, skillIcon } from '../core/Icons';
import { ISO_HALF_H, ISO_HALF_W, TILE_SIZE } from '../core/Grid';
import {
  drawPaladinGearLayer,
  IsoPaladin,
  IsoPaladinAtlas,
  IsoPaladinGearLayers,
  type IsoDirSheet,
  type PaladinClipId,
} from '../core/IsoSprites';
import { getGearedPaladinFrame, getGearedPaladinSheet, type IsoPaladinLook } from '../core/IsoPaladinGear';
import { buildItemName, weaponThemeFor, type WeaponVisualTheme } from './ItemCatalog';
import {
  HERO_BODY_DY,
  DOME_RIPPLE_LIFE,
  drawShieldDome,
  easeOutCubic,
  easeOutCubicInverse,
  type DomeRipple,
  type VfxSystem,
} from '../core/Vfx';

// Hero sprites are natively 16x28 (DungeonTilesetII) - scaled up, not stretched square.
/** Armor needed for ~50% reduction at depth 1 (scaled by item power per floor). */
const ARMOR_CONSTANT = 60;
/** XP needed per level grows by this factor each level. */
const XP_CURVE_GROWTH = 1.28;
const MAX_DAMAGE_REDUCTION = 0.85;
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

// --- Combat VFX tuning ---
const TAU = Math.PI * 2;
const SWING_TIME = 0.15; // basic-attack weapon arc
const SWING_HALF_ARC = 1.08; // half of ~124 degrees
const SPIN_TIME = 0.25; // Cleave 360
const SPIN_DY = -12; // pixel offset of the spin/cleave ring centre from the world point (near the waist)
const DASH_RENDER_TIME = 0.14; // visual glide from dash start to end (the move itself is instant)
const DOME_RADIUS = 54;
const MAX_ZONES = 6;
const DOME_FADE_TIME = 0.3;
const ENEMY_BODY_DY = -16;

function shortestAngleDiff(from: number, to: number): number {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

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
  mark?: ItemMark;
  isNew?: boolean;
}

/** Highest rarity the loot filter hides ('off' hides nothing); legendary and mythic are never hidden. */
export type LootFilter = 'off' | 'common' | 'magic' | 'rare';
export const LOOT_FILTER_ORDER: LootFilter[] = ['off', 'common', 'magic', 'rare'];
/** Equipped items don't count toward this. */
export const BAG_LIMIT = 40;

export type CraftAction = 'reroll' | 'rerollProc' | 'reforge' | 'ascend' | 'deepen';
export interface MaterialCost {
  scrap: number;
  essence: number;
  core: number;
}

type CraftItem = InventoryItem | ArmorItem;

const RARITY_ORDER: Rarity[] = ['common', 'magic', 'rare', 'legendary', 'mythic'];
const RARITY_MULT = RARITY_BASE_MULT;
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
  /** World position under the mouse cursor, set by the scene each frame (null on touch or
   * when the cursor is off the canvas). Aimed abilities (Paladin Charge) head toward it. */
  aimPoint: { col: number; row: number } | null = null;

  /** Floating number without hit-stop/shake - set by the scene; used for zone ticks and reflected damage. */
  softHit: ((col: number, row: number, amount: number, color: string) => void) | null = null;

  readonly classDef: ClassDef;

  inventory: InventoryItem[] = [
    { id: 'starter-dagger', tier: 'dagger', name: "Squire's Shortsword", bonusDamage: 0, affixes: [], rarity: 'common', depth: 1, crafts: 0, iconSeed: 0 },
  ];
  equippedItemId = 'starter-dagger';

  armorItems: ArmorItem[] = [];
  equipment: Partial<Record<ArmorSlot, ArmorItem>> = {};

  /** Crafting currency, earned only by salvaging unwanted items - every drop is worth
   * something, even a plain common one that'll never get equipped. */
  materials = { scrap: 0, essence: 0, core: 0 };

  /** Session-only (no persistence yet). Filtered drops are hidden on the ground and auto-salvaged on walk-over. */
  lootFilter: LootFilter = 'off';

  /** Unequipped weapons + armor. Pickups are blocked at BAG_LIMIT, but a bag already over it keeps everything. */
  get bagCount(): number {
    return this.inventory.filter((i) => i.id !== this.equippedItemId).length + this.armorItems.length;
  }

  get bagFull(): boolean {
    return this.bagCount >= BAG_LIMIT;
  }

  isLootHidden(rarity: Rarity): boolean {
    if (this.lootFilter === 'off') return false;
    const order: Rarity[] = ['common', 'magic', 'rare'];
    return order.indexOf(rarity) !== -1 && order.indexOf(rarity) <= order.indexOf(this.lootFilter);
  }

  /** Current floor (set by GameplayScene); armor effectiveness is measured against it. */
  depth = 1;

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
  private guardAge = 0;
  private guardVfx = false;
  private guardReduction = 0;
  private guardRank = 0;
  /** Extra Shield Wall state (reflect, end-of-wall effect, damage the wall absorbed); null for non-ranked guards. */
  private guardCfg: {
    reflect: number;
    knockAttacker: boolean;
    shockRadius: number;
    burstRadius: number;
    burstStun: number;
    burstDmg: number;
    burstStored: number;
    secondWind: boolean;
    domeScale: number;
    stored: number;
    healed: number;
  } | null = null;
  private zones: GroundZone[] = [];
  private zoneMoveBonus = 0;
  private zoneAtkBonus = 0;
  private casting = false;
  private cooldownRefund = 0;
  private mapRef: TileMap | null = null;

  /** Per-ability perks (Abilities & Perks tab of the Skills screen). Keystone 'a'/'b' can be swapped for free. */
  skillNodes: Record<AbilitySlot, { n1: boolean; n2: boolean; key: null | 'a' | 'b' }> = {
    Q: { n1: false, n2: false, key: null },
    W: { n1: false, n2: false, key: null },
    E: { n1: false, n2: false, key: null },
    R: { n1: false, n2: false, key: null },
  };
  private invulnerableTimer = 0;
  private abilityRingTimer = 0;
  private speedToggleActive = false;
  private speedToggleBonus = 0;
  private speedToggleCooldownTimer = 0;

  private knockbackX = 0;
  private knockbackY = 0;
  private facingLeft = false;
  /** 8-direction index matching IsoPaladinAtlas rows: 0:S, 1:SW, 2:W, 3:NW, 4:N, 5:NE, 6:E, 7:SE. */
  private dirIndex8 = 7;
  private hurtFlashTimer = 0;
  private walkTimer = 0;
  private walkDistance = 0;
  private lastStridePhase = 0;
  private smoothLeanX = 0;
  private stopSquashTimer = 0;
  private wasMoving = false;
  /** Biome-matched footstep FX/SFX hook wired by GameplayScene. */
  onFootstep: ((col: number, row: number, moveX: number, moveY: number, heavy: boolean) => void) | null = null;
  /** Always advancing (unlike walkTimer, which freezes while idle) so idle animations keep
   * playing their breathe-loop even while the player stands still. */
  private animTimer = 0;
  private isMoving = false;
  private lastSafeCol: number;
  private lastSafeRow: number;

  /** Set by GameplayScene; all combat VFX go through it. Null (e.g. before the scene wires it) means no VFX. */
  vfx: VfxSystem | null = null;
  private swingTimer = 0;
  private swingDir = 1;
  private swingStart = 0;
  private spinTimer = 0;
  private spinDir = 1;
  private spinStart = 0;
  private spinRadiusPx = 0;
  private weaponAngle = -Math.PI / 2;
  private weaponCentered = 0;
  private dashFrom: { col: number; row: number } | null = null;
  private dashTimer = 0;
  private domeRipples: DomeRipple[] = [];

  /** Click-to-move destination (cleared once reached, or once arrow keys/joystick are used). */
  private moveTarget: { col: number; row: number } | null = null;
  /** Click-to-attack target - walked into range automatically, then auto-attacked while in
   * range and alive, matching the "click an enemy to walk up and attack it" request. */
  private attackTarget: Enemy | null = null;

  readonly appearance: Appearance;

  constructor(col: number, row: number, classId: ClassId = 'paladin', appearance?: Appearance) {
    super(col, row);
    this.classDef = CLASSES[classId];
    this.appearance = appearance ?? defaultAppearance(classId);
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
    this.zones = [];
    this.zoneMoveBonus = 0;
    this.zoneAtkBonus = 0;
  }

  get equippedItem(): InventoryItem {
    return this.inventory.find((i) => i.id === this.equippedItemId) ?? this.inventory[0];
  }

  /** Visual gear signature used to recolor the 128x128 Paladin sprite live as items are equipped. */
  get isoPaladinLook(): IsoPaladinLook {
    const classId = this.classDef.id;
    const eq = this.equipment;
    const wep = this.equippedItem;
    const wepVariant =
      wep.id === 'starter-dagger' && wep.rarity === 'common'
        ? undefined
        : itemIconVariant(wep, classId);
    return {
      helmet: eq.helmet ? itemIconVariant(eq.helmet, classId) : undefined,
      chest: eq.chest ? itemIconVariant(eq.chest, classId) : undefined,
      gloves: eq.gloves ? itemIconVariant(eq.gloves, classId) : undefined,
      boots: eq.boots ? itemIconVariant(eq.boots, classId) : undefined,
      weapon: wepVariant,
      weaponRarity: wep.rarity,
    };
  }

  /** Index (0..6) of the Paladin's modular 3D Holdout weapon mesh layer. */
  get paladinWeaponLayerIndex(): number {
    const wep = this.equippedItem;
    const raw = wep.id === 'starter-dagger' && wep.rarity === 'common' ? 0 : itemIconVariant(wep, this.classDef.id);
    return Math.max(0, Math.min(IsoPaladinGearLayers.weapons.length - 1, raw));
  }

  /** Index (0..5) of the Paladin's modular 3D Holdout helmet mesh layer, or undefined when bare-headed. */
  get paladinHelmetLayerIndex(): number | undefined {
    const helm = this.equipment.helmet;
    if (!helm) return undefined;
    const raw = itemIconVariant(helm, this.classDef.id);
    return Math.max(0, Math.min(IsoPaladinGearLayers.helmets.length - 1, raw));
  }

  /** Weapon visual theme (blade tint, slash VFX color, optional enchant glow) for the currently held weapon. */
  get equippedWeaponTheme(): WeaponVisualTheme {
    const wep = this.equippedItem;
    const idx = wep.id === 'starter-dagger' && wep.rarity === 'common' ? 0 : itemIconVariant(wep, this.classDef.id);
    return weaponThemeFor(this.classDef.id, idx);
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
    return (this.talentRanks.offense >= 3 ? 0.15 : 0) + this.affixValue('attackSpeed') / 100 + this.zoneAtkBonus;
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
    // Diminishing returns; the constant grows with the floor, so armor only protects as well
    // as it did if it keeps pace with the depth (found or Deepened) - old armor fades out.
    const armorReduction = armor / (armor + ARMOR_CONSTANT * depthMultiplier(this.depth));
    // Only heavily invested (crafted) armor gets past ~75%; the cap leaves room for that payoff.
    return Math.min(MAX_DAMAGE_REDUCTION, bonus + armorReduction);
  }

  get moveSpeedBonus(): number {
    let bonus = 0;
    if (this.talentRanks.utility >= 1) bonus += 0.15;
    if (this.talentRanks.utility >= 4) bonus += 0.15;
    // Same soft-cap rationale as bonusDamagePercent above: +0.20 ceiling instead of forever.
    bonus += Math.min(10, Math.max(0, this.talentRanks.utility - 4)) * 0.02;
    return bonus + this.affixValue('moveSpeed') / 100 + this.speedToggleBonus + this.zoneMoveBonus;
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

  /** Ability points still needed to max every rank and buy every perk (3 per ability). Q's
   * starting rank is free, so a Paladin needs 23 in total and is fully maxed at level 24. */
  abilitySinkRemaining(): number {
    const hasPerks = !!SKILL_TREES[this.classDef.id];
    let left = 0;
    for (const slot of ['Q', 'W', 'E', 'R'] as AbilitySlot[]) {
      left += MAX_ABILITY_RANK - this.abilityRanks[slot];
      if (hasPerks) left += 3 - this.skillNodeCount(slot);
    }
    return left;
  }

  /** True when a spare ability point could buy a perk (not counting free keystone swaps) on this ability. */
  canBuyPerk(slot: AbilitySlot): boolean {
    if (this.abilityPoints <= 0 || !SKILL_TREES[this.classDef.id]) return false;
    const n = this.skillNodes[slot];
    return (['n1', 'n2', 'a', 'b'] as SkillNodeId[]).some(
      (id) => !((id === 'a' || id === 'b') && n.key !== null) && this.canSpendSkillNode(slot, id),
    );
  }

  hasNode(slot: AbilitySlot, id: SkillNodeId): boolean {
    const n = this.skillNodes[slot];
    return id === 'n1' ? n.n1 : id === 'n2' ? n.n2 : n.key === id;
  }

  /** How many of this ability's 3 perks (two modifiers + one keystone) are taken. */
  skillNodeCount(slot: AbilitySlot): number {
    const n = this.skillNodes[slot];
    return (n.n1 ? 1 : 0) + (n.n2 ? 1 : 0) + (n.key ? 1 : 0);
  }

  /** Why a skill node can't be taken right now (rank / order), or null if it only needs a point. */
  skillNodeLock(slot: AbilitySlot, id: SkillNodeId): string | null {
    const name = this.classDef.abilities.find((a) => a.slot === slot)?.name ?? slot;
    const need = SKILL_NODE_MIN_RANK[id];
    if (this.abilityRanks[slot] < need) return `Needs ${name} rank ${need}`;
    if (id === 'n2' && !this.skillNodes[slot].n1) return 'Needs the first perk';
    if ((id === 'a' || id === 'b') && !this.skillNodes[slot].n2) return 'Needs the second perk';
    return null;
  }

  canSpendSkillNode(slot: AbilitySlot, id: SkillNodeId): boolean {
    if (!SKILL_TREES[this.classDef.id]) return false;
    if (this.skillNodeLock(slot, id) !== null || this.hasNode(slot, id)) return false;
    // Switching an already-chosen keystone is free; every other perk costs an ability point.
    if ((id === 'a' || id === 'b') && this.skillNodes[slot].key !== null) return true;
    return this.abilityPoints > 0;
  }

  spendSkillNode(slot: AbilitySlot, id: SkillNodeId): boolean {
    if (!this.canSpendSkillNode(slot, id)) return false;
    const n = this.skillNodes[slot];
    if (id === 'n1' || id === 'n2') {
      n[id] = true;
      this.abilityPoints--;
    } else {
      if (n.key === null) this.abilityPoints--;
      n.key = id;
    }
    return true;
  }

  /** Effective cooldown (seconds) of an ability at its current rank, after talent nodes and cooldown reduction. */
  abilityCooldown(slot: AbilitySlot): number {
    const def = this.classDef.abilities.find((a) => a.slot === slot);
    if (!def) return 0;
    const rank = this.abilityRanks[slot];
    let base = def.ranks && rank > 0 ? def.ranks[rank - 1].cooldown : def.cooldown;
    if (slot === 'Q' && this.hasNode('Q', 'n1')) base -= 0.5;
    if (slot === 'R' && this.hasNode('R', 'b')) base -= 4;
    return Math.max(0.5, base) * (1 - this.cooldownReduction);
  }

  getAbilityCooldownRatio(slot: AbilitySlot): number {
    if (!this.classDef.abilities.some((a) => a.slot === slot)) return 0;
    return Math.min(1, this.abilityCooldownTimers[slot] / this.abilityCooldown(slot));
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

    this.mapRef = map;
    this.updateZones(dt, enemies);

    if (this.attackTarget && !this.attackTarget.isAlive) this.attackTarget = null;

    const rawMove = input.getMoveVector();
    let move = { x: 0, y: 0 };
    const manualMove = rawMove.x !== 0 || rawMove.y !== 0;
    if (manualMove) {
      // Rotate screen-space WASD/joystick input by 45 deg into 2:1 isometric world coordinates
      const wc = rawMove.x + rawMove.y;
      const wr = rawMove.y - rawMove.x;
      const len = Math.hypot(wc, wr) || 1;
      move = { x: wc / len, y: wr / len };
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
    const isoScreenX = this.facing.x - this.facing.y;
    const isoScreenY = this.facing.x + this.facing.y;
    if (Math.abs(isoScreenX) > 0.08) this.facingLeft = isoScreenX < 0;
    if (Math.hypot(isoScreenX, isoScreenY) > 0.05) {
      // Map (isoScreenX, isoScreenY) cleanly to 8 octants (0:S..7:SE) with small hysteresis
      const ang = Math.atan2(isoScreenY, isoScreenX);
      const rawOct = (((ang - Math.PI / 2) / (Math.PI / 4)) % 8 + 8) % 8;
      const curCenter = this.dirIndex8;
      let delta = rawOct - curCenter;
      if (delta > 4) delta -= 8;
      if (delta < -4) delta += 8;
      if (Math.abs(delta) > 0.58) {
        this.dirIndex8 = Math.round(rawOct) % 8;
      }
    }

    const prevCol = this.col;
    const prevRow = this.row;
    const sprintMultiplier = input.isSprintHeld() ? 2 : 1;
    const step = BASE_SPEED * (1 + this.moveSpeedBonus) * sprintMultiplier * dt;
    const nextCol = this.col + move.x * step;
    const nextRow = this.row + move.y * step;

    if (map.isWalkable(Math.round(nextCol), Math.round(this.row))) this.col = nextCol;
    if (map.isWalkable(Math.round(this.col), Math.round(nextRow))) this.row = nextRow;

    // Distance-synced stride progression (zero foot-sliding at any move speed!) + footstep FX triggers
    const movedDist = Math.hypot(this.col - prevCol, this.row - prevRow);
    const strideLen = this.isBlocking ? 1.15 : 1.45;
    if (this.isMoving) {
      this.walkDistance += movedDist > 0.0005 ? movedDist : step * 0.35;
      const phase = (this.walkDistance / strideLen) % 1;
      const crossedRight = this.lastStridePhase < 0.25 && phase >= 0.25;
      const crossedLeft = this.lastStridePhase < 0.75 && phase >= 0.75;
      if ((crossedRight || crossedLeft) && movedDist > 0.0005) {
        this.onFootstep?.(this.col, this.row, move.x, move.y, this.isBlocking);
      }
      this.lastStridePhase = phase;
    } else if (this.wasMoving) {
      this.stopSquashTimer = 0.11;
    }
    this.wasMoving = this.isMoving;
    this.stopSquashTimer = Math.max(0, this.stopSquashTimer - dt);
    const targetLean = this.isMoving ? Math.max(-1, Math.min(1, isoScreenX)) * (sprintMultiplier > 1 ? 1.35 : 1) : 0;
    this.smoothLeanX += (targetLean - this.smoothLeanX) * (1 - Math.exp(-dt * 12));

    this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    this.attackFlashTimer = Math.max(0, this.attackFlashTimer - dt);
    const guardWasUp = this.guardTimer > 0;
    this.guardTimer = Math.max(0, this.guardTimer - dt);
    if (guardWasUp && this.guardTimer === 0) this.endGuard(enemies, onDamageDealt);
    this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    this.abilityRingTimer = Math.max(0, this.abilityRingTimer - dt);
    this.speedToggleCooldownTimer = Math.max(0, this.speedToggleCooldownTimer - dt);
    this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);
    this.animTimer += dt;
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    this.spinTimer = Math.max(0, this.spinTimer - dt);
    this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.guardTimer > 0) this.guardAge += dt;
    for (const rp of this.domeRipples) rp.age += dt;
    this.domeRipples = this.domeRipples.filter((rp) => rp.age < DOME_RIPPLE_LIFE);
    this.updateWeaponPose(dt);
    for (const slot of ABILITY_SLOTS) {
      this.abilityCooldownTimers[slot] = Math.max(0, this.abilityCooldownTimers[slot] - dt);
    }
    const kbDecay = Math.max(0, 1 - dt * 10);
    this.knockbackX *= kbDecay;
    this.knockbackY *= kbDecay;

    // +100% attack speed = twice as fast. (Was "cooldown * (1 - bonus)", which hit zero at +100% and
    // attacked every frame - the cause of bosses melting in seconds and late-game slowdowns.)
    const effectiveAttackCooldown = ATTACK_COOLDOWN / (1 + Math.max(0, this.attackSpeedBonus));
    const manualAttackPressed = input.consumeAttackPressed();
    const inRangeOfClickTarget =
      !!this.attackTarget &&
      Math.hypot(this.attackTarget.col - this.col, this.attackTarget.row - this.row) <= ATTACK_RANGE;
    if ((manualAttackPressed || inRangeOfClickTarget) && this.attackCooldownTimer === 0) {
      SFX.swing();
      this.performAttack(enemies, onDamageDealt);
      this.attackCooldownTimer = effectiveAttackCooldown;
      this.attackFlashTimer = 0.12;
      if (this.hasMeleeVfx) this.startSwing();
    }

    for (const slot of ABILITY_SLOTS) {
      if (!input.wasAbilityPressed(slot)) continue;
      if (this.abilityRanks[slot] <= 0) continue; // not unlocked yet
      if (this.abilityCooldownTimers[slot] > 0) continue;
      const def = this.classDef.abilities.find((a) => a.slot === slot);
      if (!def) continue;
      this.cooldownRefund = 0;
      this.casting = true;
      this.performAbility(slot, enemies, map, onDamageDealt, onSpawnProjectile);
      this.casting = false;
      this.abilityCooldownTimers[slot] = Math.max(0, this.abilityCooldown(slot) - this.cooldownRefund);
    }
  }

  private get hasMeleeVfx(): boolean {
    return !!this.vfx && this.classDef.id === 'paladin';
  }

  private get facingAngle(): number {
    return Math.atan2(
      (this.facing.x + this.facing.y) * ISO_HALF_H,
      (this.facing.x - this.facing.y) * ISO_HALF_W,
    );
  }

  private get isoPaladinAtlasPose(): { clip: PaladinClipId; sheet: IsoDirSheet; frame: number; dirRow: number } | null {
    const ready = (s: IsoDirSheet) => s.image.complete && s.image.naturalWidth > 0;
    if (!ready(IsoPaladinAtlas.run) || !ready(IsoPaladinAtlas.idle)) return null;
    if (this.hurtFlashTimer > 0 && ready(IsoPaladinAtlas.hit)) {
      const p = 1 - this.hurtFlashTimer / 0.15;
      const frame = Math.min(IsoPaladinAtlas.hit.frames - 1, Math.floor(p * IsoPaladinAtlas.hit.frames));
      return { clip: 'hit', sheet: IsoPaladinAtlas.hit, frame, dirRow: this.dirIndex8 };
    }
    if (this.spinTimer > 0 && ready(IsoPaladinAtlas.attack)) {
      const p = 1 - this.spinTimer / SPIN_TIME;
      const spinRow = (this.dirIndex8 + Math.floor(p * 8)) % 8;
      const frame = Math.min(IsoPaladinAtlas.attack.frames - 1, 3 + Math.floor(p * 4));
      return { clip: 'attack', sheet: IsoPaladinAtlas.attack, frame, dirRow: spinRow };
    }
    if (this.swingTimer > 0 && ready(IsoPaladinAtlas.attack)) {
      const p = 1 - this.swingTimer / SWING_TIME;
      const frame = Math.min(IsoPaladinAtlas.attack.frames - 1, Math.floor(p * IsoPaladinAtlas.attack.frames));
      return { clip: 'attack', sheet: IsoPaladinAtlas.attack, frame, dirRow: this.dirIndex8 };
    }
    if (this.isBlocking) {
      if (this.isMoving && ready(IsoPaladinAtlas.guardWalk)) {
        const phase = (this.walkDistance / 1.15) % 1;
        return {
          clip: 'guardWalk',
          sheet: IsoPaladinAtlas.guardWalk,
          frame: Math.floor(phase * IsoPaladinAtlas.guardWalk.frames) % IsoPaladinAtlas.guardWalk.frames,
          dirRow: this.dirIndex8,
        };
      }
      if (ready(IsoPaladinAtlas.guard)) {
        return {
          clip: 'guard',
          sheet: IsoPaladinAtlas.guard,
          frame: Math.floor(this.animTimer * 8) % IsoPaladinAtlas.guard.frames,
          dirRow: this.dirIndex8,
        };
      }
    }
    if (this.isMoving) {
      const phase = (this.walkDistance / 1.45) % 1;
      return {
        clip: 'run',
        sheet: IsoPaladinAtlas.run,
        frame: Math.floor(phase * IsoPaladinAtlas.run.frames) % IsoPaladinAtlas.run.frames,
        dirRow: this.dirIndex8,
      };
    }
    return {
      clip: 'idle',
      sheet: IsoPaladinAtlas.idle,
      frame: Math.floor(this.animTimer * 10) % IsoPaladinAtlas.idle.frames,
      dirRow: this.dirIndex8,
    };
  }

  private get isoPaladinFrame(): HTMLImageElement {
    if (this.hurtFlashTimer > 0) return IsoPaladin.hit;
    if (this.swingTimer > 0) {
      const progress = 1 - this.swingTimer / SWING_TIME;
      return progress < 0.35 ? IsoPaladin.attack[0] : IsoPaladin.attack[1];
    }
    if (this.spinTimer > 0) return IsoPaladin.attack[1];
    if (this.isBlocking) {
      if (this.isMoving) {
        const list = IsoPaladin.guardWalk;
        return list[Math.floor(this.walkTimer / 0.12) % list.length];
      }
      const list = IsoPaladin.guardIdle;
      return list[Math.floor(this.animTimer / 0.32) % list.length];
    }
    if (this.isMoving) {
      const list = IsoPaladin.run;
      return list[Math.floor(this.walkTimer / 0.105) % list.length];
    }
    const list = IsoPaladin.idle;
    return list[Math.floor(this.animTimer / 0.32) % list.length];
  }

  private startSwing() {
    this.swingDir = -this.swingDir;
    this.swingStart = this.facingAngle - this.swingDir * SWING_HALF_ARC;
    this.swingTimer = SWING_TIME;
    this.vfx?.slash({
      col: this.col,
      row: this.row,
      dy: HERO_BODY_DY,
      start: this.swingStart,
      sweep: this.swingDir * SWING_HALF_ARC * 2,
      radius: 66,
      thickness: 28,
      duration: SWING_TIME,
      fade: 0.14,
      isoFlatten: 0.62,
      palette: this.equippedWeaponTheme.slashTheme,
    });
  }

  /** Picks where the held weapon points this frame: exact during a swing/spin, otherwise eased
   * toward a resting pose (idle sway, run bob, lowered while the shield is up). */
  private updateWeaponPose(dt: number) {
    const side = this.facing.x < -0.1 ? -1 : 1;
    if (this.spinTimer > 0) {
      const t = 1 - this.spinTimer / SPIN_TIME;
      this.weaponAngle = this.spinStart + this.spinDir * TAU * easeOutCubic(t);
      this.weaponCentered = 1;
      return;
    }
    if (this.swingTimer > 0) {
      const t = 1 - this.swingTimer / SWING_TIME;
      this.weaponAngle = this.swingStart + this.swingDir * SWING_HALF_ARC * 2 * easeOutCubic(t);
      this.weaponCentered = 1;
      return;
    }
    let target: number;
    if (this.guardVfx && this.isBlocking) {
      target = Math.PI / 2 - side * 0.6;
    } else {
      const sway = Math.sin(this.animTimer * 2.2) * 0.07 + (this.isMoving ? Math.sin(this.walkTimer * 10) * 0.14 : 0);
      target = -Math.PI / 2 + side * 0.45 + sway;
    }
    const k = 1 - Math.exp(-dt * 18);
    this.weaponAngle += shortestAngleDiff(this.weaponAngle, target) * k;
    this.weaponCentered += (0 - this.weaponCentered) * k;
  }

  /** Recolored frames for the current appearance + equipped helmet/chest/boots (cached; only rebuilt when that key changes). */
  get heroFrames(): HeroFrameSet {
    return getHeroFrames(this.appearance, heroGearFromEquipment(this.equipment, this.classDef.id));
  }

  private get currentFrame(): HTMLCanvasElement {
    const state = this.hurtFlashTimer > 0 ? 'hit' : this.isMoving ? 'run' : 'idle';
    return heroFrame(this.heroFrames, state, this.animTimer);
  }

  private startSpin(radiusTiles: number, palette: 'silver' | 'crimson' = 'silver') {
    this.spinDir = -this.swingDir;
    this.swingDir = this.spinDir;
    this.spinStart = this.facingAngle;
    this.spinTimer = SPIN_TIME;
    const isoRadius = radiusTiles * ISO_HALF_W * Math.SQRT2;
    this.spinRadiusPx = isoRadius;
    this.swingTimer = 0;
    const activePalette = palette === 'crimson' ? 'crimson' : this.equippedWeaponTheme.slashTheme;
    this.vfx?.slash({
      col: this.col,
      row: this.row,
      dy: SPIN_DY,
      start: this.spinStart,
      sweep: this.spinDir * TAU,
      radius: isoRadius,
      thickness: palette === 'crimson' ? 54 : 46,
      duration: SPIN_TIME,
      fade: 0.22,
      isoFlatten: 0.54,
      palette: activePalette,
    });
    this.vfx?.cleaveWave(this.col, this.row, radiusTiles, SPIN_DY, activePalette);
    this.vfx?.cleaveScorch(this.col, this.row, radiusTiles, activePalette, palette === 'crimson' ? 1.7 : 1.35);
    this.vfx?.shake(palette === 'crimson' ? 4.8 : 3.4, 0.13);
  }

  /** Cleave sparks, staggered by the enemy's isometric screen angle so they pop as the sweep reaches them. */
  private cleaveHitVfx(enemy: Enemy, isCrit: boolean) {
    const dx = enemy.col - this.col;
    const dy = enemy.row - this.row;
    const angle = Math.atan2((dx + dy) * ISO_HALF_H, (dx - dy) * ISO_HALF_W);
    const swept = ((((angle - this.spinStart) * this.spinDir) % TAU) + TAU) % TAU;
    this.meleeHitVfx(enemy, isCrit, easeOutCubicInverse(swept / TAU) * SPIN_TIME, 0.04, 0.08);
  }

  /** Charge: 8-dir pale-gold afterimages, forward Aegis shockwave cone + parted dust wake, speed lines, and ground-crack shield bash on arrival. */
  private chargeVfx(fromCol: number, fromRow: number, rank: number) {
    const vfx = this.vfx;
    if (!vfx) return;
    this.dashFrom = { col: fromCol, row: fromRow };
    this.dashTimer = DASH_RENDER_TIME;
    const dx = this.col - fromCol;
    const dy = this.row - fromRow;
    const dist = Math.hypot(dx, dy);
    const dirX = dist > 0.01 ? dx / dist : this.facing.x;
    const dirY = dist > 0.01 ? dy / dist : this.facing.y;
    vfx.dust(fromCol, fromRow, dirX, dirY);
    if (dist < 0.3) return;
    vfx.speedStreaks(fromCol, fromRow, dirX, dirY, dist);
    vfx.chargeCone(fromCol, fromRow, this.col, this.row, DASH_RENDER_TIME, rank);

    const useIsoPaladin = this.classDef.id === 'paladin';
    const atlasSheet = useIsoPaladin && IsoPaladinAtlas.guardWalk.image.complete && IsoPaladinAtlas.guardWalk.image.naturalWidth > 0
      ? IsoPaladinAtlas.guardWalk
      : null;
    const img: HTMLImageElement | HTMLCanvasElement = atlasSheet
      ? atlasSheet.image
      : useIsoPaladin
        ? this.isoPaladinFrame
        : this.currentFrame;
    const flip = atlasSheet ? false : this.facingLeft;
    const ghostW = atlasSheet ? 96 : useIsoPaladin ? 86 : SPRITE_WIDTH;
    const ghostH = atlasSheet ? 96 : useIsoPaladin ? 86 : SPRITE_HEIGHT;
    const dirRow = this.dirIndex8;
    const ghosts = [5, 7, 9][rank - 1] ?? 5;
    const ghostColor = ['rgba(255,226,140,0.85)', 'rgba(255,205,70,0.92)', 'rgba(255,250,225,0.95)'][rank - 1] ?? 'rgba(255,226,140,0.85)';
    for (let i = 0; i < ghosts; i++) {
      const f = i / ghosts;
      const col = fromCol + dx * f;
      const row = fromRow + dy * f;
      const atlasFrame = atlasSheet ? Math.floor(f * atlasSheet.frames) % atlasSheet.frames : 0;
      vfx.later(DASH_RENDER_TIME * easeOutCubicInverse(f), () => {
        vfx.ghost({
          col,
          row,
          img,
          flip,
          w: ghostW,
          h: ghostH,
          sx: atlasSheet ? atlasFrame * atlasSheet.frameW : undefined,
          sy: atlasSheet ? dirRow * atlasSheet.frameH : undefined,
          sw: atlasSheet?.frameW,
          sh: atlasSheet?.frameH,
          feetDy: GROUND_OFFSET,
          color: ghostColor,
          alpha: 0.58,
          life: 0.2 + i * 0.03,
        });
      });
    }
    const endCol = this.col;
    const endRow = this.row;
    vfx.later(DASH_RENDER_TIME, () => {
      SFX.shieldSlam();
      vfx.shieldBash(endCol, endRow, dirX, dirY, [1, 1.3, 1.6][rank - 1] ?? 1);
      vfx.groundCrack(endCol, endRow, 1.25 + rank * 0.25, 1.15, rank >= 3 ? [255, 232, 130] : [135, 220, 255]);
      vfx.shake([3.5, 4.5, 6.2][rank - 1] ?? 3.5, 0.12);
    });
  }

  private consecrationVfx(radiusTiles: number, stats: Record<string, number>) {
    const vfx = this.vfx;
    if (!vfx) return;
    vfx.glyph(this.col, this.row, radiusTiles);
    vfx.groundCrack(this.col, this.row, radiusTiles * 0.62, 1.0, [255, 232, 145]);
    vfx.pillar(this.col, this.row, stats.pillar ?? 1);
    vfx.motes(this.col, this.row, radiusTiles, 1.25, (stats.motes ?? 1) * 1.15);
    vfx.tint(255, 205, 120, stats.tint ?? 0.16, 0.7);
    vfx.shake(stats.shake ?? 6, 0.25);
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
        if (this.hasMeleeVfx) this.meleeHitVfx(enemy, isCrit, SWING_TIME * 0.35, 0.05, 0.1);
        hitEnemies.add(enemy);
        if (isCrit && hasChainLightning) {
          this.chainLightning(enemy, enemies, hitEnemies, amount, onDamageDealt);
        }
      }
    }
  }

  /** Sparks + hit-stop + crit shake on an enemy struck by a melee swing, after `delay` seconds so
   * they land where the weapon visibly is rather than at the start of the swing. */
  private meleeHitVfx(enemy: Enemy, isCrit: boolean, delay: number, stop: number, critStop: number) {
    const vfx = this.vfx;
    if (!vfx) return;
    const angle = Math.atan2(enemy.row - this.row, enemy.col - this.col);
    const col = enemy.col;
    const row = enemy.row;
    vfx.later(delay, () => {
      vfx.impact(col, row, ENEMY_BODY_DY, angle, isCrit);
      vfx.requestHitStop(isCrit ? critStop : stop);
      if (isCrit) vfx.shake(3, 0.1);
    });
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
    const cfg = this.guardCfg;
    if (cfg && cfg.reflect > 0 && this.isBlocking) {
      const reflected = Math.max(1, Math.round(attacker.damage * cfg.reflect));
      attacker.takeDamage(reflected, this.col, this.row);
      this.softHit?.(attacker.col, attacker.row, reflected, '#ffe082');
      this.vfx?.impact(attacker.col, attacker.row, ENEMY_BODY_DY, Math.atan2(attacker.row - this.row, attacker.col - this.col), false);
      if (cfg.knockAttacker && this.mapRef) attacker.pushFrom(this.col, this.row, 1, this.mapRef);
    }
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
    if (def.ranks) {
      this.performRanked(slot, def, enemies, map, onDamageDealt);
      return;
    }
    const rank = this.abilityRanks[slot];
    const effect = def.effect;

    switch (effect.shape) {
      case 'ranked':
        break;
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
        this.guardAge = 0;
        this.guardVfx = false;
        this.guardCfg = null;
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
          this.heal(this.maxHealth * (effect.baseHealPercent + (rank - 1) * (effect.perRankHealPercent ?? 0)));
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

  private later(delay: number, fn: () => void) {
    if (this.vfx) this.vfx.later(delay, fn);
    else fn();
  }

  /** Shortens the cooldown of the ability being cast (applied after the cast) or, from a delayed effect, the running cooldown. */
  private refundCooldown(slot: AbilitySlot, seconds: number) {
    if (this.casting) this.cooldownRefund += seconds;
    else this.abilityCooldownTimers[slot] = Math.max(0, this.abilityCooldownTimers[slot] - seconds);
  }

  /** Executor for abilities defined by a per-rank table (Paladin today): rank stats plus talent-node modifiers. */
  private performRanked(slot: AbilitySlot, def: AbilityDef, enemies: Enemy[], map: TileMap, onDamageDealt?: DamageHook) {
    if (def.effect.shape !== 'ranked') return;
    const rank = this.abilityRanks[slot];
    const rankDef: RankDef = def.ranks![rank - 1];
    switch (def.effect.kind) {
      case 'dash':
        this.performCharge(slot, rank, rankDef.stats, enemies, map, onDamageDealt);
        break;
      case 'guard':
        this.performShieldWall(rank, rankDef.stats);
        break;
      case 'nova':
        if (def.vfx === 'cleave') this.performCleave(slot, rank, rankDef.stats, enemies, map, onDamageDealt);
        else this.performConsecration(rank, rankDef.stats, enemies, onDamageDealt);
        break;
    }
  }

  /** Charge: dash toward the cursor (stopping on it if closer than max range), hurting enemies in the lane, stunning on arrival and leaving a holy trail. */
  private performCharge(
    slot: AbilitySlot,
    rank: number,
    stats: Record<string, number>,
    enemies: Enemy[],
    map: TileMap,
    onDamageDealt?: DamageHook,
  ) {
    const fromCol = this.col;
    const fromRow = this.row;
    const maxDistance = stats.distance + (this.hasNode('Q', 'n1') ? 1 : 0);
    SFX.whoosh();
    let dashDistance = maxDistance;
    if (this.aimPoint) {
      const ax = this.aimPoint.col - this.col;
      const ay = this.aimPoint.row - this.row;
      const aimDist = Math.hypot(ax, ay);
      if (aimDist > 0.3) {
        this.facing = { x: ax / aimDist, y: ay / aimDist };
        dashDistance = Math.min(maxDistance, Math.max(aimDist, 1));
      }
    }
    this.performDash(map, dashDistance);
    this.invulnerableTimer = stats.invuln;
    const endCol = this.col;
    const endRow = this.row;
    const travelled = Math.hypot(endCol - fromCol, endRow - fromRow);

    const relentless = this.hasNode('Q', 'b');
    if (travelled > 0.3) {
      for (const enemy of enemies) {
        if (!enemy.isAlive) continue;
        if (distToSegment(enemy.col, enemy.row, fromCol, fromRow, endCol, endRow) > 0.8) continue;
        const { amount, isCrit } = this.rollDamage();
        const hit = Math.max(1, Math.round(amount * stats.pathDmg));
        enemy.takeDamage(hit, fromCol, fromRow);
        this.applyLifesteal(hit);
        SFX.hit(isCrit);
        onDamageDealt?.(enemy.col, enemy.row, hit, isCrit);
        const along = Math.hypot(enemy.col - fromCol, enemy.row - fromRow) / travelled;
        if (this.hasMeleeVfx) this.meleeHitVfx(enemy, isCrit, DASH_RENDER_TIME * Math.min(1, along), 0.03, 0.06);
        if (!enemy.isAlive && relentless) this.refundCooldown(slot, Infinity);
      }
    }

    const stunRadius = (stats.stunRadius ?? 0) * (this.hasNode('Q', 'n2') ? 1.5 : 1);
    if (stats.stunTime && stunRadius > 0) {
      const crashing = this.hasNode('Q', 'n2');
      for (const enemy of enemies) {
        if (!enemy.isAlive) continue;
        if (Math.hypot(enemy.col - endCol, enemy.row - endRow) > stunRadius) continue;
        if (crashing) {
          const { amount, isCrit } = this.rollDamage();
          enemy.takeDamage(amount, endCol, endRow);
          this.applyLifesteal(amount);
          SFX.hit(isCrit);
          onDamageDealt?.(enemy.col, enemy.row, amount, isCrit);
        }
        enemy.applyStun(stats.stunTime);
      }
      this.later(DASH_RENDER_TIME, () => this.vfx?.ring(endCol, endRow, stunRadius, 0.3));
    }

    if (stats.trailTime && travelled > 0.3) {
      const blazer = this.hasNode('Q', 'a');
      const time = stats.trailTime * (blazer ? 2 : 1);
      this.addZone({
        kind: 'trail',
        col: fromCol,
        row: fromRow,
        col2: endCol,
        row2: endRow,
        radius: 0.7,
        life: time,
        maxLife: time,
        tickEvery: 0,
        tickTimer: 0,
        dmgMult: 0,
        healPct: 0,
        slowMult: 1 - (stats.trailSlow ?? 0),
        playerMoveBonus: blazer ? 0.4 : (stats.trailSpeed ?? 0),
        playerAttackSpeedBonus: 0,
        detonateMult: 0,
        rank,
      });
    }

    if (this.vfx) this.chargeVfx(fromCol, fromRow, rank);
    else this.abilityRingTimer = 0.25;
  }

  private performShieldWall(rank: number, stats: Record<string, number>) {
    SFX.block();
    this.guardTimer = stats.duration + (this.hasNode('W', 'n1') ? 0.5 : 0);
    this.guardAge = 0;
    this.guardVfx = !!this.vfx;
    this.guardReduction = stats.reduction;
    this.guardRank = rank;
    const burstRadius = stats.burstRadius ? stats.burstRadius + (this.hasNode('W', 'a') ? 1 : 0) : 0;
    this.guardCfg = {
      reflect: stats.reflect ?? 0,
      knockAttacker: this.hasNode('W', 'n2'),
      shockRadius: stats.shockRadius ?? 0,
      burstRadius,
      burstStun: this.hasNode('W', 'a') ? 1 : 0,
      burstDmg: stats.burstDmg ?? 0,
      burstStored: stats.burstStored ?? 0,
      secondWind: this.hasNode('W', 'b'),
      domeScale: stats.domeScale ?? 1,
      stored: 0,
      healed: 0,
    };
  }

  /** Called the frame Shield Wall runs out: crystalline shard shatter (all ranks) + shockwave knockback (rank 2) or stored-damage detonation (rank 3). */
  private endGuard(enemies: Enemy[], onDamageDealt?: DamageHook) {
    const cfg = this.guardCfg;
    this.guardCfg = null;
    if (!cfg) return;
    const vfx = this.vfx;
    SFX.shieldShatter(cfg.burstRadius > 0);
    vfx?.shieldShatter(this.col, this.row, DOME_RADIUS * (cfg.domeScale ?? 1), this.guardRank, cfg.burstRadius > 0);
    if (cfg.burstRadius > 0) {
      for (const enemy of enemies) {
        if (!enemy.isAlive) continue;
        if (Math.hypot(enemy.col - this.col, enemy.row - this.row) > cfg.burstRadius) continue;
        const { amount, isCrit } = this.rollDamage();
        const hit = Math.max(1, Math.round(amount * cfg.burstDmg + cfg.stored * cfg.burstStored));
        enemy.takeDamage(hit, this.col, this.row);
        this.applyLifesteal(hit);
        SFX.hit(isCrit);
        onDamageDealt?.(enemy.col, enemy.row, hit, isCrit);
        if (cfg.burstStun > 0) enemy.applyStun(cfg.burstStun);
      }
      vfx?.glyph(this.col, this.row, cfg.burstRadius, 0.9);
      vfx?.groundCrack(this.col, this.row, cfg.burstRadius * 0.72, 1.15, [255, 238, 150]);
      vfx?.ring(this.col, this.row, cfg.burstRadius, 0.35, [255, 250, 225]);
      vfx?.shake(5, 0.2);
    } else if (cfg.shockRadius > 0 && this.mapRef) {
      for (const enemy of enemies) {
        if (!enemy.isAlive) continue;
        if (Math.hypot(enemy.col - this.col, enemy.row - this.row) > cfg.shockRadius) continue;
        enemy.pushFrom(this.col, this.row, 1.5, this.mapRef);
      }
      vfx?.ring(this.col, this.row, cfg.shockRadius, 0.3, [150, 190, 255]);
      vfx?.shake(3, 0.12);
    }
  }

  /** Cleave: optional pull-in, then 1 or 2 full-circle sweeps; rank 3 makes hits bleed. */
  private performCleave(
    slot: AbilitySlot,
    rank: number,
    stats: Record<string, number>,
    enemies: Enemy[],
    map: TileMap,
    onDamageDealt?: DamageHook,
  ) {
    const radius = stats.radius;
    SFX.swingHeavy();
    const pullRange = stats.pullRange ? stats.pullRange + (this.hasNode('E', 'n2') ? 1 : 0) : 0;
    if (pullRange > 0) {
      let pulled = false;
      for (const enemy of enemies) {
        if (!enemy.isAlive) continue;
        if (Math.hypot(enemy.col - this.col, enemy.row - this.row) > pullRange) continue;
        enemy.pullToward(this.col, this.row, stats.pullTo, map);
        if (this.hasNode('E', 'n2')) enemy.applySlow(0.6, 2);
        pulled = true;
      }
      if (pulled || this.vfx) this.vfx?.inwardStreaks(this.col, this.row, pullRange, SPIN_DY, rank >= 3 ? 8 : 6);
    }
    this.startSpin(radius, 'silver');
    this.cleaveSweep(slot, stats, enemies, onDamageDealt, stats.sweeps <= 1);
    if (stats.sweeps >= 2) {
      this.later(SPIN_TIME * 0.9, () => {
        SFX.swingHeavy();
        this.startSpin(radius, 'crimson');
        this.cleaveSweep(slot, stats, enemies, onDamageDealt, true);
      });
    }
  }

  private cleaveSweep(slot: AbilitySlot, stats: Record<string, number>, enemies: Enemy[], onDamageDealt: DamageHook | undefined, isLastSweep: boolean) {
    const honed = this.hasNode('E', 'n1') ? 1.2 : 1;
    const executioner = this.hasNode('E', 'a');
    const bloodletter = this.hasNode('E', 'b');
    for (const enemy of enemies) {
      if (!enemy.isAlive) continue;
      if (Math.hypot(enemy.col - this.col, enemy.row - this.row) > stats.radius) continue;
      const exec = executioner && enemy.health < enemy.maxHealth * 0.3 ? 2 : 1;
      const { amount, isCrit } = this.rollDamage();
      const hit = Math.max(1, Math.round(amount * stats.dmg * honed * exec));
      enemy.takeDamage(hit, this.col, this.row);
      this.applyLifesteal(hit);
      SFX.hit(isCrit);
      onDamageDealt?.(enemy.col, enemy.row, hit, isCrit);
      this.cleaveHitVfx(enemy, isCrit);
      if (!enemy.isAlive) {
        if (executioner) this.refundCooldown(slot, 0.5);
      } else if (stats.bleedTime && (isLastSweep || bloodletter)) {
        enemy.applyBleed(hit * (stats.bleedPct ?? 0), stats.bleedTime, bloodletter ? 0.25 : 0);
      }
    }
  }

  /** Consecration: holy blast + instant heal, then (rank 2+) a lingering Hallowed Ground zone. */
  private performConsecration(rank: number, stats: Record<string, number>, enemies: Enemy[], onDamageDealt?: DamageHook) {
    const radius = stats.radius * (this.hasNode('R', 'n1') ? 1.2 : 1);
    SFX.holyBell();
    this.consecrationVfx(radius, stats);
    for (const enemy of enemies) {
      if (!enemy.isAlive) continue;
      const dist = Math.hypot(enemy.col - this.col, enemy.row - this.row);
      if (dist > radius) continue;
      const { amount, isCrit } = this.rollDamage();
      const hit = Math.round(amount * stats.dmg);
      enemy.takeDamage(hit, this.col, this.row);
      this.applyLifesteal(hit);
      SFX.hit(isCrit);
      onDamageDealt?.(enemy.col, enemy.row, hit, isCrit);
      this.meleeHitVfx(enemy, isCrit, 0.08 + (dist / radius) * 0.2, 0.03, 0.06);
    }
    const heal = this.maxHealth * stats.heal;
    const healed = Math.min(heal, this.maxHealth - this.health);
    this.heal(heal);
    this.vfx?.healGlow(this);
    if (healed >= 1) this.vfx?.floatText(this.col, this.row - 0.9, `+${Math.round(healed)}`, '#8be9a8');

    if (stats.zoneTime) {
      const time = stats.zoneTime + (this.hasNode('R', 'n2') ? 3 : 0);
      this.addZone({
        kind: 'hallowed',
        col: this.col,
        row: this.row,
        col2: this.col,
        row2: this.row,
        radius,
        life: time,
        maxLife: time,
        tickEvery: 0.5,
        tickTimer: 0.5,
        dmgMult: stats.zoneDmg,
        healPct: stats.zoneHeal * (this.hasNode('R', 'b') ? 2 : 1),
        slowMult: 1 - (stats.zoneSlow ?? 0),
        playerMoveBonus: 0,
        playerAttackSpeedBonus: this.hasNode('R', 'n2') ? 0.25 : 0,
        detonateMult: this.hasNode('R', 'a') ? 1.5 : 0,
        rank,
      });
      this.vfx?.motes(this.col, this.row, radius, time, 0.5);
    }
  }

  private addZone(zone: GroundZone) {
    this.zones.push(zone);
    if (this.zones.length > MAX_ZONES) this.zones.shift();
  }

  /** Ticks every ground zone: damage/slow to enemies inside, heal/speed to the player inside, detonation when one fades. */
  private updateZones(dt: number, enemies: Enemy[]) {
    this.zoneMoveBonus = 0;
    this.zoneAtkBonus = 0;
    if (this.zones.length === 0) return;
    for (const z of this.zones) {
      z.life -= dt;
      if (z.life <= 0) continue;
      const playerInside = zoneContains(z, this.col, this.row);
      if (playerInside) {
        this.zoneMoveBonus = Math.max(this.zoneMoveBonus, z.playerMoveBonus);
        this.zoneAtkBonus = Math.max(this.zoneAtkBonus, z.playerAttackSpeedBonus);
      }
      if (z.slowMult < 1) {
        for (const e of enemies) {
          if (e.isAlive && zoneContains(z, e.col, e.row)) e.applySlow(z.slowMult, 0.3);
        }
      }
      if (z.tickEvery <= 0) continue;
      z.tickTimer -= dt;
      while (z.tickTimer <= 0) {
        z.tickTimer += z.tickEvery;
        if (z.dmgMult > 0) {
          for (const e of enemies) {
            if (!e.isAlive || !zoneContains(z, e.col, e.row)) continue;
            const amount = Math.max(1, Math.round(this.rollDamage().amount * z.dmgMult));
            e.takeDamage(amount, undefined, undefined, true);
            this.applyLifesteal(amount);
            this.softHit?.(e.col, e.row, amount, '#ffd27a');
          }
        }
        if (playerInside && z.healPct > 0) this.heal(this.maxHealth * z.healPct);
      }
    }
    for (const z of this.zones) {
      if (z.life <= 0 && z.detonateMult > 0) this.detonateZone(z, enemies);
    }
    this.zones = this.zones.filter((z) => z.life > 0);
  }

  private detonateZone(z: GroundZone, enemies: Enemy[]) {
    for (const e of enemies) {
      if (!e.isAlive || !zoneContains(z, e.col, e.row)) continue;
      const { amount, isCrit } = this.rollDamage();
      const hit = Math.max(1, Math.round(amount * z.detonateMult));
      e.takeDamage(hit, z.col, z.row);
      this.applyLifesteal(hit);
      this.softHit?.(e.col, e.row, hit, isCrit ? '#ff8a3d' : '#ffe9a0');
      this.vfx?.impact(e.col, e.row, ENEMY_BODY_DY, Math.atan2(e.row - z.row, e.col - z.col), isCrit);
    }
    this.vfx?.pillar(z.col, z.row, 0.92);
    this.vfx?.groundCrack(z.col, z.row, z.radius * 0.78, 1.1, [255, 220, 120]);
    this.vfx?.ring(z.col, z.row, z.radius, 0.4, [255, 240, 190]);
    this.vfx?.shake(4.5, 0.2);
    SFX.holyBell();
  }

  /** Draws ground zones on the floor; the scene calls this under the entities. */
  renderZones(ctx: CanvasRenderingContext2D, camera: Camera) {
    if (this.zones.length === 0) return;
    const time = performance.now() / 1000;
    for (const z of this.zones) renderZone(ctx, camera, z, time);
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
      this.baseMaxHealth += 12;
      this.health = this.maxHealth;
      this.baseDamage += 3;
      this.talentPoints++;
      // Ability points stop once every rank and perk is (or can be) bought - no dead points.
      if (this.abilityPoints < this.abilitySinkRemaining()) this.abilityPoints++;
      this.xpToNext = Math.round(this.xpToNext * XP_CURVE_GROWTH);
      SFX.levelUp();
      onLevelUp?.();
    }
  }

  takeDamage(amount: number, fromCol?: number, fromRow?: number) {
    if (this.invulnerableTimer > 0) return;
    const blockMult = this.isBlocking ? 1 - this.guardReduction : 1;
    const afterArmor = amount * (1 - this.damageReduction);
    const reduced = afterArmor * blockMult;
    this.health = Math.max(0, this.health - reduced);
    const cfg = this.isBlocking ? this.guardCfg : null;
    if (cfg) {
      cfg.stored += afterArmor - reduced;
      if (cfg.secondWind) {
        const room = this.maxHealth * 0.2 - cfg.healed;
        const h = Math.min(this.maxHealth * 0.02, room);
        if (h > 0) {
          this.heal(h);
          cfg.healed += h;
        }
      }
    }
    const domeUp = this.guardVfx && this.isBlocking && !!this.vfx;
    if (!domeUp) this.hurtFlashTimer = 0.15;
    if (fromCol !== undefined && fromRow !== undefined) {
      const dx = this.col - fromCol;
      const dy = this.row - fromRow;
      const sx = (dx - dy) * ISO_HALF_W;
      const sy = (dx + dy) * ISO_HALF_H;
      const sdist = Math.hypot(sx, sy) || 1;
      this.knockbackX += (sx / sdist) * 10;
      this.knockbackY += (sy / sdist) * 10;
      if (domeUp) this.domeHit(Math.atan2(-sy, -sx));
    }
    if (domeUp) SFX.blockHit();
    else SFX.playerHurt();
  }

  /** A blow landed on the Shield Wall dome at `angle` (screen angle from the player toward the attacker). */
  private domeHit(angle: number) {
    this.domeRipples.push({ angle, age: 0 });
    const reach = (DOME_RADIUS * (this.guardCfg?.domeScale ?? 1)) / TILE_SIZE;
    this.vfx?.impact(
      this.col + Math.cos(angle) * reach,
      this.row + Math.sin(angle) * reach,
      HERO_BODY_DY,
      angle,
      false,
    );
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
    this.inventory.push({ id: `item-${nextItemId++}`, tier, name, bonusDamage, affixes, rarity, mythicEffect, depth, crafts: 0, iconSeed, isNew: true });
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
    this.armorItems.push({ id: `armor-${nextItemId++}`, slot, name, armorValue, affixes, rarity, mythicEffect, depth, crafts: 0, iconSeed, isNew: true });
  }

  equip(itemId: string) {
    if (this.inventory.some((i) => i.id === itemId)) this.equippedItemId = itemId;
  }

  /** Falls back to the starter dagger; refused when it's already held or was salvaged, since a
   * weapon must always be equipped. */
  unequipWeapon(): boolean {
    if (this.equippedItemId === 'starter-dagger') return false;
    if (!this.inventory.some((i) => i.id === 'starter-dagger')) return false;
    this.equippedItemId = 'starter-dagger';
    return true;
  }

  /** Moves an equipped armor piece back into the bag; refused while the bag is full. */
  unequipArmor(slot: ArmorSlot): 'ok' | 'full' | 'empty' {
    const item = this.equipment[slot];
    if (!item) return 'empty';
    if (this.bagFull) return 'full';
    this.armorItems.push(item);
    delete this.equipment[slot];
    return 'ok';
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

  /** Is this item (weapon or armor) safe to destroy - anything not currently equipped. */
  canSalvage(itemId: string): boolean {
    if (itemId === this.equippedItemId) return false;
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
    const { scrap, essence, core } = salvageYield(rarity, weapon?.depth ?? armor?.depth ?? 1);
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
        const newMult = depthMultiplier(currentDepth);
        const ratio = newMult / itemMult;
        // Per stat: flat stats follow item power, percentage stats their own gentle curve.
        item.affixes = item.affixes.map((a) => ({
          stat: a.stat,
          value: Math.max(1, Math.round((a.value * statMult(a.stat, newMult)) / statMult(a.stat, itemMult))),
        }));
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
    item.rarity = to;
    const slot = 'slot' in item ? item.slot : undefined;
    item.name = buildItemName({
      id: item.id,
      rarity: to,
      classId: this.classDef.id,
      slot,
      iconSeed: item.iconSeed,
      affixes: item.affixes,
    });
  }

  private findItem(itemId: string): CraftItem | undefined {
    return (
      this.inventory.find((i) => i.id === itemId) ??
      this.armorItems.find((a) => a.id === itemId) ??
      Object.values(this.equipment).find((a) => a?.id === itemId)
    );
  }

  render(ctx: CanvasRenderingContext2D, camera: Camera) {
    let drawCol = this.col;
    let drawRow = this.row;
    if (this.dashFrom && this.dashTimer > 0) {
      const remaining = 1 - easeOutCubic(1 - this.dashTimer / DASH_RENDER_TIME);
      drawCol += (this.dashFrom.col - this.col) * remaining;
      drawRow += (this.dashFrom.row - this.row) * remaining;
    }
    const { x: baseX, y: baseY } = camera.worldToScreen(drawCol, drawRow);

    const useIsoPaladin = this.classDef.id === 'paladin';
    const atlasPose = useIsoPaladin ? this.isoPaladinAtlasPose : null;

    // Distance-synced stride bounce & turn lean (subtle when 3D atlas already carries full skeletal motion)
    const strideRad = (this.walkDistance / (this.isBlocking ? 1.15 : 1.45)) * TAU;
    const strideLift = this.isMoving ? Math.abs(Math.cos(strideRad)) : 0;
    const bob = atlasPose ? 0 : this.isMoving ? -strideLift * (this.isBlocking ? 2.5 : 4.0) : 0;
    const walkTilt = atlasPose
      ? this.smoothLeanX * (this.isBlocking ? 0.025 : 0.045)
      : this.isMoving
        ? Math.sin(strideRad) * (this.isBlocking ? 0.032 : 0.048)
        : 0;
    const lungeT = this.attackFlashTimer / 0.12;
    const sf = camera.worldDirToScreen(this.facing.x, this.facing.y);
    const sfLen = Math.hypot(sf.x, sf.y) || 1;
    const lungeX = (sf.x / sfLen) * lungeT * 7;
    const lungeY = (sf.y / sfLen) * lungeT * 7;
    const x = baseX + this.knockbackX + lungeX;
    const feetY = baseY + this.knockbackY + lungeY + bob + GROUND_OFFSET;
    const drawW = useIsoPaladin ? 96 : SPRITE_WIDTH;
    const drawH = useIsoPaladin ? 96 : SPRITE_HEIGHT;
    const bodyY = feetY - drawH * 0.48;

    // Ground contact shadow pulses slightly smaller at mid-stride lift and wider on foot plant
    ctx.save();
    ctx.fillStyle = 'rgba(10, 20, 12, 0.38)';
    ctx.beginPath();
    const shScale = 1 - strideLift * 0.14;
    ctx.ellipse(baseX + this.knockbackX, baseY + this.knockbackY + GROUND_OFFSET - 1, 22 * shScale, 10 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (this.attackFlashTimer > 0 && !this.hasMeleeVfx) {
      ctx.fillStyle = 'rgba(255, 224, 130, 0.55)';
      ctx.beginPath();
      ctx.arc(x, bodyY, SPRITE_WIDTH * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.abilityRingTimer > 0) {
      drawTelegraphRing(ctx, x, bodyY, SPRITE_WIDTH * 1.1, `rgba(140, 220, 255, ${this.abilityRingTimer / 0.3})`);
    }

    const shieldUp = this.isBlocking && this.guardVfx && !!this.vfx;
    if (shieldUp) {
      drawShieldDome(ctx, x, bodyY, DOME_RADIUS * (this.guardCfg?.domeScale ?? 1), {
        time: this.animTimer,
        alpha: this.guardTimer / DOME_FADE_TIME,
        scale: 0.6 + 0.4 * easeOutCubic(this.guardAge / 0.12),
        ripples: this.domeRipples,
        rank: this.guardRank,
      });
      if (this.guardCfg && this.guardCfg.burstRadius > 0) {
        ctx.save();
        ctx.font = 'bold 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#000';
        ctx.fillText(`Stored ${Math.round(this.guardCfg.stored)}`, x + 1, feetY + 19);
        ctx.fillStyle = '#ffe9a0';
        ctx.fillText(`Stored ${Math.round(this.guardCfg.stored)}`, x, feetY + 18);
        ctx.restore();
      }
    } else if (this.isBlocking) {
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

    // Subtle weapon enchant / Legendary+ shimmer around feet & weapon
    const wepTheme = this.equippedWeaponTheme;
    const rarityGlow =
      this.equippedItem.rarity === 'mythic'
        ? '215,125,255'
        : this.equippedItem.rarity === 'legendary'
          ? '255,195,90'
          : wepTheme.glowRgb;
    if (useIsoPaladin && rarityGlow) {
      const pulse = 0.5 + 0.5 * Math.sin(this.animTimer * 3.6);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gr = 30 + pulse * 6;
      const gAura = ctx.createRadialGradient(baseX + this.knockbackX, baseY + this.knockbackY + GROUND_OFFSET - 2, 2, baseX + this.knockbackX, baseY + this.knockbackY + GROUND_OFFSET - 2, gr);
      gAura.addColorStop(0, `rgba(${rarityGlow}, ${0.22 + pulse * 0.1})`);
      gAura.addColorStop(1, `rgba(${rarityGlow}, 0)`);
      ctx.fillStyle = gAura;
      ctx.beginPath();
      ctx.ellipse(baseX + this.knockbackX, baseY + this.knockbackY + GROUND_OFFSET - 2, gr, gr * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const behind = sf.y < -10 && this.spinTimer <= 0;
    if (!useIsoPaladin && behind) this.drawHeldGear(ctx, x, bodyY, feetY, shieldUp);

    // Attack squash-stretch + brief grounded stop-settle squash
    const attackPulse = lungeT > 0 ? Math.sin(Math.PI * lungeT) * 0.12 : 0;
    const stopSettle = this.stopSquashTimer > 0 ? Math.sin((this.stopSquashTimer / 0.11) * Math.PI) * 0.055 : 0;
    const stretchVertical = Math.abs(sf.y) >= Math.abs(sf.x);
    const scaleX = 1 + attackPulse * (stretchVertical ? -0.5 : 1) + stopSettle;
    const scaleY = 1 + attackPulse * (stretchVertical ? 1 : -0.5) - stopSettle;

    ctx.save();
    ctx.globalAlpha = this.isInvulnerable ? 0.55 : 1;
    ctx.translate(x, feetY);
    if (!atlasPose && this.facingLeft) ctx.scale(-1, 1);
    if (walkTilt !== 0) ctx.rotate(walkTilt);
    ctx.scale(scaleX, scaleY);
    if (atlasPose) {
      const sheetImg = getGearedPaladinSheet(
        atlasPose.sheet.image,
        this.isoPaladinLook,
        atlasPose.sheet.frameW,
        atlasPose.sheet.frameH,
        atlasPose.sheet.mask,
      );
      const sx = atlasPose.frame * atlasPose.sheet.frameW;
      const sy = atlasPose.dirRow * atlasPose.sheet.frameH;
      // Foot anchor sits near bottom 90% of the 128x128 3D frame; offset slightly down so boots sit dead on shadow
      ctx.drawImage(
        sheetImg,
        sx,
        sy,
        atlasPose.sheet.frameW,
        atlasPose.sheet.frameH,
        -drawW / 2,
        -drawH + 6,
        drawW,
        drawH,
      );
      // Modular 3D Holdout weapon overlay (real 3D Shortsword/Broadsword/Mace/Runeblade/Flamebrand/Warhammer/Greatsword!)
      const wepLayer = IsoPaladinGearLayers.weapons[this.paladinWeaponLayerIndex];
      drawPaladinGearLayer(ctx, wepLayer, atlasPose.clip, atlasPose.dirRow, atlasPose.frame, -drawW / 2, -drawH + 6, drawW, drawH);
      // Modular 3D Holdout helmet overlay (bare heroic head when unequipped; real 3D Hood/Barbute/Antlers/Wings/Visor/Crown when equipped!)
      const helmIdx = this.paladinHelmetLayerIndex;
      if (helmIdx !== undefined) {
        drawPaladinGearLayer(
          ctx,
          IsoPaladinGearLayers.helmets[helmIdx],
          atlasPose.clip,
          atlasPose.dirRow,
          atlasPose.frame,
          -drawW / 2,
          -drawH + 6,
          drawW,
          drawH,
        );
      }
      if (this.hurtFlashTimer > 0) {
        const flashA = Math.min(0.68, (this.hurtFlashTimer / 0.15) * 0.68);
        const bodySil = getTintedSilhouette(atlasPose.sheet.image, '#ff3c3c');
        ctx.save();
        ctx.globalAlpha = flashA;
        if (bodySil) {
          ctx.drawImage(bodySil, sx, sy, atlasPose.sheet.frameW, atlasPose.sheet.frameH, -drawW / 2, -drawH + 6, drawW, drawH);
        }
        const wepSil = wepLayer ? getTintedSilhouette(wepLayer, '#ff3c3c') : null;
        if (wepSil) drawPaladinGearLayer(ctx, wepSil, atlasPose.clip, atlasPose.dirRow, atlasPose.frame, -drawW / 2, -drawH + 6, drawW, drawH);
        if (helmIdx !== undefined) {
          const helmImg = IsoPaladinGearLayers.helmets[helmIdx];
          const helmSil = helmImg ? getTintedSilhouette(helmImg, '#ff3c3c') : null;
          if (helmSil) drawPaladinGearLayer(ctx, helmSil, atlasPose.clip, atlasPose.dirRow, atlasPose.frame, -drawW / 2, -drawH + 6, drawW, drawH);
        }
        ctx.restore();
      }
    } else {
      const frameImg: HTMLImageElement | HTMLCanvasElement = useIsoPaladin
        ? getGearedPaladinFrame(this.isoPaladinFrame, this.isoPaladinLook)
        : this.currentFrame;
      if (frameImg instanceof HTMLImageElement ? frameImg.complete && frameImg.naturalWidth > 0 : true) {
        ctx.drawImage(frameImg, -drawW / 2, -drawH, drawW, drawH);
        if (this.hurtFlashTimer > 0) {
          const sil = getTintedSilhouette(frameImg, '#ff3c3c');
          if (sil) {
            ctx.save();
            ctx.globalAlpha = Math.min(0.68, (this.hurtFlashTimer / 0.15) * 0.68);
            ctx.drawImage(sil, -drawW / 2, -drawH, drawW, drawH);
            ctx.restore();
          }
        }
      }
    }
    ctx.restore();

    if (!useIsoPaladin && !behind) this.drawHeldGear(ctx, x, bodyY, feetY, shieldUp);

    drawHealthBar(ctx, x, feetY - drawH - 4, this.health / this.maxHealth);
  }

  /** The equipped weapon in the hand (swinging, spinning, or resting with a slight sway), plus
   * the shield raised in front while Shield Wall is up. Drawn nearest-neighbour at the hero's scale. */
  private drawHeldGear(ctx: CanvasRenderingContext2D, x: number, bodyY: number, feetY: number, shieldUp: boolean) {
    const side = this.facing.x < -0.1 ? -1 : 1;
    const weapon = itemIcon(this.equippedItem, this.classDef.id);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = this.isInvulnerable ? 0.55 : 1;

    if (weapon.complete && weapon.naturalWidth > 0) {
      const w = weapon.naturalWidth * SPRITE_SCALE;
      const h = weapon.naturalHeight * SPRITE_SCALE;
      const gripFromTip = h * 0.85;
      let px: number;
      let py: number;
      if (this.spinTimer > 0) {
        const extend = Math.max(0, this.spinRadiusPx - gripFromTip - 2);
        px = x + Math.cos(this.weaponAngle) * extend;
        py = feetY - GROUND_OFFSET + SPIN_DY + Math.sin(this.weaponAngle) * extend;
      } else {
        const handX = x + side * SPRITE_WIDTH * 0.32;
        const handY = feetY - SPRITE_HEIGHT * 0.38;
        px = handX + (x - handX) * this.weaponCentered;
        py = handY + (bodyY - handY) * this.weaponCentered;
      }
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(this.weaponAngle + Math.PI / 2);
      ctx.drawImage(weapon, -w / 2, -gripFromTip, w, h);
      ctx.restore();
    }

    if (shieldUp) {
      const shield = skillIcon('paladin', 'W');
      if (shield.complete && shield.naturalWidth > 0) {
        const size = 16 * SPRITE_SCALE * 1.15 * (0.5 + 0.5 * easeOutCubic(this.guardAge / 0.1));
        const sx = x + this.facing.x * SPRITE_WIDTH * 0.62;
        const sy = bodyY + this.facing.y * SPRITE_WIDTH * 0.4 + 4 + Math.sin(this.animTimer * 3) * 1.2;
        ctx.drawImage(shield, Math.round(sx - size / 2), Math.round(sy - size / 2), size, size);
      }
    }
    ctx.restore();
  }
}

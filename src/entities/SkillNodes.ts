import type { AbilitySlot, ClassId } from './Classes';

/** n1/n2 are plain modifiers; 'a' and 'b' are the two keystones (only one can be active, swappable for free). */
export type SkillNodeId = 'n1' | 'n2' | 'a' | 'b';

export interface SkillNodeDef {
  name: string;
  desc: string;
}

export type SkillTree = Record<SkillNodeId, SkillNodeDef>;

/** Ability rank required before each node can be bought. */
export const SKILL_NODE_MIN_RANK: Record<SkillNodeId, number> = { n1: 1, n2: 2, a: 3, b: 3 };

/** Mage and Archer have no skill nodes yet (phase 2) - the Skills tab shows a placeholder for them. */
export const SKILL_TREES: Partial<Record<ClassId, Record<AbilitySlot, SkillTree>>> = {
  paladin: {
    Q: {
      n1: { name: 'Swift Charge', desc: 'Cooldown -0.5s, +1 tile distance.' },
      n2: { name: 'Crashing Wave', desc: 'Arrival stun radius +50%, and arrival deals 100% damage.' },
      a: { name: 'Trailblazer', desc: 'Trail lasts 6s and gives you +40% move speed on it.' },
      b: { name: 'Relentless', desc: 'Killing an enemy with Charge path damage resets its cooldown.' },
    },
    W: {
      n1: { name: 'Bulwark', desc: '+0.5s duration.' },
      n2: { name: 'Spiked Aegis', desc: 'Reflected hits also knock the attacker back 1 tile.' },
      a: { name: 'Aegis Burst', desc: 'Burst radius +1 and stuns for 1s.' },
      b: { name: 'Second Wind', desc: 'Each blocked hit heals 2% max HP (cap 20% per cast).' },
    },
    E: {
      n1: { name: 'Honed Edge', desc: '+20% damage.' },
      n2: { name: 'Hooked Blade', desc: 'Pull range +1; pulled enemies are slowed 40% for 2s.' },
      a: { name: 'Executioner', desc: '+100% damage to enemies under 30% HP; each kill refunds 0.5s cooldown.' },
      b: { name: 'Bloodletter', desc: 'Every sweep applies bleed; bleed damage heals you for 25%.' },
    },
    R: {
      n1: { name: 'Radiance', desc: '+20% radius.' },
      n2: { name: 'Sanctified Soil', desc: 'Ground lasts +3s; +25% attack speed while standing in it.' },
      a: { name: 'Wrath of Heaven', desc: 'When the ground fades it detonates for 150% damage.' },
      b: { name: 'Beacon', desc: 'Ground heals you double and cooldown -4s.' },
    },
  },
};

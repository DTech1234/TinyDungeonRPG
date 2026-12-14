/**
 * All sound is synthesized at runtime with the Web Audio API - no audio files to fetch,
 * so it works offline on first load (matches the PWA offline-first guardrail) and needs
 * no external asset sourcing/licensing. Must be unlocked from a real user gesture
 * (browsers block audio autoplay) - call unlock() from a keydown/pointerdown handler.
 */
import type { BiomeId } from '../world/Biomes';
import growl1Url from '../assets/audio/sfx/monsters/growl_1.mp3';
import growl2Url from '../assets/audio/sfx/monsters/growl_2.mp3';
import snarlUrl from '../assets/audio/sfx/monsters/snarl.mp3';
import roarShortUrl from '../assets/audio/sfx/monsters/roar_short.mp3';
import orcGruntUrl from '../assets/audio/sfx/monsters/orc_grunt.mp3';
import goblinScreechUrl from '../assets/audio/sfx/monsters/goblin_screech.mp3';
import zombieGroanUrl from '../assets/audio/sfx/monsters/zombie_groan.mp3';
import demonHissUrl from '../assets/audio/sfx/monsters/demon_hiss.mp3';
import hordeRoarUrl from '../assets/audio/sfx/monsters/horde_roar.mp3';

const MONSTER_URLS = [growl1Url, growl2Url, snarlUrl, roarShortUrl, orcGruntUrl, goblinScreechUrl, zombieGroanUrl, demonHissUrl];

const SETTINGS_KEY ='tinydungeon.audio';

/** Music/SFX volumes in 0..1, persisted to localStorage. Shared by SFX and Music. */
export const audioSettings = { music: 0.7, sfx: 0.8 };

/** Slider (0..1) to gain. Ears hear loudness logarithmically, so a linear slider barely
 * changes anything until the very bottom; squaring makes 50% sound about half as loud. */
export const volumeCurve = (v: number) => v * v;

try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
  if (saved && typeof saved.music === 'number') audioSettings.music = Math.min(1, Math.max(0, saved.music));
  if (saved && typeof saved.sfx === 'number') audioSettings.sfx = Math.min(1, Math.max(0, saved.sfx));
} catch {
  // Corrupt or unavailable storage - keep defaults.
}

export function saveAudioSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(audioSettings));
  } catch {
    // Storage may be unavailable (private mode) - settings just won't persist.
  }
}

/** 0.5 master gain at the 80% default SFX volume, which is what the synthesized sounds were mixed at. */
const sfxMasterGain = () => 0.5 * (volumeCurve(audioSettings.sfx) / volumeCurve(0.8));

class AudioManager {
  private ctx: AudioContext | null = null;
  unlocked = false;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  /** Last play time per throttled sound (see allow()). */
  private lastPlayed = new Map<string, number>();
  private volumeListeners = new Set<() => void>();

  /** Registers a listener invoked whenever SFX volume changes (used by Ambience). */
  onVolumeChange(fn: () => void) {
    this.volumeListeners.add(fn);
  }

  /** Rate limit for sounds that fire per hit: at very high attack speed, dozens of
   * overlapping copies add only noise and audio-thread load, so repeats closer than
   * minGap seconds are skipped. */
  private allow(key: string, minGap: number): boolean {
    const now = performance.now() / 1000;
    if (now - (this.lastPlayed.get(key) ?? -1) < minGap) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private ensure(): { ctx: AudioContext; master: GainNode; noise: AudioBuffer } {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = sfxMasterGain();
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.makeNoiseBuffer(this.ctx);
    }
    return { ctx: this.ctx, master: this.master!, noise: this.noiseBuffer! };
  }

  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  unlock() {
    const { ctx } = this.ensure();
    if (ctx.state === 'suspended') ctx.resume();
    this.unlocked = true;
  }

  /** The shared AudioContext (created on first use; only call after a user gesture). */
  get context(): AudioContext {
    return this.ensure().ctx;
  }

  get sharedNoise(): AudioBuffer {
    return this.ensure().noise;
  }

  setSfxVolume(v: number) {
    audioSettings.sfx = Math.min(1, Math.max(0, v));
    if (this.master) this.master.gain.value = sfxMasterGain();
    saveAudioSettings();
    for (const fn of this.volumeListeners) fn();
  }

  private noiseBurst(duration: number, filterFreq: number, gainPeak: number, filterType: BiquadFilterType = 'lowpass', q = 1) {
    const { ctx, master, noise } = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + duration);
  }

  private tone(freq: number, duration: number, type: OscillatorType, gainPeak: number, glideTo?: number) {
    const { ctx, master } = this.ensure();
    const osc = ctx.createOscillator();
    osc.type = type;
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(freq, now);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration);
  }

  swing() {
    if (!this.allow('swing', 0.06)) return;
    this.noiseBurst(0.08, 3500, 0.22, 'highpass', 0.7);
  }

  hit(isCrit = false) {
    if (!this.allow(isCrit ? 'crit' : 'hit', 0.05)) return;
    this.noiseBurst(isCrit ? 0.18 : 0.12, isCrit ? 900 : 500, isCrit ? 0.55 : 0.38, 'lowpass');
    this.tone(isCrit ? 180 : 120, isCrit ? 0.16 : 0.1, 'triangle', isCrit ? 0.3 : 0.16, isCrit ? 60 : 50);
  }

  enemyDeath() {
    if (!this.allow('death', 0.05)) return;
    this.tone(220, 0.35, 'sawtooth', 0.2, 50);
    this.noiseBurst(0.3, 1200, 0.22, 'lowpass');
  }

  playerHurt() {
    this.noiseBurst(0.15, 1800, 0.32, 'bandpass', 2);
    this.tone(90, 0.18, 'square', 0.18, 60);
  }

  levelUp() {
    const notes = [392, 494, 587, 784];
    notes.forEach((f, i) => setTimeout(() => this.tone(f, 0.3, 'triangle', 0.22), i * 90));
  }

  pickup() {
    this.tone(880, 0.08, 'sine', 0.22, 1200);
    setTimeout(() => this.tone(1320, 0.1, 'sine', 0.18), 60);
  }

  /** Bright rising chime for a legendary/mythic drop; mythic climbs higher. */
  rareDrop(isMythic: boolean) {
    const notes = isMythic ? [784, 988, 1175, 1568, 2093] : [659, 880, 1109, 1319];
    notes.forEach((f, i) => {
      setTimeout(() => {
        this.tone(f, 0.5, 'sine', 0.2);
        this.tone(f * 2, 0.25, 'triangle', 0.06);
      }, i * 70);
    });
  }

  chestOpen() {
    this.noiseBurst(0.4, 700, 0.18, 'bandpass', 3);
    this.tone(150, 0.4, 'sawtooth', 0.14, 300);
  }

  dash() {
    this.noiseBurst(0.22, 2200, 0.28, 'highpass', 0.6);
  }

  /** Descending to the next depth - a slow downward tone sweep, distinct from level-up's upward chime. */
  descendFloor() {
    this.tone(500, 0.5, 'sine', 0.22, 110);
    this.tone(250, 0.5, 'triangle', 0.16, 60);
  }

  block() {
    this.tone(500, 0.12, 'square', 0.18, 250);
    this.noiseBurst(0.08, 2500, 0.18, 'highpass');
  }

  private noiseSweep(duration: number, fromFreq: number, toFreq: number, gainPeak: number, filterType: BiquadFilterType, q = 1) {
    const { ctx, master, noise } = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    const now = ctx.currentTime;
    filter.frequency.setValueAtTime(fromFreq, now);
    filter.frequency.exponentialRampToValueAtTime(toFreq, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + duration * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + duration);
  }

  /** Charge dash - a rising airy whoosh with a low body under it. */
  whoosh() {
    this.noiseSweep(0.3, 500, 4200, 0.34, 'bandpass', 1.1);
    this.tone(150, 0.2, 'triangle', 0.12, 70);
  }

  /** Cleave - slower, lower, heavier than the basic swing. */
  swingHeavy() {
    this.noiseSweep(0.32, 2600, 350, 0.42, 'bandpass', 0.9);
    this.tone(95, 0.28, 'sawtooth', 0.12, 45);
  }

  /** Shield Wall absorbing a hit - metallic clang. */
  blockHit() {
    this.tone(1500, 0.1, 'square', 0.11, 950);
    this.tone(2250, 0.2, 'sine', 0.09);
    this.noiseBurst(0.07, 3200, 0.2, 'highpass');
    this.tone(180, 0.1, 'triangle', 0.16, 90);
  }

  /** Consecration - a struck bell: inharmonic-ish partials with long decays over a low thump. */
  holyBell() {
    this.tone(110, 0.35, 'sine', 0.26, 55);
    [523, 784, 1047, 1568].forEach((f, i) => {
      this.tone(f, 1.4 - i * 0.15, 'sine', 0.2 / (1 + i * 0.6));
    });
    setTimeout(() => this.tone(1047, 0.9, 'sine', 0.08), 140);
  }

  private monsterBuffers: AudioBuffer[] | null = null;
  private hordeBuffer: AudioBuffer | null = null;
  private monsterLoading = false;
  private lastMonsterIdx = -1;

  /** Fetches and decodes the Dark Descent monster files once; safe to call repeatedly. Until the
   * decode finishes, monsterCry()/hordeRoar() are silent no-ops. */
  preloadMonsterSfx() {
    if (this.monsterLoading || !this.unlocked) return;
    this.monsterLoading = true;
    const { ctx } = this.ensure();
    const load = (url: string) =>
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data));
    Promise.all(MONSTER_URLS.map(load))
      .then((bufs) => (this.monsterBuffers = bufs))
      .catch(() => (this.monsterLoading = false));
    load(hordeRoarUrl)
      .then((b) => (this.hordeBuffer = b))
      .catch(() => {});
  }

  private playBuffer(buffer: AudioBuffer, rate: number, gainValue: number) {
    const { ctx, master } = this.ensure();
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    gain.connect(master);
    src.start();
  }

  /** One random monster sound (never the same twice in a row, +-10% pitch), at most ~4 per second. */
  monsterCry() {
    const bufs = this.monsterBuffers;
    if (!bufs || !this.allow('monsterCry', 0.25)) return;
    let idx = Math.floor(Math.random() * bufs.length);
    if (idx === this.lastMonsterIdx) idx = (idx + 1) % bufs.length;
    this.lastMonsterIdx = idx;
    this.playBuffer(bufs[idx], 0.9 + Math.random() * 0.2, 0.9);
  }

  hordeRoar() {
    if (this.hordeBuffer) this.playBuffer(this.hordeBuffer, 1, 1);
  }

  /** Subtle biome-matched footstep tap (dry, quiet, rate-limited). */
  footstep(biome: BiomeId, heavy = false) {
    if (!this.allow(heavy ? 'stepHeavy' : 'step', heavy ? 0.22 : 0.17)) return;
    const j = 0.9 + Math.random() * 0.2;
    const scale = heavy ? 1.3 : 1;
    if (biome === 'plains') {
      this.noiseBurst(0.04, 1500 * j, 0.055 * scale, 'bandpass', 1.2);
    } else if (biome === 'forest') {
      this.noiseBurst(0.045, 1200 * j, 0.06 * scale, 'bandpass', 1.4);
    } else if (biome === 'cave') {
      this.noiseBurst(0.035, 950 * j, 0.06 * scale, 'lowpass', 1.0);
      this.tone(110 * j, 0.04, 'triangle', 0.04 * scale, 65);
    } else {
      this.noiseBurst(0.03, 1300 * j, 0.065 * scale, 'bandpass', 1.6);
      this.tone(130 * j, 0.035, 'triangle', 0.045 * scale, 75);
    }
  }

  /** Soft crisp menu click. */
  uiClick() {
    if (!this.allow('uiClick', 0.05)) return;
    this.tone(620, 0.045, 'triangle', 0.1, 780);
  }

  /** Gentle dry healing fountain chime. */
  fountainHeal() {
    if (!this.allow('fountainHeal', 0.25)) return;
    this.tone(587, 0.2, 'sine', 0.14);
    setTimeout(() => this.tone(880, 0.26, 'sine', 0.12), 75);
  }

  /** Quick dry metallic click when a nearby spike trap snaps up. */
  trapSnap() {
    if (!this.allow('trapSnap', 0.22)) return;
    this.noiseBurst(0.05, 2800, 0.14, 'highpass', 1.1);
    this.tone(920, 0.05, 'triangle', 0.08, 420);
  }

  /** Crisp low shield-bash impact at the end of Charge. */
  shieldSlam() {
    this.noiseBurst(0.14, 700, 0.36, 'lowpass');
    this.tone(125, 0.14, 'triangle', 0.26, 48);
  }

  /** Crisp burst when Shield Wall ends or detonates. */
  shieldShatter(burst = false) {
    this.noiseBurst(burst ? 0.18 : 0.1, burst ? 2400 : 3000, burst ? 0.28 : 0.14, 'highpass', 0.8);
    if (burst) this.tone(160, 0.18, 'triangle', 0.24, 55);
  }

  /** Quiet ambience is handled by Ambience.ts (replaces the old static 55 Hz drone). */
}

export const SFX = new AudioManager();

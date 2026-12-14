/**
 * Ultra-Subtle Biome Ambience Engine for Tiny RPG.
 *
 * Replaces the old static 55 Hz drone with a quiet, non-intrusive background texture that
 * sits softly behind the orchestral music without competing with it or cluttering combat:
 *  - Sunlit Plains:     Very soft warm meadow breeze + rare distant mellow bird chirp.
 *  - Enchanted Forest:  Quiet woodland air rustle + rare distant soft owl hoot.
 *  - Crystal Caverns:   Quiet deep cavern air + occasional gentle echoing water droplet.
 *  - Ancient Keep:      Soft stone draft + subtle distant warm torch crackle.
 *
 * Zero synthetic chimes/whistles, zero reverb mud on combat SFX, smoothly crossfades across
 * biomes, ducks on Pause, and stops cleanly on Title/Ending screens.
 */
import type { BiomeId } from '../world/Biomes';
import { SFX, audioSettings, volumeCurve } from './Audio';

const BED_PARAMS: Record<BiomeId, { freq: number; level: number; lfoHz: number }> = {
  plains:  { freq: 320, level: 0.016, lfoHz: 0.09 },
  forest:  { freq: 260, level: 0.018, lfoHz: 0.08 },
  cave:    { freq: 165, level: 0.022, lfoHz: 0.06 },
  dungeon: { freq: 195, level: 0.019, lfoHz: 0.07 },
};

function makeSoftBrownPinkBuffer(ctx: AudioContext): AudioBuffer {
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.028 * white) / 1.028;
      out[i] = last * 2.2;
    }
  }
  return buf;
}

class AmbienceManager {
  private master: GainNode | null = null;
  private duckNode: GainNode | null = null;
  private activeGain: GainNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private bedLevel: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private softNoise: AudioBuffer | null = null;

  private biome: BiomeId | null = null;
  private active = false;
  private ducked = false;
  private oneShotTimer: number | null = null;

  constructor() {
    SFX.onVolumeChange(() => this.syncVolume());
  }

  private targetMasterGain(): number {
    // Deliberately quiet so ambience is gentle atmosphere, never louder than music or SFX.
    return 0.24 * (volumeCurve(audioSettings.sfx) / volumeCurve(0.8));
  }

  private syncVolume() {
    if (!this.master || !SFX.unlocked) return;
    const ctx = SFX.context;
    this.master.gain.setTargetAtTime(this.targetMasterGain(), ctx.currentTime, 0.08);
  }

  private ensureGraph() {
    if (this.master) return;
    const ctx = SFX.context;

    this.master = ctx.createGain();
    this.master.gain.value = this.targetMasterGain();

    this.duckNode = ctx.createGain();
    this.duckNode.gain.value = this.ducked ? 0.35 : 1;

    this.activeGain = ctx.createGain();
    this.activeGain.gain.value = 0.0001;

    this.activeGain.connect(this.duckNode);
    this.duckNode.connect(this.master);
    this.master.connect(ctx.destination);

    // Warm low-passed continuous air bed (zero high-frequency hiss).
    this.softNoise = makeSoftBrownPinkBuffer(ctx);
    const src = ctx.createBufferSource();
    src.buffer = this.softNoise;
    src.loop = true;

    this.bedFilter = ctx.createBiquadFilter();
    this.bedFilter.type = 'lowpass';
    this.bedFilter.frequency.value = 260;
    this.bedFilter.Q.value = 0.6;

    this.bedLevel = ctx.createGain();
    this.bedLevel.gain.value = 0.016;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.08;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.005;
    lfo.connect(lfoDepth);
    lfoDepth.connect(this.bedLevel.gain);
    lfo.start();
    this.lfo = lfo;

    src.connect(this.bedFilter);
    this.bedFilter.connect(this.bedLevel);
    this.bedLevel.connect(this.activeGain);
    src.start();
  }

  setBiome(biome: BiomeId) {
    this.biome = biome;
    this.active = true;
    if (!SFX.unlocked) return;
    this.applyBiome(biome);
  }

  onUnlock() {
    if (this.active && this.biome) this.applyBiome(this.biome);
  }

  stop(fade = 0.8) {
    this.active = false;
    this.clearTimer();
    if (!this.activeGain || !SFX.unlocked) return;
    const ctx = SFX.context;
    const g = this.activeGain.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(0.0001, ctx.currentTime + Math.max(0.1, fade));
  }

  duck(on: boolean) {
    this.ducked = on;
    if (!this.duckNode || !SFX.unlocked) return;
    const ctx = SFX.context;
    const g = this.duckNode.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(on ? 0.35 : 1, ctx.currentTime + 0.25);
  }

  private applyBiome(biome: BiomeId) {
    this.ensureGraph();
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const p = BED_PARAMS[biome];

    this.bedFilter!.frequency.setTargetAtTime(p.freq, now, 0.6);
    this.bedLevel!.gain.setTargetAtTime(p.level, now, 0.6);
    this.lfo!.frequency.setTargetAtTime(p.lfoHz, now, 0.6);

    const g = this.activeGain!.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(1, now + 1.4);

    this.scheduleNextOneShot(3.2 + Math.random() * 2.5);
  }

  private clearTimer() {
    if (this.oneShotTimer !== null) {
      window.clearTimeout(this.oneShotTimer);
      this.oneShotTimer = null;
    }
  }

  private scheduleNextOneShot(delaySec?: number) {
    this.clearTimer();
    if (!this.active || !this.biome) return;
    // Spacious 5.5–12.5s intervals so biome cues feel natural and unhurried.
    const wait = delaySec ?? (5.5 + Math.random() * 7.0);
    this.oneShotTimer = window.setTimeout(() => {
      if (!this.active || !this.biome || !SFX.unlocked || this.ducked) {
        if (this.active) this.scheduleNextOneShot(4.0);
        return;
      }
      this.triggerOneShot(this.biome);
      this.scheduleNextOneShot();
    }, wait * 1000);
  }

  private routeOneShot(node: AudioNode, pan: number) {
    const ctx = SFX.context;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.75, Math.min(0.75, pan));
      node.connect(panner);
      panner.connect(this.activeGain!);
    } else {
      node.connect(this.activeGain!);
    }
  }

  private triggerOneShot(biome: BiomeId) {
    const pan = (Math.random() * 2 - 1) * 0.65;
    const r = Math.random();
    if (biome === 'plains') {
      if (r < 0.55) this.playGentleBreeze(pan);
      else this.playDistantBird(pan);
    } else if (biome === 'forest') {
      if (r < 0.6) this.playLeafRustle(pan);
      else this.playDistantOwl(pan);
    } else if (biome === 'cave') {
      this.playWaterDroplet(pan);
    } else {
      if (r < 0.65) this.playTorchCrackle(pan);
      else this.playStoneDraft(pan);
    }
  }

  /** Soft warm grass/meadow breeze swell. */
  private playGentleBreeze(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const dur = 2.4 + Math.random() * 1.4;
    const src = ctx.createBufferSource();
    src.buffer = this.softNoise!;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(280, now);
    f.frequency.exponentialRampToValueAtTime(460, now + dur * 0.5);
    f.frequency.exponentialRampToValueAtTime(240, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(0.032, now + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0004, now + dur);

    src.connect(f);
    f.connect(g);
    this.routeOneShot(g, pan);
    src.start(now, Math.random() * 1.5);
    src.stop(now + dur + 0.05);
  }

  /** Soft, distant mellow 2-note meadow bird call (heavily smoothed, never piercing). */
  private playDistantBird(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const base = 1750 + Math.random() * 450;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2300;
    this.routeOneShot(lp, pan);

    const notes = [
      { t: 0, dur: 0.085, f0: base, f1: base * 1.16 },
      { t: 0.14, dur: 0.105, f0: base * 1.12, f1: base * 0.95 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.f0, now + n.t);
      osc.frequency.exponentialRampToValueAtTime(n.f1, now + n.t + n.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0003, now + n.t);
      g.gain.linearRampToValueAtTime(0.022, now + n.t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0003, now + n.t + n.dur);
      osc.connect(g);
      g.connect(lp);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.02);
    }
  }

  /** Quiet canopy leaf rustle in Enchanted Forest. */
  private playLeafRustle(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const dur = 1.6 + Math.random() * 1.0;
    const src = ctx.createBufferSource();
    src.buffer = this.softNoise!;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(420, now);
    f.frequency.exponentialRampToValueAtTime(620, now + dur * 0.4);
    f.frequency.exponentialRampToValueAtTime(340, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(0.028, now + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0004, now + dur);

    src.connect(f);
    f.connect(g);
    this.routeOneShot(g, pan);
    src.start(now, Math.random() * 1.5);
    src.stop(now + dur + 0.05);
  }

  /** Very soft, distant warm woodland owl hoot. */
  private playDistantOwl(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const base = 315 + Math.random() * 35;
    for (const h of [
      { t: 0, dur: 0.24, f0: base, f1: base * 0.94, peak: 0.022 },
      { t: 0.34, dur: 0.42, f0: base * 0.96, f1: base * 0.87, peak: 0.026 },
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(h.f0, now + h.t);
      osc.frequency.exponentialRampToValueAtTime(h.f1, now + h.t + h.dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0003, now + h.t);
      g.gain.linearRampToValueAtTime(h.peak, now + h.t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0003, now + h.t + h.dur);
      osc.connect(g);
      this.routeOneShot(g, pan);
      osc.start(now + h.t);
      osc.stop(now + h.t + h.dur + 0.03);
    }
  }

  /** Natural echoing cave water droplet (clean bubble plip + soft cavern repeat). */
  private playWaterDroplet(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const startFreq = 460 + Math.random() * 240;
    const endFreq = startFreq * (1.85 + Math.random() * 0.35);

    const drop = (delay: number, gainPeak: number, p: number) => {
      const t0 = now + delay;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, t0);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + 0.052);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0003, t0);
      g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0003, t0 + 0.095);
      osc.connect(g);
      this.routeOneShot(g, p);
      osc.start(t0);
      osc.stop(t0 + 0.11);
    };

    drop(0, 0.042, pan);
    drop(0.36, 0.015, -pan * 0.5);
  }

  /** Subtle warm fireplace / wall-torch crackle in Ancient Keep. */
  private playTorchCrackle(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const pops = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < pops; i++) {
      const t0 = now + i * (0.09 + Math.random() * 0.16);
      const src = ctx.createBufferSource();
      src.buffer = SFX.sharedNoise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1100 + Math.random() * 900;
      f.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0003, t0);
      g.gain.linearRampToValueAtTime(0.024, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0003, t0 + 0.025);
      src.connect(f);
      f.connect(g);
      this.routeOneShot(g, pan);
      src.start(t0, Math.random() * 0.5);
      src.stop(t0 + 0.035);
    }
  }

  /** Soft low stone corridor draft in Ancient Keep. */
  private playStoneDraft(pan: number) {
    const ctx = SFX.context;
    const now = ctx.currentTime;
    const dur = 2.6 + Math.random() * 1.2;
    const src = ctx.createBufferSource();
    src.buffer = this.softNoise!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(190, now);
    f.frequency.linearRampToValueAtTime(280, now + dur * 0.5);
    f.frequency.linearRampToValueAtTime(170, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0004, now);
    g.gain.linearRampToValueAtTime(0.03, now + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0004, now + dur);
    src.connect(f);
    f.connect(g);
    this.routeOneShot(g, pan);
    src.start(now, Math.random() * 1.5);
    src.stop(now + dur + 0.05);
  }
}

export const Ambience = new AmbienceManager();

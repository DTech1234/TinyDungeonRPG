import { SFX, audioSettings, saveAudioSettings, volumeCurve } from './Audio';
import type { BiomeId } from '../world/Biomes';
import menuUrl from '../assets/audio/music/menu_ashbringer.mp3';
import explore1Url from '../assets/audio/music/explore1_dark_forest_theme.mp3';
import explore2Url from '../assets/audio/music/explore2_dungeon_ambience.mp3';
import bossUrl from '../assets/audio/music/boss_epic_boss_battle.mp3';

export type TrackId = 'menu' | 'explore1' | 'explore2' | 'boss';

interface TrackDef {
  url: string;
  /** Linear gain that evens out perceived loudness (derived from each file's LUFS). */
  gain: number;
  /** Seconds of self-crossfade at the end of the file; 0 = loop natively (seamless files). */
  loopFade: number;
}

const TRACKS: Record<TrackId, TrackDef> = {
  menu: { url: menuUrl, gain: 0.6, loopFade: 3 }, // -11.6 LUFS, soft start / near-silent end
  explore1: { url: explore1Url, gain: 0.94, loopFade: 1 }, // -15.5 LUFS, loops cleanly
  explore2: { url: explore2Url, gain: 8, loopFade: 2 }, // -39.6 LUFS: ~+18 dB
  boss: { url: bossUrl, gain: 0.4, loopFade: 0 }, // -6.8 LUFS: ~-8 dB, seamless
};

/** Required by CC BY 4.0 for the menu theme. Other tracks' credits are in CREDITS.txt. */
export const MUSIC_ATTRIBUTION = 'Music: "Ashbringer" by William Hector, CC BY 4.0.';

const warmed = new Set<TrackId>();
const TRACK_CROSSFADE = 1.5;
/** Fixed pre-limiter mix level (the player volume is applied after the limiter). */
const BUS_SCALE = 0.8;
const DUCK_LEVEL = 0.5;

interface Voice {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  track: TrackId;
  /** True once a loop-crossfade successor has been started for this voice. */
  handedOff: boolean;
}

class MusicManager {
  private bus: GainNode | null = null;
  private duckNode: GainNode | null = null;
  /** Player volume, AFTER the limiter - before it, the limiter just undid volume changes. */
  private volumeNode: GainNode | null = null;
  private current: Voice | null = null;
  private voices = new Set<Voice>();
  private wanted: TrackId | null = null;
  private tickTimer: number | null = null;

  get volume(): number {
    return audioSettings.music;
  }

  setVolume(v: number) {
    audioSettings.music = Math.min(1, Math.max(0, v));
    if (this.volumeNode) this.volumeNode.gain.value = volumeCurve(audioSettings.music);
    saveAudioSettings();
  }

  /** Lower the music while an overlay (pause) is open. */
  duck(on: boolean) {
    if (!this.duckNode) return;
    const ctx = SFX.context;
    const g = this.duckNode.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(on ? DUCK_LEVEL : 1, ctx.currentTime + 0.25);
  }

  /** Request a track. Safe to call before the first user gesture (starts on unlock) and
   * every time a scene re-enters - asking for the track that is already playing is a no-op. */
  play(track: TrackId) {
    this.wanted = track;
    if (!SFX.unlocked) return;
    if (this.current && this.current.track === track) return;
    this.startVoice(track, TRACK_CROSSFADE);
  }

  /** Biome-matched orchestral music: boss track while the boss lives, otherwise explore1 (outdoors) or explore2 (underground). */
  playBiome(biome: BiomeId, bossActive: boolean) {
    if (bossActive) {
      this.play('boss');
      return;
    }
    this.play(biome === 'plains' || biome === 'forest' ? 'explore1' : 'explore2');
  }

  /** Floor music: boss track while the boss lives, otherwise alternate explore themes by depth. */
  playGameplay(depth: number, bossActive: boolean) {
    this.play(bossActive ? 'boss' : depth % 2 === 1 ? 'explore1' : 'explore2');
  }

  stop(fade = 1.5) {
    this.wanted = null;
    if (this.current) {
      this.fadeOut(this.current, fade);
      this.current = null;
    }
  }

  /** Called from the first user gesture, after SFX.unlock(). */
  onUnlock() {
    if (this.wanted) this.startVoice(this.wanted, 0.8);
  }

  private ensureGraph() {
    if (this.bus) return;
    const ctx = SFX.context;
    this.bus = ctx.createGain();
    this.bus.gain.value = BUS_SCALE;
    this.duckNode = ctx.createGain();
    this.volumeNode = ctx.createGain();
    this.volumeNode.gain.value = volumeCurve(audioSettings.music);
    // Safety limiter: the quiet track is boosted a lot, so catch any stray peaks.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.005;
    limiter.release.value = 0.25;
    this.bus.connect(this.duckNode);
    this.duckNode.connect(limiter);
    limiter.connect(this.volumeNode);
    this.volumeNode.connect(ctx.destination);
  }

  private startVoice(track: TrackId, fadeIn: number) {
    this.ensureGraph();
    const ctx = SFX.context;
    const def = TRACKS[track];
    // <audio> usually asks for byte ranges (206), which the service worker won't cache; a plain
    // fetch gets the full 200 response so CacheFirst stores it for offline play.
    if (!warmed.has(track)) {
      warmed.add(track);
      fetch(def.url).catch(() => {});
    }
    const el = new Audio(def.url);
    el.preload = 'auto';
    el.loop = def.loopFade === 0;
    const source = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(def.gain, ctx.currentTime + fadeIn);
    source.connect(gain);
    gain.connect(this.bus!);
    const voice: Voice = { el, source, gain, track, handedOff: false };
    this.voices.add(voice);
    el.play().catch(() => {
      // Autoplay still blocked or file missing: drop the voice so a later play() can retry.
      this.dispose(voice);
      if (this.current === voice) this.current = null;
    });

    const previous = this.current;
    this.current = voice;
    if (previous) this.fadeOut(previous, fadeIn);
    this.startTick();
  }

  private fadeOut(voice: Voice, seconds: number) {
    const ctx = SFX.context;
    const g = voice.gain.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(0, ctx.currentTime + seconds);
    window.setTimeout(() => this.dispose(voice), seconds * 1000 + 100);
  }

  private dispose(voice: Voice) {
    if (!this.voices.delete(voice)) return;
    voice.el.pause();
    voice.el.removeAttribute('src');
    voice.el.load();
    voice.source.disconnect();
    voice.gain.disconnect();
  }

  private startTick() {
    if (this.tickTimer !== null) return;
    this.tickTimer = window.setInterval(() => this.tick(), 200);
  }

  /** Crossfade a non-seamless track into a fresh copy of itself just before it ends. */
  private tick() {
    const v = this.current;
    if (!v || v.handedOff) return;
    const fade = TRACKS[v.track].loopFade;
    if (fade <= 0) return;
    const duration = v.el.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const remaining = duration - v.el.currentTime;
    if (remaining > fade + 0.2) return;
    v.handedOff = true;
    this.startVoice(v.track, Math.max(0.4, Math.min(fade, remaining)));
  }
}

export const Music = new MusicManager();

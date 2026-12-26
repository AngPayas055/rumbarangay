import { garage } from "./garage";
import { roster } from "./roster";
import { clamp, cfg } from "./config";
import { preferences } from "./preferences";
import type { Field } from "./field";
import type { Race } from "./race";
import type { Kart, Input } from "./state";

type Theme = "menu" | "racing" | "results";
export const soundtrack: Record<Theme, string> = {
  menu: "/audio/music/menu.mp3",
  racing: "/audio/music/racing.mp3",
  results: "/audio/music/results.mp3",
};
// Blend once at decode time so each theme needs just one looping source.
function blendLoop(buffer: AudioBuffer) {
  const frames = Math.min(
    Math.round(buffer.sampleRate * 0.05),
    Math.floor(buffer.length / 2),
  );
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < frames; i++) {
      const tail = samples.length - frames + i;
      const weight = i / frames;
      samples[tail] += (samples[i] - samples[tail]) * weight;
    }
  }
  return frames / buffer.sampleRate;
}

const clips = [
  "motor",
  "power",
  "wind",
  "grove",
  "coast",
  "skid",
  "boost",
  "road",
  "start",
  "hit",
  "click",
  "pass",
  "beep",
  "finish",
  "cheer",
  "loss",
] as const;
type Clip = (typeof clips)[number];
type Bus = "engine" | "effects" | "ambience" | "music";
type Voice = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan?: StereoPannerNode;
};
type Rival = { kart: Kart };
const buses: Bus[] = ["engine", "effects", "ambience", "music"];

export class GameAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private channels = new Map<Bus, GainNode>();
  private buffers = new Map<string, AudioBuffer>();
  private loops = new Map<string, Voice>();
  private shots = new Set<Voice>();
  private abort = new AbortController();
  private unsubscribe: () => void;
  private theme?: Theme;
  private music?: Voice;
  private musicStart = 0;
  private loopStarts = new Map<string, number>();
  private loading = new Set<string>();
  private run?: number[];
  private phase = "";
  private light = -1;
  private gate = 0;
  private boosted = false;
  private cooldown = 0;
  private clickAt = -Infinity;
  private lastUpdate = -1;
  private nearby: Rival[] = [];
  private priorities = ["rival0", "rival1", "rival2"];
  private get now() {
    return this.ctx?.currentTime ?? 0;
  }
  constructor() {
    const options = { signal: this.abort.signal, capture: true };
    for (const name of ["pointerdown", "pointerup", "keydown", "click"]) {
      window.addEventListener(name, this.unlock, options);
    }
    window.addEventListener(
      "click",
      (e) => {
        if (
          e.target instanceof Element &&
          e.target.closest("button,summary,select") &&
          !e.target.closest(".pad")
        ) {
          this.clickAt = performance.now();
          this.shot("click", 0.36);
        }
      },
      options,
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) void this.ctx?.suspend().catch(() => {});
        else void this.ctx?.resume().catch(() => {});
      },
      options,
    );
    this.unsubscribe = preferences.subscribe(this.mix);
  }
  private unlock = (event: Event) => {
    if (!event.isTrusted || this.abort.signal.aborted || !window.AudioContext)
      return;
    if (!this.ctx) {
      try {
        const ctx = (this.ctx = new AudioContext());
        this.master = ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(ctx.destination);
        for (const key of buses) {
          const bus = ctx.createGain();
          bus.connect(this.master);
          this.channels.set(key, bus);
        }
        this.mix();
        for (const name of clips)
          void this.load(name, "/audio/" + name + ".wav");
      } catch {
        return;
      }
    }
    if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
  };
  private async load(key: string, url: string) {
    if (this.loading.has(key)) return;
    this.loading.add(key);
    try {
      const response = await fetch(url, { signal: this.abort.signal });
      if (!response.ok || !this.ctx) return;
      const buffer = await this.ctx.decodeAudioData(
        await response.arrayBuffer(),
      );
      if (!this.abort.signal.aborted) {
        if (key in soundtrack) this.loopStarts.set(key, blendLoop(buffer));
        this.buffers.set(key, buffer);
        if (key === "click" && performance.now() - this.clickAt < 240)
          this.shot("click", 0.36);
      }
    } catch {
      /* Missing assets or restricted audio must not interrupt gameplay. */
    } finally {
      this.loading.delete(key);
    }
  }
  private mix = () => {
    const s = preferences.getState(),
      t = this.now;
    this.master?.gain.setTargetAtTime(s.muted ? 0 : s.master / 100, t, 0.02);
    for (const [key, node] of this.channels)
      node.gain.setTargetAtTime(s[key] / 100, t, 0.03);
  };
  private voice(name: string, bus: Bus, repeat: boolean, stereo = false) {
    const ctx = this.ctx,
      buffer = this.buffers.get(name),
      target = this.channels.get(bus);
    if (!ctx || !buffer || !target) return;
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = repeat;
    gain.gain.value = 0;
    const pan =
      stereo && ctx.createStereoPanner ? ctx.createStereoPanner() : undefined;
    source.connect(gain);
    if (pan) gain.connect(pan).connect(target);
    else gain.connect(target);
    const voice = { source, gain, pan };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      pan?.disconnect();
      this.shots.delete(voice);
    };
    return voice;
  }
  private shot(name: Clip, volume: number, rate = 1, delay = 0) {
    if (this.shots.size >= 6 || preferences.getState().muted) return;
    const v = this.voice(name, "effects", false);
    if (!v) return;
    v.gain.gain.value = volume;
    v.source.playbackRate.value = rate;
    this.shots.add(v);
    v.source.start(this.now + delay);
  }
  private stop(v: Voice, fade = 0.04) {
    const t = this.now;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, fade / 4);
    v.source.stop(t + fade);
  }
  private loop(
    name: Clip,
    bus: Bus,
    volume: number,
    rate = 1,
    id: string = name,
    pan?: number,
  ) {
    let v = this.loops.get(id);
    if (volume < 0.004) {
      if (v) {
        this.stop(v, 0.12);
        this.loops.delete(id);
      }
      return;
    }
    if (!v) {
      v = this.voice(name, bus, true, pan !== undefined);
      if (!v) return;
      v.source.playbackRate.value = rate;
      v.source.start(this.now, Math.random() * v.source.buffer!.duration);
      this.loops.set(id, v);
    }
    const t = this.now;
    v.gain.gain.setTargetAtTime(volume, t, 0.06);
    v.source.playbackRate.setTargetAtTime(rate, t, 0.085);
    v.pan?.pan.setTargetAtTime(pan ?? 0, t, 0.07);
  }
  private themeFor(theme: Theme, paused: boolean) {
    if (theme !== this.theme) {
      if (this.music) {
        // Finish fading out before the next track can become audible.
        this.musicStart = this.now + 0.25;
        this.stop(this.music, 0.25);
      }
      this.music = undefined;
      this.theme = theme;
      const url = soundtrack[theme];
      if (url && !this.buffers.has(theme)) void this.load(theme, url);
    }
    if (!soundtrack[theme]) return;
    if (!this.music) {
      this.music = this.voice(theme, "music", true);
      if (!this.music) return;
      this.music.source.loopStart = this.loopStarts.get(theme) ?? 0;
      this.music.source.start(Math.max(this.now, this.musicStart));
    }
    this.music.gain.gain.setTargetAtTime(
      paused ? 0.08 : theme === "racing" ? 0.36 : 0.52,
      Math.max(this.now, this.musicStart),
      0.16,
    );
  }
  private reset(fresh = true) {
    this.nearby.length = 0;
    for (const v of this.loops.values()) this.stop(v);
    this.loops.clear();
    for (const v of this.shots) this.stop(v);
    this.shots.clear();
    if (fresh) {
      this.boosted = false;
      this.light = -1;
      this.gate = 0;
    }
    this.cooldown = 0;
    this.phase = "";
  }
  private rivals(field: Field | undefined, k: Kart, peers?: Iterable<Rival>) {
    const near = this.nearby;
    near.length = 0;
    const limit = preferences.getState().quality === "Low" ? 2 : 3;
    if (field || peers)
      for (const r of peers ?? field!.bots) {
        if ("done" in r && r.done) continue;
        const d = (r.kart.x - k.x) ** 2 + (r.kart.z - k.z) ** 2;
        if (d > 45 ** 2) continue;
        let i = near.length;
        while (i > 0) {
          const b = near[i - 1].kart;
          if ((b.x - k.x) ** 2 + (b.z - k.z) ** 2 <= d) break;
          near[i] = near[i - 1];
          i--;
        }
        near[i] = r;
      }
    for (let i = 0; i < 3; i++) {
      const b = i < limit ? near[i]?.kart : undefined;
      if (!b) {
        this.loop("power", "engine", 0, 1, this.priorities[i]);
        continue;
      }
      const x = b.x - k.x,
        z = b.z - k.z,
        d = Math.hypot(x, z);
      const side = x * Math.cos(k.yaw) - z * Math.sin(k.yaw);
      this.loop(
        "power",
        "engine",
        (0.28 * (1 - d / 45)) / (1 + d * 0.09),
        0.54 + Math.abs(b.speed) * 0.016,
        this.priorities[i],
        clamp(side / Math.max(d, 3), -1, 1),
      );
    }
  }
  update(
    r: Race,
    k: Kart,
    input: Input,
    field: Field | undefined,
    impact: number,
    rough: boolean,
    coastal: boolean,
    peers?: Iterable<Rival>,
    networkLight?: number,
    finished = false,
  ) {
    if (!this.ctx || this.ctx.state !== "running") return;
    if (this.run !== r.splits) {
      this.reset();
      this.run = r.splits;
      if (this.theme === "racing") this.theme = undefined;
      this.lastUpdate = -1;
    }
    const remaining = networkLight ?? r.remaining;
    const phase = finished
      ? "finished"
      : networkLight !== undefined && remaining > 0
        ? "countdown"
        : r.phase;
    const changed = this.phase !== phase;
    const t = this.now,
      playing = phase === "racing",
      grid = phase === "countdown";
    if (changed && !(playing || grid)) this.reset(phase !== "paused");
    if (changed && phase === "finished") {
      this.shot("finish", 0.65);
      if (field)
        this.shot(
          field.standings()[0].id === "player" ? "cheer" : "loss",
          0.72,
          1,
          0.48,
        );
    }
    if (grid && this.light !== Math.ceil(remaining / 1000)) {
      this.light = Math.ceil(remaining / 1000);
      this.shot("beep", 0.52, 1.29 - this.light * 0.12);
    }
    if (playing && this.phase === "countdown") this.shot("beep", 0.65, 1.48);
    this.phase = phase;
    if (playing) {
      if (r.splits.length > this.gate) {
        this.gate = r.splits.length;
        this.shot("pass", 0.44);
      }
      if (k.boost && !this.boosted) this.shot("start", 0.67);
      this.boosted = k.boost;
      if (impact > 2 && t >= this.cooldown) {
        this.shot("hit", clamp(impact / 20), 1.1 - clamp(impact / 50) * 0.32);
        this.cooldown = t + 0.15;
      }
    }
    if (!changed && t - this.lastUpdate < 1 / 30) return;
    this.lastUpdate = t;
    this.themeFor(
      !r.mode ? "menu" : phase === "finished" ? "results" : "racing",
      phase === "paused",
    );
    if (phase === "selection") {
      const { open, rev, preview } = garage.getState();
      const elapsed = (performance.now() - rev) / 1500;
      const rpm =
        open && rev && elapsed < 1
          ? Math.sin(Math.PI * Math.pow(elapsed, 0.65))
          : 0;
      this.loop(
        "motor",
        "engine",
        rpm * 0.4,
        0.78 + rpm * roster[preview].stats.accel,
      );
      this.loop(
        "power",
        "engine",
        rpm * 0.32,
        0.55 + rpm * roster[preview].stats.speed,
      );
    }
    if (!(grid || playing)) return;
    const speed = Math.abs(k.speed),
      load = playing && input.gas && !input.brake ? 1 : 0;
    const rpm = clamp(
      grid
        ? 0.35 + 0.45 * Math.sin((remaining * Math.PI) / 1000) ** 2
        : speed / (cfg.max + cfg.accel * cfg.boostMultiplier) +
            0.09 * load -
            (input.brake ? 0.08 : 0),
    );
    this.loop("motor", "engine", 0.26 * (1 - rpm * 0.78), 0.8 + rpm * 1.2);
    this.loop(
      "power",
      "engine",
      0.12 + 0.28 * rpm + 0.08 * load,
      0.5 + rpm * 1.01,
    );
    this.loop(
      "skid",
      "effects",
      k.slide
        ? clamp(Math.abs(k.yaw - k.path) * 1.6) * clamp(speed / 32) * 0.6
        : 0,
      0.87 + rpm * 0.38,
    );
    this.loop("boost", "effects", k.boost ? 0.52 : 0);
    this.loop(
      "road",
      "effects",
      clamp(speed / 38) * (rough ? 0.37 : coastal ? 0.145 : 0.085),
      (coastal ? 0.84 : 0.64) + rpm * 0.7,
    );
    this.loop(
      "wind",
      "ambience",
      clamp((speed - 26) / 30) * 0.55,
      0.8 + rpm * 0.4,
    );
    const ambient = preferences.getState().environment;
    this.loop("coast", "ambience", ambient && coastal ? 0.37 : 0);
    this.loop("grove", "ambience", ambient && !coastal ? 0.28 : 0);
    this.rivals(field, k, peers);
  }
  dispose() {
    this.unsubscribe();
    this.abort.abort();
    this.reset();
    if (this.music) this.stop(this.music);
    this.buffers.clear();
    this.channels.clear();
    void this.ctx?.close().catch(() => {});
  }
}

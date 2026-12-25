import { ref } from "vue";
import { REVEAL_MS } from "../domain/celebration";

export type Effect = "roll" | "applause" | "grand";
/** Original, non-musical percussion and applause-like noise. No samples or melody.
 * A deterministic seed keeps tests reproducible and output bounded. */
export function effectSamples(kind: Effect, sampleRate: number): Float32Array {
  const duration = kind === "roll" ? REVEAL_MS / 1000 : kind === "grand" ? 2.25 : 1.55;
  const length = Math.ceil(duration * sampleRate);
  const output = new Float32Array(length);
  let seed = 71681, previous = 0;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const t = i / sampleRate;
    // High-passed unpitched noise, with finite attack and release.
    const texture = (noise - 0.75 * previous) / 1.75;
    previous = noise;
    let envelope: number;
    if (kind === "roll") {
      const phase = 5 * t + 2.2 * t * t;
      envelope = Math.exp(-8 * (phase % 1)) * (0.035 + 0.095 * t / duration);
    } else {
      const claps = Math.pow(Math.max(0, Math.sin(t * 2 * Math.PI * 13.7)), 10)
        + 0.66 * Math.pow(Math.max(0, Math.sin(t * 2 * Math.PI * 19.3 + 0.9)), 16)
        + 0.45 * Math.pow(Math.max(0, Math.sin(t * 2 * Math.PI * 23.1 + 1.9)), 13);
      const burst = 0.75 * Math.exp(-10 * t);
      envelope = (0.25 + 0.75 * (1 - t / duration)) * (0.045 * claps + 0.08 * burst);
      if (kind === "grand") envelope *= 1.38;
    }
    const fade = Math.min(1, t / 0.012, (duration - t) / 0.09);
    output[i] = Math.max(-0.38, Math.min(0.38, 3 * texture * envelope * Math.max(0, fade)));
  }
  return output;
}
// CC0 source effects are edited/normalized and distributed as same-origin CDN assets.
// See public/audio/CREDITS.md for provenance. No call to a third-party player.
export const EFFECT_FILES = {
  roll: "/audio/reveal-roll-v1.mp3",
  finale: "/audio/reveal-finale-v1.mp3",
} as const;
type Clip = keyof typeof EFFECT_FILES;
const KEY = "karaoke-star:tv-effects";
export function useCelebrationAudio() {
  let allowed = true;
  try { allowed = localStorage.getItem(KEY) !== "off"; } catch {}
  const enabled = ref(allowed);
  const Ctor = typeof window !== "undefined"
    ? window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined;
  const nativeSupported = typeof Audio !== "undefined";
  const supported = !!Ctor || nativeSupported;
  const ready = ref(false);
  let context: AudioContext | null = null;
  let current: AudioBufferSourceNode | null = null;
  let nativePlaying: HTMLAudioElement | null = null;
  let disposed = false, sequence = 0;
  const buffers: Partial<Record<Clip, AudioBuffer>> = {};
  const media: Partial<Record<Clip, HTMLAudioElement>> = {};
  const pending = new Set<Clip>();

  function stop() {
    sequence++;
    if (current) {
      try { current.stop(); } catch {}
      try { current.disconnect(); } catch {}
      current = null;
    }
    if (nativePlaying) {
      try { nativePlaying.pause(); nativePlaying.currentTime = 0; } catch {}
      nativePlaying = null;
    }
  }
  function prepareMedia() {
    for (const clip of Object.keys(EFFECT_FILES) as Clip[]) {
      if (nativeSupported && !media[clip]) {
        try {
          const m = new Audio(EFFECT_FILES[clip]);
          m.preload = "auto";
          media[clip] = m;
          m.load();
        } catch {}
      }
    }
  }
  function preload(ctx: AudioContext) {
    for (const clip of Object.keys(EFFECT_FILES) as Clip[]) {
      if (pending.has(clip) || buffers[clip]) continue;
      pending.add(clip);
      void (async () => {
        try {
          const response = await fetch(EFFECT_FILES[clip], { cache: "force-cache" });
          if (!response.ok) throw new Error("Arquivo de efeito indisponível.");
          const bytes = await response.arrayBuffer();
          // Callback form also supports older Smart TV Web Audio implementations.
          const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
            const job = ctx.decodeAudioData(bytes, resolve, reject);
            if (job && typeof job.catch === "function") void job.catch(reject);
          });
          if (!disposed && ctx === context) buffers[clip] = decoded;
        } catch {
          // HTMLAudio and bounded synthesized effects remain available.
        } finally { pending.delete(clip); }
      })();
    }
  }
  function primeNative() {
    const request = sequence;
    for (const m of Object.values(media)) {
      if (nativePlaying === m) continue;
      try {
        m.muted = true;
        m.volume = 0;
        const done = (ok: boolean) => {
          if (nativePlaying === m || request !== sequence || disposed) return;
          try { m.pause(); m.currentTime = 0; m.muted = false; m.volume = 1; } catch {}
          if (ok) ready.value = true;
        };
        const started = m.play();
        if (started && typeof started.then === "function") void started.then(() => done(true)).catch(() => done(false));
        else done(true);
      } catch { try { m.muted = false; m.volume = 1; } catch {} }
    }
  }
  function unlock() {
    if (!enabled.value || disposed) return;
    prepareMedia();
    if (!Ctor) { primeNative(); return; }
    try {
      if (!context) {
        context = new Ctor();
        context.onstatechange = () => { ready.value = context?.state === "running"; };
      }
      preload(context);
      if (context.state === "running") ready.value = true;
      else void context.resume().then(() => { ready.value = context?.state === "running"; }).catch(() => {});
    } catch { ready.value = false; primeNative(); }
  }
  function toggle() {
    if (enabled.value && ready.value) {
      enabled.value = false;
      stop();
    } else if (enabled.value && !ready.value) {
      unlock();
      return;
    } else {
      enabled.value = true;
      unlock();
    }
    try { localStorage.setItem(KEY, enabled.value ? "on" : "off"); } catch {}
  }
  function webAudio(kind: Effect, buffer?: AudioBuffer) {
    if (!context || context.state !== "running" || disposed) return false;
    try {
      if (!buffer) {
        const samples = effectSamples(kind, context.sampleRate);
        buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.getChannelData(0).set(samples);
      }
      const node = context.createBufferSource();
      node.buffer = buffer;
      current = node;
      // Mastered recordings already have peak headroom; no amplified/clipped gain.
      node.connect(context.destination);
      node.onended = () => {
        try { node.disconnect(); } catch {}
        if (current === node) current = null;
      };
      node.start();
      ready.value = true;
      return true;
    } catch { return false; }
  }
  function play(kind: Effect) {
    stop();
    if (!enabled.value || disposed) return;
    const clip: Clip = kind === "roll" ? "roll" : "finale";
    const decoded = buffers[clip];
    if (decoded && webAudio(kind, decoded)) return;
    // Native MP3 playback also works on televisions with no Web Audio decoder.
    prepareMedia();
    const m = media[clip];
    const request = sequence;
    const fallback = () => {
      if (request !== sequence || disposed || !enabled.value) return;
      if (nativePlaying === m) nativePlaying = null;
      ready.value = webAudio(kind);
    };
    if (!m) { fallback(); return; }
    try {
      m.currentTime = 0;
      m.muted = false;
      m.volume = 1;
      nativePlaying = m;
      const started = m.play();
      if (started && typeof started.then === "function") {
        void started.then(() => {
          if (request === sequence) ready.value = true;
        }).catch(fallback);
      } else ready.value = true;
    } catch { fallback(); }
  }
  function dispose() {
    disposed = true;
    stop();
    if (context) {
      try { void context.close().catch(() => {}); } catch {}
      context = null;
    }
    for (const m of Object.values(media)) {
      try { m.pause(); m.removeAttribute("src"); m.load(); } catch {}
    }
    ready.value = false;
  }
  return { enabled, ready, supported, unlock, toggle, play, stop, dispose };
}
export type CelebrationAudio = ReturnType<typeof useCelebrationAudio>;

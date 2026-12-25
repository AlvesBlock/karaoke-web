import { computed, onBeforeUnmount, ref, watch, type Ref } from "vue";
import { PitchDetector } from "pitchy";
import {
  createScorer,
  DEFAULT_WEIGHTS,
  frequencyToMidi,
  parseReference,
  playbackTime,
  validWeights,
  type MelodyReference,
  type Weights,
} from "../domain/vocal";
import type { PlayerState } from "./stage";
import { createAmbientAligner, type AmbientAnchor } from "../domain/ambient";
const KEY = "karaoke-star:vocal:v1";
type SavedReference = {
  id: string;
  offsetMs: number;
  reference: MelodyReference;
};
function load() {
  const refs: Record<string, SavedReference> = Object.create(null);
  let weights = { ...DEFAULT_WEIGHTS },
    latency = 0,
    ambientLatency = 0;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (validWeights(raw.weights)) weights = raw.weights;
    if (Number.isFinite(raw.latency) && Math.abs(raw.latency) <= 1000)
      latency = raw.latency;
    if (
      Number.isFinite(raw.ambientLatency) &&
      Math.abs(raw.ambientLatency) <= 1000
    )
      ambientLatency = raw.ambientLatency;
    for (const item of Array.isArray(raw.references)
      ? raw.references.slice(0, 100)
      : []) {
      try {
        const reference = parseReference(item.reference);
        if (
          typeof item.id === "string" &&
          /^[\w-]{1,80}$/.test(item.id) &&
          Number.isFinite(item.offsetMs) &&
          Math.abs(item.offsetMs) <= 30000
        )
          refs[reference.videoId] = {
            id: item.id,
            offsetMs: item.offsetMs,
            reference,
          };
      } catch {}
    }
  } catch {}
  return { refs, weights, latency, ambientLatency };
}
export function useVocal(
  active: Ref<{ id: string; videoId: string } | null>,
  clock: Ref<PlayerState>,
  frozen: Ref<boolean>,
  remote?: { mode: Ref<boolean>; anchor: Ref<AmbientAnchor | null> },
) {
  const initial = load();
  const references = ref(initial.refs),
    weights = ref<Weights>(initial.weights),
    directLatency = ref(initial.latency),
    ambientLatency = ref(initial.ambientLatency);
  const ambientMode = computed(() => remote?.mode.value ?? false);
  const latencyMs = computed(() =>
    ambientMode.value ? ambientLatency.value : directLatency.value,
  );
  const aligner = createAmbientAligner();
  const sync = computed(() => remote?.anchor.value ?? null);
  const enabled = ref(false),
    pending = ref(false),
    error = ref(""),
    storageError = ref(false);
  const devices = ref<MediaDeviceInfo[]>([]),
    selected = ref("");
  const level = ref(0),
    db = ref(-80),
    hz = ref<number | null>(null),
    midi = ref<number | null>(null),
    clarity = ref(0);
  const threshold = ref<number | null>(null),
    calibrating = ref(false);
  const reference = computed(() =>
    active.value ? (references.value[active.value.videoId] ?? null) : null,
  );
  let scorer: ReturnType<typeof createScorer> | null = null;
  const report = ref<ReturnType<
    ReturnType<typeof createScorer>["evaluate"]
  > | null>(null);
  let stream: MediaStream | null = null,
    context: AudioContext | null = null,
    source: MediaStreamAudioSourceNode | null = null;
  let timer: number | undefined,
    disposed = false,
    generation = 0;
  let noise: number[] = [],
    calibrationEnd = 0;
  function persist() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          references: Object.values(references.value),
          weights: weights.value,
          latency: directLatency.value,
          ambientLatency: ambientLatency.value,
        }),
      );
      storageError.value = false;
    } catch {
      storageError.value = true;
    }
  }
  function reset() {
    aligner.reset();
    scorer = reference.value ? createScorer(reference.value.reference) : null;
    report.value = null;
  }
  watch(
    [() => active.value?.id, reference, weights, latencyMs, ambientMode],
    reset,
    {
      immediate: true,
      deep: true,
      flush: "sync",
    },
  );
  watch([references, weights, directLatency, ambientLatency], persist, {
    deep: true,
  });
  function evaluate() {
    if (!scorer || !reference.value) return;
    report.value = scorer.evaluate(
      weights.value,
      latencyMs.value,
      reference.value.offsetMs,
      reference.value.id,
    );
  }
  watch(
    sync,
    (anchor) => {
      if (
        !ambientMode.value ||
        !enabled.value ||
        threshold.value === null ||
        calibrating.value ||
        frozen.value ||
        !scorer ||
        !reference.value ||
        !stream ||
        stream
          .getAudioTracks()
          .some((t) => t.muted || !t.enabled || t.readyState !== "live")
      ) {
        aligner.reset();
        return;
      }
      const offset = reference.value.offsetMs / 1000;
      aligner.update(anchor, (time, note) => scorer?.add(time - offset, note));
      if (anchor) evaluate();
    },
    { flush: "sync" },
  );
  watch(frozen, (value) => {
    if (value) aligner.reset();
  });
  function putReference(raw: unknown, offsetMs: number) {
    const parsed = parseReference(raw);
    if (!Number.isFinite(offsetMs) || Math.abs(offsetMs) > 30000)
      throw new Error("Deslocamento fora do intervalo de ±30 s.");
    if (
      !references.value[parsed.videoId] &&
      Object.keys(references.value).length >= 100
    )
      throw new Error("Limite de 100 referências locais.");
    references.value[parsed.videoId] = {
      id: crypto.randomUUID(),
      offsetMs,
      reference: parsed,
    };
  }
  function removeReference(id: string) {
    delete references.value[id];
  }
  function setSettings(w: Weights, latency: number) {
    if (
      !validWeights(w) ||
      !Number.isFinite(latency) ||
      Math.abs(latency) > 1000
    )
      throw new Error(
        "Os pesos inteiros devem somar 100; latência de ±1000 ms.",
      );
    weights.value = { ...w };
    if (ambientMode.value) ambientLatency.value = latency;
    else directLatency.value = latency;
  }
  function stop() {
    generation++;
    aligner.reset();
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    source?.disconnect();
    source = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (context) void context.close().catch(() => {});
    context = null;
    enabled.value = false;
    pending.value = false;
    threshold.value = null;
    calibrating.value = false;
    level.value = 0;
    db.value = -80;
    hz.value = null;
    midi.value = null;
    clarity.value = 0;
    noise = [];
    calibrationEnd = 0;
  }
  async function start() {
    if (enabled.value || pending.value || disposed) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      error.value =
        "A captura de microfone exige HTTPS e um navegador compatível.";
      return;
    }
    const attempt = ++generation;
    pending.value = true;
    error.value = "";
    try {
      const input = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selected.value ? { deviceId: { exact: selected.value } } : {}),
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
      if (disposed || attempt !== generation) {
        input.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = input;
      context = new AudioContext();
      await context.resume();
      if (disposed || attempt !== generation) return;
      const audio = context,
        analyser = audio.createAnalyser();
      analyser.fftSize = 4096;
      source = audio.createMediaStreamSource(input);
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize),
        detector = PitchDetector.forFloat32Array(samples.length);
      detector.clarityThreshold = 0.85;
      threshold.value = null;
      enabled.value = true;
      for (const track of input.getTracks())
        track.addEventListener(
          "ended",
          () => {
            if (attempt === generation) {
              stop();
              error.value = "A entrada de áudio foi desconectada.";
            }
          },
          { once: true },
        );
      function tick() {
        if (
          !enabled.value ||
          attempt !== generation ||
          audio.state !== "running"
        )
          return;
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        const rms = Math.sqrt(sum / samples.length);
        db.value = Math.max(-80, 20 * Math.log10(Math.max(rms, 0.0001)));
        level.value = Math.round(
          Math.max(0, Math.min(100, ((db.value + 60) / 60) * 100)),
        );
        if (calibrating.value) {
          noise.push(db.value);
          if (Date.now() >= calibrationEnd) {
            const sorted = noise.slice().sort((a, b) => a - b);
            const floor = sorted[Math.floor(sorted.length * 0.9)] ?? -80;
            calibrating.value = false;
            if (floor > -25 || noise.length < 12) {
              error.value =
                "Ruído excessivo ou amostras insuficientes. Calibre novamente em silêncio.";
              threshold.value = null;
            } else {
              threshold.value = Math.max(-55, floor + 10);
              error.value = "";
              reset();
            }
          }
        }
        const gate = threshold.value ?? -45;
        let pitch: number | null = null,
          confidence = 0;
        if (db.value >= gate && db.value < -0.1) {
          const [f, c] = detector.findPitch(samples, audio.sampleRate);
          confidence = c;
          if (f >= 65 && f <= 1500 && c >= 0.85) pitch = f;
        }
        clarity.value = Math.round(confidence * 100);
        hz.value = pitch;
        midi.value = pitch === null ? null : frequencyToMidi(pitch);
        if (
          calibrating.value ||
          threshold.value === null ||
          frozen.value ||
          !scorer ||
          !reference.value ||
          input
            .getAudioTracks()
            .some((t) => t.muted || !t.enabled || t.readyState !== "live")
        )
          return;
        const analysisDelay =
          latencyMs.value + (samples.length / audio.sampleRate) * 500;
        if (ambientMode.value) {
          // Capture dominant pitch only, compare later when consecutive TV samples bracket it.
          aligner.add(Date.now() - analysisDelay, midi.value);
          return;
        }
        const time = playbackTime(clock.value, Date.now(), analysisDelay);
        if (time === null) return;
        scorer.add(time - reference.value.offsetMs / 1000, midi.value);
        evaluate();
      }
      timer = window.setInterval(tick, 60);
      try {
        devices.value = (
          await navigator.mediaDevices.enumerateDevices()
        ).filter((d) => d.kind === "audioinput");
      } catch {}
    } catch {
      if (attempt === generation) {
        stop();
        error.value =
          "Não foi possível acessar o microfone. Confira a permissão e a conexão.";
      }
    } finally {
      if (attempt === generation) pending.value = false;
    }
  }
  function calibrate() {
    if (!enabled.value || clock.value.playing) return;
    threshold.value = null;
    noise = [];
    calibrationEnd = Date.now() + 1700;
    calibrating.value = true;
    error.value = "";
  }
  function onVisibility() {
    if (ambientMode.value && document.hidden) stop();
  }
  document.addEventListener("visibilitychange", onVisibility);
  onBeforeUnmount(() => {
    document.removeEventListener("visibilitychange", onVisibility);
    disposed = true;
    stop();
  });
  return {
    references,
    ambientMode,
    sync,
    reference,
    weights,
    latencyMs,
    enabled,
    pending,
    error,
    storageError,
    devices,
    selected,
    level,
    db,
    hz,
    midi,
    clarity,
    threshold,
    calibrating,
    report,
    start,
    stop,
    calibrate,
    putReference,
    removeReference,
    setSettings,
    reset,
  };
}
export type VocalController = ReturnType<typeof useVocal>;

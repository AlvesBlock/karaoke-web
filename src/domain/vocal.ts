// Scores are evidence of pitch/temporal accuracy, not a judgement of vocal quality.
export type MelodyNote = { start: number; end: number; midi: number };
export type MelodyReference = {
  version: 1;
  videoId: string;
  notes: MelodyNote[];
};
export type Weights = { pitch: number; rhythm: number; notes: number };
export const DEFAULT_WEIGHTS: Weights = { pitch: 50, rhythm: 30, notes: 20 };
export const FRAME_SECONDS = 0.1;
export const MIN_COVERAGE = 0.8;
export type TechnicalResult = {
  version: 1;
  videoId: string;
  score: number;
  pitch: number;
  rhythm: number;
  notes: number;
  coverage: number;
  voicedSeconds: number;
  weights: Weights;
  latencyMs: number;
  referenceOffsetMs: number;
  referenceId: string;
};
const round = (n: number) => Math.round(n * 10) / 10;
const number = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
export function validWeights(w: unknown): w is Weights {
  if (!w || typeof w !== "object") return false;
  const { pitch, rhythm, notes } = w as Weights;
  return (
    [pitch, rhythm, notes].every(
      (v) => Number.isInteger(v) && v >= 0 && v <= 100,
    ) && pitch + rhythm + notes === 100
  );
}
export function parseReference(raw: unknown): MelodyReference {
  const r = raw as MelodyReference | null;
  if (
    !r ||
    r.version !== 1 ||
    typeof r.videoId !== "string" ||
    !/^[\w-]{11}$/.test(r.videoId) ||
    !Array.isArray(r.notes) ||
    !r.notes.length ||
    r.notes.length > 10000
  )
    throw new Error(
      "Referência inválida: informe versão 1, ID do vídeo e notas.",
    );
  const notes = r.notes
    .map((n) => {
      if (
        !n ||
        !number(n.start) ||
        !number(n.end) ||
        !number(n.midi) ||
        n.start < 0 ||
        n.end <= n.start ||
        n.end > 1200 ||
        !Number.isInteger(n.midi) ||
        n.midi < 0 ||
        n.midi > 127
      )
        throw new Error(
          "Nota inválida: use segundos e número MIDI inteiro de 0 a 127.",
        );
      return { start: n.start, end: n.end, midi: n.midi };
    })
    .sort((a, b) => a.start - b.start);
  if (notes.some((n, i) => i > 0 && n.start < notes[i - 1]!.end - 0.001))
    throw new Error(
      "A referência precisa ser monofônica, sem notas sobrepostas.",
    );
  return { version: 1, videoId: r.videoId, notes };
}
export function frequencyToMidi(hz: number) {
  return 69 + 12 * Math.log2(hz / 440);
}
export function noteName(midi: number) {
  const n = Math.round(midi);
  return (
    [
      "Dó",
      "Dó♯",
      "Ré",
      "Ré♯",
      "Mi",
      "Fá",
      "Fá♯",
      "Sol",
      "Sol♯",
      "Lá",
      "Lá♯",
      "Si",
    ][((n % 12) + 12) % 12] + String(Math.floor(n / 12) - 1)
  );
}
export function scoreFromParts(
  pitch: number,
  rhythm: number,
  notes: number,
  weights: Weights,
) {
  return round(
    (pitch * weights.pitch + rhythm * weights.rhythm + notes * weights.notes) /
      100,
  );
}
export function hybridScore(technical: number, audience: number) {
  return round((technical + audience) / 2);
}
export function validTechnical(
  value: unknown,
  videoId: string | undefined,
): value is TechnicalResult {
  if (!value || typeof value !== "object") return false;
  const t = value as TechnicalResult;
  return (
    t.version === 1 &&
    t.videoId === videoId &&
    /^[\w-]{11}$/.test(t.videoId) &&
    [t.score, t.pitch, t.rhythm, t.notes, t.coverage].every(
      (v) => number(v) && v >= 0 && v <= 100,
    ) &&
    t.coverage >= MIN_COVERAGE * 100 &&
    number(t.voicedSeconds) &&
    t.voicedSeconds >= 1 &&
    t.voicedSeconds <= 1200 &&
    validWeights(t.weights) &&
    t.score === scoreFromParts(t.pitch, t.rhythm, t.notes, t.weights) &&
    number(t.latencyMs) &&
    Math.abs(t.latencyMs) <= 1000 &&
    number(t.referenceOffsetMs) &&
    Math.abs(t.referenceOffsetMs) <= 30000 &&
    typeof t.referenceId === "string" &&
    /^[\w-]{1,80}$/.test(t.referenceId)
  );
}
export function playbackTime(
  clock: {
    ready: boolean;
    playing: boolean;
    elapsed: number;
    sampledAt?: number;
    error: string;
  },
  now: number,
  latencyMs: number,
) {
  const delta = now - (clock.sampledAt ?? 0);
  if (
    !clock.ready ||
    !clock.playing ||
    clock.error ||
    delta < 0 ||
    delta > 350 ||
    !number(clock.elapsed)
  )
    return null;
  return clock.elapsed + (delta - latencyMs) / 1000;
}
export function createScorer(reference: MelodyReference) {
  const frames = new Map<number, number | null>();
  const expected = new Map<number, number>();
  for (const n of reference.notes) {
    for (
      let i = Math.max(0, Math.ceil(n.start / FRAME_SECONDS - 0.5));
      (i + 0.5) * FRAME_SECONDS < n.end;
      i++
    )
      expected.set(i, n.midi);
  }
  const end = reference.notes[reference.notes.length - 1]!.end;
  const start = reference.notes[0]!.start;
  function add(seconds: number, midi: number | null) {
    if (!number(seconds) || seconds < start || seconds >= end) return;
    const i = Math.floor(seconds / FRAME_SECONDS);
    if (!frames.has(i)) frames.set(i, number(midi) ? midi : null);
  }
  function evaluate(
    weights: Weights,
    latencyMs: number,
    referenceOffsetMs: number,
    referenceId: string,
  ) {
    let observed = 0,
      voiced = 0,
      correct = 0,
      pitchSum = 0,
      falsePositive = 0;
    for (const [i, midi] of frames) {
      const target = expected.get(i);
      if (target === undefined) {
        if (midi !== null) falsePositive++;
        continue;
      }
      observed++;
      if (midi === null) continue;
      voiced++;
      const cents = Math.abs(midi - target) * 100;
      pitchSum += Math.max(0, 1 - Math.max(0, cents - 25) / 125);
      if (cents <= 50) correct++;
    }
    const coverage = expected.size ? (100 * observed) / expected.size : 0;
    const pitch = observed ? round((100 * pitchSum) / observed) : 0;
    const notes = observed ? round((100 * correct) / observed) : 0;
    const rhythm = observed
      ? round((200 * voiced) / (observed + voiced + falsePositive))
      : 0;
    const report = {
      coverage: round(coverage),
      pitch,
      rhythm,
      notes,
      voicedSeconds: round(voiced * FRAME_SECONDS),
    };
    const result: TechnicalResult | null =
      expected.size >= 30 &&
      coverage >= 100 * MIN_COVERAGE &&
      voiced >= 10 &&
      validWeights(weights)
        ? {
            ...report,
            version: 1,
            videoId: reference.videoId,
            score: scoreFromParts(pitch, rhythm, notes, weights),
            weights: { ...weights },
            latencyMs,
            referenceOffsetMs,
            referenceId,
          }
        : null;
    return { ...report, result };
  }
  return { add, evaluate };
}

import { describe, expect, it } from "vitest";
import { PitchDetector } from "pitchy";
import {
  createScorer,
  DEFAULT_WEIGHTS,
  frequencyToMidi,
  parseReference,
  playbackTime,
  validTechnical,
  validWeights,
} from "../src/domain/vocal";
import {
  addEntry,
  beginEntry,
  blankSession,
  finishEntry,
  restoreSession,
} from "../src/domain/session";
const videoId = "fakeVideo01";
const exercise = parseReference({
  version: 1,
  videoId,
  notes: [{ start: 0, end: 4, midi: 69 }],
});
const evaluate = (scorer: ReturnType<typeof createScorer>) =>
  scorer.evaluate(DEFAULT_WEIGHTS, 0, 0, "test-reference");
const perform = (midi: number | null, frames = 40) => {
  const scorer = createScorer(exercise);
  for (let i = 0; i < frames; i++) scorer.add((i + 0.5) / 10, midi);
  return scorer;
};
describe("análise vocal local", () => {
  it("detecta tom isolado de 440 Hz por Pitchy", () => {
    const buffer = Float32Array.from(
      { length: 4096 },
      (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * i) / 48000),
    );
    const [hz, clarity] = PitchDetector.forFloat32Array(
      buffer.length,
    ).findPitch(buffer, 48000);
    expect(hz).toBeCloseTo(440, 0);
    expect(clarity).toBeGreaterThan(0.95);
    expect(frequencyToMidi(hz)).toBeCloseTo(69, 1);
  });
  it("rejeita dados malformados, sobrepostos e ID inválido", () => {
    expect(() => parseReference({ ...exercise, videoId: "bad" })).toThrow();
    expect(() =>
      parseReference({
        ...exercise,
        notes: [
          { start: 0, end: 4, midi: 69 },
          { start: 3, end: 5, midi: 70 },
        ],
      }),
    ).toThrow();
    expect(() =>
      parseReference({ ...exercise, notes: [{ start: 0, end: 4, midi: 128 }] }),
    ).toThrow();
  });
  it("pontua referência perfeita, desafinação e silêncio parcial", () => {
    expect(evaluate(perform(69)).result?.score).toBe(100);
    expect(evaluate(perform(70)).result?.score).toBeLessThan(70);
    const partial = perform(69, 20);
    for (let i = 20; i < 40; i++) partial.add((i + 0.5) / 10, null);
    expect(evaluate(partial).result?.score).toBeLessThan(70);
  });
  it("não inventa nota para silêncio ou cobertura insuficiente", () => {
    expect(evaluate(perform(null)).result).toBeNull();
    expect(evaluate(perform(69, 31)).result).toBeNull();
    expect(evaluate(perform(69, 32)).result).not.toBeNull();
  });
  it("não conta replay do mesmo intervalo novamente", () => {
    const s = perform(70);
    for (let i = 0; i < 40; i++) s.add((i + 0.5) / 10, 69);
    expect(evaluate(s).result?.score).toBe(evaluate(perform(70)).result?.score);
  });
  it("não amostra relógio pausado, atrasado ou em erro", () => {
    const c = {
      ready: true,
      playing: true,
      elapsed: 10,
      sampledAt: 1000,
      error: "",
    };
    expect(playbackTime(c, 1100, 50)).toBeCloseTo(10.05, 3);
    expect(playbackTime({ ...c, playing: false }, 1100, 0)).toBeNull();
    expect(playbackTime(c, 1500, 0)).toBeNull();
    expect(playbackTime({ ...c, error: "offline" }, 1100, 0)).toBeNull();
  });
  it("valida pesos e rastreabilidade", () => {
    expect(validWeights({ pitch: 50, rhythm: 30, notes: 10 })).toBe(false);
    const t = evaluate(perform(69)).result!;
    expect(validTechnical(t, videoId)).toBe(true);
    expect(validTechnical({ ...t, score: 91 }, videoId)).toBe(false);
    expect(validTechnical(t, "otherVideo1")).toBe(false);
  });
  it("persiste nota técnica e híbrida, rejeita fraude de vínculo", () => {
    const s = blankSession(),
      song = { id: videoId, title: "Exercício isolado" };
    const t = evaluate(perform(69)).result!;
    addEntry(s, "A", song, "a");
    beginEntry(s, "a");
    expect(
      finishEntry(s, 0, false, {
        source: "technical",
        technical: { ...t, videoId: "otherVideo1" },
      }),
    ).toBe(false);
    expect(
      finishEntry(s, 0, false, { source: "technical", technical: t }),
    ).toBe(true);
    expect(restoreSession(JSON.stringify(s))?.entries[0]).toMatchObject({
      score: 100,
      scoreSource: "technical",
      technical: t,
    });
    addEntry(s, "B", song, "b");
    beginEntry(s, "b");
    expect(
      finishEntry(s, 0, false, {
        source: "hybrid",
        technical: t,
        votes: 3,
        audienceScore: 80,
      }),
    ).toBe(true);
    expect(restoreSession(JSON.stringify(s))?.entries[1]).toMatchObject({
      score: 90,
      scoreSource: "hybrid",
      voteCount: 3,
      audienceScore: 80,
    });
    s.entries[1]!.score = 99;
    expect(restoreSession(JSON.stringify(s))?.entries[1]?.score).toBeNull();
  });
});

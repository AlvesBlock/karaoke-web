import { describe, expect, it } from "vitest";
import { encouragement, REVEAL_MS, revealScore } from "../src/domain/celebration";
import { effectSamples } from "../src/services/celebration-audio";

describe("revelação da nota", () => {
  it("sobe até a nota real, não ultrapassa nem inventa pontuação", () => {
    for (const score of [0, 21.4, 59.9, 80, 95.5, 100]) {
      const values = Array.from({ length: 101 }, (_, i) => revealScore(score, i / 100));
      expect(values[0]).toBe(0);
      expect(values[100]).toBe(score);
      expect(values.every((v, i) => v <= score && (i === 0 || v >= values[i - 1]!))).toBe(true);
    }
  });
  it("mantém mensagens positivas e distingue ausência de nota e participação", () => {
    expect(encouragement(75, true).title).toBe("Valeu pelo show!");
    expect(encouragement(null).title).toMatch(/Valeu/);
    expect(encouragement(0).title).toBe("É isso aí!");
    expect(encouragement(60).title).toBe("Muito bom!");
    expect(encouragement(80).title).toBe("Mandou muito bem!");
    expect(encouragement(95).title).toBe("Espetacular!");
  });
});
describe("efeitos sonoros sintéticos", () => {
  it("gera apenas efeitos curtos, finitos, com amplitude limitada e início/fim suaves", () => {
    for (const kind of ["roll", "applause", "grand"] as const) {
      const samples = effectSamples(kind, 24000);
      expect(samples.length / 24000).toBeLessThanOrEqual(REVEAL_MS / 1000);
      expect(samples.every(v => Number.isFinite(v) && Math.abs(v) <= 0.381)).toBe(true);
      expect(samples.some(v => Math.abs(v) > .005)).toBe(true);
      expect(samples[0]).toBeCloseTo(0);
      expect(samples[samples.length-1]).toBeCloseTo(0, 2);
    }
  });
});

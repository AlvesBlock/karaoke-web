import { describe, it, expect } from "vitest";
import {
  ambientAnchor,
  createAmbientAligner,
  type AmbientAnchor,
} from "../src/domain/ambient";
describe("sincronização acústica remota", () => {
  const player = {
    ready: true,
    playing: true,
    elapsed: 12,
    duration: 180,
    error: "",
  };
  it("traduz durações sem depender do relógio da TV e rejeita incerteza/telemetria antiga", () => {
    const timing = { sampleId: 1, ageMs: 100, screenRttMs: 80, ack: 3 };
    expect(ambientAnchor(player, timing, 10000, 100, 3)).toEqual({
      sampleId: 1,
      at: 9810,
      elapsed: 12,
      playing: true,
      uncertaintyMs: 190,
    });
    expect(ambientAnchor(player, timing, 10000, 401, 3)).toBeNull();
    expect(ambientAnchor(player, timing, 10000, 100, 4)).toBeNull();
    expect(
      ambientAnchor(player, { ...timing, ageMs: 2500 }, 10000, 100, 3),
    ).toBeNull();
  });
  it("interpola apenas amostras entre posições contínuas, descartando saltos e pausas", () => {
    const a = createAmbientAligner();
    const frames: number[][] = [];
    const put = (anchor: AmbientAnchor | null) =>
      a.update(anchor, (time, note) => frames.push([time, note ?? 0]));
    const first = {
      sampleId: 1,
      at: 1000,
      elapsed: 10,
      playing: true,
      uncertaintyMs: 100,
    };
    put(first);
    a.add(1500, 69);
    a.add(1900, 70);
    put({ ...first, sampleId: 2, at: 2000, elapsed: 11 });
    expect(frames).toEqual([
      [10.5, 69],
      [10.9, 70],
    ]);
    a.add(2500, 69);
    put({ ...first, sampleId: 3, at: 3000, elapsed: 30 });
    a.add(3500, 69);
    put({ ...first, sampleId: 4, at: 4000, elapsed: 31, playing: false });
    a.add(4500, 70);
    put(null);
    expect(frames).toHaveLength(2);
  });
});

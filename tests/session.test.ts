import { describe, expect, it } from "vitest";
import {
  addEntry,
  beginEntry,
  blankSession,
  cancelEntry,
  closeRound,
  finishEntry,
  migrateLegacy,
  moveEntry,
  ranking,
  restoreSession,
  videoIdFromInput,
} from "../src/domain/session";
const song = { id: "fakeVideo01", title: "Vídeo fictício para teste" };
describe("fluxo da rodada", () => {
  it("cadastra, inicia, encerra sem inventar notas e arquiva", () => {
    const s = blankSession();
    expect(addEntry(s, " Carlos ", song, "a")).toBe(true);
    expect(addEntry(s, "Esther", song, "b")).toBe(true);
    expect(beginEntry(s, "a")).toBe(true);
    expect(beginEntry(s, "b")).toBe(false);
    expect(closeRound(s, "round", new Date())).toBe(false);
    expect(finishEntry(s, null)).toBe(true);
    expect(s.entries[0]?.score).toBeNull();
    expect(beginEntry(s, "b")).toBe(true);
    expect(finishEntry(s, 105)).toBe(false);
    expect(finishEntry(s, 92.5)).toBe(true);
    expect(ranking(s.entries).map((e) => e.singer)).toEqual(["Esther"]);
    expect(closeRound(s, "round", new Date("2026-12-25T00:00:00Z"))).toBe(true);
    expect(s.entries).toEqual([]);
    expect(s.history[0]?.entries[0]?.score).toBeNull();
    expect(s.roundName).toBe("Rodada 2");
  });
  it("reordena exclusivamente itens aguardando", () => {
    const s = blankSession();
    addEntry(s, "A", song, "a");
    addEntry(s, "B", song, "b");
    addEntry(s, "C", song, "c");
    beginEntry(s, "a");
    expect(moveEntry(s, "a", 1)).toBe(false);
    expect(moveEntry(s, "c", -1)).toBe(true);
    expect(s.entries.map((e) => e.id)).toEqual(["a", "c", "b"]);
    expect(cancelEntry(s)).toBe(true);
    expect(s.entries[0]?.status).toBe("waiting");
  });
  it("não inicia sem música e não cadastra nomes vazios", () => {
    const s = blankSession();
    expect(addEntry(s, "   ", song, "a")).toBe(false);
    expect(addEntry(s, "A", null, "a")).toBe(true);
    expect(addEntry(s, "B", song, "a")).toBe(false);
    expect(beginEntry(s, "a")).toBe(false);
  });
  it("mantém notas manuais zero e exclui puladas do ranking", () => {
    const s = blankSession();
    addEntry(s, "A", song, "a");
    addEntry(s, "B", song, "b");
    beginEntry(s, "a");
    finishEntry(s, 0);
    beginEntry(s, "b");
    finishEntry(s, 100, true);
    expect(s.entries[1]?.score).toBeNull();
    expect(ranking(s.entries)[0]?.score).toBe(0);
  });
});
describe("persistência e migração", () => {
  it("restaura apresentação ativa para fila sem autoplay", () => {
    const s = blankSession();
    addEntry(s, "A", song, "a");
    beginEntry(s, "a");
    const restored = restoreSession(JSON.stringify(s));
    expect(restored?.activeId).toBeNull();
    expect(restored?.entries[0]?.status).toBe("waiting");
  });
  it("rejeita JSON ou schema inválido", () => {
    expect(restoreSession("{")).toBeNull();
    expect(restoreSession('{"version":1}')).toBeNull();
  });
  it("preserva nomes e títulos antigos sem importar pontuação simulada", () => {
    const m = migrateLegacy(
      JSON.stringify([
        { name: "A", song: "Música A", status: "Aguardando", score: 99 },
      ]),
      JSON.stringify([
        { rankings: [{ name: "B", song: "Música B", score: 100 }] },
      ]),
    );
    expect(m.entries[0]).toMatchObject({
      singer: "A",
      legacyTitle: "Música A",
      song: null,
      score: null,
      status: "waiting",
    });
    expect(m.history[0]).toMatchObject({ legacy: true });
    expect(m.history[0]?.entries[0]?.score).toBeNull();
  });
});
describe("validação de vídeo", () => {
  it("aceita IDs e URLs do YouTube válidos, rejeita outros domínios e scripts", () => {
    expect(videoIdFromInput(song.id)).toBe(song.id);
    expect(videoIdFromInput("https://youtu.be/" + song.id)).toBe(song.id);
    expect(videoIdFromInput("https://www.youtube.com/watch?v=" + song.id)).toBe(
      song.id,
    );
    expect(
      videoIdFromInput("https://youtube.com.evil.example/watch?v=" + song.id),
    ).toBeNull();
    expect(videoIdFromInput("javascript:alert(1)")).toBeNull();
  });
});

it("persiste a procedência da nota do público e quantidade real de votos", () => {
  const s = blankSession();
  addEntry(s, "A", song, "a");
  beginEntry(s, "a");
  expect(finishEntry(s, 90, false, { source: "audience", votes: 2 })).toBe(
    true,
  );
  expect(closeRound(s, "round", new Date())).toBe(true);
  expect(
    restoreSession(JSON.stringify(s))?.history[0]?.entries[0],
  ).toMatchObject({ score: 90, scoreSource: "audience", voteCount: 2 });
});

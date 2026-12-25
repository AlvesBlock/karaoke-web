import { describe, it, expect } from "vitest";
import {
  PARTICIPATION_POINTS,
  interactiveScore,
  validInteractive,
  celebrationStyle,
} from "../src/domain/experience";
import {
  blankSession,
  addEntry,
  beginEntry,
  finishEntry,
  restoreSession,
} from "../src/domain/session";
import { buildArena, freePolicy, draftCompetition, parsePolicy } from "../src/domain/arena";
describe("apuração interativa", () => {
  it("pondera todas as fontes e redistribui os pesos ausentes", () => {
    const audience = { score: 80, count: 2 },
      reactions = { score: 90, count: 3, participants: 2 };
    expect(interactiveScore({ audience, ambient: 70, reactions })?.score).toBe(
      77.5,
    );
    expect(
      interactiveScore({ audience: null, ambient: null, reactions })?.score,
    ).toBe(90);
    expect(
      interactiveScore({ audience: null, ambient: null, reactions: null }),
    ).toBeNull();
    const x = interactiveScore({ audience, ambient: null, reactions })!;
    expect(x.score).toBe(81.5);
    expect(validInteractive(x)).toBe(true);
    expect(validInteractive({ ...x, score: 100 })).toBe(false);
  });
  it("não aceita evidência acústica inexistente; mantém nota interativa e histórico separado", () => {
    const session = blankSession();
    addEntry(
      session,
      "Cantor",
      { id: "fakeVideo01", title: "Faixa de teste" },
      "one",
    );
    beginEntry(session, "one");
    const invalid = interactiveScore({
      audience: null,
      ambient: 100,
      reactions: null,
    })!;
    expect(
      finishEntry(session, 100, false, {
        source: "interactive",
        result: invalid,
      }),
    ).toBe(false);
    const x = interactiveScore({
      audience: null,
      ambient: null,
      reactions: { score: 95, count: 1, participants: 1 },
    })!;
    expect(
      finishEntry(session, 95, false, { source: "interactive", result: x }),
    ).toBe(true);
    const restored = restoreSession(JSON.stringify(session))!;
    expect(restored.entries[0]!.scoreSource).toBe("interactive");
    expect(buildArena(restored.entries, freePolicy()).standings[0]!.score).toBe(
      95,
    );
    expect(celebrationStyle(95)).toBe("champion");
    expect(celebrationStyle(null)).toBe("thanks");
  });
});

describe("pontuação recreativa de conclusão na TV", () => {
  it("registra 75 como participação, não uma nota técnica, e restaura sem alterar notas anteriores", () => {
    const s = blankSession();
    const song = { id: "fakeVideo01", title: "Teste" };
    addEntry(s, "Sem avaliação", song, "one");
    addEntry(s, "Nota real", song, "two");
    beginEntry(s, "one");
    expect(finishEntry(s, 99, false, { source: "participation" })).toBe(false);
    expect(finishEntry(s, PARTICIPATION_POINTS, false, { source: "participation" })).toBe(true);
    beginEntry(s, "two");
    expect(finishEntry(s, 0)).toBe(true);
    const restored = restoreSession(JSON.stringify(s))!;
    expect(restored.entries[0]).toMatchObject({ score: 75, scoreSource: "participation" });
    expect(restored.entries[0]?.technical).toBeUndefined();
    expect(restored.entries[1]?.score).toBe(0);
    expect(buildArena(restored.entries, freePolicy()).standings[0]?.source).toBe("participation");
    expect(buildArena(restored.entries, draftCompetition("manual")).standings.map(x => x.id)).toEqual(["two"]);
    expect(parsePolicy(draftCompetition("participation"))).toBeNull();
    restored.entries[0]!.score = 100;
    expect(restoreSession(JSON.stringify(restored))?.entries[0]?.score).toBeNull();
  });
  it("mantém apresentações puladas e locais sem avaliação sem nota", () => {
    const s = blankSession(), song = { id: "fakeVideo01", title: "Teste" };
    addEntry(s, "Pulada", song, "one");
    addEntry(s, "Local", song, "two");
    beginEntry(s, "one");
    expect(finishEntry(s, PARTICIPATION_POINTS, true, { source: "participation" })).toBe(true);
    beginEntry(s, "two");
    expect(finishEntry(s, null)).toBe(true);
    expect(s.entries.every(x => x.score === null && x.scoreSource === undefined)).toBe(true);
  });
});

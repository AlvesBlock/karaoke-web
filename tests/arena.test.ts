import { describe, expect, it } from "vitest";
import {
  buildArena,
  configureRound,
  draftCompetition,
  exclusion,
  freePolicy,
  parsePolicy,
} from "../src/domain/arena";
import {
  addEntry,
  beginEntry,
  blankSession,
  cancelEntry,
  closeRound,
  finishEntry,
  restoreSession,
  type Entry,
  type Evaluation,
} from "../src/domain/session";
import {
  DEFAULT_WEIGHTS,
  scoreFromParts,
  type TechnicalResult,
  type Weights,
} from "../src/domain/vocal";
import { arenaPodium } from "../src/services/stage";
const song = { id: "fakeVideo01", title: "Exercício fictício" };
const entry = (
  id: string,
  score: number | null,
  evaluation?: Evaluation,
  skip = false,
): Entry => {
  const s = blankSession();
  addEntry(s, id, song, id);
  beginEntry(s, id);
  if (!finishEntry(s, score, skip, evaluation))
    throw new Error("fixture inválida");
  return s.entries[0]!;
};
const tech = (weights: Weights = DEFAULT_WEIGHTS): TechnicalResult => {
  const parts = { pitch: 96, rhythm: 80, notes: 90 };
  return {
    version: 1,
    videoId: song.id,
    ...parts,
    score: scoreFromParts(parts.pitch, parts.rhythm, parts.notes, weights),
    coverage: 100,
    voicedSeconds: 4,
    weights,
    latencyMs: 0,
    referenceOffsetMs: 0,
    referenceId: "exercise",
  };
};
describe("Arena 2.3", () => {
  it("não cria avaliação sem nota, exclui puladas e mantém zero válido", () => {
    const waiting = {
      ...entry("waiting", 100),
      status: "waiting" as const,
      score: null,
    };
    const b = buildArena(
      [
        entry("A", 0),
        entry("B", null),
        entry("C", 99, undefined, true),
        waiting,
      ],
      freePolicy(),
    );
    expect(b.standings.map((x) => [x.id, x.score])).toEqual([["A", 0]]);
    expect(b.excluded.map((x) => x.reason)).toEqual(["unscored", "skipped"]);
    expect(b.pending).toBe(1);
    expect(b.average).toBe(0);
    expect(b.awardCount).toBe(0);
  });
  it("preserva empate e não cria desempate pela quantidade de votos ou ordem alfabética", () => {
    const b = buildArena(
      [entry("A", 93), entry("B", 93), entry("C", 89)],
      draftCompetition("manual"),
    );
    expect(b.standings.map((x) => x.position)).toEqual([1, 1, 3]);
    expect(b.leaders.map((x) => x.id)).toEqual(["A", "B"]);
    expect(b.average).toBe(91.7);
  });
  it("separa modalidade e exige voto real e quantidade mínima", () => {
    const e = [
      entry("manual", 100),
      entry("poucos", 95, { source: "audience", votes: 2 }),
      entry("publico", 90, { source: "audience", votes: 3 }),
    ];
    const b = buildArena(e, draftCompetition("audience", 3));
    expect(b.standings.map((x) => x.id)).toEqual(["publico"]);
    expect(b.excluded.map((x) => x.reason)).toEqual(["source", "votes"]);
    expect(
      buildArena(e, freePolicy(), "manual").standings.map((x) => x.id),
    ).toEqual(["manual"]);
    expect(exclusion({ ...e[2]!, voteCount: undefined }, freePolicy())).toBe(
      "invalid",
    );
  });
  it("verifica os pesos técnicos fixados e a integridade da nota híbrida", () => {
    const t = tech(),
      wrong = tech({ pitch: 40, rhythm: 40, notes: 20 });
    const valid = entry("A", null, { source: "technical", technical: t });
    const divergent = entry("B", null, {
      source: "technical",
      technical: wrong,
    });
    const p = draftCompetition("technical");
    expect(exclusion(valid, p)).toBeNull();
    expect(exclusion(divergent, p)).toBe("weights");
    expect(exclusion({ ...valid, score: 99 }, p)).toBe("invalid");
    const h = entry("H", null, {
      source: "hybrid",
      technical: t,
      audienceScore: 80,
      votes: 3,
    });
    expect(exclusion(h, draftCompetition("hybrid", 3))).toBeNull();
    expect(exclusion({ ...h, score: 100 }, draftCompetition("hybrid", 3))).toBe(
      "invalid",
    );
    expect(exclusion(h, draftCompetition("hybrid", 4))).toBe("votes");
  });
  it("conquistas decorrem somente das notas e medidas válidas classificadas", () => {
    const b = buildArena(
      [
        entry("A", 100),
        entry("B", 90),
        entry("C", 89.9),
        entry("D", null, { source: "technical", technical: tech() }),
      ],
      freePolicy(),
    );
    expect(b.standings.find((e) => e.id === "A")?.awards).toEqual([
      "Nota máxima",
    ]);
    expect(b.standings.find((e) => e.id === "B")?.awards).toEqual([
      "Estrela 90+",
    ]);
    expect(b.standings.find((e) => e.id === "C")?.awards).toEqual([]);
    expect(b.standings.find((e) => e.id === "D")?.awards).toContain(
      "Afinação 95+",
    );
    expect(
      buildArena([entry("A", 100)], draftCompetition("audience", 1)).awardCount,
    ).toBe(0);
  });
  it("valida política e permite alterar critérios somente antes da preparação", () => {
    const s = blankSession();
    expect(
      parsePolicy({
        mode: "competition",
        source: "audience",
        minimumVotes: 51,
      }),
    ).toBeNull();
    expect(
      parsePolicy({
        mode: "competition",
        source: "technical",
        minimumVotes: 1,
        weights: { pitch: 25, rhythm: 20, notes: 5 },
      }),
    ).toBeNull();
    expect(configureRound(s, draftCompetition("audience", 2))).toBe(true);
    addEntry(s, "A", song, "A");
    expect(configureRound(s, draftCompetition("manual"))).toBe(true);
    beginEntry(s, "A");
    cancelEntry(s);
    expect(s.policyLocked).toBe(true);
    expect(configureRound(s, freePolicy())).toBe(false);
    const restored = restoreSession(JSON.stringify(s))!;
    expect(restored.policyLocked).toBe(true);
    expect(configureRound(restored, freePolicy())).toBe(false);
  });
  it("arquiva política, herda regra em nova rodada desbloqueada e mantém histórico imutável", () => {
    const s = blankSession();
    configureRound(s, draftCompetition("audience", 3));
    addEntry(s, "A", song, "A");
    beginEntry(s, "A");
    finishEntry(s, 90, false, { source: "audience", votes: 3 });
    closeRound(s, "r1", new Date());
    expect(s.policyLocked).toBe(false);
    expect(s.policy).toMatchObject({
      mode: "competition",
      source: "audience",
      minimumVotes: 3,
    });
    configureRound(s, freePolicy());
    expect(s.history[0]?.policy).toMatchObject({
      mode: "competition",
      source: "audience",
      minimumVotes: 3,
    });
    const restored = restoreSession(JSON.stringify(s))!;
    expect(restored.history[0]?.policy).toEqual(s.history[0]?.policy);
    expect(restored.policy).toEqual(freePolicy());
  });
  it("migra sessões antigas para modo livre sem desbloquear rodada iniciada", () => {
    const s = blankSession();
    addEntry(s, "A", song, "A");
    beginEntry(s, "A");
    const { policy, policyLocked, ...old } = s;
    const restored = restoreSession(JSON.stringify(old))!;
    expect(restored.policy).toEqual(freePolicy());
    expect(restored.policyLocked).toBe(true);
    expect(restored.entries[0]?.status).toBe("waiting");
  });
  it("projeção do telão publica somente classificadas, sem detalhes privados do motor vocal", () => {
    const b = arenaPodium(
      "Rodada 1",
      [
        entry("A", null, { source: "technical", technical: tech() }),
        entry("B", 100),
      ],
      draftCompetition("technical"),
      "all",
      true,
    );
    expect(b.standings.map((x) => x.id)).toEqual(["A"]);
    expect(b.partial).toBe(true);
    expect(JSON.stringify(b)).not.toContain("referenceId");
    expect(b.standings[0]?.awards).toContain("Afinação 95+");
  });
});

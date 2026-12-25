import type { Entry, ScoreSource, Session } from "./session";
import {
  DEFAULT_WEIGHTS,
  hybridScore,
  validTechnical,
  validWeights,
  type Weights,
} from "./vocal";

import { PARTICIPATION_POINTS, validInteractive } from "./experience";
export const SCORE_SOURCES = [
  "manual",
  "audience",
  "technical",
  "hybrid",
  "interactive",
  "participation",
] as const;
export const SOURCE_LABEL: Record<ScoreSource, string> = {
  manual: "Manual",
  audience: "Público",
  technical: "Técnica",
  hybrid: "Híbrida",
  interactive: "Interativa",
  participation: "Participação",
};
export type RoundPolicy =
  | { mode: "free" }
  | {
      mode: "competition";
      source: ScoreSource;
      minimumVotes: number;
      weights?: Weights;
    };
export type ScoreFilter = "all" | ScoreSource;
export const freePolicy = (): RoundPolicy => ({ mode: "free" });
export const needsVotes = (source: ScoreSource) =>
  source === "audience" || source === "hybrid";
export const needsWeights = (source: ScoreSource) =>
  source === "technical" || source === "hybrid";
export function parsePolicy(raw: unknown): RoundPolicy | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as RoundPolicy;
  if (p.mode === "free") return freePolicy();
  if (
    p.mode !== "competition" ||
    !SCORE_SOURCES.includes(p.source) ||
    (p.source === "interactive" || p.source === "participation")
  )
    return null;
  if (
    !Number.isInteger(p.minimumVotes) ||
    p.minimumVotes < 1 ||
    p.minimumVotes > 50
  )
    return null;
  if (needsWeights(p.source) && !validWeights(p.weights)) return null;
  return {
    mode: "competition",
    source: p.source,
    minimumVotes: needsVotes(p.source) ? p.minimumVotes : 1,
    ...(needsWeights(p.source) ? { weights: { ...p.weights! } } : {}),
  };
}
export function describePolicy(policy: RoundPolicy) {
  if (policy.mode === "free") return "Modo livre";
  return (
    "Competição · " +
    SOURCE_LABEL[policy.source] +
    (needsVotes(policy.source)
      ? " · mín. " + policy.minimumVotes + " voto(s)"
      : "")
  );
}
export function configureRound(session: Session, raw: unknown): boolean {
  const policy = parsePolicy(raw);
  if (
    !policy ||
    session.policyLocked ||
    session.activeId ||
    session.entries.some((e) => e.status !== "waiting")
  )
    return false;
  session.policy = policy;
  return true;
}
export function sameWeights(a: Weights | undefined, b: Weights | undefined) {
  return (
    !!a &&
    !!b &&
    a.pitch === b.pitch &&
    a.rhythm === b.rhythm &&
    a.notes === b.notes
  );
}
export type Exclusion =
  | "skipped"
  | "unscored"
  | "invalid"
  | "source"
  | "votes"
  | "weights";
export const EXCLUSION_LABEL: Record<Exclusion, string> = {
  skipped: "Apresentação pulada",
  unscored: "Sem avaliação registrada",
  invalid: "Avaliação sem evidência válida",
  source: "Modalidade diferente da classificação",
  votes: "Quantidade de votos abaixo do mínimo",
  weights: "Pesos técnicos diferentes dos critérios da rodada",
};
// Never turn an unscored or invalid evaluation into a score.
export function exclusion(
  entry: Entry,
  policy: RoundPolicy,
  filter: ScoreFilter = "all",
): Exclusion | null {
  if (entry.status === "skipped") return "skipped";
  if (entry.status !== "finished" || entry.score === null) return "unscored";
  if (!Number.isFinite(entry.score) || entry.score < 0 || entry.score > 100)
    return "invalid";
  const source = entry.scoreSource ?? "manual";
  if (!SCORE_SOURCES.includes(source)) return "invalid";
  if (source === "participation" && entry.score !== PARTICIPATION_POINTS) return "invalid";
  if (
    source === "interactive" &&
    (!validInteractive(entry.interactive) ||
      entry.interactive.score !== entry.score)
  )
    return "invalid";
  if (
    needsVotes(source) &&
    (!Number.isInteger(entry.voteCount) || entry.voteCount! <= 0)
  )
    return "invalid";
  if (needsWeights(source)) {
    const t = entry.technical;
    if (!validTechnical(t, entry.song?.id)) return "invalid";
    if (source === "technical" && t.score !== entry.score) return "invalid";
    if (
      source === "hybrid" &&
      (!Number.isFinite(entry.audienceScore) ||
        entry.audienceScore! < 0 ||
        entry.audienceScore! > 100 ||
        hybridScore(t.score, entry.audienceScore!) !== entry.score)
    )
      return "invalid";
  }
  const expected = policy.mode === "competition" ? policy.source : filter;
  if (expected !== "all" && source !== expected) return "source";
  if (policy.mode === "competition") {
    if (needsVotes(source) && entry.voteCount! < policy.minimumVotes)
      return "votes";
    if (
      needsWeights(source) &&
      !sameWeights(entry.technical?.weights, policy.weights)
    )
      return "weights";
  }
  return null;
}
export type Award = "Nota máxima" | "Estrela 90+" | "Afinação 95+";
export type ArenaStanding = {
  id: string;
  singer: string;
  title: string;
  score: number;
  position: number;
  source: ScoreSource;
  votes?: number;
  awards: Award[];
};
export function buildArena(
  entries: Entry[],
  policy: RoundPolicy,
  filter: ScoreFilter = "all",
) {
  const qualified: Entry[] = [],
    excluded: { entry: Entry; reason: Exclusion }[] = [];
  const pending = entries.filter(
    (e) => e.status === "waiting" || e.status === "performing",
  ).length;
  for (const e of entries) {
    if (e.status === "waiting" || e.status === "performing") continue;
    const reason = exclusion(e, policy, filter);
    if (reason) excluded.push({ entry: e, reason });
    else qualified.push(e);
  }
  qualified.sort((a, b) => b.score! - a.score!);
  let position = 0,
    last: number | null = null;
  const standings: ArenaStanding[] = qualified.map((e, i) => {
    const score = e.score!;
    if (last !== score) position = i + 1;
    last = score;
    const awards: Award[] = [];
    if (score === 100) awards.push("Nota máxima");
    else if (score >= 90) awards.push("Estrela 90+");
    if (
      e.technical &&
      needsWeights(e.scoreSource ?? "manual") &&
      e.technical.pitch >= 95
    )
      awards.push("Afinação 95+");
    return {
      id: e.id,
      singer: e.singer,
      title: e.song?.title ?? e.legacyTitle ?? "Música não identificada",
      score,
      position,
      source: e.scoreSource ?? "manual",
      ...(e.voteCount ? { votes: e.voteCount } : {}),
      awards,
    };
  });
  const leaders = standings.filter((e) => e.position === 1);
  const average = standings.length
    ? Math.round(
        (standings.reduce((acc, s) => acc + s.score, 0) / standings.length) *
          10,
      ) / 10
    : null;
  const awardCount = standings.reduce((acc, s) => acc + s.awards.length, 0);
  return { standings, excluded, pending, leaders, average, awardCount };
}
export function draftCompetition(
  source: ScoreSource = "audience",
  minimumVotes = 3,
  weights: Weights = DEFAULT_WEIGHTS,
): RoundPolicy {
  return {
    mode: "competition",
    source,
    minimumVotes,
    ...(needsWeights(source) ? { weights: { ...weights } } : {}),
  };
}

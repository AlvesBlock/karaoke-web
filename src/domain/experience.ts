// Pontuação recreativa por conclusão, nunca uma medição de voz.
export const PARTICIPATION_POINTS = 75;
export const REACTIONS = [
  { kind: "like", emoji: "👍", label: "Gostei", points: 75 },
  { kind: "happy", emoji: "😄", label: "Feliz", points: 82 },
  { kind: "clap", emoji: "👏", label: "Aplausos", points: 90 },
  { kind: "heart", emoji: "❤️", label: "Amei", points: 95 },
  { kind: "fire", emoji: "🔥", label: "Incrível", points: 100 },
] as const;
export type ReactionKind = (typeof REACTIONS)[number]["kind"];
export type ReactionEvent = { id: string; kind: ReactionKind };
export type ReactionSummary = {
  count: number;
  participants: number;
  score: number | null;
  recent: ReactionEvent[];
};
export type EventInputs = {
  audience: { score: number; count: number } | null;
  ambient: number | null;
  reactions: { score: number; count: number; participants: number } | null;
};
export type InteractiveResult = EventInputs & {
  score: number;
  weights: { audience: number; ambient: number; reactions: number };
};
const validScore = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
const positiveInt = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v > 0;
export function interactiveScore(
  inputs: EventInputs,
): InteractiveResult | null {
  const a = inputs.audience,
    b = inputs.ambient,
    c = inputs.reactions;
  const audience =
    a && validScore(a.score) && positiveInt(a.count) && a.count <= 50
      ? { score: a.score, count: a.count }
      : null;
  const ambient = validScore(b) ? b : null;
  const reactions =
    c &&
    validScore(c.score) &&
    positiveInt(c.count) &&
    positiveInt(c.participants) &&
    c.participants <= 50 &&
    c.count >= c.participants &&
    c.count <= c.participants * 6
      ? { score: c.score, count: c.count, participants: c.participants }
      : null;
  const weight = {
    audience: audience ? 55 : 0,
    ambient: ambient !== null ? 35 : 0,
    reactions: reactions ? 10 : 0,
  };
  const total = weight.audience + weight.ambient + weight.reactions;
  if (!total) return null;
  const score =
    Math.round(
      (((audience?.score ?? 0) * weight.audience +
        (ambient ?? 0) * weight.ambient +
        (reactions?.score ?? 0) * weight.reactions) /
        total) *
        10,
    ) / 10;
  return {
    audience,
    ambient,
    reactions,
    score,
    weights: {
      audience: weight.audience / total,
      ambient: weight.ambient / total,
      reactions: weight.reactions / total,
    },
  };
}
export function validInteractive(raw: unknown): raw is InteractiveResult {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as InteractiveResult;
  const computed = interactiveScore(r);
  return (
    !!computed &&
    computed.score === r.score &&
    JSON.stringify(computed.audience) === JSON.stringify(r.audience) &&
    computed.ambient === r.ambient &&
    JSON.stringify(computed.reactions) === JSON.stringify(r.reactions) &&
    !!r.weights &&
    ["audience", "ambient", "reactions"].every(
      (k) =>
        computed.weights[k as keyof typeof computed.weights] ===
        r.weights[k as keyof typeof r.weights],
    )
  );
}
export function celebrationStyle(score: number | null) {
  return score === null
    ? "thanks"
    : score >= 95
      ? "champion"
      : score >= 80
        ? "stars"
        : score >= 60
          ? "applause"
          : "thanks";
}

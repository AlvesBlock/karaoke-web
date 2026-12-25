import { freePolicy, parsePolicy, type RoundPolicy } from "./arena";
import { hybridScore, validTechnical, type TechnicalResult } from "./vocal";
import { PARTICIPATION_POINTS, validInteractive, type InteractiveResult } from "./experience";
export type ScoreSource =
  | "manual"
  | "audience"
  | "technical"
  | "hybrid"
  | "interactive"
  | "participation";
export type Evaluation =
  | { source: "audience"; votes: number }
  | { source: "interactive"; result: InteractiveResult }
  | { source: "participation" }
  | { source: "technical"; technical: TechnicalResult }
  | {
      source: "hybrid";
      technical: TechnicalResult;
      votes: number;
      audienceScore: number;
    };
export type Song = { id: string; title: string; thumbnail?: string };
export type Status = "waiting" | "performing" | "finished" | "skipped";
export type Entry = {
  id: string;
  singer: string;
  song: Song | null;
  status: Status;
  score: number | null;
  scoreSource?: ScoreSource;
  technical?: TechnicalResult;
  ambient?: { mode: "mixed-room"; estimate: TechnicalResult };
  interactive?: InteractiveResult;
  audienceScore?: number;
  voteCount?: number;
  legacyTitle?: string;
};
export type Round = {
  id: string;
  name: string;
  completedAt: string;
  entries: Entry[];
  legacy?: boolean;
  policy?: RoundPolicy;
};
export type Session = {
  version: 2;
  roundName: string;
  policy: RoundPolicy;
  policyLocked: boolean;
  entries: Entry[];
  history: Round[];
  activeId: string | null;
};
export const STORAGE_KEY = "karaoke-star:v2";
export const blankSession = (): Session => ({
  version: 2,
  roundName: "Rodada 1",
  policy: freePolicy(),
  policyLocked: false,
  entries: [],
  history: [],
  activeId: null,
});
export const isVideoId = (id: unknown): id is string =>
  typeof id === "string" && /^[\w-]{11}$/.test(id);

export function videoIdFromInput(raw: string): string | null {
  const input = raw.trim();
  if (isVideoId(input)) return input;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    const path = url.pathname.split("/").filter(Boolean);
    const id =
      host === "youtu.be"
        ? path[0]
        : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)
          ? url.pathname === "/watch"
            ? url.searchParams.get("v")
            : ["embed", "shorts"].includes(path[0] ?? "")
              ? path[1]
              : null
          : null;
    return isVideoId(id) ? id : null;
  } catch {
    return null;
  }
}
export function cleanName(raw: string) {
  return raw.trim().slice(0, 80);
}
export function cleanTitle(raw: string) {
  return raw.trim().slice(0, 180);
}
export function normalizeScore(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  )
    return null;
  return Math.round(value * 10) / 10;
}
export function addEntry(
  session: Session,
  singer: string,
  song: Song | null,
  id: string,
) {
  const name = cleanName(singer);
  if (!name || !id || session.entries.some((e) => e.id === id)) return false;
  if (song && (!isVideoId(song.id) || !cleanTitle(song.title))) return false;
  session.entries.push({
    id,
    singer: name,
    song: song ? { ...song, title: cleanTitle(song.title) } : null,
    status: "waiting",
    score: null,
  });
  return true;
}
export function beginEntry(session: Session, id: string) {
  if (session.activeId) return false;
  const entry = session.entries.find((e) => e.id === id);
  if (!entry || entry.status !== "waiting" || !entry.song) return false;
  session.policyLocked = true;
  entry.status = "performing";
  session.activeId = id;
  return true;
}
export function finishEntry(
  session: Session,
  score: number | null,
  skip = false,
  evaluation?: Evaluation,
  ambient?: Entry["ambient"],
) {
  const entry = session.entries.find(
    (e) => e.id === session.activeId && e.status === "performing",
  );
  if (!entry || (score !== null && normalizeScore(score) === null))
    return false;
  if (
    !skip &&
    ambient &&
    (ambient.mode !== "mixed-room" ||
      !validTechnical(ambient.estimate, entry.song?.id))
  )
    return false;
  if (!skip && evaluation) {
    if (evaluation.source === "participation") {
      if (score !== PARTICIPATION_POINTS || ambient) return false;
    } else if (evaluation.source === "interactive") {
      if (
        !validInteractive(evaluation.result) ||
        (evaluation.result.ambient !== null &&
          (!ambient || ambient.estimate.score !== evaluation.result.ambient))
      )
        return false;
      score = evaluation.result.score;
    } else if (
      evaluation.source === "technical" ||
      evaluation.source === "hybrid"
    ) {
      if (!validTechnical(evaluation.technical, entry.song?.id)) return false;
      if (evaluation.source === "hybrid") {
        if (
          normalizeScore(evaluation.audienceScore) === null ||
          !Number.isInteger(evaluation.votes) ||
          evaluation.votes <= 0
        )
          return false;
        score = hybridScore(
          evaluation.technical.score,
          evaluation.audienceScore,
        );
      } else score = evaluation.technical.score;
    } else if (
      score === null ||
      !Number.isInteger(evaluation.votes) ||
      evaluation.votes <= 0
    )
      return false;
  }
  entry.status = skip ? "skipped" : "finished";
  entry.score = skip ? null : normalizeScore(score);
  entry.scoreSource =
    entry.score === null ? undefined : (evaluation?.source ?? "manual");
  entry.voteCount =
    !skip && evaluation && "votes" in evaluation ? evaluation.votes : undefined;
  entry.technical =
    !skip && evaluation && "technical" in evaluation
      ? {
          ...evaluation.technical,
          weights: { ...evaluation.technical.weights },
        }
      : undefined;
  entry.interactive =
    !skip && evaluation?.source === "interactive"
      ? structuredClone(JSON.parse(JSON.stringify(evaluation.result)))
      : undefined;
  entry.ambient =
    !skip && ambient
      ? {
          mode: "mixed-room",
          estimate: {
            ...ambient.estimate,
            weights: { ...ambient.estimate.weights },
          },
        }
      : undefined;
  entry.audienceScore =
    !skip && evaluation?.source === "hybrid"
      ? evaluation.audienceScore
      : undefined;
  session.activeId = null;
  return true;
}
export function cancelEntry(session: Session) {
  const entry = session.entries.find((e) => e.id === session.activeId);
  if (!entry || entry.status !== "performing") return false;
  entry.status = "waiting";
  session.activeId = null;
  return true;
}
export function moveEntry(session: Session, id: string, delta: -1 | 1) {
  const waiting = session.entries.filter((e) => e.status === "waiting");
  const index = waiting.findIndex((e) => e.id === id);
  const other = waiting[index + delta];
  if (index < 0 || !other) return false;
  const a = session.entries.findIndex((e) => e.id === id);
  const b = session.entries.findIndex((e) => e.id === other.id);
  const item = session.entries[a]!;
  session.entries[a] = session.entries[b]!;
  session.entries[b] = item;
  return true;
}
export function closeRound(session: Session, id: string, now: Date) {
  if (
    session.activeId ||
    !session.entries.length ||
    session.entries.some(
      (e) => e.status === "waiting" || e.status === "performing",
    )
  )
    return false;
  if (session.history.some((r) => r.id === id)) return false;
  session.history.unshift({
    id,
    name: session.roundName,
    completedAt: now.toISOString(),
    policy: parsePolicy(session.policy) ?? freePolicy(),
    entries: session.entries.map((e) => ({
      ...e,
      song: e.song ? { ...e.song } : null,
    })),
  });
  session.entries = [];
  session.policyLocked = false;
  session.roundName =
    "Rodada " + (session.history.filter((r) => !r.legacy).length + 1);
  return true;
}
export function ranking(entries: Entry[]) {
  return entries
    .filter((e) => e.status === "finished" && e.score !== null)
    .sort((a, b) => b.score! - a.score!);
}
function normalizeEntry(value: unknown): Entry | null {
  if (!value || typeof value !== "object") return null;
  const e = value as Partial<Entry>;
  if (
    typeof e.id !== "string" ||
    !e.id ||
    typeof e.singer !== "string" ||
    !cleanName(e.singer)
  )
    return null;
  const status = ["waiting", "performing", "finished", "skipped"].includes(
    String(e.status),
  )
    ? e.status!
    : "waiting";
  const song =
    e.song &&
    isVideoId(e.song.id) &&
    typeof e.song.title === "string" &&
    cleanTitle(e.song.title)
      ? {
          id: e.song.id,
          title: cleanTitle(e.song.title),
          ...(typeof e.song.thumbnail === "string"
            ? { thumbnail: e.song.thumbnail }
            : {}),
        }
      : null;
  const score = status === "finished" ? normalizeScore(e.score) : null;
  const votes =
    Number.isInteger(e.voteCount) && e.voteCount! > 0 ? e.voteCount : undefined;
  let metadata: Partial<Entry> =
    score === null ? {} : { scoreSource: "manual" };
  let restoredScore = score;
  if (score !== null && e.scoreSource === "participation") {
    if (score === PARTICIPATION_POINTS && song) metadata = { scoreSource: "participation" };
    else { restoredScore = null; metadata = {}; }
  }
  if (score !== null && e.scoreSource === "interactive") {
    if (
      validInteractive(e.interactive) &&
      e.interactive.score === score &&
      (e.interactive.ambient === null ||
        (e.ambient?.mode === "mixed-room" &&
          validTechnical(e.ambient.estimate, song?.id) &&
          e.ambient.estimate.score === e.interactive.ambient))
    )
      metadata = { scoreSource: "interactive", interactive: e.interactive };
    else {
      restoredScore = null;
      metadata = {};
    }
  }
  if (score !== null && e.scoreSource === "audience") {
    if (votes) metadata = { scoreSource: "audience", voteCount: votes };
    else {
      restoredScore = null;
      metadata = {};
    }
  }
  if (
    score !== null &&
    (e.scoreSource === "technical" || e.scoreSource === "hybrid")
  ) {
    const t = e.technical;
    if (
      validTechnical(t, song?.id) &&
      e.scoreSource === "technical" &&
      t.score === score
    )
      metadata = { scoreSource: "technical", technical: t };
    else if (
      validTechnical(t, song?.id) &&
      e.scoreSource === "hybrid" &&
      votes &&
      normalizeScore(e.audienceScore) !== null &&
      hybridScore(t.score, e.audienceScore!) === score
    )
      metadata = {
        scoreSource: "hybrid",
        technical: t,
        voteCount: votes,
        audienceScore: e.audienceScore,
      };
    else {
      restoredScore = null;
      metadata = {};
    }
  }
  return {
    id: e.id,
    singer: cleanName(e.singer),
    song,
    status,
    score: restoredScore,
    ...metadata,
    ...(status === "finished" &&
    e.ambient?.mode === "mixed-room" &&
    validTechnical(e.ambient.estimate, song?.id)
      ? { ambient: e.ambient }
      : {}),
    ...(typeof e.legacyTitle === "string"
      ? { legacyTitle: cleanTitle(e.legacyTitle) }
      : {}),
  };
}
function normalizeEntries(values: unknown): Entry[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  return values
    .map(normalizeEntry)
    .filter((e): e is Entry => !!e && !seen.has(e.id) && !!seen.add(e.id));
}
export function restoreSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (
      data?.version !== 2 ||
      !Array.isArray(data.entries) ||
      !Array.isArray(data.history)
    )
      return null;
    const normalized = normalizeEntries(data.entries);
    const policyLocked =
      data.policyLocked === true ||
      normalized.some((e) => e.status !== "waiting");
    const entries = normalized.map((e) =>
      e.status === "performing" ? { ...e, status: "waiting" as const } : e,
    );
    const history = data.history.flatMap((r: Partial<Round>) =>
      typeof r?.id === "string" &&
      typeof r.name === "string" &&
      typeof r.completedAt === "string"
        ? [
            {
              id: r.id,
              name: cleanTitle(r.name),
              completedAt: r.completedAt,
              entries: normalizeEntries(r.entries),
              legacy: r.legacy === true,
              policy: parsePolicy(r.policy) ?? freePolicy(),
            },
          ]
        : [],
    );
    return {
      version: 2,
      roundName:
        typeof data.roundName === "string" && cleanTitle(data.roundName)
          ? cleanTitle(data.roundName)
          : "Rodada 1",
      policy: parsePolicy(data.policy) ?? freePolicy(),
      policyLocked,
      entries,
      history,
      activeId: null,
    };
  } catch {
    return null;
  }
}
export function migrateLegacy(
  queueRaw: string | null,
  historyRaw: string | null,
): Session {
  const state = blankSession();
  const parse = (raw: string | null): unknown[] => {
    try {
      const data = JSON.parse(raw ?? "[]");
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  };
  function migrate(
    items: unknown[],
    prefix: string,
    historical: boolean,
  ): Entry[] {
    return items.flatMap((item, index) => {
      if (!item || typeof item !== "object") return [];
      const e = item as { name?: unknown; song?: unknown; status?: unknown };
      if (typeof e.name !== "string" || !cleanName(e.name)) return [];
      return [
        {
          id: prefix + index,
          singer: cleanName(e.name),
          song: null,
          status: historical ? ("finished" as const) : ("waiting" as const),
          score: null,
          legacyTitle:
            typeof e.song === "string" ? cleanTitle(e.song) : undefined,
        },
      ];
    });
  }
  state.entries = migrate(
    parse(queueRaw).filter(
      (item) => (item as { status?: unknown })?.status !== "Finalizado",
    ),
    "legacy-queue-",
    false,
  );
  state.history = parse(historyRaw).flatMap((r, i) => {
    if (
      !r ||
      typeof r !== "object" ||
      !Array.isArray((r as { rankings?: unknown }).rankings)
    )
      return [];
    const data = r as { rankings: unknown[] };
    return [
      {
        id: "legacy-round-" + i,
        name: "Rodada anterior " + (i + 1),
        completedAt: "",
        entries: migrate(data.rankings, "legacy-" + i + "-", true),
        legacy: true,
      },
    ];
  });
  return state;
}

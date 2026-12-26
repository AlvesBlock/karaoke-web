import type { Song } from "../domain/session";
import type { ReactionKind } from "../domain/experience";
import { RoomApiError, type RoomCredentials } from "./rooms";
export const CRITERIA = [
  { id: "pitch", label: "Afinação" },
  { id: "lyrics", label: "Letra" },
  { id: "energy", label: "Animação" },
  { id: "interpretation", label: "Interpretação" },
  { id: "rhythm", label: "Ritmo" },
] as const;
export type Criterion = (typeof CRITERIA)[number]["id"];
export type Rating = Record<Criterion, number>;
export type Member = {
  id: string;
  name: string;
  status: "pending" | "approved" | "rejected";
};
export type MobileEntry = {
  id: string;
  memberId: string;
  singer: string;
  song: Song;
};
export type ScoreSummary = {
  score: number;
  source: "criteria" | "reactions" | "participation";
  voteCount: number;
  reactionCount: number;
  byCriteria: Record<Criterion, number | null>;
  liveScore: number | null;
};
export type PlaybackClock = { position: number; playing: boolean; at: number };
export type Transport = {
  seq: number;
  mode: "preparing" | "countdown" | "playing" | "paused";
  hostReady: boolean;
  singerReady: boolean;
  executeAt: number | null;
  command: "play" | "pause" | "restart" | null;
};
export type Active = MobileEntry &
  ScoreSummary & {
    phase: "singing" | "judging";
    endAt: number | null;
    clock: PlaybackClock;
    transport: Transport;
    myVote: Rating | null;
    remainingReactions: number;
    recent: { id: string; kind: ReactionKind }[];
  };
export type Result = MobileEntry & ScoreSummary & { finishedAt: number };
export type Ranking = {
  memberId: string;
  singer: string;
  score: number;
  source: ScoreSummary["source"];
  rank: number;
  performances: number;
};
export type MobileView = {
  id: string;
  name: string;
  revision: number;
  closed: boolean;
  expiresAt: number;
  serverNow: number;
  me: Member & { host: boolean };
  catalog: Song[];
  queue: MobileEntry[];
  members: Member[];
  active: Active | null;
  results: Result[];
  ranking: Ranking[];
  order: "fair" | "manual";
};
export async function mobileCall(
  auth: RoomCredentials,
  action: string,
  params: Record<string, unknown> = {},
  fetcher = fetch,
): Promise<MobileView> {
  let response: Response;
  try {
    response = await fetcher("/.netlify/functions/mobile-session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + auth.token,
      },
      body: JSON.stringify({ ...params, action, roomId: auth.roomId }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new RoomApiError(0, "Não foi possível conectar à sessão.");
  }
  if (
    !(response.headers.get("content-type") ?? "").includes("application/json")
  )
    throw new RoomApiError(response.status, "Serviço mobile indisponível.");
  const data = await response.json();
  if (!response.ok)
    throw new RoomApiError(
      response.status,
      typeof data.error === "string" ? data.error : "Operação indisponível.",
    );
  if (
    data.id !== auth.roomId ||
    !Number.isInteger(data.revision) ||
    !data.me ||
    !Array.isArray(data.queue) ||
    !Array.isArray(data.catalog) ||
    !Array.isArray(data.results) ||
    !Array.isArray(data.ranking)
  )
    throw new RoomApiError(502, "Resposta inválida da sessão.");
  return data;
}
export const sourceLabel = (source: ScoreSummary["source"]) =>
  source === "criteria"
    ? "Avaliação do público"
    : source === "reactions"
      ? "Reações"
      : "Participação";
export function estimatedPosition(
  clock: PlaybackClock,
  serverNow: number,
  offset = 0,
) {
  return Math.max(
    0,
    clock.position +
      (clock.playing
        ? Math.max(0, Math.min(8, (serverNow - clock.at) / 1000))
        : 0) +
      offset,
  );
}

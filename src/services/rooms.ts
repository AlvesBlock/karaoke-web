import type { ReactionSummary } from "../domain/experience";
import type { Entry, Song } from "../domain/session";
export type RoomCredentials = { roomId: string; token: string };
export type RoomQueueEntry = {
  id: string;
  singer: string;
  title: string;
  status: Entry["status"];
};
export type SongRequest = {
  id: string;
  singer: string;
  song: Song;
  suggested?: boolean;
  status: "pending" | "approved" | "rejected";
};
export type Ballot = {
  id: string;
  entryId: string;
  singer: string;
  title: string;
  status: "open" | "closed" | "cancelled";
  count: number;
  score: number | null;
  myRating: number | null;
  canVote: boolean;
  canReact?: boolean;
  reactions?: ReactionSummary & { remaining: number };
};
export type RoomView = {
  id: string;
  name: string;
  revision: number;
  expiresAt: number;
  closed: boolean;
  role: "host" | "guest";
  guestName: string | null;
  guestCount: number;
  catalog: Song[];
  queue: RoomQueueEntry[];
  requests: SongRequest[];
  ballot: Ballot | null;
};
export const ROOM_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/i;
export class RoomApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function credentials(
  roomId = crypto.randomUUID() as string,
): RoomCredentials {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return { roomId, token };
}
export function readCredentials(key: string): RoomCredentials | null {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    return data && ROOM_ID.test(data.roomId) && TOKEN.test(data.token)
      ? { roomId: data.roomId, token: data.token }
      : null;
  } catch {
    return null;
  }
}
export function persistCredentials(key: string, value: RoomCredentials | null) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
export function queueProjection(entries: Entry[]): RoomQueueEntry[] {
  return entries.map((e) => ({
    id: e.id,
    singer: e.singer,
    title: e.song?.title ?? e.legacyTitle ?? "",
    status: e.status,
  }));
}
export function roomCatalog(songs: Song[]): Song[] {
  return songs.slice(0, 500).map((s) => ({ id: s.id, title: s.title }));
}
export async function roomCall(
  auth: RoomCredentials,
  action: string,
  params: Record<string, unknown> = {},
  fetcher = fetch,
): Promise<RoomView> {
  let response: Response;
  try {
    response = await fetcher("/.netlify/functions/rooms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + auth.token,
      },
      body: JSON.stringify({ ...params, action, roomId: auth.roomId }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new RoomApiError(
      0,
      "Não foi possível conectar à sala. Confira sua conexão.",
    );
  }
  if (
    !(response.headers.get("content-type") ?? "").includes("application/json")
  )
    throw new RoomApiError(
      response.status,
      "Serviço de salas não disponível neste ambiente.",
    );
  const data = await response.json();
  if (!response.ok)
    throw new RoomApiError(
      response.status,
      typeof data.error === "string"
        ? data.error
        : "Não foi possível concluir a operação.",
    );
  if (
    data.id !== auth.roomId.toLowerCase() ||
    !Number.isInteger(data.revision) ||
    !Array.isArray(data.queue) ||
    !Array.isArray(data.requests) ||
    !Array.isArray(data.catalog)
  )
    throw new RoomApiError(502, "Resposta inválida do serviço de salas.");
  return data;
}
export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível concluir a operação.";
}
export function inviteLink(roomId: string) {
  const url = new URL("/", location.origin);
  url.searchParams.set("sala", roomId);
  return url.toString();
}

import { onBeforeUnmount, ref, watch, type Ref } from "vue";
import type { ReactionEvent } from "../domain/experience";
import { ranking, type Entry, type ScoreSource } from "../domain/session";
import {
  buildArena,
  describePolicy,
  freePolicy,
  SOURCE_LABEL,
  type Award,
  type RoundPolicy,
  type ScoreFilter,
} from "../domain/arena";

export type Theme = "violet" | "ocean" | "gold";
export type EventIdentity = { name: string; theme: Theme };
export type StageEntry = {
  id: string;
  singer: string;
  title: string;
  videoId: string | null;
};
export type Standing = {
  id: string;
  singer: string;
  score: number;
  position: number;
  source: ScoreSource;
  votes?: number;
  awards?: Award[];
};
export type Celebration = {
  id: string;
  singer: string;
  score: number | null;
  source: ScoreSource | null;
  position: number | null;
  ranking: { singer: string; score: number; position: number; source?: ScoreSource }[];
  components: { label: string; score: number }[];
};
export type StageSnapshot = {
  identity: EventIdentity;
  round: string;
  active: StageEntry | null;
  next: StageEntry[];
  invite: string;
  ballot: {
    count: number;
    status: string;
    score: number | null;
    reactions?: number;
    recent?: ReactionEvent[];
  } | null;
  celebration?: Celebration | null;
  competition?: string;
  podium: {
    round: string;
    standings: Standing[];
    title?: string;
    detail?: string;
    partial?: boolean;
  } | null;
};
export type PlayerState = {
  ready: boolean;
  playing: boolean;
  elapsed: number;
  sampledAt?: number;
  duration: number;
  error: string;
};
export type PlayerCommand = {
  seq: number;
  action: "play" | "pause" | "stop" | "restart" | "volume";
  value?: number;
};
export const idlePlayer = (): PlayerState => ({
  ready: false,
  playing: false,
  elapsed: 0,
  sampledAt: 0,
  duration: 0,
  error: "",
});
const KEY = "karaoke-star:event-identity";
export const defaultIdentity: EventIdentity = {
  name: "Karaoke Star",
  theme: "violet",
};
export function readIdentity(): EventIdentity {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (
      raw &&
      typeof raw.name === "string" &&
      ["violet", "ocean", "gold"].includes(raw.theme)
    )
      return {
        name: raw.name.trim().slice(0, 64) || defaultIdentity.name,
        theme: raw.theme,
      };
  } catch {}
  return { ...defaultIdentity };
}
export function saveIdentity(value: EventIdentity) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function projectEntry(entry: Entry): StageEntry {
  return {
    id: entry.id,
    singer: entry.singer,
    title: entry.song?.title ?? entry.legacyTitle ?? "Música a definir",
    videoId: entry.song?.id ?? null,
  };
}
export function standings(entries: Entry[]): Standing[] {
  let last: number | null = null,
    position = 0;
  return ranking(entries).map((e, i) => {
    const score = e.score!;
    if (score !== last) position = i + 1;
    last = score;
    return {
      id: e.id,
      singer: e.singer,
      score,
      position,
      source: e.scoreSource ?? "manual",
      ...(e.voteCount ? { votes: e.voteCount } : {}),
    };
  });
}
export function arenaPodium(
  round: string,
  entries: Entry[],
  policy: RoundPolicy = freePolicy(),
  filter: ScoreFilter = "all",
  partial = false,
): NonNullable<StageSnapshot["podium"]> {
  const board = buildArena(entries, policy, filter);
  const detail =
    policy.mode === "competition"
      ? describePolicy(policy)
      : filter === "all"
        ? "Modo livre · modalidades variadas"
        : "Categoria · " + SOURCE_LABEL[filter];
  return {
    round,
    title:
      policy.mode === "competition"
        ? "Classificação da competição"
        : "Resultado da rodada",
    detail,
    partial,
    standings: board.standings.map(
      ({ id, singer, score, position, source, votes, awards }) => ({
        id,
        singer,
        score,
        position,
        source,
        ...(votes ? { votes } : {}),
        ...(awards.length ? { awards } : {}),
      }),
    ),
  };
}
// Same-origin, same browser profile only. Session-specific channel never carries host or guest credentials.
export const CHANNEL = "karaoke-star:stage:";
export const SCREEN_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LEASE_MS = 5500;
export function useStageHost(
  snapshot: Ref<StageSnapshot>,
  onEnded: () => void,
) {
  const enabled = ref(false),
    connected = ref(false),
    error = ref(""),
    player = ref<PlayerState>(idlePlayer());
  const busy = ref(false);
  let channel: BroadcastChannel | null = null,
    screen: Window | null = null,
    target: string | null = null,
    clock: number | undefined,
    lastSeen = 0,
    seq = 0,
    lastEnded: string | null = null,
    lastActive: string | null = null;
  const link = ref("");
  function publish() {
    if (!channel || !target || !connected.value) return;
    // Vue reactive values are proxies; serialize the plain projection before crossing windows.
    channel.postMessage({
      type: "snapshot",
      target,
      snapshot: JSON.parse(JSON.stringify(snapshot.value)),
    });
  }
  function open() {
    if (enabled.value) return;
    if (typeof BroadcastChannel === "undefined") {
      error.value = "Este navegador não suporta a sincronização do telão.";
      return;
    }
    const id = crypto.randomUUID();
    const url = new URL("/", location.origin);
    url.searchParams.set("tela", id);
    link.value = url.href;
    const popup = window.open(
      url.href,
      "karaoke-stage-" + id,
      "popup,width=1180,height=760",
    );
    if (!popup) {
      error.value = "Permita janelas pop-up para abrir o telão.";
      return;
    }
    screen = popup;
    channel = new BroadcastChannel(CHANNEL + id);
    error.value = "";
    enabled.value = true;
    busy.value = true;
    target = null;
    lastSeen = Date.now();
    lastActive = null;
    lastEnded = null;
    channel.onmessage = ({ data }) => {
      if (!data || typeof data.id !== "string" || !SCREEN_ID.test(data.id))
        return;
      if (data.type === "hello") {
        if (!target) target = data.id;
        if (target !== data.id) return;
        lastSeen = Date.now();
        connected.value = true;
        busy.value = false;
        publish();
        return;
      }
      if (data.id !== target) return;
      if (data.type === "bye") {
        connected.value = false;
        player.value = idlePlayer();
        target = null;
        return;
      }
      if (
        data.type === "player" &&
        data.entryId === snapshot.value.active?.id
      ) {
        lastSeen = Date.now();
        if (data.state) player.value = data.state;
      }
      if (
        data.type === "ended" &&
        data.entryId === snapshot.value.active?.id &&
        lastEnded !== data.entryId
      ) {
        lastEnded = data.entryId;
        onEnded();
      }
    };
    clock = window.setInterval(() => {
      if (screen?.closed || (lastSeen && Date.now() - lastSeen > LEASE_MS)) {
        connected.value = false;
        busy.value = false;
        player.value = idlePlayer();
      }
      publish();
    }, 1000);
  }
  function focus() {
    if (screen && !screen.closed) screen.focus();
  }
  function close() {
    if (channel) {
      channel.postMessage({ type: "disconnect", target });
      channel.close();
    }
    try {
      screen?.close();
    } catch {}
    if (clock !== undefined) clearInterval(clock);
    channel = null;
    screen = null;
    target = null;
    clock = undefined;
    enabled.value = false;
    connected.value = false;
    busy.value = false;
    link.value = "";
    player.value = idlePlayer();
  }
  function command(action: PlayerCommand["action"], value?: number) {
    if (!channel || !target || !connected.value || !snapshot.value.active)
      return;
    channel.postMessage({
      type: "command",
      target,
      entryId: snapshot.value.active.id,
      command: { seq: ++seq, action, value },
    });
  }
  watch(
    snapshot,
    () => {
      const id = snapshot.value.active?.id ?? null;
      if (id !== lastActive) {
        player.value = idlePlayer();
        lastActive = id;
        lastEnded = null;
      }
      publish();
    },
    { flush: "post", deep: true },
  );
  onBeforeUnmount(close);
  return {
    enabled,
    connected,
    error,
    player,
    busy,
    link,
    open,
    focus,
    close,
    command,
  };
}

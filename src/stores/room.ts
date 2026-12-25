import { defineStore } from "pinia";
import { computed, ref } from "vue";
import type { Song } from "../domain/session";
import { useSession } from "./session";
import {
  credentials,
  readCredentials,
  persistCredentials,
  roomCall,
  queueProjection,
  roomCatalog,
  inviteLink,
  errorMessage,
  RoomApiError,
  type RoomView,
  type RoomCredentials,
} from "../services/rooms";
const HOST_KEY = "karaoke-star:host-room:v1";
const importedKey = (id: string) => "karaoke-star:imported:" + id;
export const useRoom = defineStore("room", () => {
  const session = useSession();
  const auth = ref<RoomCredentials | null>(readCredentials(HOST_KEY));
  const room = ref<RoomView | null>(null),
    busy = ref(false),
    error = ref(""),
    connection = ref<"idle" | "connecting" | "online" | "offline">("idle");
  const link = computed(() =>
    auth.value ? inviteLink(auth.value.roomId) : "",
  );
  const pending = computed(
    () => room.value?.requests.filter((r) => r.status === "pending") ?? [],
  );
  const activeBallot = computed(() =>
    room.value?.ballot?.entryId === session.active?.id
      ? (room.value?.ballot ?? null)
      : null,
  );
  let timer: number | undefined;
  let running = false;
  let lastSync = "";
  let imported = new Set<string>();
  function readImported(id: string) {
    try {
      const list = JSON.parse(localStorage.getItem(importedKey(id)) ?? "[]");
      imported = new Set(Array.isArray(list) ? list : []);
    } catch {
      imported = new Set();
    }
  }
  if (auth.value) readImported(auth.value.roomId);
  function apply(view: RoomView) {
    if (!auth.value || view.id !== auth.value.roomId || view.role !== "host")
      return;
    if (
      room.value &&
      room.value.id === view.id &&
      room.value.revision > view.revision
    )
      return;
    const opened =
      view.ballot?.status === "open" && room.value?.ballot?.status !== "open";
    room.value = view;
    if (opened && running && timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      schedule();
    }
    connection.value = "online";
    for (const r of view.requests)
      if (r.status === "approved" && !imported.has(r.id)) {
        if (session.importRequest(r.id, r.singer, r.song)) {
          imported.add(r.id);
          try {
            localStorage.setItem(
              importedKey(view.id),
              JSON.stringify([...imported]),
            );
          } catch {
            error.value =
              "Não foi possível persistir os pedidos importados neste navegador.";
          }
        }
      }
  }
  function stop() {
    running = false;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  async function poll() {
    if (!running || !auth.value) return;
    if (busy.value) {
      schedule();
      return;
    }
    const current = auth.value;
    try {
      apply(await roomCall(current, "get"));
      error.value = "";
      if (room.value?.closed) stop();
      else await sync();
    } catch (e) {
      if (auth.value?.roomId !== current.roomId) return;
      connection.value = "offline";
      error.value = errorMessage(e);
      if (e instanceof RoomApiError && [401, 404, 410].includes(e.status)) {
        room.value = null;
        stop();
      }
    } finally {
      schedule();
    }
  }
  function schedule() {
    if (!running || timer !== undefined) return;
    timer = window.setTimeout(
      () => {
        timer = undefined;
        void poll();
      },
      document.hidden
        ? 30000
        : room.value?.ballot?.status === "open"
          ? 2000
          : 10000,
    );
  }
  function start() {
    if (running || !auth.value) return;
    running = true;
    void poll();
  }
  async function action(
    actionName: string,
    params: Record<string, unknown> = {},
  ): Promise<boolean> {
    if (!auth.value || busy.value) return false;
    busy.value = true;
    error.value = "";
    const current = auth.value;
    try {
      apply(await roomCall(current, actionName, params));
      return true;
    } catch (e) {
      if (auth.value?.roomId === current.roomId) {
        error.value = errorMessage(e);
        if (e instanceof RoomApiError && e.status === 0)
          connection.value = "offline";
      }
      return false;
    } finally {
      busy.value = false;
    }
  }
  async function create(name: string, songs: Song[]) {
    if (busy.value || (room.value && !room.value.closed)) return false;
    if (!auth.value || room.value?.closed) {
      auth.value = credentials();
      room.value = null;
      readImported(auth.value.roomId);
    }
    connection.value = "connecting";
    if (!persistCredentials(HOST_KEY, auth.value)) {
      error.value =
        "O armazenamento local não está disponível. Não foi possível criar uma sala recuperável.";
      return false;
    }
    const ok = await action("create", {
      name,
      catalog: roomCatalog(songs),
      queue: queueProjection(session.state.entries),
    });
    if (ok) {
      lastSync = "";
      start();
    }
    return ok;
  }
  async function sync(force = false, catalog?: Song[]) {
    if (!auth.value || !room.value || room.value.closed || busy.value)
      return false;
    const queue = queueProjection(session.state.entries);
    const signature = JSON.stringify(queue);
    if (!force && lastSync === signature && catalog === undefined) return true;
    const ok = await action("sync", {
      queue,
      ...(catalog !== undefined ? { catalog: roomCatalog(catalog) } : {}),
    });
    if (ok) lastSync = signature;
    return ok;
  }
  async function openVote() {
    const entry = session.active;
    if (!entry || busy.value) return false;
    if (!(await sync(true))) return false;
    return action("openVote", {
      entryId: entry.id,
      ballotId: crypto.randomUUID(),
    });
  }
  function closeVote() {
    const ballot = activeBallot.value;
    if (!ballot || ballot.status !== "open") return Promise.resolve(false);
    return action("closeVote", { ballotId: ballot.id });
  }
  async function decide(id: string, decision: "approved" | "rejected") {
    const ok = await action("decide", { requestId: id, decision });
    if (ok && decision === "approved") await sync(true);
    return ok;
  }
  async function close() {
    const ok = await action("closeRoom");
    if (ok) stop();
    return ok;
  }
  function forget() {
    stop();
    auth.value = null;
    room.value = null;
    error.value = "";
    connection.value = "idle";
    lastSync = "";
    imported.clear();
    persistCredentials(HOST_KEY, null);
  }
  return {
    auth,
    room,
    busy,
    error,
    connection,
    link,
    pending,
    activeBallot,
    create,
    start,
    stop,
    sync,
    openVote,
    closeVote,
    decide,
    close,
    forget,
    refresh: () => action("get"),
  };
});

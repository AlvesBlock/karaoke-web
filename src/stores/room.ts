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
  let openingVote = false;
  let desiredCatalog: Song[] | undefined;
  let lastCatalogSync = "";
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
    desiredCatalog = roomCatalog(songs);
    const initialCatalog = desiredCatalog;
    const initialQueue = queueProjection(session.state.entries);
    lastCatalogSync = JSON.stringify(initialCatalog);
    lastSync = JSON.stringify(initialQueue);
    const ok = await action("create", {
      name,
      catalog: initialCatalog,
      queue: initialQueue,
    });
    if (ok) start();
    else {
      lastSync = "";
      lastCatalogSync = "";
    }
    return ok;
  }
  async function sync(force = false, catalog?: Song[], forVote = false) {
    if (catalog !== undefined) desiredCatalog = roomCatalog(catalog);
    if (openingVote && !forVote) return false;
    if (!auth.value || !room.value || room.value.closed || busy.value)
      return false;
    const queue = queueProjection(session.state.entries);
    const signature = JSON.stringify(queue);
    const nextCatalog = desiredCatalog;
    const catalogSignature =
      nextCatalog === undefined ? lastCatalogSync : JSON.stringify(nextCatalog);
    const changedCatalog =
      nextCatalog !== undefined && catalogSignature !== lastCatalogSync;
    if (!force && lastSync === signature && !changedCatalog) return true;
    const ok = await action("sync", {
      queue,
      ...(changedCatalog ? { catalog: nextCatalog } : {}),
    });
    if (ok) {
      lastSync = signature;
      if (changedCatalog) lastCatalogSync = catalogSignature;
    }
    return ok;
  }
  async function waitForIdle() {
    const deadline = Date.now() + 16000;
    while (busy.value && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 40));
    return !busy.value;
  }
  async function openVote() {
    const entry = session.active;
    const roomId = auth.value?.roomId;
    if (!entry || !roomId || openingVote) return false;
    openingVote = true;
    const current = () => session.active?.id === entry.id &&
      auth.value?.roomId === roomId && !room.value?.closed;
    const isOpen = () => activeBallot.value?.status === "open";
    try {
      // A catalog/queue update may already be in flight when the next singer
      // is selected. Never silently lose the automatic ballot in that case.
      if (!(await waitForIdle()) || !current()) return false;
      if (isOpen()) return true;
      if (!(await sync(true, undefined, true)) || !(await waitForIdle()) || !current()) return false;
      if (isOpen()) return true;
      return await action("openVote", {
        entryId: entry.id,
        ballotId: crypto.randomUUID(),
      });
    } finally {
      openingVote = false;
    }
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
    lastCatalogSync = "";
    desiredCatalog = undefined;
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

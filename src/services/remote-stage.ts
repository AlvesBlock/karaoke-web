import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Ref,
} from "vue";
import {
  idlePlayer,
  SCREEN_ID,
  type PlayerCommand,
  type PlayerState,
  type StageSnapshot,
} from "./stage";
import QRCode from "qrcode";
import {
  ambientAnchor,
  type AmbientAnchor,
  type RemoteTiming,
} from "../domain/ambient";

type Ticket = { id: string; secret: string };
type WireCommand = PlayerCommand & { entryId: string };
type Reply = {
  paired: boolean;
  connected: boolean;
  expiresAt: number;
  snapshot?: StageSnapshot | null;
  commands?: WireCommand[];
  player?: PlayerState | null;
  ended?: string | null;
  accepted?: number;
  timing?: RemoteTiming | null;
};
const TOKEN = /^[0-9a-f]{64}$/;
const MAX_SILENCE = 12000;
const INTERVAL = 1500;
function secret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
async function call(
  ticket: Ticket,
  action: string,
  extra: Record<string, unknown> = {},
): Promise<Reply> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("/.netlify/functions/remote-stage", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + ticket.secret,
      },
      body: JSON.stringify({ id: ticket.id, action, ...extra }),
      signal: controller.signal,
    });
    const body = await response.json();
    if (!response.ok)
      throw new ApiError(
        response.status,
        body.error || "Não foi possível conectar à TV.",
      );
    return body;
  } finally {
    clearTimeout(timer);
  }
}
function message(e: unknown) {
  return e instanceof ApiError
    ? e.message
    : "Conexão com a TV indisponível. Verifique a internet.";
}
function permanent(e: unknown) {
  return e instanceof ApiError && [403, 404, 410].includes(e.status);
}
export function readTvInvite() {
  const url = new URL(location.href),
    id = url.searchParams.get("parear"),
    pair = new URLSearchParams(url.hash.slice(1)).get("pair");
  if (!id && !pair) return null;
  // Remove the single-use credential from the address bar and browser history.
  url.searchParams.delete("parear");
  url.hash = "";
  history.replaceState(history.state, "", url);
  return id && pair && SCREEN_ID.test(id) && TOKEN.test(pair)
    ? { id, pair }
    : null;
}
export function useRemoteStageHost(
  snapshot: Ref<StageSnapshot>,
  onEnded: () => void,
) {
  const enabled = ref(false),
    connected = ref(false),
    busy = ref(false),
    error = ref(""),
    player = ref<PlayerState>(idlePlayer()),
    anchor = ref<AmbientAnchor | null>(null);
  const pending = ref(readTvInvite());
  let ticket: Ticket | null = null,
    timer: number | undefined,
    running = false,
    lastOk = 0,
    seq = 0,
    lastEnded = "",
    lastActive = "";
  let commands: WireCommand[] = [];
  let needsReset = false;
  let requiredAck = 0;
  let claimTicket: Ticket | null = null;
  function lost() {
    needsReset = true;
    connected.value = false;
    player.value = idlePlayer();
    anchor.value = null;
    commands = [];
  }
  function reset() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    ticket = null;
    enabled.value = false;
    busy.value = false;
    lost();
  }
  async function close() {
    const current = ticket;
    reset();
    error.value = "";
    if (current)
      try {
        await call(current, "close");
      } catch {
        /* lease stops playback */
      }
  }
  async function poll() {
    const current = ticket;
    if (!current) return;
    if (Date.now() - lastOk > MAX_SILENCE) lost();
    if (running) return;
    running = true;
    const active = snapshot.value.active?.id ?? "";
    const batch = commands.slice(0, 32);
    const resetRequested = needsReset;
    const start = performance.now();
    try {
      const result = await call(current, "hostSync", {
        snapshot: snapshot.value,
        commands: batch,
        reset: resetRequested,
      });
      if (ticket !== current) return;
      lastOk = Date.now();
      needsReset = false;
      connected.value = result.connected;
      busy.value = false;
      error.value = "";
      commands = commands.filter((c) => c.seq > (result.accepted ?? 0));
      if (!connected.value) lost();
      else if (active === (snapshot.value.active?.id ?? "")) {
        player.value = result.player ?? idlePlayer();
        anchor.value = ambientAnchor(
          result.player,
          result.timing,
          Date.now(),
          performance.now() - start,
          requiredAck,
        );
        if (result.player?.playing && !result.ended) lastEnded = "";
        if (result.ended && result.ended === active && lastEnded !== active) {
          lastEnded = active;
          onEnded();
        }
      }
    } catch (e) {
      if (ticket !== current) return;
      error.value = message(e);
      lost();
      busy.value = false;
      if (permanent(e)) {
        // Keep remote mode selected until the host explicitly returns to local,
        // including when a presentation is still active.
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
        ticket = null;
      }
    } finally {
      running = false;
    }
  }
  async function pair() {
    const invite = pending.value;
    if (!invite || enabled.value || busy.value) return false;
    busy.value = true;
    error.value = "";
    const current =
      claimTicket?.id === invite.id
        ? claimTicket
        : { id: invite.id, secret: secret() };
    claimTicket = current;
    try {
      const result = await call(current, "claim", { pair: invite.pair });
      ticket = current;
      claimTicket = null;
      needsReset = false;
      seq = 0;
      requiredAck = 0;
      anchor.value = null;
      lastOk = Date.now();
      lastEnded = "";
      lastActive = "";
      commands = [];
      pending.value = null;
      enabled.value = true;
      connected.value = result.connected;
      timer = window.setInterval(poll, INTERVAL);
      void poll();
      return true;
    } catch (e) {
      error.value = message(e);
      return false;
    } finally {
      busy.value = false;
    }
  }
  function cancelInvite() {
    if (busy.value) return;
    pending.value = null;
    claimTicket = null;
    error.value = "";
  }
  function command(action: PlayerCommand["action"], value?: number) {
    const entryId = snapshot.value.active?.id;
    if (!connected.value || !entryId || !player.value.ready) return;
    // Keep the latest unsent volume and bound the queue during slider movement.
    if (action === "volume" && !running && commands.at(-1)?.action === "volume")
      commands.pop();
    if (commands.length >= 32) {
      if (action === "volume") return;
      error.value = "Aguarde a TV receber os comandos anteriores.";
      return;
    }
    commands.push({ seq: ++seq, entryId, action, value });
    if (action !== "volume") {
      requiredAck = seq;
      anchor.value = null;
    }
    void poll();
  }
  watch(
    () => snapshot.value.active?.id ?? "",
    (id) => {
      if (id !== lastActive) {
        lastActive = id;
        lastEnded = "";
        commands = [];
        player.value = idlePlayer();
        anchor.value = null;
      }
    },
    { flush: "sync" },
  );
  onBeforeUnmount(() => {
    void close();
  });
  return {
    enabled,
    connected,
    busy,
    error,
    player,
    anchor,
    pending,
    cancelInvite,
    pair,
    close,
    command,
  };
}

export function useRemoteTv(
  snapshot: Ref<StageSnapshot | null>,
  command: Ref<PlayerCommand | null>,
  connected: Ref<boolean>,
) {
  const qr = ref(""),
    pairLink = ref(""),
    paired = ref(false),
    error = ref(""),
    busy = ref(false),
    started = ref(false);
  let ticket: Ticket | null = null,
    timer: number | undefined,
    running = false,
    lastOk = 0,
    ack = 0,
    screenRttMs: number | null = null;
  let currentEntry = "",
    state: PlayerState | null = null,
    ended = false,
    needsReset = false;
  function leave() {
    needsReset = true;
    connected.value = false;
    snapshot.value = null;
    command.value = null;
    currentEntry = "";
    state = null;
    ended = false;
  }
  function stop() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    ticket = null;
    leave();
    started.value = false;
    paired.value = false;
    qr.value = "";
    pairLink.value = "";
  }
  async function poll() {
    const current = ticket;
    if (!current) return;
    if (Date.now() - lastOk > MAX_SILENCE) leave();

    if (running) return;
    running = true;
    try {
      const startedAt = performance.now();
      const sampleAgeMs = state?.sampledAt
        ? Date.now() - state.sampledAt
        : null;
      const reply = await call(current, "screenSync", {
        entryId: currentEntry,
        player: state,
        ended,
        ack,
        reset: needsReset,
        sampleAgeMs,
        screenRttMs,
      });
      if (ticket !== current) return;
      screenRttMs = performance.now() - startedAt;
      lastOk = Date.now();
      needsReset = false;
      paired.value = reply.paired;
      error.value = "";
      if (reply.paired) {
        qr.value = "";
        pairLink.value = "";
      }
      if (!reply.connected) {
        leave();
        return;
      }
      const id = reply.snapshot?.active?.id ?? "";
      if (id !== currentEntry) {
        currentEntry = id;
        state = null;
        ended = false;
        command.value = null;
      }
      snapshot.value = reply.snapshot ?? null;
      connected.value = true;
      await nextTick();
      if (ticket !== current || !connected.value) return;
      for (const c of reply.commands ?? []) {
        if (c.seq <= ack) continue;
        if (c.entryId !== currentEntry) {
          ack = c.seq;
          continue;
        }
        if (!state?.ready) break;
        command.value = { seq: c.seq, action: c.action, value: c.value };
        ack = c.seq;
        await nextTick();
      }
    } catch (e) {
      if (ticket !== current) return;
      leave();
      error.value = message(e);
      if (permanent(e)) stop();
    } finally {
      running = false;
    }
  }
  async function start() {
    if (busy.value) return;
    busy.value = true;
    error.value = "";
    const old = ticket;
    stop();
    if (old)
      try {
        await call(old, "close");
      } catch {}
    const current = { id: crypto.randomUUID(), secret: secret() },
      pair = secret();
    try {
      const reply = await call(current, "create", { pair });
      ticket = current;
      needsReset = false;
      lastOk = Date.now();
      ack = 0;
      screenRttMs = null;
      started.value = true;
      const url = new URL("/", location.origin);
      url.searchParams.set("parear", current.id);
      url.hash = "pair=" + pair;
      pairLink.value = url.href;
      const data = await QRCode.toDataURL(url.href, {
        width: 768,
        margin: 3,
        errorCorrectionLevel: "M",
      });
      if (ticket === current && !paired.value) qr.value = data;
      timer = window.setInterval(poll, INTERVAL);
      void poll();
    } catch (e) {
      stop();
      error.value = message(e);
    } finally {
      busy.value = false;
    }
  }
  function playerState(value: PlayerState) {
    if (currentEntry && connected.value) {
      state = value;
      if (value.playing) ended = false;
    }
  }
  function playerEnded() {
    if (currentEntry && connected.value) ended = true;
  }
  function goodbye() {
    stop();
  }
  onMounted(() => window.addEventListener("pagehide", goodbye));
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", goodbye);
    stop();
  });
  return {
    qr,
    pairLink,
    paired,
    error,
    busy,
    started,
    start,
    playerState,
    playerEnded,
  };
}

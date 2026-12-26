<script setup lang="ts">
import {
  computed,
  ref,
  shallowRef,
  onMounted,
  onBeforeUnmount,
  watch,
} from "vue";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  Heart,
  ListMusic,
  Maximize,
  Mic,
  Music2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Speaker,
  Star,
  Trophy,
  Users,
  X,
} from "lucide-vue-next";
import QRCode from "qrcode";
import {
  credentials,
  readCredentials,
  persistCredentials,
  ROOM_ID,
  RoomApiError,
  errorMessage,
} from "./services/rooms";
import {
  mobileCall,
  CRITERIA,
  sourceLabel,
  type MobileView,
  type Rating,
  type Result,
} from "./services/mobile";
import { useLibrary } from "./stores/library";
import { fold } from "./domain/library";
import { REACTIONS, type ReactionKind } from "./domain/experience";
import { idlePlayer, type PlayerState } from "./services/stage";
import StagePlayer from "./components/StagePlayer.vue";
import MobileLyricsPlayer from "./components/MobileLyricsPlayer.vue";
import { useCelebrationAudio } from "./services/celebration-audio";
const parameter = new URL(location.href).searchParams.get("mobile") ?? "";
const hostMode = parameter === "host",
  valid = hostMode || ROOM_ID.test(parameter);
const key = hostMode
  ? "karaoke-star:mobile-host:v1"
  : "karaoke-star:mobile-guest:" + parameter;
const saved = valid ? readCredentials(key) : null;
const auth = ref(saved ?? (valid && !hostMode ? credentials(parameter) : null));
const lib = hostMode ? useLibrary() : null;
const effects = hostMode ? useCelebrationAudio() : null;
const soundEnabled = computed(() => effects?.enabled.value ?? false);
const room = shallowRef<MobileView | null>(null),
  busy = ref(false),
  online = ref(false),
  error = ref(""),
  notice = ref(""),
  name = ref(""),
  sessionName = ref("Noite de karaokê"),
  consent = ref(false),
  qr = ref(""),
  query = ref(""),
  tab = ref<"music" | "queue" | "members">("music"),
  limit = ref(30);
const player = shallowRef<PlayerState>(idlePlayer()),
  stage = ref<HTMLElement | null>(null),
  hostPlayer = ref<InstanceType<typeof StagePlayer> | null>(null),
  locallyReady = ref(false),
  fullscreen = ref(false),
  receivedAt = ref(Date.now()),
  localNow = ref(Date.now());
const rating = ref<Rating>({
  pitch: 0,
  lyrics: 0,
  energy: 0,
  interpretation: 0,
  rhythm: 0,
});
const active = computed(() => room.value?.active ?? null),
  me = computed(() => room.value?.me),
  approved = computed(() => me.value?.status === "approved"),
  isSinger = computed(
    () => !!active.value && active.value.memberId === me.value?.id,
  );
const host = computed(() => !!me.value?.host),
  lastResult = computed(() => room.value?.results.at(-1) ?? null);
const invite = computed(() => {
  if (!auth.value || !hostMode) return "";
  const url = new URL("/", location.origin);
  url.searchParams.set("mobile", auth.value.roomId);
  return url.toString();
});
const closing = ref(false);
const pending = computed(
  () => room.value?.members.filter((m) => m.status === "pending") ?? [],
);
const searchResults = computed(() =>
  (room.value?.catalog ?? []).filter((s) =>
    fold(s.title).includes(fold(query.value)),
  ),
);
const countdown = computed(() =>
  active.value?.endAt
    ? Math.max(
        0,
        Math.ceil(
          (active.value.endAt -
            (room.value!.serverNow + localNow.value - receivedAt.value)) /
            1000,
        ),
      )
    : 0,
);
const transport = computed(() => active.value?.transport);
const serverTime = computed(
  () => (room.value?.serverNow ?? 0) + localNow.value - receivedAt.value,
);
const startCountdown = computed(() =>
  Math.max(
    0,
    Math.ceil(((transport.value?.executeAt ?? 0) - serverTime.value) / 1000),
  ),
);
const bothReady = computed(
  () => !!transport.value?.hostReady && !!transport.value?.singerReady,
);
let appliedSeq = -1;
function allowHostPlayback() {
  const t = transport.value;
  return (
    !!t &&
    locallyReady.value &&
    online.value &&
    Date.now() - receivedAt.value < 8500 &&
    (t.mode === "playing" ||
      (t.mode === "countdown" &&
        startCountdown.value === 0 &&
        appliedSeq === t.seq))
  );
}
function driveHost() {
  if (!host.value || active.value?.phase !== "singing" || !player.value.ready)
    return;
  const t = transport.value;
  if (
    !t ||
    !locallyReady.value ||
    !online.value ||
    Date.now() - receivedAt.value >= 8500
  ) {
    if (player.value.playing) hostPlayer.value?.pause();
    return;
  }
  if (
    t.mode === "countdown" &&
    startCountdown.value === 0 &&
    appliedSeq !== t.seq
  ) {
    appliedSeq = t.seq;
    hostPlayer.value?.seek(active.value.clock.position);
    hostPlayer.value?.play();
  }
  if (!allowHostPlayback() && player.value.playing) hostPlayer.value?.pause();
}
function hostState(state: PlayerState) {
  player.value = state;
  if (state.playing && !allowHostPlayback()) hostPlayer.value?.pause();
}
async function markReady() {
  if (!active.value || busy.value) return;
  locallyReady.value = true;
  if (!(await call("ready", { entryId: active.value.id, ready: true })))
    locallyReady.value = false;
}
async function transportCommand(command: "play" | "pause" | "restart") {
  if (!active.value || !transport.value) return;
  await call("transport", {
    entryId: active.value.id,
    seq: transport.value.seq,
    command,
  });
}
function unlockHost() {
  if (allowHostPlayback()) hostPlayer.value?.play();
}
const ownQueue = computed(
  () => room.value?.queue.filter((e) => e.memberId === me.value?.id) ?? [],
);
const canVote = computed(
  () =>
    approved.value && active.value && !isSinger.value && !active.value.myVote,
);
const completeRating = computed(() =>
  CRITERIA.every((c) => rating.value[c.id] > 0),
);
const reactionIcons = computed(
  () =>
    active.value?.recent.map((r) => ({
      ...r,
      emoji: REACTIONS.find((a) => a.kind === r.kind)?.emoji,
    })) ?? [],
);
let joined = Boolean(saved),
  disposed = false,
  timer: number | undefined,
  localTimer: number | undefined,
  endingId = "",
  clockSent = 0,
  catalogSignature = "",
  pendingChoice: { id: string; videoId: string } | null = null;
let pendingReaction: {
  id: string;
  entryId: string;
  kind: ReactionKind;
} | null = null;
watch(query, () => (limit.value = 30));

async function prepareNext() {
  if (!room.value?.queue[0]) return;
  effects?.unlock();
  await call("start", { entryId: room.value.queue[0].id });
}
async function refreshShared() {
  if (!lib || busy.value) return;
  await lib.refresh(true);
  if (lib.ready && (await call("catalog", { catalog: lib.roomSongs })))
    catalogSignature = JSON.stringify(lib.roomSongs);
}

watch(
  () => active.value?.id,
  () => {
    rating.value = {
      pitch: 0,
      lyrics: 0,
      energy: 0,
      interpretation: 0,
      rhythm: 0,
    };
    pendingReaction = null;
    player.value = idlePlayer();
    clockSent = 0;
    appliedSeq = -1;
    locallyReady.value = false;
    endingId = "";
    fullscreen.value = Boolean(
      active.value && active.value.memberId === me.value?.id && !host.value,
    );
  },
);
watch(
  invite,
  async (link) => {
    qr.value = "";
    if (link) {
      try {
        const data = await QRCode.toDataURL(link, {
          width: 270,
          margin: 2,
          errorCorrectionLevel: "M",
        });
        if (link === invite.value) qr.value = data;
      } catch {}
    }
  },
  { immediate: true },
);
function apply(view: MobileView) {
  if (
    disposed ||
    view.id !== auth.value?.roomId ||
    (room.value && view.revision < room.value.revision)
  )
    return;
  const previous = room.value;
  room.value = view;
  if (
    effects &&
    previous?.active &&
    view.results.at(-1)?.id === previous.active.id &&
    view.results.at(-1)?.id !== previous.results.at(-1)?.id
  )
    effects.play(view.results.at(-1)!.score >= 95 ? "grand" : "applause");
  receivedAt.value = Date.now();
  localNow.value = receivedAt.value;
  online.value = true;
}
async function call(
  action: string,
  params: Record<string, unknown> = {},
  quiet = false,
) {
  if (!auth.value || busy.value || disposed) return false;
  busy.value = true;
  if (!quiet) {
    error.value = "";
    notice.value = "";
  }
  try {
    const view = await mobileCall(auth.value, action, params);
    apply(view);
    error.value = "";
    return true;
  } catch (e) {
    error.value = errorMessage(e);
    if (e instanceof RoomApiError && e.status === 0) online.value = false;
    if (
      action === "get" &&
      e instanceof RoomApiError &&
      [401, 404, 410].includes(e.status)
    ) {
      room.value = null;
      online.value = false;
      if (hostMode) {
        persistCredentials(key, null);
        auth.value = null;
      }
    }
    return false;
  } finally {
    busy.value = false;
  }
}
function schedule() {
  if (!disposed && timer === undefined) {
    timer = window.setTimeout(
      () => {
        timer = undefined;
        void poll();
      },
      room.value?.active
        ? host.value || isSinger.value
          ? 500
          : 1600
        : room.value?.me.status === "pending"
          ? 2200
          : 4000,
    );
  }
}
async function poll() {
  if (disposed) return;
  try {
    if (
      !auth.value ||
      busy.value ||
      room.value?.closed ||
      (!hostMode && !joined)
    )
      return;
    if (
      (host.value || isSinger.value) &&
      endingId &&
      active.value?.id === endingId &&
      active.value.phase === "singing"
    ) {
      if (await call("end", { entryId: endingId }, true)) endingId = "";
      return;
    }
    if (
      active.value?.phase === "singing" &&
      transport.value &&
      (host.value || isSinger.value) &&
      !locallyReady.value &&
      (host.value ? transport.value.hostReady : transport.value.singerReady)
    ) {
      await call("ready", { entryId: active.value.id, ready: false }, true);
      return;
    }
    if (
      hostMode &&
      active.value?.phase === "singing" &&
      player.value.ready &&
      transport.value &&
      locallyReady.value &&
      (transport.value.mode === "playing" ||
        (transport.value.mode === "countdown" &&
          allowHostPlayback() &&
          player.value.playing)) &&
      (player.value.playing !== active.value.clock.playing ||
        Date.now() - clockSent >= 1200)
    ) {
      const state = player.value,
        id = active.value.id;
      clockSent = Date.now();
      await call(
        "clock",
        {
          entryId: id,
          seq: transport.value.seq,
          position: Math.max(0, state.elapsed),
          playing: state.playing,
        },
        true,
      );
      return;
    }
    await call("get", {}, true);
    if (
      hostMode &&
      room.value &&
      !room.value.closed &&
      lib?.ready &&
      !active.value
    ) {
      const songs = lib.roomSongs,
        signature = JSON.stringify(songs);
      if (signature !== catalogSignature) {
        if (await call("catalog", { catalog: songs }, true))
          catalogSignature = signature;
      }
    }
  } finally {
    schedule();
  }
}
async function create() {
  if (!name.value.trim() || !sessionName.value.trim() || busy.value || !lib)
    return;
  effects?.unlock();
  if (!auth.value) auth.value = credentials();
  if (!persistCredentials(key, auth.value)) {
    error.value =
      "Armazenamento local indisponível. Não é possível recuperar a sessão.";
    return;
  }
  const songs = lib.roomSongs;
  if (
    await call("create", {
      name: sessionName.value,
      hostName: name.value,
      catalog: songs,
    })
  ) {
    catalogSignature = JSON.stringify(songs);
    tab.value = "members";
    notice.value = "Sessão criada. Compartilhe o QR Code.";
  }
}
async function join() {
  if (!name.value.trim() || !consent.value || !auth.value) return;
  if (!persistCredentials(key, auth.value)) {
    error.value = "Armazenamento local indisponível.";
    return;
  }
  if (await call("join", { name: name.value })) joined = true;
}
async function choose(videoId: string) {
  if (pendingChoice && pendingChoice.videoId !== videoId) {
    error.value = "Conclua o pedido anterior ou aguarde a sincronização.";
    return;
  }
  pendingChoice ??= { id: crypto.randomUUID(), videoId };
  if (await call("choose", { songId: videoId, requestId: pendingChoice.id })) {
    pendingChoice = null;
    notice.value = "Música adicionada à fila.";
    tab.value = "queue";
  } else if (online.value) pendingChoice = null;
}
watch(room, (v) => {
  if (
    pendingChoice &&
    [
      ...(v?.queue ?? []),
      ...(v?.results ?? []),
      ...(v?.active ? [v.active] : []),
    ].some((e) => e.id === pendingChoice?.id)
  )
    pendingChoice = null;
});
async function vote() {
  if (!active.value || !canVote.value || !completeRating.value) return;
  if (
    await call("vote", {
      entryId: active.value.id,
      rating: { ...rating.value },
    })
  )
    notice.value = "Avaliação registrada.";
}
async function react(kind: ReactionKind) {
  if (!active.value || isSinger.value) return;
  const entryId = active.value.id;
  if (
    !pendingReaction ||
    pendingReaction.entryId !== entryId ||
    pendingReaction.kind !== kind
  )
    pendingReaction = { entryId, kind, id: crypto.randomUUID() };
  if (await call("react", { entryId, kind, reactionId: pendingReaction.id })) {
    pendingReaction = null;
    notice.value = "Reação enviada!";
  } else if (online.value) pendingReaction = null;
}
async function move(index: number, delta: number) {
  const ids = room.value?.queue.map((e) => e.id) ?? [];
  const to = index + delta;
  if (to < 0 || to >= ids.length) return;
  [ids[index], ids[to]] = [ids[to]!, ids[index]!];
  await call("reorder", { ids });
}
async function naturalEnd() {
  if ((!host.value && !isSinger.value) || active.value?.phase !== "singing")
    return;
  endingId = active.value.id;
  if (!busy.value) {
    if (await call("end", { entryId: endingId }, true)) endingId = "";
  }
}
async function toggleFull() {
  if (!stage.value) return;
  if (document.fullscreenElement) {
    await document.exitFullscreen?.();
    fullscreen.value = false;
    return;
  }
  if (fullscreen.value) {
    fullscreen.value = false;
    return;
  }
  try {
    if (stage.value.requestFullscreen) {
      await stage.value.requestFullscreen();
      fullscreen.value = true;
    } else fullscreen.value = !fullscreen.value;
  } catch {
    fullscreen.value = !fullscreen.value;
  }
}
function exitFull() {
  fullscreen.value = false;
}
async function copy() {
  try {
    await navigator.clipboard.writeText(invite.value);
    notice.value = "Convite copiado.";
  } catch {
    notice.value = "Use o QR Code ou copie o link exibido.";
  }
}
function fresh() {
  if (!room.value?.closed) return;
  persistCredentials(key, null);
  auth.value = null;
  room.value = null;
  name.value = "";
  notice.value = "";
}
function titleScore(r: Result) {
  return r.score >= 95
    ? "Você brilhou!"
    : r.score >= 85
      ? "Grande apresentação!"
      : "Valeu pelo show!";
}
onMounted(() => {
  if (lib) void lib.refresh();
  if (auth.value && saved) void call("get", {}, true);
  schedule();
  localTimer = window.setInterval(() => {
    localNow.value = Date.now();
    driveHost();
  }, 150);
  document.addEventListener("fullscreenchange", exitFull);
});
onBeforeUnmount(() => {
  disposed = true;
  clearTimeout(timer);
  clearInterval(localTimer);
  document.removeEventListener("fullscreenchange", exitFull);
  effects?.dispose();
});
</script>
<template>
  <main class="mobile-app">
    <header class="mobile-top">
      <a href="/" class="mobile-brand"
        ><span><Mic :size="21" /></span>
        <div>Karaoke Star<small>Mobile · 2.8</small></div></a
      ><span v-if="room" class="status-pill" :class="{ live: online }">{{
        online ? "Conectado" : "Reconectando"
      }}</span
      ><a v-else href="/" class="secondary compact">Estúdio</a>
    </header>
    <p v-if="!valid" class="panel error">
      Convite inválido. Solicite outro QR Code ao anfitrião.
    </p>
    <section v-else-if="!room" class="mobile-welcome panel">
      <div class="mobile-welcome-icon">
        <Speaker v-if="hostMode" :size="36" /><Mic v-else :size="36" />
      </div>
      <h1>{{ hostMode ? "Seu palco, no celular" : "Entre no karaokê" }}</h1>
      <p>
        {{
          hostMode
            ? "Conecte a caixa Bluetooth nas configurações do celular. Os convidados entram pelo QR Code e o som sai apenas pelo anfitrião."
            : "Informe seu nome e aguarde a aprovação do anfitrião."
        }}
      </p>
      <form class="mobile-form" @submit.prevent="hostMode ? create() : join()">
        <label v-if="hostMode" class="field"
          >Nome da sessão<input v-model="sessionName" required maxlength="80"
        /></label>
        <label class="field"
          >Seu nome<input
            v-model="name"
            required
            maxlength="80"
            placeholder="Como quer aparecer no ranking?"
        /></label>
        <label v-if="!hostMode" class="check-field"
          ><input v-model="consent" type="checkbox" required /> Concordo em
          compartilhar meu nome, músicas e avaliações nesta sessão.</label
        >
        <p v-if="hostMode && lib?.busy" class="hint">
          Sincronizando repertório…
        </p>
        <button
          class="primary full"
          :disabled="
            busy || (hostMode && !!lib?.busy) || (!hostMode && !consent)
          "
        >
          {{ hostMode ? "Criar sessão mobile" : "Solicitar entrada" }}
        </button>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </form>
      <button
        v-if="auth && hostMode"
        class="plain"
        :disabled="busy"
        @click="call('get')"
      >
        Recuperar sessão
      </button>
    </section>
    <section v-else-if="!approved" class="panel mobile-welcome">
      <Clock3 :size="42" />
      <h1>
        {{
          me?.status === "rejected"
            ? "Entrada não aprovada"
            : "Aguardando aprovação"
        }}
      </h1>
      <p>{{ room.name }} · {{ me?.name }}</p>
      <p>
        {{
          me?.status === "pending"
            ? "O anfitrião precisa liberar sua entrada. A atualização é automática."
            : "Fale com o anfitrião para participar de outra sessão."
        }}
      </p>
      <button class="secondary" :disabled="busy" @click="call('get')">
        <RefreshCw :size="16" /> Atualizar
      </button>
    </section>
    <template v-else>
      <div class="mobile-session-head">
        <div>
          <h1>{{ room.name }}</h1>
          <p>
            {{ host ? "Anfitrião" : me?.name }} ·
            {{ room.members.filter((m) => m.status === "approved").length }}
            participantes
          </p>
        </div>
        <span v-if="room.closed" class="status-pill">Encerrada</span
        ><button v-else-if="host" class="secondary" @click="tab = 'members'">
          <Users :size="17" />
          {{ pending.length ? pending.length + " aguardando" : "Convidados" }}
        </button>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" class="banner" role="status">{{ notice }}</p>
      <div
        class="mobile-stage-layout"
        ref="stage"
        :class="{ 'mobile-expanded': fullscreen, 'mobile-singing': isSinger }"
      >
        <div class="mobile-stage-main">
          <section v-if="active" class="panel mobile-stage-card">
            <div class="mobile-now">
              <span class="status-pill live">{{
                active.phase === "judging" ? "APURAÇÃO" : "NO PALCO"
              }}</span
              ><button
                v-if="isSinger || host"
                class="icon-btn"
                @click="toggleFull"
                :aria-label="fullscreen ? 'Sair da tela cheia' : 'Tela cheia'"
              >
                <X v-if="fullscreen" :size="20" /><Maximize v-else :size="20" />
              </button>
            </div>
            <h2>{{ active.singer }}</h2>
            <p class="mobile-song-title">{{ active.song.title }}</p>
            <template v-if="active.phase === 'singing'">
              <StagePlayer
                v-if="host"
                :key="active.id"
                ref="hostPlayer"
                managed
                :video-id="active.song.id"
                @state="hostState"
                @ended="naturalEnd"
                @failed="error = $event"
              />
              <MobileLyricsPlayer
                v-else-if="isSinger"
                :key="active.id"
                :video-id="active.song.id"
                :clock="active.clock"
                :server-now="room.serverNow"
                :online="online"
                :confirmed="!!transport?.singerReady"
                :busy="busy"
                @ready="markReady"
              />
              <div v-else class="mobile-listening">
                <Music2 :size="36" /><strong>Show ao vivo</strong>
                <p>Ouça a caixa do anfitrião e avalie a apresentação.</p>
              </div>
              <div
                v-if="transport"
                class="mobile-sync panel"
                aria-live="polite"
              >
                <strong v-if="transport.mode === 'countdown'">{{
                  startCountdown > 0
                    ? "Começando em " + startCountdown
                    : "Aguardando áudio do anfitrião"
                }}</strong>
                <strong v-else-if="transport.mode === 'playing'"
                  >Reprodução sincronizada</strong
                >
                <strong v-else-if="transport.mode === 'paused'"
                  >Reprodução pausada</strong
                >
                <strong v-else>Preparando apresentação</strong>
                <p>
                  Caixa Bluetooth:
                  {{ transport.hostReady ? "Pronta" : "Aguardando" }} · Cantor:
                  {{ transport.singerReady ? "Pronto" : "Aguardando" }}
                </p>
                <div v-if="host || isSinger" class="mobile-row">
                  <button
                    v-if="host && (!locallyReady || !transport.hostReady)"
                    class="primary"
                    :disabled="busy || !player.ready"
                    @click="markReady"
                  >
                    Caixa pronta
                  </button>
                  <button
                    v-if="['preparing', 'paused'].includes(transport.mode)"
                    class="primary"
                    :disabled="busy || !bothReady || !locallyReady || !online"
                    @click="transportCommand('play')"
                  >
                    {{
                      transport.mode === "paused"
                        ? "Retomar juntos"
                        : "Iniciar juntos"
                    }}
                  </button>
                  <button
                    v-else
                    class="secondary"
                    :disabled="busy || !online"
                    @click="transportCommand('pause')"
                  >
                    Pausar juntos
                  </button>
                  <button
                    v-if="transport.mode !== 'preparing'"
                    class="secondary"
                    :disabled="busy || !bothReady || !online"
                    @click="transportCommand('restart')"
                  >
                    Reiniciar juntos
                  </button>
                  <button
                    v-if="
                      host &&
                      transport.mode === 'countdown' &&
                      startCountdown === 0 &&
                      !player.playing
                    "
                    class="primary"
                    @click="unlockHost"
                  >
                    Liberar áudio neste celular
                  </button>
                </div>
              </div>
              <div v-if="host || isSinger" class="mobile-row">
                <button class="primary" :disabled="busy" @click="naturalEnd">
                  Encerrar música</button
                ><button
                  v-if="host"
                  class="secondary"
                  :disabled="busy"
                  @click="call('skip', { entryId: active.id })"
                >
                  Pular sem nota
                </button>
              </div>
            </template>
            <div v-else class="mobile-judging">
              <Trophy :size="36" /><strong>Apurando resultado</strong>
              <p>Últimos votos · {{ countdown }} s</p>
              <button
                v-if="host"
                class="secondary"
                :disabled="busy"
                @click="call('finish', { entryId: active.id })"
              >
                Mostrar resultado agora
              </button>
            </div>
            <div v-if="!isSinger" class="mobile-vote">
              <h3>Avalie o cantor</h3>
              <p v-if="active.myVote" class="banner">
                <Check :size="17" /> Sua avaliação foi registrada.
              </p>
              <template v-else-if="canVote">
                <div v-for="c in CRITERIA" :key="c.id" class="mobile-criterion">
                  <strong>{{ c.label }}</strong>
                  <div class="mobile-stars" :aria-label="c.label">
                    <button
                      v-for="n in 5"
                      :key="n"
                      :aria-label="c.label + ' ' + n + ' estrelas'"
                      :aria-pressed="rating[c.id] === n"
                      :class="{ selected: rating[c.id] >= n }"
                      @click="rating[c.id] = n"
                    >
                      <Star
                        :size="21"
                        :fill="rating[c.id] >= n ? 'currentColor' : 'none'"
                      />
                    </button>
                  </div>
                </div>
                <button
                  class="primary full"
                  :disabled="busy || !completeRating"
                  @click="vote"
                >
                  Confirmar avaliação
                </button>
              </template>
              <h3>
                Reações
                <small>({{ active.remainingReactions }} restantes)</small>
              </h3>
              <div class="mobile-reaction-buttons">
                <button
                  v-for="r in REACTIONS"
                  :key="r.kind"
                  class="secondary"
                  :disabled="busy || !active.remainingReactions"
                  :aria-label="r.label"
                  @click="react(r.kind)"
                >
                  {{ r.emoji }}
                </button>
              </div>
            </div>
            <p v-else class="hint">
              Você está no palco. As avaliações e reações dos outros aparecem ao
              lado.
            </p>
          </section>
          <section
            v-else-if="lastResult"
            class="panel mobile-result"
            :key="lastResult.id"
          >
            <p>RESULTADO · {{ lastResult.singer }}</p>
            <strong>{{
              lastResult.score.toFixed(lastResult.score % 1 ? 1 : 0)
            }}</strong>
            <h2>{{ titleScore(lastResult) }}</h2>
            <p>
              {{ sourceLabel(lastResult.source) }} ·
              {{ lastResult.voteCount }} avaliações ·
              {{ lastResult.reactionCount }} reações
            </p>
            <p>{{ lastResult.song.title }}</p>
            <div v-if="lastResult.voteCount" class="mobile-result-breakdown">
              <span v-for="c in CRITERIA" :key="c.id"
                >{{ c.label }} <b>{{ lastResult.byCriteria[c.id] }}</b></span
              >
            </div>
          </section>
          <section v-else class="panel mobile-wait">
            <Mic :size="40" />
            <h2>O palco é seu</h2>
            <p>
              {{
                room.queue.length
                  ? "A fila está pronta. Aguarde o anfitrião iniciar."
                  : "Escolha uma música para entrar na fila."
              }}
            </p>
          </section>
          <button
            v-if="host && !active && room.queue.length && !room.closed"
            class="primary full mobile-next"
            :disabled="busy"
            @click="prepareNext"
          >
            <Play :size="20" /> Preparar {{ room.queue[0]?.singer }}
          </button>
        </div>
        <aside class="mobile-stage-rail">
          <section v-if="active" class="panel mobile-live-score">
            <h3><Star :size="16" /> Avaliação ao vivo</h3>
            <strong>{{ active.liveScore ?? "—" }}</strong
            ><small
              >{{ active.voteCount }} avaliações ·
              {{ active.reactionCount }} reações</small
            >
            <div class="mobile-score-row" v-for="c in CRITERIA" :key="c.id">
              <span>{{ c.label }}</span
              ><b>{{ active.byCriteria[c.id] ?? "—" }}</b>
            </div>
            <div class="mobile-reactions-live">
              <span v-for="r in reactionIcons" :key="r.id">{{ r.emoji }}</span>
            </div>
          </section>
          <section v-if="lastResult && active" class="panel mobile-mini-result">
            <h3>Último resultado</h3>
            <strong>{{ lastResult.singer }} · {{ lastResult.score }} pts</strong
            ><small>{{ sourceLabel(lastResult.source) }}</small>
          </section>
          <section class="panel mobile-ranking">
            <h3><Trophy :size="17" /> Ranking da sessão</h3>
            <p v-if="!room.ranking.length" class="hint">
              Aguardando a primeira apresentação.
            </p>
            <div
              v-for="r in room.ranking.slice(0, 20)"
              :key="r.memberId"
              class="mobile-rank-row"
            >
              <b>{{ r.rank }}º</b>
              <div>
                <strong>{{ r.singer }}</strong
                ><small>{{ sourceLabel(r.source) }}</small>
              </div>
              <strong>{{ r.score }}</strong>
            </div>
          </section>
          <section class="panel mobile-up-next">
            <h3>A seguir</h3>
            <strong>{{ room.queue[0]?.singer ?? "Fila livre" }}</strong
            ><small>{{ room.queue[0]?.song.title }}</small>
          </section>
        </aside>
      </div>
      <template v-if="!room.closed">
        <nav class="mobile-tabs" aria-label="Sessão mobile">
          <button :class="{ selected: tab === 'music' }" @click="tab = 'music'">
            <Music2 :size="18" /> Músicas</button
          ><button
            :class="{ selected: tab === 'queue' }"
            @click="tab = 'queue'"
          >
            <ListMusic :size="18" /> Fila ({{ room.queue.length }})</button
          ><button
            :class="{ selected: tab === 'members' }"
            @click="tab = 'members'"
          >
            <Users :size="18" /> Sala
            <b v-if="host && pending.length">{{ pending.length }}</b>
          </button>
        </nav>
        <section v-if="tab === 'music'" class="panel mobile-list">
          <h2>Escolher música</h2>
          <p class="hint">
            {{ ownQueue.length }} músicas suas na fila · alternância
            {{ room.order === "fair" ? "automática" : "manual" }}
          </p>
          <label class="search"
            ><Search :size="18" /><input
              v-model="query"
              placeholder="Buscar música"
              aria-label="Buscar música mobile"
          /></label>
          <p v-if="!searchResults.length" class="hint">
            Nenhuma música encontrada. Peça ao anfitrião para atualizar o
            repertório.
          </p>
          <article
            v-for="s in searchResults.slice(0, limit)"
            :key="s.id"
            class="mobile-list-row"
          >
            <strong>{{ s.title }}</strong
            ><button
              class="secondary"
              :disabled="busy || ownQueue.length >= 10"
              @click="choose(s.id)"
            >
              Escolher
            </button>
          </article>
          <button
            v-if="limit < searchResults.length"
            class="secondary full"
            @click="limit += 30"
          >
            Ver mais
          </button>
        </section>
        <section v-else-if="tab === 'queue'" class="panel mobile-list">
          <div class="mobile-row">
            <h2>Fila de apresentações</h2>
            <span class="status-pill">{{
              room.order === "fair" ? "Alternância automática" : "Ordem manual"
            }}</span>
          </div>
          <p class="hint">
            Os participantes se alternam sempre que houver outros cantores com
            músicas pendentes.
          </p>
          <button
            v-if="host && room.order === 'manual'"
            class="secondary"
            :disabled="busy"
            @click="call('fair')"
          >
            Restaurar alternância automática
          </button>
          <article
            v-for="(e, i) in room.queue"
            :key="e.id"
            class="mobile-list-row"
          >
            <b>{{ i + 1 }}</b>
            <div class="mobile-queue-title">
              <strong>{{ e.singer }}</strong
              ><small>{{ e.song.title }}</small>
            </div>
            <div class="mobile-row">
              <button
                v-if="host"
                class="icon-btn"
                :disabled="busy || i === 0"
                :aria-label="'Subir ' + e.song.title"
                @click="move(i, -1)"
              >
                <ArrowUp :size="17" /></button
              ><button
                v-if="host"
                class="icon-btn"
                :disabled="busy || i === room.queue.length - 1"
                :aria-label="'Descer ' + e.song.title"
                @click="move(i, 1)"
              >
                <ArrowDown :size="17" /></button
              ><button
                v-if="host || e.memberId === me?.id"
                class="icon-btn danger"
                :disabled="busy"
                :aria-label="'Remover ' + e.song.title"
                @click="call('remove', { entryId: e.id })"
              >
                <X :size="17" />
              </button>
            </div>
          </article>
          <p v-if="!room.queue.length" class="hint">
            Nenhuma música aguardando.
          </p>
        </section>
        <section v-else class="panel mobile-list">
          <h2>Participantes</h2>
          <template v-if="host"
            ><div class="mobile-invite">
              <img v-if="qr" :src="qr" alt="QR Code da sessão mobile" />
              <div>
                <strong>Escaneie para entrar</strong>
                <p class="hint">Cada novo participante precisa ser aprovado.</p>
                <input
                  :value="invite"
                  readonly
                  aria-label="Link da sessão mobile"
                /><button class="secondary" @click="copy">
                  <Copy :size="16" /> Copiar link
                </button>
              </div>
            </div>
            <h3 v-if="pending.length">Aguardando aprovação</h3>
            <article v-for="m in pending" :key="m.id" class="mobile-list-row">
              <strong>{{ m.name }}</strong>
              <div class="mobile-row">
                <button
                  class="secondary"
                  :disabled="busy"
                  @click="
                    call('approve', { memberId: m.id, decision: 'rejected' })
                  "
                >
                  Recusar</button
                ><button
                  class="primary"
                  :disabled="busy"
                  @click="
                    call('approve', { memberId: m.id, decision: 'approved' })
                  "
                >
                  Aprovar
                </button>
              </div>
            </article>
          </template>
          <article
            v-for="m in room.members.filter((m) => m.status === 'approved')"
            :key="m.id"
            class="mobile-list-row"
          >
            <strong>{{ m.name }}</strong
            ><span class="status-pill live">{{
              m.id === "host" ? "Anfitrião" : "Aprovado"
            }}</span>
          </article>
          <template v-if="host"
            ><button
              class="secondary full"
              :aria-pressed="soundEnabled"
              @click="effects?.toggle()"
            >
              {{
                soundEnabled
                  ? "Efeitos sonoros ligados"
                  : "Ativar efeitos sonoros"
              }}</button
            ><button
              class="secondary full"
              :disabled="busy || !!lib?.busy"
              @click="refreshShared"
            >
              <RefreshCw :size="17" /> Atualizar repertório da sala</button
            ><button
              v-if="!closing"
              class="secondary full"
              :disabled="busy || !!active"
              @click="closing = true"
            >
              Encerrar sessão
            </button>
            <div v-else class="mobile-row">
              <button class="secondary" @click="closing = false">
                Cancelar</button
              ><button
                class="primary"
                :disabled="busy || !!active"
                @click="call('close')"
              >
                Confirmar encerramento
              </button>
            </div></template
          >
        </section>
      </template>
      <section v-else class="panel mobile-wait">
        <Trophy :size="32" />
        <h2>Sessão encerrada</h2>
        <button v-if="host" class="primary" @click="fresh">
          Criar nova sessão</button
        ><a href="/" class="secondary">Voltar ao estúdio</a>
      </section>
    </template>
  </main>
</template>

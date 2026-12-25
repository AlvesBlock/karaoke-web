<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onBeforeUnmount,
  ref,
  watch,
} from "vue";
import {
  AudioLines,
  ArrowDown,
  ArrowUp,
  CircleHelp,
  Disc3,
  History,
  LayoutDashboard,
  LibraryBig,
  ListMusic,
  Menu,
  Mic,
  Music2,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  Trash2,
  Trophy,
  X,
  Check,
  Pencil,
  SkipForward,
  ChevronRight,
  RefreshCw,
  Users,
  Star,
  Monitor,
  Download,
} from "lucide-vue-next";
import StagePlayer from "./components/StagePlayer.vue";
import VocalPanel from "./components/VocalPanel.vue";
import { useVocal } from "./services/vocal";
import { hybridScore, type TechnicalResult } from "./domain/vocal";
import RoomHost from "./components/RoomHost.vue";
import RemotePlayer from "./components/RemotePlayer.vue";
import InstallPanel from "./components/InstallPanel.vue";
import ArenaPanel from "./components/ArenaPanel.vue";
import {
  buildArena,
  describePolicy,
  exclusion,
  EXCLUSION_LABEL,
  freePolicy,
  sameWeights,
  type RoundPolicy,
  type ScoreFilter,
} from "./domain/arena";
import {
  projectEntry,
  arenaPodium,
  readIdentity,
  saveIdentity,
  useStageHost,
  type StageSnapshot,
  type Celebration,
  idlePlayer,
  type PlayerState,
} from "./services/stage";
import { useRemoteStageHost } from "./services/remote-stage";
import { useRoom } from "./stores/room";
import { queueProjection } from "./services/rooms";
import { useSession } from "./stores/session";
import {
  cleanTitle,
  normalizeScore,
  videoIdFromInput,
  type Entry,
  type Evaluation,
  type ScoreSource,
  type Song,
} from "./domain/session";
import { interactiveScore, PARTICIPATION_POINTS } from "./domain/experience";
import { loadCatalog, type CatalogStatus } from "./services/catalog";
const session = useSession();
const control = useRoom();
const identity = ref(readIdentity());
const podium = ref<StageSnapshot["podium"]>(null);
const celebration = ref<Celebration | null>(null);
const tvVotingBusy = ref(false);
const stageSnapshot = computed<StageSnapshot>(() => ({
  identity: { ...identity.value },
  round: session.state.roundName,
  ...(session.state.policy.mode === "competition"
    ? { competition: describePolicy(session.state.policy) }
    : {}),
  active: session.active ? projectEntry(session.active) : null,
  next: session.waiting.slice(0, 3).map(projectEntry),
  invite: control.room && !control.room.closed ? control.link : "",
  ballot: control.activeBallot
    ? {
        count: control.activeBallot.count,
        status: control.activeBallot.status,
        score: control.activeBallot.score,
        reactions: control.activeBallot.reactions?.count ?? 0,
        recent: control.activeBallot.reactions?.recent ?? [],
      }
    : null,
  podium: podium.value,
  celebration: celebration.value,
}));
const localStage = useStageHost(stageSnapshot, () => finishDialog());
const tvStage = useRemoteStageHost(stageSnapshot, () => finishDialog(true));
const tvEnabled = tvStage.enabled,
  tvPending = tvStage.pending,
  tvBusy = tvStage.busy;
const tvInstructions = ref(false);
const tvUrl = new URL("/tv", location.origin).href;
const stageEnabled = computed(
  () => localStage.enabled.value || tvEnabled.value,
);
const activeStage = computed(() => (tvEnabled.value ? tvStage : localStage));
const stageConnected = computed(() => activeStage.value.connected.value);
const stageError = computed(
  () => tvStage.error.value || localStage.error.value,
);
const remoteState = computed(() => activeStage.value.player.value);
const stageConnecting = computed(() => activeStage.value.busy.value);
const stage = {
  command: (
    action: Parameters<typeof localStage.command>[0],
    value?: number,
  ) => {
    if (tvEnabled.value && action === "restart") vocal.reset();
    activeStage.value.command(action, value);
  },
  focus: () => {
    if (!tvEnabled.value) localStage.focus();
  },
};
function openStage() {
  if (!session.active && !tvEnabled.value && !tvBusy.value) localStage.open();
}
function closeStage() {
  if (!session.active) void activeStage.value.close();
}
async function pairTv() {
  if (session.active || localStage.enabled.value) return;
  if (
    session.state.policy.mode === "competition" &&
    ["technical", "hybrid"].includes(session.state.policy.source)
  ) {
    tvStage.error.value =
      "A competição exige avaliação técnica local. Use uma rodada livre, manual ou do público para parear a TV.";
    return;
  }
  if (await tvStage.pair()) {
    tvInstructions.value = false;
    vocal.stop();
  }
}
function showPodium() {
  if (session.active) return;
  celebration.value = null;
  podium.value = arenaPodium(
    session.state.roundName,
    session.state.entries,
    session.state.policy,
    "all",
    true,
  );
}
function showHistoryPodium(round: (typeof session.state.history)[number]) {
  if (!session.active && !round.legacy)
    podium.value = arenaPodium(
      round.name,
      round.entries,
      round.policy ?? freePolicy(),
    );
}
function showArenaPodium(roundId: string, filter: ScoreFilter) {
  if (session.active || !stageConnected.value) return;
  celebration.value = null;
  if (roundId === "current") {
    podium.value = arenaPodium(
      session.state.roundName,
      session.state.entries,
      session.state.policy,
      filter,
      true,
    );
  } else {
    const r = session.state.history.find((r) => r.id === roundId);
    if (!r || r.legacy) return;
    podium.value = arenaPodium(
      r.name,
      r.entries,
      r.policy ?? freePolicy(),
      filter,
    );
  }
  notice.value = "Classificação enviada ao telão.";
}
function roundBoard(round: (typeof session.state.history)[number]) {
  return buildArena(
    round.legacy ? [] : round.entries,
    round.policy ?? freePolicy(),
  );
}
function configureArena(policy: RoundPolicy) {
  if (session.configureRound(policy)) {
    podium.value = null;
    notice.value = "Regras da rodada salvas.";
  } else
    notice.value =
      "Não foi possível alterar as regras. A rodada está bloqueada ou os critérios são inválidos.";
}
function saveEvent() {
  identity.value.name =
    identity.value.name.trim().slice(0, 64) || "Karaoke Star";
  notice.value = saveIdentity(identity.value)
    ? "Identidade do evento salva."
    : "Não foi possível salvar as configurações neste navegador.";
}

const page = ref<
  "studio" | "catalog" | "history" | "settings" | "room" | "arena"
>("studio");
const nav = [
  { id: "studio", label: "Estúdio", icon: LayoutDashboard },
  { id: "catalog", label: "Repertório", icon: LibraryBig },
  { id: "room", label: "Sala interativa", icon: Users },
  { id: "arena", label: "Arena", icon: Trophy },
  { id: "history", label: "Histórico", icon: History },
  { id: "settings", label: "Configurações", icon: Settings },
] as const;
const mobileNav = ref(false);
const songs = ref<Song[]>([]),
  catalogStatus = ref<CatalogStatus>("idle"),
  catalogError = ref(""),
  truncated = ref(false);
const query = ref("");
const filteredSongs = computed(() =>
  songs.value.filter((s) =>
    s.title
      .toLocaleLowerCase("pt-BR")
      .includes(query.value.trim().toLocaleLowerCase("pt-BR")),
  ),
);
const notice = ref("");
const modal = ref<"entry" | "finish" | "archive" | null>(null);
const localPlayer = ref<PlayerState>(idlePlayer());
const vocalActive = computed(() =>
  session.active?.song
    ? { id: session.active.id, videoId: session.active.song.id }
    : null,
);
const vocalClock = computed(() =>
  tvEnabled.value
    ? stageConnected.value
      ? remoteState.value
      : idlePlayer()
    : stageEnabled.value
      ? stageConnected.value
        ? remoteState.value
        : idlePlayer()
      : page.value === "studio"
        ? localPlayer.value
        : idlePlayer(),
);
watch(
  [() => session.active?.id, page],
  () => {
    localPlayer.value = idlePlayer();
  },
  { flush: "sync" },
);
const vocal = useVocal(
  vocalActive,
  vocalClock,
  computed(() => modal.value === "finish"),
  { mode: tvEnabled, anchor: tvStage.anchor },
);
watch([tvEnabled, stageConnected], ([mode, connected], [wasMode]) => {
  if ((mode && !connected) || mode !== wasMode) vocal.stop();
});
watch(
  () => session.active?.id,
  (id, previous) => {
    if (tvEnabled.value && previous && !id) vocal.stop();
  },
);
watch(page, (value) => {
  if (value !== "studio") vocal.stop();
});
const arenaWeightsMismatch = computed(
  () =>
    session.state.policy.mode === "competition" &&
    !!session.state.policy.weights &&
    !sameWeights(session.state.policy.weights, vocal.weights.value),
);
function applyArenaWeights() {
  const p = session.state.policy;
  if (!session.active && p.mode === "competition" && p.weights) {
    vocal.setSettings(p.weights, vocal.latencyMs.value);
    notice.value = "Pesos técnicos da rodada aplicados ao motor vocal.";
  }
}
const technicalMode = ref<"none" | "technical" | "hybrid">("none");
const technicalSnapshot = ref<TechnicalResult | null>(null);
const ambientSnapshot = ref<TechnicalResult | null>(null);
const useInteractive = ref(false);
const finishing = ref(false);
const autoSeconds = ref(0);
let autoTimer: number | undefined;
function stopAuto() {
  if (autoTimer !== undefined) clearInterval(autoTimer);
  autoTimer = undefined;
  autoSeconds.value = 0;
}
function startAuto() {
  stopAuto();
  autoSeconds.value = 15;
  autoTimer = window.setInterval(() => {
    if (
      modal.value !== "finish" ||
      !useInteractive.value ||
      scoreInput.value !== "" ||
      !session.active
    ) {
      stopAuto();
      return;
    }
    if (--autoSeconds.value <= 0) {
      stopAuto();
      void finish();
    }
  }, 1000);
}
onBeforeUnmount(stopAuto);
const interactiveEligible = computed(
  () => tvEnabled.value && session.state.policy.mode === "free",
);
const eventResult = computed(() => {
  const b = control.activeBallot;
  const closed = b?.status === "closed";
  return interactiveScore({
    audience:
      closed && b.score !== null && b.count
        ? { score: b.score, count: b.count }
        : null,
    ambient: ambientSnapshot.value?.score ?? null,
    reactions:
      closed && b.reactions?.score != null && b.reactions.count
        ? {
            score: b.reactions.score,
            count: b.reactions.count,
            participants: b.reactions.participants,
          }
        : null,
  });
});
async function enableTvVoting() {
  if (tvVotingBusy.value) return;
  tvVotingBusy.value = true;
  try {
    if (!control.room || control.room.closed) {
      if (
        !(await control.create(
          identity.value.name || "Karaoke Star",
          songs.value,
        ))
      )
        return;
    }
    if (
      session.active &&
      control.activeBallot?.status !== "open" &&
      control.activeBallot?.status !== "closed"
    ) {
      if (!(await control.openVote())) return;
    }
    notice.value = "Participação habilitada. QR Code disponível no telão.";
  } finally {
    tvVotingBusy.value = false;
  }
}
function showResult(entry: Entry) {
  if (!tvEnabled.value) return;
  const board = buildArena(session.state.entries, session.state.policy);
  const position =
    board.standings.find((x) => x.id === entry.id)?.position ?? null;
  const r = entry.interactive;
  const components: { label: string; score: number }[] = [];
  if (r?.audience)
    components.push({ label: "Público", score: r.audience.score });
  if (r?.ambient != null)
    components.push({ label: "Estimativa ambiente", score: r.ambient });
  if (r?.reactions)
    components.push({ label: "Interação", score: r.reactions.score });
  const current: Celebration = {
    id: entry.id,
    singer: entry.singer,
    score: entry.score,
    source: entry.score === null ? null : (entry.scoreSource ?? "manual"),
    position,
    ranking: board.standings
      .slice(0, 3)
      .map(({ singer, score, position, source }) => ({ singer, score, position, source })),
    components,
  };
  podium.value = null;
  celebration.value = current;
  window.setTimeout(() => {
    if (celebration.value?.id === current.id) celebration.value = null;
  }, 18000);
}

const vocalSongs = computed(() =>
  Array.from(
    new Map(
      [
        ...songs.value,
        ...session.state.entries.flatMap((e) => (e.song ? [e.song] : [])),
      ].map((s) => [s.id, s]),
    ).values(),
  ),
);
const sourceLabel = (source?: ScoreSource) =>
  ({
    manual: "manual",
    audience: "público",
    technical: "técnica",
    hybrid: "híbrida",
    interactive: "interativa",
    participation: "participação",
  })[source ?? "manual"];
const editing = ref<string | null>(null),
  singer = ref(""),
  choice = ref(""),
  manualId = ref(""),
  manualTitle = ref(""),
  authorized = ref(false),
  formError = ref(""),
  scoreInput = ref("");
const useAudience = ref(false),
  discardOpenVote = ref(false);
const dialog = ref<HTMLDialogElement | null>(null);
let returnFocus: HTMLElement | null = null;
let requestId = 0;
async function refreshCatalog() {
  const request = ++requestId;
  catalogStatus.value = "loading";
  catalogError.value = "";
  try {
    const result = await loadCatalog();
    if (request !== requestId) return;
    songs.value = result.songs;
    truncated.value = result.truncated;
    catalogStatus.value = "ready";
    if (control.room && !control.room.closed)
      void control.sync(true, songs.value);
  } catch (err) {
    if (request !== requestId) return;
    catalogStatus.value = "error";
    catalogError.value =
      err instanceof Error ? err.message : "Falha no catálogo.";
  }
}
onMounted(() => {
  void refreshCatalog();
  control.start();
});
onBeforeUnmount(() => control.stop());
watch(
  () => JSON.stringify(queueProjection(session.state.entries)),
  () => {
    void control.sync();
  },
  { flush: "post" },
);
function navigate(target: typeof page.value) {
  if (session.active && target !== "studio") {
    notice.value =
      "Encerre ou devolva a apresentação antes de sair do estúdio. Você pode aprovar pedidos e votar aqui.";
    mobileNav.value = false;
    return;
  }
  page.value = target;
  mobileNav.value = false;
}
async function openModal(kind: typeof modal.value) {
  returnFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  modal.value = kind;
  formError.value = "";
  await nextTick();
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}
function closeModal() {
  stopAuto();
  if (dialog.value?.open) dialog.value.close();
  modal.value = null;
  returnFocus?.focus();
}
function queueModal(song?: Song, entry?: Entry) {
  editing.value = entry?.id ?? null;
  singer.value = entry?.singer ?? "";
  choice.value = song?.id ?? entry?.song?.id ?? "";
  manualId.value = "";
  manualTitle.value = entry?.legacyTitle ?? "";
  authorized.value = false;
  if (entry?.song && !songs.value.some((s) => s.id === entry.song?.id)) {
    choice.value = "manual";
    manualId.value = entry.song.id;
    manualTitle.value = entry.song.title;
    authorized.value = true;
  }
  void openModal("entry");
}
function submitEntry() {
  if (!singer.value.trim()) {
    formError.value = "Informe o nome do cantor.";
    return;
  }
  let song = songs.value.find((s) => s.id === choice.value) ?? null;
  if (choice.value === "manual") {
    const id = videoIdFromInput(manualId.value);
    if (!id || !cleanTitle(manualTitle.value) || !authorized.value) {
      formError.value =
        "Informe título, link ou ID válido e confirme a autorização de uso.";
      return;
    }
    song = { id, title: cleanTitle(manualTitle.value) };
  }
  if (choice.value && choice.value !== "manual" && !song) {
    formError.value = "Selecione novamente a música.";
    return;
  }
  const success = editing.value
    ? session.edit(editing.value, singer.value, song)
    : session.add(singer.value, song);
  if (!success) {
    formError.value = "Não foi possível salvar a apresentação.";
    return;
  }
  notice.value = editing.value
    ? "Apresentação atualizada."
    : "Cantor adicionado à fila.";
  closeModal();
  navigate("studio");
}
function begin(entry: Entry) {
  if (!entry.song) {
    queueModal(undefined, entry);
    return;
  }
  if (
    tvEnabled.value &&
    session.state.policy.mode === "competition" &&
    ["technical", "hybrid"].includes(session.state.policy.source)
  ) {
    notice.value =
      "Esta competição exige avaliação técnica local. Desconecte a TV ou altere as regras antes de cantar.";
    return;
  }
  if (stageEnabled.value && !stageConnected.value) {
    notice.value =
      "Conecte o telão ou retorne ao modo local antes de preparar a apresentação.";
    return;
  }
  if (session.begin(entry.id)) {
    podium.value = null;
    celebration.value = null;
    notice.value =
      "Apresentação preparada. Inicie a reprodução quando o cantor estiver pronto.";
    navigate("studio");
    if (tvEnabled.value && control.room && !control.room.closed)
      void control.openVote();
  }
}
function finishDialog(naturalEnd = false) {
  if (!session.active) return;
  if (modal.value === "finish") return;
  scoreInput.value = "";
  useInteractive.value = interactiveEligible.value;
  ambientSnapshot.value = tvEnabled.value
    ? (vocal.report.value?.result ?? null)
    : null;
  if (tvEnabled.value) vocal.stop();
  technicalMode.value = "none";
  technicalSnapshot.value = tvEnabled.value
    ? null
    : (vocal.report.value?.result ?? null);
  useAudience.value =
    control.activeBallot?.status === "closed" &&
    control.activeBallot.score !== null;
  const policy = session.state.policy;
  if (policy.mode === "competition") {
    if (policy.source === "manual") useAudience.value = false;
    if (policy.source === "technical") {
      useAudience.value = false;
      if (technicalSnapshot.value) technicalMode.value = "technical";
    }
    if (
      policy.source === "hybrid" &&
      technicalSnapshot.value &&
      useAudience.value
    )
      technicalMode.value = "hybrid";
  }
  discardOpenVote.value = false;
  void openModal("finish");
  if (naturalEnd && interactiveEligible.value) startAuto();
}
async function closeVoteForFinish() {
  if (await control.closeVote()) {
    useAudience.value =
      control.activeBallot?.score !== null &&
      control.activeBallot?.score !== undefined;
    const p = session.state.policy;
    if (p.mode === "competition") {
      if (p.source === "manual" || p.source === "technical")
        useAudience.value = false;
      if (
        p.source === "hybrid" &&
        technicalSnapshot.value &&
        useAudience.value &&
        technicalMode.value === "none"
      )
        technicalMode.value = "hybrid";
    }
  }
}
async function finish(skip = false) {
  if (finishing.value) return;
  stopAuto();
  const automatic =
    !skip &&
    interactiveEligible.value &&
    useInteractive.value &&
    scoreInput.value === "";
  if (automatic && control.activeBallot?.status === "open") {
    finishing.value = true;
    const ok = await control.closeVote();
    finishing.value = false;
    if (!ok) {
      formError.value =
        "Não foi possível apurar votos e reações. Tente novamente.";
      return;
    }
  }
  let score: number | null = null;
  let evaluation: Evaluation | undefined;
  if (
    !skip &&
    control.activeBallot?.status === "open" &&
    !discardOpenVote.value
  ) {
    formError.value =
      "Encerre a votação ou confirme o descarte da votação aberta.";
    return;
  }
  if (automatic) {
    const result = eventResult.value;
    if (result) {
      score = result.score;
      evaluation = { source: "interactive", result };
    }
  } else if (!skip && technicalMode.value !== "none") {
    const technical = technicalSnapshot.value;
    if (!technical) {
      formError.value = "Medição técnica insuficiente.";
      return;
    }
    if (technicalMode.value === "hybrid") {
      const b = control.activeBallot;
      if (!b || b.status !== "closed" || b.score === null || !b.count) {
        formError.value =
          "Encerre a votação com votos para usar a nota híbrida.";
        return;
      }
      score = hybridScore(technical.score, b.score);
      evaluation = {
        source: "hybrid",
        technical,
        votes: b.count,
        audienceScore: b.score,
      };
    } else {
      score = technical.score;
      evaluation = { source: "technical", technical };
    }
  } else if (!skip && useAudience.value) {
    const b = control.activeBallot;
    if (!b || b.status !== "closed" || b.score === null || !b.count) {
      formError.value = "Ainda não há uma nota do público encerrada.";
      return;
    }
    score = b.score;
    evaluation = { source: "audience", votes: b.count };
  } else if (!skip && scoreInput.value !== "") {
    score = normalizeScore(Number(scoreInput.value));
    if (score === null) {
      formError.value = "Informe uma nota de 0 a 100 ou deixe em branco.";
      return;
    }
  }
  // Smart TV always celebrates a concluded performance. Only if no evaluation
  // supplied a score, assign transparent participation points (not vocal marks).
  if (!skip && tvEnabled.value && score === null) {
    if (ambientSnapshot.value && !discardOpenVote.value && interactiveEligible.value) {
      const result = interactiveScore({ audience: null, ambient: ambientSnapshot.value.score, reactions: null });
      if (result) {
        score = result.score;
        evaluation = { source: "interactive", result };
      }
    }
    if (score === null) {
      score = PARTICIPATION_POINTS;
      evaluation = { source: "participation" };
    }
  }
  const id = session.active?.id;
  if (
    session.finish(
      score,
      skip,
      evaluation,
      ambientSnapshot.value && evaluation?.source !== "participation"
        ? { mode: "mixed-room", estimate: ambientSnapshot.value }
        : undefined,
    )
  ) {
    notice.value = skip ? "Apresentação pulada." : "Apresentação encerrada.";
    const item = session.state.entries.find((e) => e.id === id);
    if (!skip && item) showResult(item);
    if (!skip && item && session.state.policy.mode === "competition") {
      const reason = exclusion(item, session.state.policy);
      notice.value = reason
        ? "Apresentação registrada · fora da classificação: " +
          EXCLUSION_LABEL[reason] +
          "."
        : "Apresentação classificada na Arena.";
    }
    closeModal();
  } else
    formError.value =
      "Não foi possível registrar a avaliação. Confira os dados da apresentação.";
}
function archive() {
  const result = arenaPodium(
    session.state.roundName,
    session.state.entries,
    session.state.policy,
    "all",
    false,
  );
  if (session.archive()) {
    podium.value = result;
    notice.value = "Rodada arquivada. Uma nova rodada está pronta.";
    closeModal();
    navigate("history");
  } else
    formError.value = "Encerre ou remova os itens pendentes antes de arquivar.";
}
function statusLabel(e: Entry) {
  return {
    waiting: "Na fila",
    performing: "No palco",
    finished: "Concluída",
    skipped: "Pulada",
  }[e.status];
}
const canArchive = computed(
  () =>
    session.state.entries.length > 0 &&
    !session.active &&
    !session.waiting.length,
);
const title = computed(
  () =>
    ({
      studio: "Estúdio",
      catalog: "Repertório",
      room: "Sala interativa",
      history: "Histórico",
      arena: "Arena",
      settings: "Configurações",
    })[page.value],
);
const date = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Data não registrada";
</script>
<template>
  <div class="app-shell">
    <aside class="sidebar" :class="{ open: mobileNav }">
      <a class="brand" href="/" @click.prevent="navigate('studio')"
        ><span class="brand-mark"><Mic :size="24" /></span
        ><span class="brand-name"
          >Karaoke<span>Star</span><small>STUDIO</small></span
        ></a
      >
      <div class="nav-label">CONTROLE</div>
      <nav aria-label="Navegação principal">
        <button
          v-for="item in nav"
          :key="item.id"
          :class="{ selected: page === item.id }"
          :aria-current="page === item.id ? 'page' : undefined"
          @click="navigate(item.id)"
        >
          <component :is="item.icon" :size="19" />{{ item.label
          }}<ChevronRight
            v-if="page === item.id"
            :size="15"
            class="nav-chevron"
          />
        </button>
      </nav>
      <div class="sidebar-bottom">
        <span class="online-dot"></span>
        <div>
          <strong>Modo local</strong><small>Seus dados neste navegador</small>
        </div>
      </div>
    </aside>
    <button
      v-if="mobileNav"
      class="nav-scrim"
      aria-label="Fechar menu"
      @click="mobileNav = false"
    ></button>
    <main>
      <header class="topbar">
        <div class="top-title">
          <button
            class="icon-btn hamburger"
            aria-label="Abrir menu"
            @click="mobileNav = !mobileNav"
          >
            <Menu :size="21" /></button
          ><span>{{ title }}</span>
        </div>
        <div class="top-actions">
          <span class="status-pill"
            ><span class="online-dot"></span>
            {{
              control.room && !control.room.closed
                ? "Sala interativa"
                : "Sessão local"
            }}</span
          ><button class="primary compact" @click="queueModal()">
            <Plus :size="18" /> <span>Adicionar cantor</span>
          </button>
        </div>
      </header>
      <div class="content">
        <div class="page-intro">
          <div>
            <h1>{{ page === "studio" ? "Estúdio de karaokê" : title }}</h1>
            <p>
              {{
                {
                  studio: "Organize a fila e conduza a próxima apresentação.",
                  catalog:
                    "Encontre as músicas autorizadas e prepare as apresentações.",
                  room: "Convide participantes, aprove pedidos e acompanhe a votação.",
                  history: "Revise as rodadas e as notas registradas.",
                  arena:
                    "Configure a competição e acompanhe a classificação e as conquistas.",
                  settings: "Configure o ambiente de apresentação.",
                }[page]
              }}
            </p>
          </div>
          <button
            v-if="page === 'studio'"
            class="secondary"
            :disabled="!canArchive"
            @click="openModal('archive')"
          >
            <Trophy :size="17" /> Encerrar rodada
          </button>
        </div>
        <div v-if="session.persistenceError" role="alert" class="banner error">
          O armazenamento local não está disponível. Não feche a página antes de
          concluir o evento.
        </div>
        <div v-if="notice" role="status" class="banner">
          <Check :size="17" /> {{ notice
          }}<button
            class="plain"
            aria-label="Dispensar aviso"
            @click="notice = ''"
          >
            <X :size="17" />
          </button>
        </div>
        <template v-if="page === 'studio'">
          <section class="panel arena-studio-bar">
            <div class="icon-tile"><Trophy :size="21" /></div>
            <div>
              <strong>{{ describePolicy(session.state.policy) }}</strong>
              <p>
                {{
                  session.state.policyLocked
                    ? "Regras fixadas nesta rodada"
                    : "Configure a pontuação antes da primeira apresentação."
                }}
              </p>
              <p v-if="arenaWeightsMismatch" class="error">
                Pesos vocais divergentes. Aplique os pesos na Arena antes de
                avaliar.
              </p>
            </div>
            <button
              class="secondary"
              :disabled="!!session.active"
              @click="navigate('arena')"
            >
              <Trophy :size="16" /> Abrir Arena
            </button>
          </section>
          <section class="panel stage-dock">
            <div class="panel-head">
              <div class="icon-tile"><Monitor :size="22" /></div>
              <div>
                <h2>Telão do evento</h2>
                <p>
                  {{
                    stageEnabled
                      ? stageConnected
                        ? tvEnabled
                          ? "Conectado · áudio na TV"
                          : "Conectado · áudio no telão"
                        : stageConnecting
                          ? "Conectando…"
                          : "Desconectado · reabra antes de cantar"
                      : "Projeção independente · áudio no estúdio"
                  }}
                </p>
              </div>
              <span v-if="stageConnected" class="status-pill live"
                >Conectado</span
              >
            </div>
            <div class="room-actions">
              <button
                v-if="!stageEnabled"
                class="primary"
                :disabled="!!session.active || tvBusy"
                @click="openStage"
              >
                <Monitor :size="17" /> Abrir telão</button
              ><button
                v-if="!stageEnabled"
                class="secondary"
                :disabled="!!session.active || tvBusy"
                @click="tvInstructions = !tvInstructions"
              >
                <Monitor :size="17" /> Conectar Smart TV</button
              ><template v-else
                ><button
                  v-if="!tvEnabled"
                  class="secondary"
                  @click="stage.focus()"
                >
                  Mostrar telão</button
                ><button
                  class="secondary"
                  :disabled="!!session.active"
                  @click="closeStage"
                >
                  {{ tvEnabled ? "Desconectar TV" : "Retornar ao modo local" }}
                </button></template
              ><button
                class="secondary"
                :disabled="
                  !!session.active ||
                  !stageConnected ||
                  !session.completed.length
                "
                @click="showPodium"
              >
                <Trophy :size="17" /> Exibir pódio</button
              ><button v-if="podium" class="secondary" @click="podium = null">
                Voltar ao palco
              </button>
            </div>
            <div v-if="tvPending" class="tv-instructions">
              <strong>Convite de uma Smart TV</strong>
              <p>
                Confirme somente se você escaneou o QR Code exibido na sua TV.
              </p>
              <div class="room-actions">
                <button
                  class="primary"
                  :disabled="!!session.active || stageEnabled || tvBusy"
                  @click="pairTv"
                >
                  {{ tvBusy ? "Pareando…" : "Confirmar pareamento" }}
                </button>
                <button
                  class="secondary"
                  :disabled="tvBusy"
                  @click="tvStage.cancelInvite()"
                >
                  Cancelar
                </button>
              </div>
              <p v-if="stageEnabled || session.active" class="hint">
                Encerre a apresentação e desconecte o telão atual antes de
                parear.
              </p>
            </div>
            <div v-if="tvInstructions && !stageEnabled" class="tv-instructions">
              <strong>Use a TV sem computador</strong>
              <ol>
                <li>
                  Abra <strong class="tv-url">{{ tvUrl }}</strong> no navegador
                  da Smart TV.
                </li>
                <li>Selecione Iniciar modo TV.</li>
                <li>
                  Escaneie o QR Code com o celular e confirme o pareamento.
                </li>
              </ol>
              <p class="hint">
                A TV reproduz o vídeo; o celular controla o evento. Use o
                microfone convencional na caixa de som. Google Cast ainda não
                disponível.
              </p>
            </div>
            <p v-if="stageError" class="error" role="alert">{{ stageError }}</p>
            <p v-if="tvEnabled" class="hint">
              Mantenha o estúdio aberto. Ative a análise ambiente no celular e a
              votação para obter uma nota recreativa com entradas reais.
            </p>
            <p v-else class="hint">
              Abra o telão no computador ou conecte uma Smart TV pelo QR Code.
            </p>
          </section>
          <section
            v-if="control.room && !control.room.closed"
            class="panel room-strip"
          >
            <div class="panel-head">
              <div class="icon-tile"><Users :size="20" /></div>
              <div>
                <h2>{{ control.room.name }}</h2>
                <p>
                  {{ control.room.guestCount }} participante(s) ·
                  {{ control.pending.length }} pedido(s) pendente(s)
                </p>
              </div>
              <button
                class="secondary"
                :disabled="!!session.active"
                @click="navigate('room')"
              >
                Gerenciar sala
              </button>
            </div>
            <p v-if="control.error" class="error" role="alert">
              {{ control.error }}
            </p>
            <div
              v-if="control.pending.length"
              class="request-list compact-requests"
            >
              <article
                v-for="r in control.pending"
                :key="r.id"
                class="request-row"
              >
                <div>
                  <strong>{{ r.singer }}</strong
                  ><span>{{ r.song.title }}</span>
                </div>
                <div class="room-actions">
                  <button
                    class="secondary"
                    :disabled="control.busy"
                    @click="control.decide(r.id, 'rejected')"
                  >
                    Recusar</button
                  ><button
                    class="primary"
                    :disabled="control.busy"
                    @click="control.decide(r.id, 'approved')"
                  >
                    Aprovar
                  </button>
                </div>
              </article>
            </div>
          </section>
          <section v-else class="room-invite-strip">
            <div>
              <Users :size="20" /><span
                ><strong>Participe com amigos</strong
                ><small
                  >Crie uma sala para receber pedidos e votos pelo
                  celular.</small
                ></span
              >
            </div>
            <button
              v-if="tvEnabled"
              class="primary"
              :disabled="tvVotingBusy || control.busy || !stageConnected"
              @click="enableTvVoting"
            >
              {{ tvVotingBusy ? "Ativando…" : "Ativar votação na TV" }}
            </button>
            <button
              v-else
              class="secondary"
              :disabled="!!session.active"
              @click="navigate('room')"
            >
              Criar sala
            </button>
          </section>
          <div class="stats">
            <div class="stat">
              <span class="stat-icon violet"><ListMusic :size="21" /></span>
              <div>
                <small>Na fila</small
                ><strong>{{ session.waiting.length }}</strong>
              </div>
            </div>
            <div class="stat">
              <span class="stat-icon cyan"><Mic :size="21" /></span>
              <div>
                <small>No palco</small
                ><strong>{{ session.active ? 1 : 0 }}</strong>
              </div>
            </div>
            <div class="stat">
              <span class="stat-icon green"><Check :size="21" /></span>
              <div>
                <small>Concluídas</small
                ><strong>{{ session.completed.length }}</strong>
              </div>
            </div>
            <div class="stat">
              <span class="stat-icon amber"><Trophy :size="21" /></span>
              <div>
                <small>Rodadas encerradas</small
                ><strong>{{
                  session.state.history.filter((r) => !r.legacy).length
                }}</strong>
              </div>
            </div>
          </div>
          <div class="studio-grid" :class="{ 'studio-grid--tv': tvEnabled }">
            <section class="panel stage">
              <div class="panel-head">
                <div class="icon-tile"><Radio :size="20" /></div>
                <div>
                  <h2>Palco</h2>
                  <p>
                    {{
                      session.active
                        ? "Apresentação selecionada"
                        : session.state.roundName
                    }}
                  </p>
                </div>
                <span class="status-pill" :class="{ live: session.active }">{{
                  session.active ? "Preparado" : "Aguardando"
                }}</span>
              </div>
              <template v-if="session.active && session.active.song">
                <div class="performer">
                  <div>
                    <p>NO PALCO</p>
                    <h3>{{ session.active.singer }}</h3>
                    <span>{{ session.active.song.title }}</span>
                  </div>
                </div>
                <RemotePlayer
                  v-if="stageEnabled"
                  :state="remoteState"
                  :tv="tvEnabled"
                  :connected="stageConnected"
                  @command="stage.command"
                  @focus="stage.focus"
                />
                <StagePlayer
                  v-else
                  :key="session.active.id + session.active.song.id"
                  :video-id="session.active.song.id"
                  @state="localPlayer = $event"
                  @ended="finishDialog"
                  @failed="notice = ''"
                />
                <div
                  v-if="control.room && !control.room.closed"
                  class="stage-vote"
                >
                  <div>
                    <strong>Votação do público</strong
                    ><span v-if="control.activeBallot"
                      >{{ control.activeBallot.count }} voto(s) ·
                      {{
                        control.activeBallot.status === "open"
                          ? "Aberta"
                          : control.activeBallot.status === "closed"
                            ? "Encerrada"
                            : "Cancelada"
                      }}<template v-if="control.activeBallot.score !== null">
                        · {{ control.activeBallot.score }} pts</template
                      ></span
                    ><span v-else>Abra a votação para os participantes.</span>
                    <span v-if="control.activeBallot?.reactions?.count"
                      >{{ control.activeBallot.reactions.count }} reações ·
                      {{
                        control.activeBallot.reactions.participants
                      }}
                      participantes</span
                    >
                  </div>
                  <button
                    v-if="control.activeBallot?.status === 'open'"
                    class="secondary"
                    :disabled="control.busy"
                    @click="control.closeVote()"
                  >
                    <Star :size="17" /> Encerrar votação</button
                  ><button
                    v-else-if="control.activeBallot?.status !== 'closed'"
                    class="primary"
                    :disabled="control.busy"
                    @click="control.openVote()"
                  >
                    <Star :size="17" /> Abrir votação
                  </button>
                </div>
                <div class="stage-actions">
                  <button
                    class="secondary"
                    @click="
                      session.cancel();
                      notice = 'Apresentação devolvida à fila.';
                    "
                  >
                    <SkipForward :size="17" /> Devolver à fila</button
                  ><button class="primary" @click="finishDialog()">
                    <Check :size="17" /> Encerrar apresentação
                  </button>
                </div>
              </template>
              <div v-else class="stage-empty">
                <div class="stage-orbit">
                  <div class="stage-mic">
                    <Mic :size="64" :stroke-width="1.2" />
                  </div>
                </div>
                <h3>O palco está pronto.</h3>
                <p>
                  Adicione um cantor à fila e prepare a próxima apresentação.
                </p>
                <button
                  v-if="session.waiting[0]"
                  class="primary"
                  @click="begin(session.waiting[0])"
                >
                  <Play :size="18" /> Preparar próximo</button
                ><button v-else class="primary" @click="queueModal()">
                  <Plus :size="18" /> Adicionar cantor
                </button>
              </div>
            </section>
            <section class="panel queue">
              <div class="panel-head">
                <div class="icon-tile"><ListMusic :size="20" /></div>
                <div>
                  <h2>Fila de apresentações</h2>
                  <p>
                    {{ session.state.roundName }} ·
                    {{ session.state.entries.length }} item(ns)
                  </p>
                </div>
                <button
                  class="icon-btn"
                  title="Adicionar à fila"
                  aria-label="Adicionar à fila"
                  @click="queueModal()"
                >
                  <Plus :size="20" />
                </button>
              </div>
              <div
                v-if="!session.state.entries.length"
                class="empty queue-empty"
              >
                <ListMusic :size="40" :stroke-width="1.4" />
                <h3>Ninguém na fila ainda</h3>
                <p>Adicione os cantores e escolha suas músicas.</p>
                <button class="secondary" @click="queueModal()">
                  <Plus :size="17" /> Nova apresentação
                </button>
              </div>
              <div v-else class="queue-entries">
                <article
                  v-for="(entry, index) in session.state.entries"
                  :key="entry.id"
                  class="queue-entry"
                  :class="{ active: entry.status === 'performing' }"
                >
                  <div class="entry-position">{{ index + 1 }}</div>
                  <div class="entry-main">
                    <strong>{{ entry.singer }}</strong
                    ><span>{{
                      entry.song?.title ||
                      entry.legacyTitle ||
                      "Música a definir"
                    }}</span
                    ><small :class="'entry-status ' + entry.status"
                      >{{ statusLabel(entry)
                      }}<template v-if="entry.score !== null">
                        · {{ entry.score }} pts ({{
                          sourceLabel(entry.scoreSource)
                        }})</template
                      ><template v-else-if="entry.status === 'finished'">
                        · Sem nota</template
                      ></small
                    >
                  </div>
                  <div v-if="entry.status === 'waiting'" class="queue-actions">
                    <button
                      class="icon-btn"
                      title="Mover para cima"
                      :aria-label="'Subir ' + entry.singer"
                      :disabled="session.waiting[0]?.id === entry.id"
                      @click="session.move(entry.id, -1)"
                    >
                      <ArrowUp :size="15" /></button
                    ><button
                      class="icon-btn"
                      title="Mover para baixo"
                      :aria-label="'Descer ' + entry.singer"
                      :disabled="session.waiting.at(-1)?.id === entry.id"
                      @click="session.move(entry.id, 1)"
                    >
                      <ArrowDown :size="15" /></button
                    ><button
                      class="icon-btn"
                      title="Editar"
                      :aria-label="'Editar ' + entry.singer"
                      @click="queueModal(undefined, entry)"
                    >
                      <Pencil :size="15" /></button
                    ><button
                      class="icon-btn danger"
                      title="Remover"
                      :aria-label="'Remover ' + entry.singer"
                      @click="session.remove(entry.id)"
                    >
                      <Trash2 :size="15" /></button
                    ><button
                      class="icon-btn accent"
                      :title="entry.song ? 'Preparar' : 'Escolher música'"
                      :aria-label="'Preparar ' + entry.singer"
                      :disabled="!!session.active"
                      @click="begin(entry)"
                    >
                      <Play :size="17" />
                    </button>
                  </div>
                </article>
              </div>
              <div class="queue-footer">
                <button class="secondary full" @click="queueModal()">
                  <Plus :size="18" /> Adicionar à fila</button
                ><button class="plain full" @click="navigate('catalog')">
                  <LibraryBig :size="17" /> Abrir repertório
                  <ChevronRight :size="16" />
                </button>
              </div>
            </section>
            <VocalPanel
              :key="tvEnabled ? 'ambient' : 'local'"
              :vocal="vocal"
              :current-video="session.active?.song?.id ?? null"
              :playing="vocalClock.playing"
              :songs="vocalSongs"
            />
          </div>
        </template>
        <template v-else-if="page === 'room'"
          ><RoomHost :songs="songs"
        /></template>
        <template v-else-if="page === 'catalog'">
          <section class="panel catalog-panel">
            <div class="catalog-toolbar">
              <label class="search"
                ><Search :size="19" /><input
                  v-model="query"
                  placeholder="Buscar música ou artista"
                  aria-label="Buscar no repertório" /></label
              ><button
                class="secondary"
                @click="refreshCatalog"
                :disabled="catalogStatus === 'loading'"
              >
                <RefreshCw
                  :size="17"
                  :class="{ spin: catalogStatus === 'loading' }"
                />
                Atualizar</button
              ><button
                class="primary"
                @click="
                  queueModal();
                  choice = 'manual';
                "
              >
                <Plus :size="18" /> Vídeo autorizado
              </button>
            </div>
            <p v-if="truncated" class="hint">
              O catálogo foi limitado a 500 resultados nesta consulta.
            </p>
            <div v-if="catalogStatus === 'loading'" class="empty">
              <Disc3 :size="40" class="spin" />
              <p>Carregando repertório…</p>
            </div>
            <div v-else-if="catalogStatus === 'error'" class="empty">
              <Music2 :size="40" />
              <h3>Repertório indisponível</h3>
              <p>{{ catalogError }}</p>
              <button
                class="secondary"
                @click="
                  queueModal();
                  choice = 'manual';
                "
              >
                Adicionar vídeo autorizado
              </button>
            </div>
            <div v-else-if="!filteredSongs.length" class="empty">
              <Search :size="40" />
              <h3>Nenhum resultado</h3>
              <p>Altere a busca ou adicione um vídeo autorizado.</p>
            </div>
            <div v-else class="song-grid">
              <article
                v-for="song in filteredSongs"
                :key="song.id"
                class="song-card"
              >
                <div class="song-image">
                  <img
                    v-if="song.thumbnail"
                    :src="song.thumbnail"
                    alt=""
                    loading="lazy"
                  /><Music2 v-else :size="35" />
                </div>
                <div class="song-details">
                  <strong>{{ song.title }}</strong
                  ><button class="secondary full" @click="queueModal(song)">
                    <Plus :size="17" /> Adicionar à fila
                  </button>
                </div>
              </article>
            </div>
          </section>
        </template>
        <template v-else-if="page === 'arena'">
          <ArenaPanel
            :state="session.state"
            :weights="vocal.weights.value"
            :stage-connected="stageConnected"
            @configure="configureArena"
            @show="showArenaPodium"
            @apply-weights="applyArenaWeights"
            @studio="navigate('studio')"
          />
        </template>
        <template v-else-if="page === 'history'">
          <section v-if="!session.state.history.length" class="panel empty">
            <History :size="43" />
            <h3>Nenhuma rodada encerrada</h3>
            <p>
              Ao finalizar uma rodada, seu histórico estará disponível aqui.
            </p>
            <button class="secondary" @click="navigate('studio')">
              Voltar ao estúdio
            </button>
          </section>
          <section
            v-for="round in session.state.history"
            :key="round.id"
            class="panel history-panel"
          >
            <div class="panel-head">
              <div class="icon-tile"><Trophy :size="20" /></div>
              <div>
                <h2>{{ round.name }}</h2>
                <p>
                  {{ date(round.completedAt) }} ·
                  {{ round.entries.length }} apresentação(ões) ·
                  {{ describePolicy(round.policy ?? freePolicy()) }}
                </p>
              </div>
              <button
                v-if="!round.legacy"
                class="secondary"
                :disabled="!stageConnected || !!session.active"
                @click="showHistoryPodium(round)"
              >
                <Trophy :size="17" /> Exibir no telão
              </button>
              <span v-if="round.legacy" class="status-pill"
                >Legado · notas não verificadas</span
              >
            </div>
            <div v-if="roundBoard(round).standings.length" class="winner">
              <Trophy :size="25" />
              <div>
                <small>{{
                  roundBoard(round).leaders.length > 1
                    ? "Maior nota · empate"
                    : "Maior nota classificada"
                }}</small
                ><strong
                  >{{
                    roundBoard(round)
                      .leaders.map((s) => s.singer)
                      .join(" · ")
                  }}
                  · {{ roundBoard(round).standings[0]?.score }} pts</strong
                >
              </div>
            </div>
            <div v-else class="hint">Nenhuma apresentação classificada.</div>
            <div
              v-for="entry in round.entries"
              :key="entry.id"
              class="history-row"
            >
              <div>
                <strong>{{ entry.singer }}</strong
                ><small>{{
                  entry.song?.title ||
                  entry.legacyTitle ||
                  "Música não identificada"
                }}</small>
                <small v-if="entry.technical"
                  >Técnica {{ entry.technical.score }} pts · afinação
                  {{ entry.technical.pitch }}% · ritmo
                  {{ entry.technical.rhythm }}% · notas
                  {{ entry.technical.notes }}% · cobertura
                  {{ entry.technical.coverage }}%</small
                >
                <small v-if="entry.ambient"
                  >Estimativa ambiente {{ entry.ambient.estimate.score }} pts ·
                  não isolada</small
                >
                <small v-if="entry.interactive"
                  >Interativa:
                  {{ entry.interactive.audience?.count ?? 0 }} votos ·
                  {{ entry.interactive.reactions?.count ?? 0 }} reações</small
                >
                <small v-if="entry.scoreSource === 'hybrid'"
                  >Público {{ entry.audienceScore }} pts ·
                  {{ entry.voteCount }} voto(s)</small
                >
              </div>
              <span>{{ statusLabel(entry) }}</span
              ><strong>{{
                entry.score === null
                  ? "Sem nota"
                  : entry.score +
                    " pts (" +
                    sourceLabel(entry.scoreSource) +
                    ")"
              }}</strong>
            </div>
          </section>
        </template>
        <template v-else>
          <div class="settings-grid">
            <section class="panel settings-card">
              <div class="panel-head">
                <div class="icon-tile"><Monitor :size="20" /></div>
                <div>
                  <h2>Identidade do evento</h2>
                  <p>Personalize o telão</p>
                </div>
              </div>
              <form @submit.prevent="saveEvent">
                <label class="field"
                  >Nome do evento<input
                    v-model="identity.name"
                    maxlength="64"
                    required /></label
                ><label class="field"
                  >Tema<select v-model="identity.theme">
                    <option value="violet">Violeta neon</option>
                    <option value="ocean">Azul oceano</option>
                    <option value="gold">Dourado</option>
                  </select></label
                ><button class="primary" type="submit">
                  Salvar identidade
                </button>
              </form>
            </section>
            <InstallPanel />
            <section class="panel settings-card">
              <div class="panel-head">
                <div class="icon-tile"><Mic :size="20" /></div>
                <div>
                  <h2>Áudio do evento</h2>
                  <p>Microfone convencional</p>
                </div>
              </div>
              <p>
                Use um microfone com fio ou sem fio dedicado, conectado
                diretamente à caixa ou mesa de som. Se houver entrada no
                computador, o estúdio pode medir o sinal sem amplificá-lo.
              </p>
              <div class="hint">
                A voz não é gravada, armazenada ou transmitida pela aplicação.
              </div>
              <button class="secondary" @click="navigate('studio')">
                <AudioLines :size="17" /> Abrir monitor de áudio
              </button>
            </section>
            <section class="panel settings-card">
              <div class="panel-head">
                <div class="icon-tile"><CircleHelp :size="20" /></div>
                <div>
                  <h2>Repertório e pontuação</h2>
                  <p>Configuração da fundação</p>
                </div>
              </div>
              <p>
                O catálogo prefere a configuração protegida nas funções do
                Netlify. Durante a homologação, usa a configuração pública
                anterior como alternativa. Use somente conteúdo autorizado.
              </p>
              <div class="hint">
                O sistema não calcula afinação nem gera notas aleatórias. A nota
                manual é opcional. Em sala interativa, o anfitrião pode
                registrar a nota real dos votos encerrados.
              </div>
              <button class="secondary" @click="navigate('catalog')">
                <LibraryBig :size="17" /> Abrir repertório
              </button>
            </section>
          </div>
        </template>
      </div>
      <footer>
        Karaoke Star · Studio 2.5.2
        <span>{{
          control.room && !control.room.closed
            ? "Sala interativa"
            : "Modo local"
        }}</span>
      </footer>
    </main>
    <dialog
      ref="dialog"
      class="dialog"
      aria-labelledby="dialog-title"
      @cancel.prevent="closeModal"
    >
      <div class="dialog-head">
        <div>
          <h2 id="dialog-title">
            {{
              modal === "entry"
                ? editing
                  ? "Editar apresentação"
                  : "Nova apresentação"
                : modal === "finish"
                  ? "Encerrar apresentação"
                  : "Encerrar rodada"
            }}
          </h2>
          <p>
            {{
              modal === "entry"
                ? "Defina o cantor e a música."
                : modal === "finish"
                  ? "Registre o resultado da apresentação."
                  : "Salve o histórico e inicie uma nova rodada."
            }}
          </p>
        </div>
        <button
          class="icon-btn"
          aria-label="Fechar diálogo"
          @click="closeModal"
        >
          <X :size="22" />
        </button>
      </div>
      <form v-if="modal === 'entry'" @submit.prevent="submitEntry">
        <label class="field"
          >Nome do cantor<input
            v-model="singer"
            maxlength="80"
            required
            placeholder="Ex.: Carlos"
            autofocus
        /></label>
        <label class="field"
          >Música<select v-model="choice" aria-label="Música">
            <option value="">Definir depois</option>
            <option v-for="s in songs" :key="s.id" :value="s.id">
              {{ s.title }}
            </option>
            <option value="manual">Adicionar vídeo autorizado</option>
          </select></label
        >
        <template v-if="choice === 'manual'"
          ><label class="field"
            >Título da música<input
              v-model="manualTitle"
              maxlength="180"
              required
              placeholder="Nome da música" /></label
          ><label class="field"
            >URL ou ID do YouTube<input
              v-model="manualId"
              required
              placeholder="https://www.youtube.com/watch?v=..." /></label
          ><label class="check-field"
            ><input type="checkbox" v-model="authorized" required /> Confirmo
            que tenho autorização para usar este conteúdo.</label
          ></template
        >
        <p v-if="formError" class="error" role="alert">{{ formError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" @click="closeModal">
            Cancelar</button
          ><button class="primary" type="submit">
            <Check :size="17" /> Salvar apresentação
          </button>
        </div>
      </form>
      <form v-else-if="modal === 'finish'" @submit.prevent="finish()">
        <div class="hint">
          {{ session.active?.singer }} · {{ session.active?.song?.title }}
        </div>
        <p
          v-if="session.state.policy.mode === 'competition'"
          class="hint room-confirm"
        >
          {{ describePolicy(session.state.policy) }}. Avaliações fora dos
          critérios permanecem registradas, mas não entram na classificação.
        </p>
        <div v-if="interactiveEligible" class="room-confirm">
          <label class="check-field"
            ><input
              type="checkbox"
              v-model="useInteractive"
              @change="if (!useInteractive) stopAuto();"
            />
            Calcular resultado interativo automaticamente</label
          >
          <div v-if="autoSeconds" class="room-actions">
            <strong>Apuração em {{ autoSeconds }} s</strong
            ><button type="button" class="secondary" @click="stopAuto">
              Aguardar mais votos
            </button>
          </div>
          <p class="hint">
            Público 55% · ambiente 35% · reações 10%. Os pesos são
            redistribuídos entre as entradas válidas. Sem avaliação válida, são
            atribuídos {{ PARTICIPATION_POINTS }} pontos de participação (não afinação). Concluir apura e encerra a votação.
          </p>
          <p v-if="ambientSnapshot">
            Estimativa acústica auxiliar: {{ ambientSnapshot.score }} pts
            (mistura de voz e música).
          </p>
          <p v-if="control.activeBallot?.reactions?.count">
            {{ control.activeBallot.reactions.count }} reações recebidas.
          </p>
          <p v-if="eventResult && control.activeBallot?.status !== 'open'">
            <strong>Resultado interativo: {{ eventResult.score }} pts</strong>
          </p>
        </div>
        <div
          v-if="control.activeBallot?.status === 'open'"
          class="room-confirm"
        >
          <p>Votação aberta · {{ control.activeBallot.count }} voto(s).</p>
          <button
            type="button"
            class="secondary"
            :disabled="control.busy"
            @click="closeVoteForFinish"
          >
            Encerrar votação</button
          ><label class="check-field"
            ><input type="checkbox" v-model="discardOpenVote" /> Concluir sem
            usar a votação aberta (será cancelada na próxima
            sincronização).</label
          >
        </div>
        <div
          v-if="control.activeBallot?.status === 'closed'"
          class="room-confirm"
        >
          <p v-if="control.activeBallot.score === null">
            Votação encerrada sem votos.
          </p>
          <label v-else class="check-field"
            ><input
              type="checkbox"
              v-model="useAudience"
              :disabled="technicalMode !== 'none'"
            />
            Registrar nota do público: {{ control.activeBallot.score }} pts ({{
              control.activeBallot.count
            }}
            voto(s))</label
          >
        </div>
        <p
          v-if="control.error && control.activeBallot"
          class="error"
          role="alert"
        >
          {{ control.error }}
        </p>
        <div v-if="technicalSnapshot" class="room-confirm">
          <label class="field"
            >Modo de pontuação técnica
            <select v-model="technicalMode">
              <option value="none">Manter avaliação manual ou público</option>
              <option value="technical">
                Técnica · {{ technicalSnapshot.score }} pts
              </option>
              <option
                value="hybrid"
                :disabled="
                  control.activeBallot?.status !== 'closed' ||
                  control.activeBallot.score === null ||
                  !control.activeBallot.count
                "
              >
                Híbrida · 50% técnica + 50% público
              </option>
            </select>
          </label>
          <p class="hint">
            Afinação {{ technicalSnapshot.pitch }}% · ritmo
            {{ technicalSnapshot.rhythm }}% · notas
            {{ technicalSnapshot.notes }}% · cobertura
            {{ technicalSnapshot.coverage }}%
          </p>
          <p
            v-if="
              technicalMode === 'hybrid' && control.activeBallot?.score != null
            "
          >
            Nota híbrida:
            {{
              hybridScore(technicalSnapshot.score, control.activeBallot.score)
            }}
            pts
          </p>
        </div>
        <p v-else-if="!tvEnabled" class="hint">
          Nota técnica indisponível: referência, calibração ou amostras
          insuficientes.
        </p>
        <label
          v-if="
            (!useAudience || interactiveEligible) && technicalMode === 'none'
          "
          class="field"
          >Nota manual (opcional, 0–100)<input
            type="number"
            min="0"
            max="100"
            step="0.1"
            v-model="scoreInput"
            :placeholder="tvEnabled ? PARTICIPATION_POINTS + ' pts se não houver avaliação' : 'Sem nota'"
            @input="
              if (scoreInput !== '') {
                stopAuto();
                useInteractive = false;
                useAudience = false;
              }
            "
        /></label>
        <p class="hint">
          As modalidades de nota são identificadas separadamente.
          {{ tvEnabled ? "Sem avaliação válida, a TV atribui pontos recreativos de participação, fora da classificação competitiva." : "Sem avaliação, o resultado local permanece sem nota." }}
        </p>
        <p v-if="formError" class="error" role="alert">{{ formError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" @click="finish(true)">
            Pular apresentação</button
          ><button type="submit" class="primary" :disabled="finishing">
            <Check :size="17" /> {{ finishing ? "Apurando…" : "Concluir" }}
          </button>
        </div>
      </form>
      <form v-else-if="modal === 'archive'" @submit.prevent="archive">
        <p class="hint">
          As apresentações concluídas e puladas serão guardadas no histórico
          deste navegador. As regras e conquistas da rodada também serão
          preservadas.
        </p>
        <p v-if="formError" class="error" role="alert">{{ formError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" @click="closeModal">
            Cancelar</button
          ><button class="primary" type="submit">Arquivar rodada</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

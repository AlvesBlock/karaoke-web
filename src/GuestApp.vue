<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  Check,
  CircleAlert,
  Clock3,
  ListMusic,
  Mic,
  Music2,
  Radio,
  Search,
  Star,
  Users,
} from "lucide-vue-next";
import {
  credentials,
  readCredentials,
  persistCredentials,
  roomCall,
  errorMessage,
  RoomApiError,
  ROOM_ID,
  type RoomView,
} from "./services/rooms";
import { videoIdFromInput, cleanTitle } from "./domain/session";
import { fold } from "./domain/library";
import { REACTIONS, type ReactionKind } from "./domain/experience";
const roomId =
  new URL(location.href).searchParams.get("sala")?.toLowerCase() ?? "";
const valid = ROOM_ID.test(roomId);
const key = "karaoke-star:guest-room:" + roomId;
const saved = valid ? readCredentials(key) : null;
const auth = ref(saved ?? (valid ? credentials(roomId) : null));
const room = ref<RoomView | null>(null),
  name = ref(""),
  consent = ref(false),
  busy = ref(false),
  error = ref(""),
  notice = ref(""),
  connected = ref(false),
  query = ref(""),
  selectedRating = ref(0);
const pendingRequest = ref<{
  id: string;
  songId: string;
  title?: string;
} | null>(null);
const linkInput = ref(""),
  linkTitle = ref(""),
  linkAuthorized = ref(false);
const tab = ref<"lobby" | "songs" | "requests">("lobby");
let timer: number | undefined,
  disposed = false;
const filtered = computed(
  () =>
    room.value?.catalog.filter((s) =>
      fold(s.title).includes(fold(query.value)),
    ) ?? [],
);
const current = computed(() =>
  room.value?.queue.find((e) => e.status === "performing"),
);
const ballot = computed(() => room.value?.ballot);
const waiting = computed(
  () => room.value?.queue.filter((e) => e.status === "waiting") ?? [],
);
function apply(view: RoomView) {
  if (disposed || view.role !== "guest" || view.id !== roomId) return;
  if (room.value && view.revision < room.value.revision) return;
  if (view.ballot?.id !== room.value?.ballot?.id) selectedRating.value = 0;
  room.value = view;
  if (
    pendingRequest.value &&
    view.requests.some((r) => r.id === pendingRequest.value?.id)
  )
    pendingRequest.value = null;
  connected.value = true;
}
function schedule() {
  if (disposed || !room.value || room.value.closed || timer !== undefined)
    return;
  timer = window.setTimeout(
    () => {
      timer = undefined;
      void poll();
    },
    document.hidden ? 30000 : ballot.value?.status === "open" ? 5000 : 10000,
  );
}
async function poll() {
  if (!auth.value || busy.value || disposed) {
    schedule();
    return;
  }
  try {
    apply(await roomCall(auth.value, "get"));
    error.value = "";
  } catch (e) {
    connected.value = false;
    error.value = errorMessage(e);
    if (e instanceof RoomApiError && [401, 404, 410].includes(e.status)) {
      room.value = null;
      if (e.status === 401) persistCredentials(key, null);
      return;
    }
  } finally {
    schedule();
  }
}
async function action(kind: string, params: Record<string, unknown> = {}) {
  if (!auth.value || busy.value) return false;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    apply(await roomCall(auth.value, kind, params));
    return true;
  } catch (e) {
    error.value = errorMessage(e);
    if (e instanceof RoomApiError && e.status === 0) connected.value = false;
    return false;
  } finally {
    busy.value = false;
    schedule();
  }
}
async function join() {
  if (!name.value.trim() || !consent.value || !auth.value) return;
  if (!persistCredentials(key, auth.value)) {
    error.value =
      "O armazenamento local não está disponível; não é possível manter seu acesso e seu voto.";
    return;
  }
  if (await action("join", { name: name.value.trim() })) {
    notice.value = "Você entrou na sala.";
    tab.value = "lobby";
  }
}
async function musicRequest(id: string, title?: string) {
  if (
    pendingRequest.value &&
    (pendingRequest.value.songId !== id || pendingRequest.value.title !== title)
  ) {
    error.value =
      "Conclua a tentativa anterior ou consulte seus pedidos antes de solicitar outra música.";
    return;
  }
  if (!pendingRequest.value)
    pendingRequest.value = { id: crypto.randomUUID(), songId: id, title };
  if (
    await action(title ? "requestLink" : "request", {
      songId: id,
      requestId: pendingRequest.value.id,
      ...(title ? { title, authorized: true } : {}),
    })
  ) {
    notice.value = "Pedido enviado ao anfitrião.";
    pendingRequest.value = null;
    tab.value = "requests";
    if (title) {
      linkInput.value = "";
      linkTitle.value = "";
      linkAuthorized.value = false;
    }
  } else if (connected.value) pendingRequest.value = null;
}
async function suggestMusic() {
  const id = videoIdFromInput(linkInput.value),
    title = cleanTitle(linkTitle.value);
  if (!id || !title || !linkAuthorized.value) {
    error.value = "Informe um vídeo válido, título e confirme a autorização.";
    return;
  }
  await musicRequest(id, title);
}
let pendingReaction: {
  id: string;
  kind: ReactionKind;
  ballotId: string;
} | null = null;
async function react(kind: ReactionKind) {
  const b = ballot.value;
  if (!b?.canReact || busy.value) return;
  if (
    !pendingReaction ||
    pendingReaction.kind !== kind ||
    pendingReaction.ballotId !== b.id
  )
    pendingReaction = { id: crypto.randomUUID(), kind, ballotId: b.id };
  if (
    await action("react", {
      ballotId: b.id,
      reactionId: pendingReaction.id,
      kind,
    })
  ) {
    pendingReaction = null;
    notice.value = "Reação enviada ao palco!";
  } else if (connected.value) pendingReaction = null;
}
async function vote() {
  if (!ballot.value || !selectedRating.value) return;
  if (
    await action("vote", {
      ballotId: ballot.value.id,
      rating: selectedRating.value,
    })
  ) {
    notice.value = "Seu voto foi registrado.";
  }
}
onMounted(() => {
  if (saved) void poll();
});
onBeforeUnmount(() => {
  disposed = true;
  if (timer !== undefined) clearTimeout(timer);
});
</script>
<template>
  <div class="guest-shell">
    <header class="guest-header">
      <span class="brand-mark"><Mic :size="23" /></span>
      <div class="brand-name">
        Karaoke<span>Star</span><small>PARTICIPANTE</small>
      </div>
      <span
        v-if="room"
        class="status-pill"
        :class="{ live: connected && !room.closed }"
        >{{
          room.closed ? "Encerrada" : connected ? "Conectado" : "Reconectando"
        }}</span
      >
    </header>
    <main class="guest-content">
      <section v-if="!valid" class="panel guest-join">
        <CircleAlert :size="35" />
        <h1>Link inválido</h1>
        <p>Peça um novo convite ao anfitrião.</p>
      </section>
      <section v-else-if="!room" class="panel guest-join">
        <div class="guest-hero"><Radio :size="44" :stroke-width="1.4" /></div>
        <h1>Entre na sala</h1>
        <p>Escolha suas músicas e participe das votações.</p>
        <form class="guest-form" @submit.prevent="join">
          <label class="field"
            >Seu nome<input
              v-model="name"
              maxlength="80"
              required
              placeholder="Como quer aparecer no palco?" /></label
          ><label class="check-field"
            ><input type="checkbox" v-model="consent" required />Aceito
            compartilhar meu nome e pedidos na sala e contribuir com o resultado
            agregado da votação e das reações.</label
          >
          <p v-if="error" role="alert" class="error">{{ error }}</p>
          <button class="primary full" :disabled="busy" type="submit">
            <Radio :size="18" />{{ busy ? "Entrando…" : "Entrar na sala" }}
          </button>
        </form>
        <button v-if="saved" class="plain full" @click="poll">
          Recuperar acesso
        </button>
      </section>
      <template v-else>
        <div class="guest-intro">
          <div>
            <p>Olá, {{ room.guestName }}</p>
            <h1>{{ room.name }}</h1>
          </div>
          <span class="status-pill"
            ><Users :size="14" /> {{ room.guestCount }}</span
          >
        </div>
        <p v-if="error" class="banner error" role="alert">{{ error }}</p>
        <p v-if="notice" class="banner" role="status">
          <Check :size="17" />{{ notice }}
        </p>
        <section v-if="room.closed" class="panel guest-join">
          <Check :size="36" />
          <h2>A sala foi encerrada</h2>
          <p>Obrigado por participar!</p>
        </section>
        <template v-else>
          <nav class="guest-nav" aria-label="Participação">
            <button
              :class="{ selected: tab === 'lobby' }"
              @click="tab = 'lobby'"
            >
              <Radio :size="18" /> Palco</button
            ><button
              :class="{ selected: tab === 'songs' }"
              @click="tab = 'songs'"
            >
              <Music2 :size="18" /> Músicas</button
            ><button
              :class="{ selected: tab === 'requests' }"
              @click="tab = 'requests'"
            >
              <ListMusic :size="18" /> Pedidos
            </button>
          </nav>
          <section v-if="ballot?.status === 'open'" class="panel guest-ballot">
            <div class="panel-head">
              <div class="icon-tile"><Star :size="22" /></div>
              <div>
                <h2>Votação aberta</h2>
                <p>{{ ballot.singer }} · {{ ballot.title }}</p>
              </div>
            </div>
            <div v-if="ballot.reactions" class="guest-reactions">
              <strong>Reaja à apresentação</strong>
              <div
                class="reaction-buttons"
                role="group"
                aria-label="Reações ao cantor"
              >
                <button
                  v-for="r in REACTIONS"
                  :key="r.kind"
                  type="button"
                  class="secondary"
                  :aria-label="r.label"
                  :disabled="busy || !ballot.canReact"
                  @click="react(r.kind)"
                >
                  <span aria-hidden="true">{{ r.emoji }}</span
                  ><small>{{ r.label }}</small>
                </button>
              </div>
              <p class="hint">
                {{
                  ballot.canReact
                    ? ballot.reactions.remaining +
                      " reação(ões) disponíveis · aguarde 2 s entre envios"
                    : "Interações indisponíveis ou limite atingido."
                }}
              </p>
            </div>
            <template v-if="ballot.myRating !== null"
              ><p class="vote-success">
                <Check :size="20" /> Seu voto de
                {{ ballot.myRating }} estrela(s) está registrado.
              </p></template
            ><template v-else-if="ballot.canVote"
              ><p class="hint">
                Avalie a apresentação de 1 a 5 estrelas. Você pode votar uma vez
                nesta apresentação.
              </p>
              <div
                class="star-controls"
                role="group"
                aria-label="Nota em estrelas"
              >
                <button
                  v-for="n in 5"
                  :key="n"
                  :class="{ filled: n <= selectedRating }"
                  :aria-label="n + (n === 1 ? ' estrela' : ' estrelas')"
                  :aria-pressed="n === selectedRating"
                  @click="selectedRating = n"
                >
                  <Star
                    :size="33"
                    :fill="n <= selectedRating ? 'currentColor' : 'none'"
                  />
                </button>
              </div>
              <button
                class="primary full"
                :disabled="busy || !selectedRating"
                @click="vote"
              >
                <Check :size="17" /> Confirmar voto
              </button></template
            >
            <p v-else class="hint">
              Você não pode votar na própria apresentação.
            </p>
          </section>
          <template v-if="tab === 'lobby'">
            <section class="panel guest-stage">
              <div class="panel-head">
                <div class="icon-tile"><Mic :size="22" /></div>
                <div>
                  <h2>No palco</h2>
                  <p>Apresentação atual</p>
                </div>
              </div>
              <div class="guest-stage-inner">
                <Mic :size="42" :stroke-width="1.35" />
                <h2>{{ current?.singer ?? "O palco está aguardando" }}</h2>
                <p>
                  {{
                    current?.title ??
                    "Escolha sua próxima música no repertório."
                  }}
                </p>
              </div>
            </section>
            <section v-if="ballot?.status === 'closed'" class="panel">
              <div class="panel-head">
                <div class="icon-tile"><Star :size="21" /></div>
                <div>
                  <h2>Resultado do público</h2>
                  <p>{{ ballot.singer }} · {{ ballot.title }}</p>
                </div>
              </div>
              <div class="room-results">
                <strong>{{
                  ballot.score === null ? "Sem nota" : ballot.score + " pontos"
                }}</strong
                ><span>{{ ballot.count }} voto(s)</span>
              </div>
            </section>
            <section class="panel">
              <div class="panel-head">
                <div class="icon-tile"><ListMusic :size="20" /></div>
                <div>
                  <h2>Próximos cantores</h2>
                  <p>{{ waiting.length }} na fila</p>
                </div>
              </div>
              <div v-if="!waiting.length" class="hint">
                A fila está vazia. Solicite uma música.
              </div>
              <article
                v-for="(e, i) in waiting"
                :key="e.id"
                class="request-row"
              >
                <div class="entry-position">{{ i + 1 }}</div>
                <div>
                  <strong>{{ e.singer }}</strong
                  ><span>{{ e.title || "Música a definir" }}</span>
                </div>
              </article>
              <button class="secondary full" @click="tab = 'songs'">
                <Music2 :size="17" /> Escolher música
              </button>
            </section>
          </template>
          <section v-else-if="tab === 'songs'" class="panel">
            <div class="panel-head">
              <div class="icon-tile"><Music2 :size="20" /></div>
              <div>
                <h2>Repertório</h2>
                <p>Solicite até 5 músicas nesta sala</p>
              </div>
            </div>
            <label class="search"
              ><Search :size="18" /><input
                v-model="query"
                aria-label="Buscar música"
                placeholder="Buscar música ou artista"
            /></label>
            <p v-if="!filtered.length" class="hint room-empty">
              Nenhuma música encontrada. O anfitrião pode atualizar o
              repertório.
            </p>
            <article v-for="song in filtered" :key="song.id" class="guest-song">
              <strong>{{ song.title }}</strong
              ><button
                class="secondary"
                :disabled="busy || room.requests.length >= 5"
                @click="musicRequest(song.id)"
              >
                Solicitar
              </button>
            </article>
            <details class="library-guest-link">
              <summary>Não encontrou? Sugerir vídeo por link</summary>
              <form class="library-stack" @submit.prevent="suggestMusic">
                <label class="field"
                  >Título da música<input
                    v-model="linkTitle"
                    maxlength="180"
                    required
                /></label>
                <label class="field"
                  >URL ou ID do vídeo<input
                    v-model="linkInput"
                    maxlength="320"
                    required
                /></label>
                <label class="check-field"
                  ><input v-model="linkAuthorized" type="checkbox" required />
                  Confirmo que tenho autorização para usar este conteúdo.</label
                >
                <p class="hint">
                  O anfitrião deve conferir o vídeo e aprovar o pedido.
                </p>
                <button
                  class="primary"
                  :disabled="
                    busy || room.requests.length >= 5 || !linkAuthorized
                  "
                >
                  Enviar sugestão
                </button>
              </form>
            </details>
          </section>
          <section v-else class="panel">
            <div class="panel-head">
              <div class="icon-tile"><Clock3 :size="20" /></div>
              <div>
                <h2>Meus pedidos</h2>
                <p>Veja as decisões do anfitrião.</p>
              </div>
            </div>
            <div v-if="!room.requests.length" class="empty room-empty">
              <ListMusic :size="34" />
              <p>Você ainda não solicitou músicas.</p>
              <button class="primary" @click="tab = 'songs'">
                Escolher música
              </button>
            </div>
            <article v-for="r in room.requests" :key="r.id" class="request-row">
              <div>
                <strong>{{ r.song.title }}</strong
                ><span
                  v-if="
                    r.status === 'approved' &&
                    waiting.some((e) => e.id === r.id)
                  "
                  >Posição {{ waiting.findIndex((e) => e.id === r.id) + 1 }} na
                  fila</span
                >
              </div>
              <span
                class="status-pill"
                :class="{ live: r.status === 'approved' }"
                >{{
                  r.status === "pending"
                    ? "Aguardando"
                    : r.status === "approved"
                      ? "Aprovado"
                      : "Recusado"
                }}</span
              >
            </article>
          </section>
        </template>
      </template>
    </main>
    <footer class="guest-footer">Karaoke Star · Sala interativa</footer>
  </div>
</template>

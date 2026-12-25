<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import {
  Maximize,
  Mic,
  Music2,
  Trophy,
  Star,
  Monitor,
  Users,
} from "lucide-vue-next";
import QRCode from "qrcode";
import {
  REACTIONS,
  celebrationStyle,
  type ReactionEvent,
} from "./domain/experience";
import { SOURCE_LABEL } from "./domain/arena";
import { useRemoteTv } from "./services/remote-stage";
import StagePlayer from "./components/StagePlayer.vue";
import {
  CHANNEL,
  LEASE_MS,
  SCREEN_ID,
  type StageSnapshot,
  type PlayerState,
  type PlayerCommand,
} from "./services/stage";
const sid = new URLSearchParams(location.search).get("tela") ?? "";
const remoteTv =
  location.pathname.replace(/\/$/, "") === "/tv" ||
  new URLSearchParams(location.search).has("tv");
const valid = SCREEN_ID.test(sid);
const instance = crypto.randomUUID();
const snapshot = ref<StageSnapshot | null>(null),
  command = ref<PlayerCommand | null>(null),
  qr = ref(""),
  connected = ref(false),
  fullError = ref(""),
  tvEnded = ref(false);
const tv = remoteTv ? useRemoteTv(snapshot, command, connected) : null;
const tvQr = tv?.qr,
  tvPairLink = tv?.pairLink,
  tvPaired = tv?.paired,
  tvError = tv?.error,
  tvBusy = tv?.busy,
  tvStarted = tv?.started;
let channel: BroadcastChannel | null = null,
  timer: number | undefined,
  lastSeen = 0;
const performance = computed(() =>
  connected.value ? snapshot.value?.active : null,
);
// Keep the player mounted when the song finishes so a remote restart is still possible.
const tvPresentation = computed(
  () => remoteTv && !!performance.value?.videoId && !tvEnded.value,
);
const voteRail = computed(
  () =>
    tvPresentation.value &&
    snapshot.value?.ballot?.status === "open" &&
    !!qr.value,
);
const receipts = ref<ReactionEvent[]>([]);
const seen = new Set<string>();
watch(
  () => performance.value?.id,
  () => {
    seen.clear();
    receipts.value = [];
  },
);
watch(
  () => snapshot.value?.ballot?.recent,
  (events) => {
    for (const r of events ?? [])
      if (!seen.has(r.id)) {
        seen.add(r.id);
        receipts.value = [...receipts.value, r].slice(-5);
      }
  },
);
const reactionEmoji = (kind: string) =>
  REACTIONS.find((r) => r.kind === kind)?.emoji ?? "";
const dismissedResult = ref("");
const result = computed(() =>
  remoteTv &&
  !performance.value &&
  snapshot.value?.celebration?.id !== dismissedResult.value
    ? (snapshot.value?.celebration ?? null)
    : null,
);
let resultTimer: number | undefined;
watch(
  () => result.value?.id,
  (id) => {
    if (resultTimer !== undefined) clearTimeout(resultTimer);
    if (id)
      resultTimer = window.setTimeout(() => {
        dismissedResult.value = id;
      }, 15000);
  },
);
const invite = computed(() => (connected.value ? snapshot.value?.invite : ""));
watch(invite, async (link) => {
  qr.value = "";
  if (link)
    try {
      const data = await QRCode.toDataURL(link, {
        width: 512,
        margin: 3,
        errorCorrectionLevel: "M",
      });
      if (invite.value === link) qr.value = data;
    } catch {}
});
watch([() => performance.value?.id, () => performance.value?.videoId], () => {
  command.value = null;
  tvEnded.value = false;
});
watch(command, (value) => {
  if (remoteTv && (value?.action === "play" || value?.action === "restart"))
    tvEnded.value = false;
});
function leave() {
  connected.value = false;
  snapshot.value = null;
  command.value = null;
}
function send(type: string, extra: Record<string, unknown> = {}) {
  channel?.postMessage({ type, id: instance, ...extra });
}
function playerState(state: PlayerState) {
  if (tv) {
    if (state.playing) tvEnded.value = false;
    tv.playerState(state);
    return;
  }
  if (performance.value)
    send("player", { entryId: performance.value.id, state });
}
function ended() {
  if (tv) {
    tvEnded.value = true;
    tv.playerEnded();
    return;
  }
  if (performance.value) send("ended", { entryId: performance.value.id });
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
    fullError.value = "";
  } catch {
    fullError.value = "Use a opção de tela cheia do navegador.";
  }
}
function startTv() {
  // Native fullscreen requires a local gesture. CSS theater mode works even
  // when a Smart TV browser does not implement/allow the Fullscreen API.
  if (
    !document.fullscreenElement &&
    document.documentElement.requestFullscreen
  ) {
    try {
      void document.documentElement.requestFullscreen().catch(() => {});
    } catch {}
  }
  void tv?.start();
}
function heartbeat() {
  if (connected.value && Date.now() - lastSeen > LEASE_MS) leave();
  send("hello");
}
function goodbye() {
  send("bye");
  leave();
}
onMounted(() => {
  if (remoteTv || !valid || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(CHANNEL + sid);
  channel.onmessage = ({ data }) => {
    if (!data || data.target !== instance) return;
    if (data.type === "snapshot" && data.snapshot) {
      lastSeen = Date.now();
      connected.value = true;
      snapshot.value = data.snapshot;
    } else if (
      data.type === "command" &&
      connected.value &&
      data.entryId === performance.value?.id
    )
      command.value = data.command;
    else if (data.type === "disconnect") leave();
  };
  heartbeat();
  timer = window.setInterval(heartbeat, 1000);
  window.addEventListener("pagehide", goodbye);
});
onBeforeUnmount(() => {
  goodbye();
  if (resultTimer !== undefined) clearTimeout(resultTimer);
  channel?.close();
  if (timer !== undefined) clearInterval(timer);
  window.removeEventListener("pagehide", goodbye);
});
</script>
<template>
  <main
    class="screen-shell"
    :class="[
      'theme-' + (snapshot?.identity.theme ?? 'violet'),
      {
        'smart-tv': remoteTv,
        'smart-tv--pairing': remoteTv && !connected,
        'smart-tv--presentation': tvPresentation,
        'smart-tv--result': !!result,
      },
    ]"
  >
    <header v-show="!tvPresentation && !result" class="screen-header">
      <div class="screen-brand">
        <span class="brand-mark"><Mic :size="26" /></span>
        <div>
          <strong>{{ snapshot?.identity.name ?? "Karaoke Star" }}</strong
          ><small>{{
            snapshot?.podium?.round ?? snapshot?.round ?? "TELÃO"
          }}</small>
        </div>
      </div>
      <button
        v-if="remoteTv && connected && !performance"
        class="secondary"
        @click="startTv"
      >
        Novo pareamento
      </button>
      <button class="secondary" @click="fullscreen">
        <Maximize :size="19" /> Tela cheia
      </button>
    </header>
    <p v-if="fullError && !tvPresentation" class="error">{{ fullError }}</p>
    <section v-if="remoteTv && !connected" class="screen-welcome tv-pairing">
      <div
        class="tv-pairing-content"
        :class="{ 'tv-pairing-content--qr': tvPairLink && !tvPaired }"
      >
        <div class="tv-pairing-copy">
          <Monitor
            v-if="!tvPairLink || tvPaired"
            :size="48"
            :stroke-width="1.2"
          />
          <h1>{{ tvPaired ? "Aguardando o celular" : "Conectar Smart TV" }}</h1>
          <template v-if="tvPairLink && !tvPaired">
            <p>Escaneie o QR Code com o celular e confirme o pareamento.</p>
            <p class="screen-muted">
              O convite é de uso único e expira em 10 minutos.
            </p>
          </template>
          <p v-else-if="tvPaired">
            Mantenha o estúdio aberto no celular e a TV conectada à internet. Se
            necessário, gere outro convite.
          </p>
          <p v-else>
            Use o celular para controlar músicas, fila, votos e pódio.
          </p>
          <p v-if="tvError" class="error" role="alert">{{ tvError }}</p>
          <button class="primary" :disabled="tvBusy" @click="startTv">
            {{
              tvBusy
                ? "Conectando…"
                : tvStarted
                  ? "Novo pareamento"
                  : "Iniciar modo TV"
            }}
          </button>
        </div>
        <a
          v-if="tvPairLink && !tvPaired"
          :href="tvPairLink"
          aria-label="Parear pelo celular"
          class="tv-qr"
        >
          <img
            v-if="tvQr"
            :src="tvQr"
            alt="QR Code de pareamento da Smart TV"
          />
        </a>
      </div>
    </section>
    <section v-else-if="!connected" class="screen-welcome">
      <Monitor :size="64" :stroke-width="1.2" />
      <h1>
        {{ valid ? "Aguardando o estúdio" : "Convite do telão inválido" }}
      </h1>
      <p>Abra o telão pelo painel do anfitrião no mesmo navegador.</p>
    </section>
    <template v-else-if="snapshot">
      <section
        v-if="performance?.videoId"
        v-show="!remoteTv || !tvEnded"
        class="screen-performance"
        :class="{ 'screen-performance--vote': voteRail }"
      >
        <div v-if="!remoteTv" class="screen-performer">
          <span>NO PALCO</span>
          <h1>{{ performance.singer }}</h1>
          <p>{{ performance.title }}</p>
          <p v-if="snapshot.competition" class="screen-competition">
            {{ snapshot.competition }}
          </p>
        </div>
        <StagePlayer
          :key="performance.id + performance.videoId"
          :video-id="performance.videoId"
          :command="command"
          display
          :theater="remoteTv"
          @state="playerState"
          @ended="ended"
        />
        <aside v-if="voteRail" class="tv-vote-rail">
          <Star :size="24" />
          <h2>Vote no cantor</h2>
          <p>Escaneie para votar e reagir.</p>
          <a :href="invite" aria-label="Abrir votação pelo celular"
            ><img :src="qr" alt="QR Code para votar e reagir"
          /></a>
          <strong>{{ snapshot.ballot?.count ?? 0 }} voto(s)</strong>
          <span>{{ snapshot.ballot?.reactions ?? 0 }} reações</span>
          <div class="tv-reactions" aria-label="Reações recentes">
            <span v-for="r in receipts" :key="r.id" class="tv-reaction">{{
              reactionEmoji(r.kind)
            }}</span>
          </div>
        </aside>
        <div
          v-if="!remoteTv && snapshot.ballot?.status === 'open'"
          class="screen-vote"
        >
          <Star :size="24" /> Votação aberta ·
          {{ snapshot.ballot.count }} voto(s)
        </div>
      </section>
      <section
        v-if="remoteTv && performance?.videoId && tvEnded"
        class="screen-welcome tv-completed"
      >
        <div class="screen-glow"><Mic :size="64" :stroke-width="1.2" /></div>
        <span class="screen-kicker">APRESENTAÇÃO CONCLUÍDA</span>
        <h1>{{ performance.singer }}</h1>
        <p>{{ performance.title }}</p>
        <p class="screen-muted">Aguardando avaliação pelo anfitrião.</p>
        <div v-if="snapshot.ballot?.status === 'open'" class="screen-vote">
          <Star :size="24" /> Votação aberta ·
          {{ snapshot.ballot.count }} voto(s)
        </div>
      </section>
      <section
        v-else-if="result"
        class="tv-result"
        :class="'result-' + celebrationStyle(result.score)"
        :key="result.id"
      >
        <div class="result-confetti" aria-hidden="true">
          <i
            v-for="n in 36"
            :key="n"
            :style="{
              left: ((n * 37) % 100) + '%',
              animationDelay: (n % 12) * 0.12 + 's',
              background: ['#ffd76d', '#b9a4ff', '#65dcb0', '#fb88b9'][n % 4],
            }"
          ></i>
        </div>
        <div class="result-content">
          <span class="screen-kicker">RESULTADO DA APRESENTAÇÃO</span>
          <h1>{{ result.singer }}</h1>
          <Trophy
            v-if="result.score !== null"
            class="result-trophy"
            :size="64"
          />
          <div v-if="result.score !== null" class="result-score">
            {{ result.score.toLocaleString("pt-BR") }} <small>pts</small>
          </div>
          <h2 v-else>Obrigado por cantar!</h2>
          <p v-if="result.source">
            {{ SOURCE_LABEL[result.source] }} ·
            {{
              result.position !== null
                ? result.position + "º lugar"
                : "fora da classificação"
            }}
          </p>
          <p v-else>Sem nota registrada</p>
          <div v-if="result.components.length" class="result-parts">
            <span v-for="c in result.components" :key="c.label"
              >{{ c.label }} · {{ c.score }} pts</span
            >
          </div>
          <div v-if="result.ranking.length" class="result-ranking">
            <h3>Classificação atual</h3>
            <div v-for="(r, i) in result.ranking" :key="i">
              <strong>{{ r.position }}º {{ r.singer }}</strong
              ><span>{{ r.score }} pts</span>
            </div>
          </div>
        </div>
      </section>
      <section
        v-else-if="!performance?.videoId && snapshot.podium"
        class="screen-podium"
        :key="snapshot.podium.round"
      >
        <Trophy class="trophy-mark" :size="58" :stroke-width="1.3" />
        <h1>{{ snapshot.podium.title ?? "Resultado da rodada" }}</h1>
        <p>{{ snapshot.podium.round }}</p>
        <p v-if="snapshot.podium.detail" class="screen-competition">
          {{ snapshot.podium.detail
          }}{{ snapshot.podium.partial ? " · Parcial" : " · Final" }}
        </p>
        <div v-if="snapshot.podium.standings.length" class="podium-grid">
          <article
            v-for="item in snapshot.podium.standings.slice(0, 10)"
            :key="item.id"
            class="podium-place"
            :class="'place-' + Math.min(item.position, 4)"
          >
            <span class="place-number">{{ item.position }}º</span>
            <h2>{{ item.singer }}</h2>
            <strong
              >{{ item.score.toLocaleString("pt-BR") }}
              <small>pts</small></strong
            ><span>{{
              item.source === "audience"
                ? "Público · " + item.votes + " voto(s)"
                : item.source === "technical"
                  ? "Nota técnica"
                  : item.source === "hybrid"
                    ? "Nota híbrida · " + item.votes + " voto(s)"
                    : item.source === "interactive"
                      ? "Nota interativa"
                      : "Nota manual"
            }}</span>
            <span v-if="item.awards?.length" class="screen-awards">{{
              item.awards.join(" · ")
            }}</span>
          </article>
        </div>
        <p v-else>Nenhuma apresentação classificada nesta rodada.</p>
        <p v-if="snapshot.podium.standings.length > 10" class="screen-muted">
          Exibindo as 10 primeiras apresentações avaliadas.
        </p>
      </section>
      <section v-else-if="!performance?.videoId" class="screen-welcome">
        <div class="screen-glow"><Music2 :size="72" :stroke-width="1.2" /></div>
        <span class="screen-kicker">{{
          snapshot.next.length ? "PRÓXIMA APRESENTAÇÃO" : "O PALCO É SEU"
        }}</span>
        <h1>{{ snapshot.next[0]?.singer ?? "Vamos cantar?" }}</h1>
        <p>
          {{ snapshot.next[0]?.title ?? "Escolha sua música e entre na fila." }}
        </p>
      </section>
      <footer v-show="!tvPresentation && !result" class="screen-footer">
        <div v-if="snapshot.next.length" class="screen-next">
          <span>NA FILA</span>
          <div v-for="(entry, i) in snapshot.next.slice(0, 3)" :key="entry.id">
            <strong>{{ i + 1 }} · {{ entry.singer }}</strong
            ><small>{{ entry.title }}</small>
          </div>
        </div>
        <div v-if="qr" class="screen-invite">
          <img :src="qr" alt="QR Code para participar da sala" />
          <div>
            <Users :size="24" /><strong>Participe pelo celular</strong
            ><span>Peça músicas e vote</span>
          </div>
        </div>
      </footer>
    </template>
  </main>
</template>

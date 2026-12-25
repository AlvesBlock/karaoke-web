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
  fullError = ref("");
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
const invite = computed(() => (connected.value ? snapshot.value?.invite : ""));
watch(invite, async (link) => {
  qr.value = "";
  if (link)
    try {
      const data = await QRCode.toDataURL(link, {
        width: 256,
        margin: 2,
        errorCorrectionLevel: "M",
      });
      if (invite.value === link) qr.value = data;
    } catch {}
});
watch(
  () => performance.value?.id,
  () => {
    command.value = null;
  },
);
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
    tv.playerState(state);
    return;
  }
  if (performance.value)
    send("player", { entryId: performance.value.id, state });
}
function ended() {
  if (tv) {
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
  channel?.close();
  if (timer !== undefined) clearInterval(timer);
  window.removeEventListener("pagehide", goodbye);
});
</script>
<template>
  <main
    class="screen-shell"
    :class="'theme-' + (snapshot?.identity.theme ?? 'violet')"
  >
    <header class="screen-header">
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
        @click="tv?.start()"
      >
        Novo pareamento
      </button>
      <button class="secondary" @click="fullscreen">
        <Maximize :size="19" /> Tela cheia
      </button>
    </header>
    <p v-if="fullError" class="error">{{ fullError }}</p>
    <section v-if="remoteTv && !connected" class="screen-welcome tv-pairing">
      <Monitor :size="58" :stroke-width="1.2" />
      <h1>{{ tvPaired ? "Aguardando o celular" : "Conectar Smart TV" }}</h1>
      <template v-if="tvPairLink && !tvPaired">
        <p>Escaneie o QR Code com o celular e confirme o pareamento.</p>
        <a :href="tvPairLink" aria-label="Parear pelo celular" class="tv-qr"
          ><img v-if="tvQr" :src="tvQr" alt="QR Code de pareamento da Smart TV"
        /></a>
        <p class="screen-muted">
          O convite é de uso único e expira em 10 minutos.
        </p>
      </template>
      <p v-else-if="tvPaired">
        Mantenha o estúdio aberto no celular e a TV conectada à internet. Se
        necessário, gere outro convite.
      </p>
      <p v-else>Use o celular para controlar músicas, fila, votos e pódio.</p>
      <p v-if="tvError" class="error" role="alert">{{ tvError }}</p>
      <button class="primary" :disabled="tvBusy" @click="tv?.start()">
        {{
          tvBusy
            ? "Conectando…"
            : tvStarted
              ? "Novo pareamento"
              : "Iniciar modo TV"
        }}
      </button>
    </section>
    <section v-else-if="!connected" class="screen-welcome">
      <Monitor :size="64" :stroke-width="1.2" />
      <h1>
        {{ valid ? "Aguardando o estúdio" : "Convite do telão inválido" }}
      </h1>
      <p>Abra o telão pelo painel do anfitrião no mesmo navegador.</p>
    </section>
    <template v-else-if="snapshot">
      <section v-if="performance?.videoId" class="screen-performance">
        <div class="screen-performer">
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
          @state="playerState"
          @ended="ended"
        />
        <div v-if="snapshot.ballot?.status === 'open'" class="screen-vote">
          <Star :size="24" /> Votação aberta ·
          {{ snapshot.ballot.count }} voto(s)
        </div>
      </section>
      <section
        v-else-if="snapshot.podium"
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
      <section v-else class="screen-welcome">
        <div class="screen-glow"><Music2 :size="72" :stroke-width="1.2" /></div>
        <span class="screen-kicker">{{
          snapshot.next.length ? "PRÓXIMA APRESENTAÇÃO" : "O PALCO É SEU"
        }}</span>
        <h1>{{ snapshot.next[0]?.singer ?? "Vamos cantar?" }}</h1>
        <p>
          {{ snapshot.next[0]?.title ?? "Escolha sua música e entre na fila." }}
        </p>
      </section>
      <footer class="screen-footer">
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

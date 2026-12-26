<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  Link2,
  ListMusic,
  Radio,
  RefreshCw,
  Star,
  Users,
  X,
} from "lucide-vue-next";
import QRCode from "qrcode";
import { useRoom } from "../stores/room";
import type { Song } from "../domain/session";
const props = defineProps<{ songs: Song[] }>();
const control = useRoom();
const name = ref("Noite de karaokê");
const qr = ref(""),
  copied = ref(false),
  copyError = ref(false),
  confirmClose = ref(false);
watch(
  () => control.link,
  async (link) => {
    qr.value = "";
    if (link) {
      try {
        const data = await QRCode.toDataURL(link, {
          width: 256,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#181525", light: "#ffffff" },
        });
        if (control.link === link) qr.value = data;
      } catch {
        /* link available even if QR render fails */
      }
    }
  },
  { immediate: true },
);
const count = computed(() => control.room?.guestCount ?? 0);
async function copyLink() {
  copied.value = false;
  copyError.value = false;
  try {
    await navigator.clipboard.writeText(control.link);
    copied.value = true;
  } catch {
    copyError.value = true;
  }
}
async function close() {
  if (await control.close()) confirmClose.value = false;
}
</script>
<template>
  <div class="room-layout">
    <section v-if="!control.room" class="panel room-create">
      <div class="panel-head">
        <div class="icon-tile"><Radio :size="22" /></div>
        <div>
          <h2>{{ control.auth ? "Recuperar sala" : "Crie sua sala" }}</h2>
          <p>Participação pelo celular sem instalar aplicativo</p>
        </div>
      </div>
      <p class="hint">
        Os convidados usam o QR Code para entrar, solicitar uma música e votar
        durante as apresentações. O anfitrião mantém o controle do estúdio.
      </p>
      <p v-if="control.error" class="error" role="alert">{{ control.error }}</p>
      <form @submit.prevent="control.create(name, props.songs)">
        <label class="field"
          >Nome da sala<input v-model="name" maxlength="80" required
        /></label>
        <div class="room-actions">
          <button class="primary" :disabled="control.busy" type="submit">
            <Radio :size="17" />{{
              control.busy ? "Conectando…" : "Criar sala"
            }}
          </button>
          <button
            v-if="control.auth"
            class="secondary"
            type="button"
            :disabled="control.busy"
            @click="
              control.start();
              control.refresh();
            "
          >
            Recuperar acesso
          </button>
          <button
            v-if="control.auth"
            type="button"
            class="plain"
            :disabled="control.busy"
            @click="control.forget()"
          >
            Esquecer acesso local
          </button>
        </div>
      </form>
      <p class="hint">
        Até 50 convidados e 12 horas de duração. Os nomes e pedidos serão
        compartilhados na sala; o acesso do anfitrião fica neste navegador.
      </p>
    </section>
    <template v-else>
      <section class="panel">
        <div class="panel-head">
          <div class="icon-tile"><Radio :size="22" /></div>
          <div>
            <h2>{{ control.room.name }}</h2>
            <p>
              {{ count }} participante(s) ·
              {{
                control.room.closed
                  ? "Encerrada"
                  : control.connection === "online"
                    ? "Conectada"
                    : "Reconectando"
              }}
            </p>
          </div>
          <span
            class="status-pill"
            :class="{
              live: !control.room.closed && control.connection === 'online',
            }"
            >{{
              control.room.closed
                ? "Encerrada"
                : control.connection === "online"
                  ? "Aberta"
                  : "Offline"
            }}</span
          >
        </div>
        <p v-if="control.error" role="alert" class="error">
          {{ control.error }}
        </p>
        <div v-if="!control.room.closed" class="invite-grid">
          <div class="qr-frame">
            <img
              v-if="qr"
              :src="qr"
              alt="QR Code para entrar na sala"
              width="180"
              height="180"
            /><Link2 v-else :size="48" />
          </div>
          <div>
            <h3>Convidar participantes</h3>
            <p class="hint">
              Aponte a câmera do celular para o código ou compartilhe o link.
            </p>
            <label class="field"
              >Link de participação<input
                :value="control.link"
                readonly
                @focus="($event.target as HTMLInputElement).select()"
            /></label>
            <div class="room-actions">
              <button class="primary" @click="copyLink">
                <Copy :size="17" />{{
                  copied ? "Copiado" : "Copiar link"
                }}</button
              ><a
                class="secondary button-link"
                :href="control.link"
                target="_blank"
                rel="noopener noreferrer"
                ><ExternalLink :size="17" /> Abrir</a
              >
            </div>
            <p v-if="copyError" class="hint">Selecione e copie o link acima.</p>
            <p class="hint">
              Expira:
              {{ new Date(control.room.expiresAt).toLocaleString("pt-BR") }}
            </p>
          </div>
        </div>
        <div class="room-actions" v-if="!control.room.closed">
          <button
            class="secondary"
            :disabled="control.busy"
            @click="control.sync(true, props.songs)"
          >
            <RefreshCw :size="17" /> Sincronizar repertório
          </button>
          <button
            class="secondary"
            :disabled="control.busy"
            @click="confirmClose = true"
          >
            <X :size="17" /> Encerrar sala
          </button>
        </div>
        <div v-if="confirmClose && !control.room.closed" class="room-confirm">
          <p>
            Encerrar a sala bloqueia novos pedidos e votos. A fila local
            permanece intacta.
          </p>
          <div class="room-actions">
            <button class="secondary" @click="confirmClose = false">
              Cancelar</button
            ><button class="primary" :disabled="control.busy" @click="close">
              Confirmar encerramento
            </button>
          </div>
        </div>
        <div v-if="control.room.closed" class="room-actions">
          <button class="primary" @click="control.forget()">
            Preparar nova sala
          </button>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head">
          <div class="icon-tile"><ListMusic :size="21" /></div>
          <div>
            <h2>Pedidos de músicas</h2>
            <p>
              {{ control.pending.length }} pendente(s) ·
              {{ control.room.requests.length }} no total
            </p>
          </div>
          <button
            class="icon-btn"
            title="Atualizar"
            aria-label="Atualizar pedidos"
            :disabled="control.busy"
            @click="control.refresh()"
          >
            <RefreshCw :size="18" />
          </button>
        </div>
        <div v-if="!control.room.requests.length" class="empty room-empty">
          <Users :size="35" />
          <h3>Nenhum pedido ainda</h3>
          <p>Os pedidos enviados pelos convidados aparecerão aqui.</p>
        </div>
        <div v-else class="request-list">
          <article
            v-for="r in [...control.room.requests].reverse()"
            :key="r.id"
            class="request-row"
          >
            <div>
              <strong>{{ r.singer }}</strong
              ><span>{{ r.song.title }}</span
              ><a
                v-if="r.suggested"
                :href="'https://www.youtube.com/watch?v=' + r.song.id"
                target="_blank"
                rel="noopener noreferrer"
                class="plain"
                >Link sugerido · conferir antes de aprovar</a
              >
            </div>
            <div
              v-if="r.status === 'pending' && !control.room.closed"
              class="room-actions"
            >
              <button
                class="secondary"
                :disabled="control.busy"
                @click="control.decide(r.id, 'rejected')"
              >
                <X :size="16" /> Recusar</button
              ><button
                class="primary"
                :disabled="control.busy"
                @click="control.decide(r.id, 'approved')"
              >
                <Check :size="16" /> Aprovar
              </button>
            </div>
            <span
              v-else
              class="status-pill"
              :class="{ live: r.status === 'approved' }"
              >{{
                r.status === "approved"
                  ? "Aprovado"
                  : r.status === "rejected"
                    ? "Recusado"
                    : "Pendente"
              }}</span
            >
          </article>
        </div>
      </section>
      <section class="panel voting-summary">
        <div class="panel-head">
          <div class="icon-tile"><Star :size="21" /></div>
          <div>
            <h2>Votação do público</h2>
            <p>Abertura e encerramento no estúdio</p>
          </div>
        </div>
        <template v-if="control.room.ballot"
          ><h3>{{ control.room.ballot.singer }}</h3>
          <p class="hint">{{ control.room.ballot.title }}</p>
          <div class="room-results">
            <span>{{ control.room.ballot.count }} voto(s)</span
            ><strong>{{
              control.room.ballot.score === null
                ? "Sem nota"
                : control.room.ballot.score + " pontos"
            }}</strong
            ><span class="status-pill">{{
              control.room.ballot.status === "open"
                ? "Aberta"
                : control.room.ballot.status === "closed"
                  ? "Encerrada"
                  : "Cancelada"
            }}</span>
          </div></template
        >
        <p v-else class="hint">
          Prepare uma apresentação no estúdio para abrir sua votação.
        </p>
      </section>
    </template>
  </div>
</template>

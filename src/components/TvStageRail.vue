<script setup lang="ts">
import { Mic, Star, ArrowRight, Heart, Volume2, VolumeX } from "lucide-vue-next";
import { computed } from "vue";
import { REACTIONS, type ReactionEvent } from "../domain/experience";
import type { StageEntry, StageSnapshot } from "../services/stage";

const props = defineProps<{
  active: StageEntry;
  next?: StageEntry;
  ballot: StageSnapshot["ballot"];
  invite: string;
  qr: string;
  receipts: ReactionEvent[];
  ended: boolean;
  soundEnabled: boolean;
  soundReady: boolean;
  soundSupported: boolean;
}>();
const emit = defineEmits<{ toggleSound: [] }>();
const open = computed(() => props.ballot?.status === "open");
const reactionEmoji = (kind: string) => REACTIONS.find((r) => r.kind === kind)?.emoji ?? "";
</script>
<template>
  <aside class="tv-vote-rail tv-stage-rail" aria-label="Painel da apresentação">
    <section class="tv-now">
      <div class="tv-rail-label"><Mic :size="17" /> {{ ended ? "ACABOU DE CANTAR" : "NO PALCO" }}</div>
      <h1 :title="active.singer">{{ active.singer }}</h1>
      <p class="tv-rail-song" :title="active.title">{{ active.title }}</p>
    </section>
    <section class="tv-voting" :class="{ 'tv-voting--open': open }">
      <div class="tv-rail-label"><Star :size="17" /> {{ open ? (ended ? "ÚLTIMOS VOTOS" : "VOTE E REAJA") : "VOTAÇÃO" }}</div>
      <template v-if="open">
        <a v-if="qr" :href="invite" aria-label="Abrir votação pelo celular" class="tv-ballot-qr">
          <img :src="qr" alt="QR Code para votar e reagir" />
        </a>
        <p class="tv-qr-hint">{{ qr ? "Escaneie com o celular" : "Preparando QR Code…" }}</p>
      </template>
      <p v-else class="tv-qr-hint">{{ ballot?.status === "closed" ? "Votação encerrada" : "Ative a votação no celular" }}</p>
      <div class="tv-rail-metrics" aria-label="Participação do público">
        <div><Star :size="18" /><strong>{{ ballot?.count ?? 0 }}</strong><small>votos</small></div>
        <div><Heart :size="18" /><strong>{{ ballot?.reactions ?? 0 }}</strong><small>reações</small></div>
      </div>
      <div class="tv-reactions" aria-label="Reações recentes">
        <span v-for="r in receipts" :key="r.id" class="tv-reaction">{{ reactionEmoji(r.kind) }}</span>
        <small v-if="!receipts.length">Reações ao vivo</small>
      </div>
    </section>
    <section class="tv-next-up">
      <div class="tv-rail-label"><ArrowRight :size="17" /> A SEGUIR</div>
      <template v-if="next">
        <h2 :title="next.singer">{{ next.singer }}</h2>
        <p class="tv-rail-song" :title="next.title">{{ next.title }}</p>
      </template>
      <p v-else class="tv-rail-song">Fila livre</p>
    </section>
    <button v-if="soundSupported" class="tv-sound-button" type="button" :aria-pressed="soundEnabled && soundReady" @click="emit('toggleSound')">
      <Volume2 v-if="soundEnabled && soundReady" :size="16" /><VolumeX v-else :size="16" />
      {{ soundEnabled && soundReady ? "Efeitos sonoros ligados" : "Ativar efeitos sonoros" }}
    </button>
  </aside>
</template>

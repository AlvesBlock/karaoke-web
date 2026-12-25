<script setup lang="ts">
import { ref } from "vue";
import {
  Monitor,
  Play,
  Pause,
  Square,
  RotateCcw,
  Volume2,
} from "lucide-vue-next";
import type { PlayerState, PlayerCommand } from "../services/stage";
const props = defineProps<{
  state: PlayerState;
  connected: boolean;
  tv?: boolean;
}>();
const emit = defineEmits<{
  command: [action: PlayerCommand["action"], value?: number];
  focus: [];
}>();
const volume = ref(85);
function fmt(n: number) {
  return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
</script>
<template>
  <div class="stage-player">
    <div class="remote-screen">
      <Monitor :size="44" :stroke-width="1.4" />
      <h3>
        {{
          connected
            ? tv
              ? "Vídeo na TV"
              : "Vídeo no telão"
            : "Telão desconectado"
        }}
      </h3>
      <p>
        {{
          connected
            ? state.ready
              ? "Controle a reprodução por aqui."
              : "Preparando o player do telão…"
            : "Devolva a apresentação à fila e reabra o telão ou retorne ao modo local."
        }}
      </p>
      <button v-if="!tv" class="secondary" @click="emit('focus')">
        Mostrar telão
      </button>
      <p v-if="state.error" class="error" role="alert">
        {{ state.error }} Se necessário, clique em Reproduzir diretamente no
        telão.
      </p>
    </div>
    <div class="player-time">
      <span>{{ fmt(state.elapsed) }}</span
      ><progress
        :value="state.elapsed"
        :max="state.duration || 1"
        aria-label="Progresso da reprodução"
      /><span>{{ fmt(state.duration) }}</span>
    </div>
    <div class="play-controls">
      <button
        class="primary"
        :disabled="!connected || !state.ready"
        @click="emit('command', state.playing ? 'pause' : 'play')"
      >
        <Pause v-if="state.playing" :size="18" /><Play v-else :size="18" />{{
          state.playing ? "Pausar" : "Reproduzir"
        }}</button
      ><button
        class="icon-btn"
        aria-label="Parar"
        :disabled="!connected || !state.ready"
        @click="emit('command', 'stop')"
      >
        <Square :size="18" /></button
      ><button
        class="icon-btn"
        aria-label="Reiniciar"
        :disabled="!connected || !state.ready"
        @click="emit('command', 'restart')"
      >
        <RotateCcw :size="18" /></button
      ><label class="volume"
        ><Volume2 :size="18" /><input
          v-model.number="volume"
          type="range"
          min="0"
          max="100"
          aria-label="Volume da música"
          :disabled="!connected || !state.ready"
          @input="emit('command', 'volume', volume)"
      /></label>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  CircleAlert,
  LoaderCircle,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-vue-next";
import { loadYouTube, type YTPlayer } from "../services/youtube";
import type { PlayerCommand, PlayerState } from "../services/stage";
const props = defineProps<{
  videoId: string;
  command?: PlayerCommand | null;
  display?: boolean;
  theater?: boolean;
  managed?: boolean;
}>();
const emit = defineEmits<{
  ended: [];
  failed: [message: string];
  state: [state: PlayerState];
}>();
const host = ref<HTMLElement | null>(null);
const screen = ref<HTMLElement | null>(null);
const ready = ref(false);
const playing = ref(false);
const error = ref("");
const elapsed = ref(0);
const duration = ref(0);
const sampledAt = ref(0);
const volume = ref(85);
let player: YTPlayer | null = null;
let disposed = false;
let timer: number | undefined;
function fail(message: string) {
  error.value = message;
  emit("failed", message);
}
function readable(code: number) {
  if ([100, 101, 150].includes(code))
    return "Este vídeo foi removido ou não permite reprodução incorporada. Escolha outro vídeo autorizado.";
  if (code === 153)
    return "O YouTube recusou a identificação do player. Verifique a configuração do domínio.";
  return "O player não conseguiu reproduzir este vídeo. Verifique a conexão ou escolha outro.";
}
onMounted(async () => {
  try {
    const yt = await loadYouTube();
    if (disposed || !host.value) return;
    player = new yt.Player(host.value, {
      width: "100%",
      height: "100%",
      playerVars: {
        origin: location.origin,
        playsinline: 1,
        controls: 1,
        autoplay: 0,
      },
      events: {
        onReady: (event) => {
          if (disposed) return;
          player = event.target;
          ready.value = true;
          player.setVolume(volume.value);
          player.cueVideoById(props.videoId);
        },
        onStateChange: (event) => {
          if (disposed) return;
          playing.value = event.data === 1;
          if (playing.value) error.value = "";
          sampleTime();
          if (event.data === 0) emit("ended");
        },
        onError: (event) => {
          if (!disposed) fail(readable(event.data));
        },
        onAutoplayBlocked: () => {
          if (!disposed)
            fail(
              "A reprodução automática foi bloqueada. Pressione Reproduzir.",
            );
        },
      },
    });
    timer = window.setInterval(sampleTime, 100);
  } catch (err) {
    if (!disposed)
      fail(err instanceof Error ? err.message : "Player indisponível.");
  }
});
function sampleTime() {
  if (!ready.value || disposed || !player) return;
  try {
    elapsed.value = player.getCurrentTime() || 0;
    duration.value = player.getDuration() || 0;
    sampledAt.value = Date.now();
  } catch {
    sampledAt.value = 0;
  }
}
function play() {
  error.value = "";
  player?.playVideo();
}
function pause() {
  player?.pauseVideo();
}
function stop() {
  player?.stopVideo();
  playing.value = false;
  elapsed.value = 0;
  sampledAt.value = 0;
}
function restart() {
  error.value = "";
  player?.seekTo(0, true);
  player?.playVideo();
}
function seek(position: number) {
  player?.seekTo(position, true);
}
defineExpose({ play, pause, seek });
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await screen.value?.requestFullscreen();
  } catch {
    fail("O navegador não permitiu ativar a tela cheia.");
  }
}
function format(n: number) {
  return Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");
}
watch(
  [ready, playing, elapsed, duration, error, sampledAt],
  () =>
    emit("state", {
      ready: ready.value,
      playing: playing.value,
      elapsed: elapsed.value,
      sampledAt: sampledAt.value,
      duration: duration.value,
      error: error.value,
    }),
  { immediate: true },
);
watch(
  () => props.command,
  (command) => {
    if (!command || !ready.value) return;
    switch (command.action) {
      case "play":
        play();
        break;
      case "pause":
        pause();
        break;
      case "stop":
        stop();
        break;
      case "restart":
        restart();
        break;
      case "volume":
        volume.value = Math.max(0, Math.min(100, command.value ?? 85));
        player?.setVolume(volume.value);
        break;
    }
  },
);
onBeforeUnmount(() => {
  disposed = true;
  if (timer !== undefined) clearInterval(timer);
  try {
    player?.destroy();
  } catch {
    /* provider removed */
  }
});
</script>
<template>
  <div
    class="stage-player"
    :class="{ 'screen-player': display, 'tv-player': theater }"
  >
    <div ref="screen" class="player-screen">
      <div ref="host" class="player-host"></div>
      <div v-if="!ready && !error" class="player-overlay">
        <LoaderCircle class="spin" :size="28" /><span
          >Conectando ao player…</span
        >
      </div>
      <div v-if="error && !theater" class="player-message" role="alert">
        <CircleAlert :size="18" />{{ error }}
      </div>
    </div>
    <div
      v-if="theater && ((ready && !playing) || error)"
      class="tv-player-actions"
    >
      <p v-if="error" role="alert">{{ error }}</p>
      <button v-if="ready && !playing" class="primary" @click="play">
        <Play :size="18" /> Reproduzir
      </button>
    </div>
    <div v-if="!theater" class="player-time">
      <span>{{ format(elapsed) }}</span
      ><progress
        :value="elapsed"
        :max="duration || 1"
        aria-label="Progresso da reprodução"
      ></progress
      ><span>{{ format(duration) }}</span>
    </div>
    <div v-if="!theater" class="play-controls">
      <button
        v-if="!managed"
        class="primary"
        :disabled="!ready"
        @click="playing ? pause() : play()"
      >
        <Pause v-if="playing" :size="18" /><Play v-else :size="18" />{{
          playing ? "Pausar" : "Reproduzir"
        }}
      </button>
      <button
        v-if="!managed"
        class="icon-btn"
        title="Parar"
        aria-label="Parar"
        :disabled="!ready"
        @click="stop"
      >
        <Square :size="18" />
      </button>
      <button
        v-if="!managed"
        class="icon-btn"
        title="Reiniciar"
        aria-label="Reiniciar"
        :disabled="!ready"
        @click="restart"
      >
        <RotateCcw :size="18" />
      </button>
      <button
        class="icon-btn"
        title="Tela cheia"
        aria-label="Tela cheia"
        :disabled="!ready"
        @click="fullscreen"
      >
        <Maximize :size="18" />
      </button>
      <label class="volume"
        ><Volume2 :size="18" /><input
          v-model.number="volume"
          aria-label="Volume da música"
          type="range"
          min="0"
          max="100"
          @input="player?.setVolume(volume)"
          :disabled="!ready"
      /></label>
    </div>
  </div>
</template>

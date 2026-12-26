<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from "vue";
import { Play, RefreshCw, VolumeX } from "lucide-vue-next";
import { loadYouTube, type YTPlayer } from "../services/youtube";
import { estimatedPosition, type PlaybackClock } from "../services/mobile";
const props = defineProps<{
  videoId: string;
  clock: PlaybackClock;
  serverNow: number;
  online: boolean;
  confirmed: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{ ready: [] }>();
const mount = ref<HTMLElement | null>(null),
  ready = ref(false),
  started = ref(false),
  error = ref(""),
  offset = ref(0);
let player: YTPlayer | null = null,
  disposed = false,
  timer: number | undefined,
  received = performance.now(),
  playing = false,
  requestedPlaying = false,
  lastSeek = 0;
watch(
  () => props.serverNow,
  () => {
    received = performance.now();
  },
);
function mute() {
  player?.setVolume(0);
}
function sync(force = false) {
  if (!ready.value || !player) return;
  const now = props.serverNow + (performance.now() - received);
  const stale = !props.online || now - props.clock.at > 8500;
  mute();
  if (stale || !props.clock.playing || !started.value || !props.confirmed) {
    if (playing || requestedPlaying) {
      player.pauseVideo();
      requestedPlaying = false;
    }
    return;
  }
  const target = estimatedPosition(props.clock, now, offset.value);
  if (
    force ||
    !requestedPlaying ||
    (Math.abs(player.getCurrentTime() - target) > 1.25 &&
      performance.now() - lastSeek > 1800)
  ) {
    player.seekTo(target, true);
    lastSeek = performance.now();
  }
  if (!requestedPlaying) {
    requestedPlaying = true;
    player.playVideo();
  }
}
function activate() {
  if (!ready.value) return;
  started.value = true;
  error.value = "";
  requestedPlaying = false;
  if (!props.confirmed) emit("ready");
  sync(true);
}
onMounted(async () => {
  try {
    const yt = await loadYouTube();
    if (disposed || !mount.value) return;
    player = new yt.Player(mount.value, {
      width: "100%",
      height: "100%",
      playerVars: {
        origin: location.origin,
        playsinline: 1,
        controls: 1,
        autoplay: 0,
        cc_load_policy: 1,
      },
      events: {
        onReady: (e) => {
          if (disposed) return;
          player = e.target;
          mute();
          player.cueVideoById(props.videoId);
          ready.value = true;
        },
        onStateChange: (e) => {
          const wasPlaying = playing;
          playing = e.data === 1;
          if (wasPlaying && e.data === 2) requestedPlaying = false;
          if (playing) {
            mute();
            if (
              !props.clock.playing ||
              !props.online ||
              !started.value ||
              !props.confirmed
            )
              player?.pauseVideo();
          }
          if (e.data === 0) requestedPlaying = false;
        },
        onError: () => {
          error.value =
            "Este vídeo não está disponível neste celular. Acompanhe o áudio do anfitrião.";
        },
        onAutoplayBlocked: () => {
          started.value = false;
          requestedPlaying = false;
          error.value = "Toque em acompanhar para iniciar o vídeo.";
        },
      },
    });
    timer = window.setInterval(() => sync(), 400);
  } catch {
    error.value = "Player indisponível neste dispositivo.";
  }
});
watch(
  () => props.clock,
  () => sync(),
  { deep: true },
);
watch(
  () => props.online,
  () => sync(),
);
onBeforeUnmount(() => {
  disposed = true;
  clearInterval(timer);
  try {
    player?.destroy();
  } catch {}
});
</script>
<template>
  <div class="mobile-lyrics">
    <div class="mobile-video"><div ref="mount"></div></div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <button
      v-if="!started || !confirmed"
      class="primary"
      :disabled="!ready || busy"
      @click="activate"
    >
      <Play :size="18" /> Acompanhar letra / estou pronto
    </button>
    <div v-else class="mobile-lyrics-control">
      <span><VolumeX :size="16" /> Áudio no anfitrião</span
      ><button class="secondary" @click="sync(true)">
        <RefreshCw :size="15" /> Ressincronizar
      </button>
    </div>
    <label class="mobile-offset"
      >Ajuste da letra
      <strong>{{ offset > 0 ? "+" : "" }}{{ offset.toFixed(1) }} s</strong
      ><input
        v-model.number="offset"
        type="range"
        min="-5"
        max="5"
        step=".5"
        @change="sync(true)"
    /></label>
    <p class="hint">
      A letra aparece no vídeo quando disponível. Mantenha seu celular sem som;
      anúncios e conexão podem causar atraso.
    </p>
  </div>
</template>

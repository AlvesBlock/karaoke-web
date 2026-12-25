<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { AudioLines, Mic, MicOff } from "lucide-vue-next";
const enabled = ref(false),
  pending = ref(false),
  level = ref(0),
  error = ref(""),
  devices = ref<MediaDeviceInfo[]>([]),
  selected = ref("");
let stream: MediaStream | null = null,
  context: AudioContext | null = null,
  frame = 0,
  disposed = false;
function stop() {
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if (context) void context.close().catch(() => {});
  context = null;
  enabled.value = false;
  level.value = 0;
}
async function start() {
  if (enabled.value || pending.value) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    error.value =
      "A captura de microfone exige HTTPS e um navegador compatível.";
    return;
  }
  pending.value = true;
  error.value = "";
  try {
    const input = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(selected.value ? { deviceId: { exact: selected.value } } : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    if (disposed) {
      input.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = input;
    context = new AudioContext();
    await context.resume();
    if (disposed) return;
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(input).connect(analyser);
    // Deliberately NOT connected to destination: monitoring is silent, no acoustic feedback loop.
    const samples = new Float32Array(analyser.fftSize);
    enabled.value = true;
    const tick = () => {
      if (!enabled.value) return;
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(
        samples.reduce((sum, sample) => sum + sample * sample, 0) /
          samples.length,
      );
      level.value = Math.round(
        Math.max(
          0,
          Math.min(
            100,
            ((20 * Math.log10(Math.max(rms, 0.0001)) + 60) / 60) * 100,
          ),
        ),
      );
      frame = requestAnimationFrame(tick);
    };
    tick();
    devices.value = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === "audioinput",
    );
    for (const track of input.getTracks())
      track.addEventListener(
        "ended",
        () => {
          stop();
          error.value = "A entrada de áudio foi desconectada.";
        },
        { once: true },
      );
  } catch {
    stop();
    error.value =
      "Não foi possível acessar o microfone. Confira a permissão e a conexão.";
  } finally {
    pending.value = false;
  }
}
onBeforeUnmount(() => {
  disposed = true;
  stop();
});
</script>
<template>
  <section class="panel mic-panel">
    <div class="panel-head">
      <div class="icon-tile"><AudioLines :size="21" /></div>
      <div>
        <h3>Entrada de áudio</h3>
        <p>Microfone convencional · monitoramento</p>
      </div>
      <span class="status-pill" :class="{ live: enabled }">{{
        enabled ? "Ativo" : "Desligado"
      }}</span>
    </div>
    <div
      class="meter"
      role="meter"
      aria-label="Nível do microfone"
      :aria-valuenow="level"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <span :style="{ width: level + '%' }"></span>
    </div>
    <div class="meter-label">
      <span>Silêncio</span><span>Intensidade do sinal</span><span>Pico</span>
    </div>
    <p class="hint">
      O medidor não reproduz nem grava a voz. Conecte o microfone à caixa, mesa
      de som ou interface de áudio para amplificação.
    </p>
    <label v-if="devices.length" class="field"
      >Dispositivo de entrada<select
        v-model="selected"
        :disabled="enabled || pending"
      >
        <option value="">Padrão do sistema</option>
        <option v-for="d in devices" :key="d.deviceId" :value="d.deviceId">
          {{ d.label || "Entrada de áudio" }}
        </option>
      </select></label
    >
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <button
      class="secondary full"
      :disabled="pending"
      @click="enabled ? stop() : start()"
    >
      <MicOff v-if="enabled" :size="17" /><Mic v-else :size="17" />{{
        pending
          ? "Aguardando permissão…"
          : enabled
            ? "Desligar monitoramento"
            : "Testar microfone"
      }}
    </button>
  </section>
</template>

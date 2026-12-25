<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { AudioLines, Mic, MicOff, Upload } from "lucide-vue-next";
import { Midi } from "@tonejs/midi";
import { noteName, parseReference, type Weights } from "../domain/vocal";
import { videoIdFromInput } from "../domain/session";
import type { VocalController } from "../services/vocal";
const props = defineProps<{
  vocal: VocalController;
  currentVideo: string | null;
  playing: boolean;
  songs: { id: string; title: string }[];
}>();
const {
  enabled,
  ambientMode,
  sync,
  pending,
  error,
  storageError,
  devices,
  selected,
  level,
  db,
  hz,
  midi,
  clarity,
  threshold,
  calibrating,
  report,
  reference,
  references,
  weights,
  latencyMs,
} = props.vocal;
const target = ref(""),
  authorized = ref(false),
  offset = ref(0),
  importError = ref(""),
  importNotice = ref("");
const file = ref<File | null>(null),
  midiFile = shallowRef<Midi | null>(null),
  loadingFile = ref(false),
  track = ref(-1);
const available = computed(() => Object.values(references.value));
const settings = ref<Weights>({ ...weights.value }),
  latency = ref(latencyMs.value),
  settingsMessage = ref("");
const tracks = computed(
  () =>
    midiFile.value?.tracks
      .map((t, i) => ({
        i,
        name: t.name || "Faixa " + (i + 1),
        count: t.notes.length,
      }))
      .filter((t) => t.count > 0) ?? [],
);
watch(
  () => props.currentVideo,
  (id) => {
    if (id) target.value = id;
  },
  { immediate: true },
);
watch(target, () => {
  importNotice.value = "";
});
async function selectFile(e: Event) {
  const input = e.target as HTMLInputElement;
  file.value = input.files?.[0] ?? null;
  loadingFile.value = false;
  authorized.value = false;
  midiFile.value = null;
  track.value = -1;
  importError.value = "";
  importNotice.value = "";
  if (!file.value) return;
  if (file.value.size > 2_000_000) {
    importError.value = "Arquivo maior que 2 MB.";
    file.value = null;
    return;
  }
  if (/\.(mid|midi)$/i.test(file.value.name)) {
    const selectedFile = file.value;
    loadingFile.value = true;
    try {
      const parsed = new Midi(await selectedFile.arrayBuffer());
      if (file.value !== selectedFile) return;
      midiFile.value = parsed;
      if (tracks.value.length === 1) track.value = tracks.value[0]!.i;
    } catch {
      if (file.value !== selectedFile) return;
      importError.value = "Não foi possível interpretar o MIDI.";
      file.value = null;
    } finally {
      if (file.value === selectedFile || file.value === null)
        loadingFile.value = false;
    }
  }
}
async function importReference() {
  importError.value = "";
  importNotice.value = "";
  const id = videoIdFromInput(target.value);
  if (
    !id ||
    !file.value ||
    !authorized.value ||
    props.playing ||
    loadingFile.value
  ) {
    importError.value =
      "Informe o vídeo, arquivo autorizado e pause a reprodução.";
    return;
  }
  try {
    const selectedFile = file.value;
    let raw: unknown;
    if (midiFile.value) {
      const t = midiFile.value.tracks[track.value];
      if (!t?.notes.length)
        throw new Error(
          "Selecione a faixa que contém somente a melodia vocal.",
        );
      raw = {
        version: 1,
        videoId: id,
        notes: t.notes.map((n) => ({
          start: n.time,
          end: n.time + n.duration,
          midi: n.midi,
        })),
      };
    } else {
      raw = JSON.parse(await selectedFile.text());
    }
    const parsed = parseReference(raw);
    if (parsed.videoId !== id)
      throw new Error("ID do JSON diferente do vídeo selecionado.");
    if (
      props.playing ||
      file.value !== selectedFile ||
      !authorized.value ||
      videoIdFromInput(target.value) !== id
    )
      throw new Error(
        "Confirme novamente o arquivo e o vídeo com a reprodução pausada.",
      );
    props.vocal.putReference(parsed, Number(offset.value));
    importNotice.value = "Referência local vinculada ao vídeo " + id + ".";
    authorized.value = false;
  } catch (e) {
    importError.value =
      e instanceof Error
        ? e.message
        : "Não foi possível importar a referência.";
  }
}
function saveSettings() {
  settingsMessage.value = "";
  try {
    props.vocal.setSettings(settings.value, Number(latency.value));
    settingsMessage.value =
      "Configuração salva. A medição atual foi reiniciada.";
  } catch (e) {
    settingsMessage.value =
      e instanceof Error ? e.message : "Configuração inválida.";
  }
}
</script>
<template>
  <section class="panel mic-panel vocal-panel">
    <div class="panel-head">
      <div class="icon-tile"><AudioLines :size="21" /></div>
      <div>
        <h3>{{ ambientMode ? "Análise do ambiente" : "Avaliação vocal" }}</h3>
        <p>
          {{
            ambientMode
              ? "Microfone do celular · processamento local"
              : "Microfone convencional · Pitchy local"
          }}
        </p>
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
      <span>Silêncio</span
      ><span>{{
        enabled ? db.toFixed(1) + " dBFS" : "Intensidade do sinal"
      }}</span
      ><span>Pico</span>
    </div>
    <div class="vocal-readout">
      <div>
        <small>Nota detectada</small
        ><strong>{{ midi === null ? "—" : noteName(midi) }}</strong>
      </div>
      <div>
        <small>Frequência</small
        ><strong>{{ hz === null ? "—" : hz.toFixed(1) + " Hz" }}</strong>
      </div>
      <div>
        <small>Clareza</small
        ><strong>{{ hz === null ? "—" : clarity + "%" }}</strong>
      </div>
    </div>
    <p v-if="ambientMode" class="hint">
      O celular capta o som da TV, do microfone amplificado e do ambiente.
      Posicione-o próximo do cantor, longe da caixa. A análise não isola a voz e
      pode detectar o acompanhamento. Nada é gravado ou enviado. A estimativa é
      auxiliar; a nota oficial continua manual ou do público.
    </p>
    <p v-else class="hint">
      A voz não é gravada, enviada ou reproduzida. Use a saída isolada do
      microfone, sem a música de fundo, e amplifique pela mesa ou caixa de som.
    </p>
    <p v-if="ambientMode" class="ambient-sync" role="status">
      {{
        sync
          ? sync.playing
            ? "Relógio da TV estimado · incerteza ~" +
              sync.uncertaintyMs +
              " ms"
            : "TV pausada · pronta para sincronizar"
          : "Aguardando telemetria confiável da TV; comparação temporal indisponível."
      }}
    </p>
    <label v-if="devices.length" class="field"
      >Dispositivo de entrada
      <select v-model="selected" :disabled="enabled || pending">
        <option value="">Padrão do sistema</option>
        <option v-for="d in devices" :key="d.deviceId" :value="d.deviceId">
          {{ d.label || "Entrada de áudio" }}
        </option>
      </select>
    </label>
    <div class="vocal-controls">
      <button
        class="secondary full"
        :disabled="pending"
        @click="enabled ? vocal.stop() : vocal.start()"
      >
        <MicOff v-if="enabled" :size="17" /><Mic v-else :size="17" />{{
          pending
            ? "Aguardando permissão…"
            : enabled
              ? "Desligar monitoramento"
              : ambientMode
                ? "Ativar microfone do celular"
                : "Testar microfone"
        }}
      </button>
      <button
        class="secondary full"
        :disabled="!enabled || calibrating || playing"
        @click="vocal.calibrate()"
      >
        {{ calibrating ? "Calibrando…" : "Calibrar silêncio" }}
      </button>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p class="hint">
      {{
        threshold === null
          ? ambientMode
            ? "Calibre em silêncio com a TV e o microfone amplificado pausados."
            : "Calibre em silêncio com a música pausada para habilitar a nota técnica."
          : "Calibrado · limiar " + threshold.toFixed(1) + " dBFS"
      }}
    </p>
    <div class="vocal-status">
      <strong>{{
        !currentVideo
          ? "Nenhuma apresentação ativa"
          : reference
            ? "Referência melódica vinculada"
            : "Sem referência melódica"
      }}</strong>
      <p class="hint" v-if="!reference">
        {{
          ambientMode
            ? "Sem referência sincronizada, exibimos somente frequência dominante, clareza e intensidade. Nenhuma pontuação é inventada."
            : "Sem referência sincronizada, somente frequência e afinação instantânea; nenhuma nota técnica é gerada."
        }}
      </p>
      <template v-else>
        <p class="hint">
          Cobertura: {{ report?.coverage ?? 0 }}% · mínimo 80% das notas e 1 s
          de {{ ambientMode ? "som tonal detectado" : "voz detectada" }}.
        </p>
        <progress
          :value="report?.coverage ?? 0"
          max="100"
          aria-label="Cobertura vocal"
        ></progress>
        <div v-if="report" class="vocal-readout">
          <div>
            <small>Afinação</small><strong>{{ report.pitch }}%</strong>
          </div>
          <div>
            <small>Ritmo</small><strong>{{ report.rhythm }}%</strong>
          </div>
          <div>
            <small>Notas</small><strong>{{ report.notes }}%</strong>
          </div>
        </div>
        <p v-if="report?.result" class="vocal-score">
          {{
            ambientMode
              ? "Estimativa acústica auxiliar:"
              : "Nota técnica disponível:"
          }}
          <strong>{{ report.result.score }} pts</strong>
        </p>
        <p v-else class="hint">
          {{
            ambientMode
              ? "Estimativa indisponível: aguardando amostras sincronizadas suficientes."
              : "Nota técnica indisponível: aguardando amostras suficientes."
          }}
        </p>
        <button class="plain full" :disabled="playing" @click="vocal.reset()">
          Reiniciar medição
        </button>
      </template>
    </div>
    <details class="vocal-details">
      <summary>Referências melódicas ({{ available.length }})</summary>
      <p class="hint">
        Importe somente o MIDI monofônico ou JSON que você tem autorização para
        usar. A referência deve corresponder exatamente à versão e ao tempo do
        vídeo.
      </p>
      <label class="field"
        >Vídeo de referência (ID ou URL)<input
          v-model="target"
          list="vocal-video-options"
          placeholder="ID ou link do YouTube"
          :disabled="playing"
      /></label>
      <datalist id="vocal-video-options">
        <option v-for="s in songs" :key="s.id" :value="s.id">
          {{ s.title }}
        </option>
      </datalist>
      <label class="field"
        >Arquivo melódico (JSON ou MIDI)<input
          type="file"
          accept=".json,.mid,.midi"
          :disabled="playing"
          @change="selectFile"
      /></label>
      <label v-if="midiFile" class="field"
        >Faixa melódica vocal<select v-model.number="track" :disabled="playing">
          <option :value="-1">Selecione uma faixa</option>
          <option v-for="t in tracks" :key="t.i" :value="t.i">
            {{ t.name }} · {{ t.count }} notas
          </option>
        </select></label
      >
      <label class="field"
        >Deslocamento da referência (ms)<input
          v-model.number="offset"
          type="number"
          min="-30000"
          max="30000"
          step="10"
          :disabled="playing"
      /></label>
      <p class="hint">
        Positivo: as notas começam mais tarde no vídeo. Se necessário, reimporte
        com o valor corrigido.
      </p>
      <label class="check-field"
        ><input type="checkbox" v-model="authorized" :disabled="playing" />
        Tenho autorização para utilizar a referência.</label
      >
      <button
        class="secondary full"
        :disabled="playing || !authorized || !file || loadingFile"
        @click="importReference"
      >
        <Upload :size="16" /> Vincular referência
      </button>
      <p v-if="importError" class="error" role="alert">{{ importError }}</p>
      <p v-if="importNotice" role="status" class="hint">{{ importNotice }}</p>
      <div v-for="r in available" :key="r.id" class="vocal-reference">
        <span
          >{{ r.reference.videoId }} · {{ r.reference.notes.length }} notas ·
          {{ r.offsetMs }} ms</span
        ><button
          class="plain"
          :disabled="playing"
          @click="vocal.removeReference(r.reference.videoId)"
        >
          Remover
        </button>
      </div>
    </details>
    <details class="vocal-details">
      <summary>Configuração da pontuação</summary>
      <p class="hint">
        Pesos inteiros somam 100. Ritmo mede presença de voz nos intervalos
        esperados, não a batida instrumental.
      </p>
      <div class="vocal-weights">
        <label class="field"
          >Afinação (%)<input
            v-model.number="settings.pitch"
            type="number"
            min="0"
            max="100"
            :disabled="playing"
        /></label>
        <label class="field"
          >Ritmo (%)<input
            v-model.number="settings.rhythm"
            type="number"
            min="0"
            max="100"
            :disabled="playing"
        /></label>
        <label class="field"
          >Notas (%)<input
            v-model.number="settings.notes"
            type="number"
            min="0"
            max="100"
            :disabled="playing"
        /></label>
      </div>
      <label class="field"
        >Compensação de latência (ms)<input
          v-model.number="latency"
          type="number"
          min="-1000"
          max="1000"
          step="10"
          :disabled="playing"
      /></label>
      <p class="hint">
        {{
          ambientMode
            ? "Perfil separado do modo local. Positivo compensa o atraso acústico da TV/caixa e da captura; ajuste com uma referência autorizada."
            : "Positivo compensa atraso da captura. Ajuste pela latência real do equipamento."
        }}
      </p>
      <button class="secondary full" :disabled="playing" @click="saveSettings">
        Salvar configuração
      </button>
      <p v-if="settingsMessage" role="status" class="hint">
        {{ settingsMessage }}
      </p>
    </details>
    <p v-if="storageError" class="error" role="alert">
      Não foi possível guardar as referências e configurações neste navegador.
    </p>
  </section>
</template>

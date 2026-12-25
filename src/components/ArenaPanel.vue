<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  Award,
  ChartNoAxesColumnIncreasing,
  Crown,
  LockKeyhole,
  Medal,
  Monitor,
  Settings2,
  Trophy,
  Users,
} from "lucide-vue-next";
import type { Session, ScoreSource } from "../domain/session";
import type { Weights } from "../domain/vocal";
import {
  buildArena,
  describePolicy,
  draftCompetition,
  EXCLUSION_LABEL,
  freePolicy,
  needsVotes,
  needsWeights,
  sameWeights,
  SCORE_SOURCES,
  SOURCE_LABEL,
  type RoundPolicy,
  type ScoreFilter,
} from "../domain/arena";
const props = defineProps<{
  state: Session;
  weights: Weights;
  stageConnected: boolean;
}>();
const emit = defineEmits<{
  configure: [policy: RoundPolicy];
  show: [roundId: string, filter: ScoreFilter];
  applyWeights: [];
  studio: [];
}>();
const CURRENT = "current";
const selected = ref(CURRENT),
  filter = ref<ScoreFilter>("all");
const archived = computed(() =>
  props.state.history.find((r) => r.id === selected.value),
);
const current = computed(() => selected.value === CURRENT);
const entries = computed(() =>
  current.value ? props.state.entries : (archived.value?.entries ?? []),
);
const policy = computed(() =>
  current.value ? props.state.policy : (archived.value?.policy ?? freePolicy()),
);
const legacy = computed(() => !current.value && !!archived.value?.legacy);
const name = computed(() =>
  current.value ? props.state.roundName : (archived.value?.name ?? "Rodada"),
);
const weightsMismatch = computed(
  () =>
    current.value &&
    policy.value.mode === "competition" &&
    needsWeights(policy.value.source) &&
    !sameWeights(policy.value.weights, props.weights),
);
const locked = computed(
  () =>
    props.state.policyLocked ||
    props.state.entries.some((e) => e.status !== "waiting"),
);
const board = computed(() =>
  buildArena(legacy.value ? [] : entries.value, policy.value, filter.value),
);
const source = ref<ScoreSource>("audience"),
  mode = ref<"free" | "competition">("free"),
  minimumVotes = ref(3);
const error = ref("");
watch(
  () => props.state.policy,
  (p) => {
    mode.value = p.mode;
    if (p.mode === "competition") {
      source.value = p.source;
      minimumVotes.value = p.minimumVotes;
    }
  },
  { immediate: true, deep: true },
);
watch(selected, () => {
  filter.value = "all";
});
watch(
  () => props.state.history,
  () => {
    if (!current.value && !archived.value) selected.value = CURRENT;
  },
);
function save() {
  error.value = "";
  if (
    mode.value === "competition" &&
    needsVotes(source.value) &&
    (!Number.isInteger(minimumVotes.value) ||
      minimumVotes.value < 1 ||
      minimumVotes.value > 50)
  ) {
    error.value = "Informe entre 1 e 50 votos.";
    return;
  }
  emit(
    "configure",
    mode.value === "free"
      ? freePolicy()
      : draftCompetition(
          source.value,
          needsVotes(source.value) ? minimumVotes.value : 1,
          props.weights,
        ),
  );
}
const format = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
</script>
<template>
  <div class="arena-layout">
    <section class="panel arena-hero">
      <div class="arena-hero-main">
        <div class="icon-tile arena-icon"><Trophy :size="26" /></div>
        <div>
          <h2>Classificação e conquistas</h2>
          <p>
            {{ describePolicy(policy) }} ·
            {{ current ? "Classificação em andamento" : "Resultado arquivado" }}
          </p>
        </div>
      </div>
      <div class="arena-selectors">
        <label class="field"
          >Rodada<select v-model="selected">
            <option :value="CURRENT">{{ state.roundName }} · atual</option>
            <option v-for="r in state.history" :key="r.id" :value="r.id">
              {{ r.name }}{{ r.legacy ? " · legado" : "" }}
            </option>
          </select></label
        >
        <label v-if="policy.mode === 'free' && !legacy" class="field"
          >Modalidade<select v-model="filter">
            <option value="all">Todas (modo livre)</option>
            <option v-for="s in SCORE_SOURCES" :key="s" :value="s">
              {{ SOURCE_LABEL[s] }}
            </option>
          </select></label
        >
        <button
          class="secondary"
          :disabled="!stageConnected || legacy || !board.standings.length"
          @click="emit('show', selected, filter)"
        >
          <Monitor :size="17" /> Exibir classificação no telão
        </button>
      </div>
      <p class="hint" v-if="legacy">
        Notas legadas não verificadas não participam da classificação.
      </p>
      <p class="hint" v-else-if="policy.mode === 'free' && filter === 'all'">
        As notas de modalidades diferentes aparecem juntas no modo livre, sem
        equivalência competitiva. Selecione uma modalidade para comparar
        critérios semelhantes.
      </p>
      <p
        v-else-if="policy.mode === 'competition' && policy.weights"
        class="hint"
      >
        Pesos fixados: afinação {{ policy.weights.pitch }}% · ritmo
        {{ policy.weights.rhythm }}% · notas {{ policy.weights.notes }}%.
      </p>
      <div class="arena-metrics">
        <div>
          <Users :size="18" /><strong>{{ board.standings.length }}</strong
          ><small>Classificadas</small>
        </div>
        <div>
          <ChartNoAxesColumnIncreasing :size="18" /><strong>{{
            format(board.average)
          }}</strong
          ><small>Média da classificação</small>
        </div>
        <div>
          <Medal :size="18" /><strong>{{
            format(board.standings[0]?.score ?? null)
          }}</strong
          ><small>Maior nota</small>
        </div>
        <div>
          <Award :size="18" /><strong>{{ board.awardCount }}</strong
          ><small>Conquistas</small>
        </div>
      </div>
    </section>

    <section v-if="current" class="panel arena-rules">
      <div class="panel-head">
        <div class="icon-tile"><Settings2 :size="21" /></div>
        <div>
          <h3>Regras da rodada</h3>
          <p>
            {{
              locked
                ? "Critérios fixados até arquivar a rodada"
                : "Defina os critérios antes de preparar o primeiro cantor"
            }}
          </p>
        </div>
        <span v-if="locked" class="status-pill"
          ><LockKeyhole :size="14" /> Bloqueadas</span
        >
      </div>
      <form v-if="!locked" class="arena-rules-form" @submit.prevent="save">
        <div class="arena-mode-options">
          <label class="arena-mode" :class="{ chosen: mode === 'free' }"
            ><input
              v-model="mode"
              type="radio"
              name="arena-mode"
              value="free"
            /><span
              ><strong>Modo livre</strong
              ><small>Permite qualquer modalidade de avaliação.</small></span
            ></label
          >
          <label class="arena-mode" :class="{ chosen: mode === 'competition' }"
            ><input
              v-model="mode"
              type="radio"
              name="arena-mode"
              value="competition"
            /><span
              ><strong>Modo competição</strong
              ><small
                >Classifica apresentações que cumpram a mesma regra.</small
              ></span
            ></label
          >
        </div>
        <div v-if="mode === 'competition'" class="arena-rule-fields">
          <label class="field"
            >Modalidade da competição<select v-model="source">
              <option
                v-for="s in SCORE_SOURCES.filter((s) => s !== 'interactive' && s !== 'participation')"
                :key="s"
                :value="s"
              >
                {{ SOURCE_LABEL[s] }}
              </option>
            </select></label
          >
          <label v-if="needsVotes(source)" class="field"
            >Mínimo de votos por apresentação<input
              v-model.number="minimumVotes"
              type="number"
              min="1"
              max="50"
              step="1"
              required
          /></label>
          <div v-if="needsWeights(source)" class="hint arena-weight-note">
            Serão fixados os pesos atuais da avaliação vocal: afinação
            {{ weights.pitch }}%, ritmo {{ weights.rhythm }}%, notas
            {{ weights.notes }}%.
          </div>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button class="primary" type="submit">Salvar regras da rodada</button>
      </form>
      <div v-else class="hint">
        {{ describePolicy(policy) }}. Nenhuma regra pode ser alterada depois que
        uma apresentação foi preparada.
      </div>
      <div v-if="weightsMismatch" class="arena-weight-warning">
        <p class="hint">
          Os pesos atuais do motor vocal divergem dos pesos da competição. A
          medição com esses pesos não será classificada.
        </p>
        <button class="secondary" @click="emit('applyWeights')">
          Aplicar pesos da rodada
        </button>
      </div>
    </section>

    <section class="panel arena-board">
      <div class="panel-head">
        <div class="icon-tile"><Crown :size="21" /></div>
        <div>
          <h3>{{ name }}</h3>
          <p>
            {{ board.pending }} pendente(s) · {{ board.excluded.length }} fora
            da classificação
          </p>
        </div>
        <span class="status-pill" :class="{ live: !current }">{{
          current ? "Parcial" : "Final"
        }}</span>
      </div>
      <div v-if="board.standings.length" class="arena-standings">
        <article
          v-for="s in board.standings"
          :key="s.id"
          class="arena-entry"
          :class="'arena-rank-' + Math.min(s.position, 4)"
        >
          <div class="arena-place">
            <Medal v-if="s.position <= 3" :size="17" /><strong
              >{{ s.position }}º</strong
            >
          </div>
          <div class="arena-entry-name">
            <strong>{{ s.singer }}</strong
            ><small>{{ s.title }}</small>
            <div v-if="s.awards.length" class="arena-awards">
              <span v-for="award in s.awards" :key="award"
                ><Award :size="13" />{{ award }}</span
              >
            </div>
          </div>
          <div class="arena-score">
            <strong>{{ format(s.score) }} <small>pts</small></strong
            ><small
              >{{ SOURCE_LABEL[s.source]
              }}{{ s.votes ? " · " + s.votes + " voto(s)" : "" }}</small
            >
          </div>
        </article>
      </div>
      <div v-else class="arena-empty">
        <Trophy :size="34" :stroke-width="1.5" />
        <h3>Sem classificação disponível</h3>
        <p>
          As posições e conquistas aparecem somente após uma avaliação válida.
        </p>
        <button v-if="current" class="secondary" @click="emit('studio')">
          Voltar ao estúdio
        </button>
      </div>
      <p v-if="board.leaders.length > 1" class="hint arena-tie">
        Empate na primeira posição: {{ board.leaders.length }} apresentações com
        a mesma nota. Não há desempate artificial.
      </p>
      <details v-if="board.excluded.length" class="arena-excluded" open>
        <summary>Fora da classificação ({{ board.excluded.length }})</summary>
        <div
          v-for="item in board.excluded"
          :key="item.entry.id"
          class="arena-excluded-entry"
        >
          <div>
            <strong>{{ item.entry.singer }}</strong
            ><small>{{
              item.entry.song?.title ||
              item.entry.legacyTitle ||
              "Música não identificada"
            }}</small>
          </div>
          <div>
            <span v-if="item.entry.score !== null"
              >{{ format(item.entry.score) }} pts ·
              {{ SOURCE_LABEL[item.entry.scoreSource ?? "manual"] }}</span
            ><small>{{ EXCLUSION_LABEL[item.reason] }}</small>
          </div>
        </div>
      </details>
      <p class="hint arena-footnote">
        Classificação por apresentação, não por identidade do cantor. Nota
        máxima = 100; Estrela 90+ = nota de 90 a 99,9; Afinação 95+ = indicador
        técnico de pelo menos 95%.
      </p>
    </section>
  </div>
</template>

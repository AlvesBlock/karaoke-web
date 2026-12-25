<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import { Trophy, Star, Hand, Mic } from "lucide-vue-next";
import { celebrationStyle } from "../domain/experience";
import { encouragement, REVEAL_MS, revealScore } from "../domain/celebration";
import { SOURCE_LABEL } from "../domain/arena";
import type { Celebration } from "../services/stage";
import type { CelebrationAudio } from "../services/celebration-audio";

const props = defineProps<{ result: Celebration; audio: CelebrationAudio }>();
const text = computed(() => encouragement(props.result.score, props.result.source === "participation"));
const style = computed(() => celebrationStyle(props.result.score));
const icon = computed(() => ({ trophy: Trophy, star: Star, clap: Hand, mic: Mic })[text.value.icon] ?? Mic);
const revealed = ref(false), displayed = ref(0);
let frame = 0;
function reveal() {
  displayed.value = props.result.score ?? 0;
  revealed.value = true;
  props.audio.play(props.result.score !== null && props.result.score >= 95 ? "grand" : "applause");
}
onMounted(() => {
  if (props.result.score === null || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    reveal();
    return;
  }
  const score = props.result.score, began = performance.now();
  props.audio.play("roll");
  function step(now: number) {
    const progress = (now - began) / REVEAL_MS;
    if (progress >= 1) { reveal(); return; }
    displayed.value = revealScore(score, progress);
    frame = requestAnimationFrame(step);
  }
  frame = requestAnimationFrame(step);
});
function retryAudio() {
  props.audio.unlock();
  props.audio.play(!revealed.value ? "roll" : props.result.score !== null && props.result.score >= 95 ? "grand" : "applause");
}
onBeforeUnmount(() => { cancelAnimationFrame(frame); props.audio.stop(); });
</script>
<template>
  <section class="tv-result" :class="['result-' + style, { 'result-revealed': revealed, 'result-counting': !revealed, 'result-with-ranking': revealed && result.ranking.length > 0 }]" :data-phase="revealed ? 'revealed' : 'counting'">
    <div v-if="revealed && result.score !== null && result.score >= 80" class="result-confetti" aria-hidden="true">
      <i v-for="n in 48" :key="n" :style="{ left: ((n * 37) % 100) + '%', animationDelay: (n % 12) * 0.12 + 's', background: style === 'champion' ? ['#ffd76d','#fff2ba','#f4ae3c'][n % 3] : ['#ffd76d','#b9a4ff','#65dcb0','#fb88b9'][n % 4] }"></i>
    </div>
    <div class="result-content">
      <div class="result-hero">
        <span class="screen-kicker">RESULTADO DA APRESENTAÇÃO</span>
        <h1>{{ result.singer }}</h1>
        <div class="result-score-ring" v-if="result.score !== null">
          <component :is="revealed ? icon : Star" class="result-trophy" :size="64" aria-hidden="true" />
          <div class="result-score" :aria-hidden="!revealed">{{ displayed.toLocaleString("pt-BR") }} <small>pts</small></div>
          <div v-if="!revealed" class="result-progress"><span :style="{ width: displayed + '%' }"></span></div>
        </div>
        <component v-else :is="Mic" class="result-trophy" :size="64" />
        <div v-if="revealed" class="result-felicitation" role="status">
          <h2>{{ text.title }}</h2>
          <p>{{ text.message }}</p>
        </div>
        <p v-else class="result-suspense" role="status">Revelando a sua nota…</p>
      </div>
      <div v-if="revealed" class="result-summary">
        <p v-if="result.source" class="result-place">
          {{ SOURCE_LABEL[result.source] }} · {{ result.position !== null ? result.position + "º lugar" : "fora da classificação" }}
        </p>
        <p v-else class="result-place">Sem nota registrada</p>
        <p v-if="result.source === 'participation'" class="result-participation">Pontos por participação · sem medição vocal</p>
        <div v-if="result.components.length" class="result-parts">
          <span v-for="c in result.components" :key="c.label">{{ c.label }} · {{ c.score.toLocaleString("pt-BR") }} pts</span>
        </div>
        <div v-if="result.ranking.length" class="result-ranking">
          <h3>Classificação atual</h3>
          <div v-for="(r, i) in result.ranking" :key="i">
            <strong>{{ r.position }}º {{ r.singer }}<small v-if="r.source === 'participation'" class="result-rank-source">Participação</small></strong><span>{{ r.score.toLocaleString("pt-BR") }} pts</span>
          </div>
        </div>
      </div>
      <button v-if="audio.supported && audio.enabled.value && !audio.ready.value" class="result-sound-retry secondary" @click="retryAudio">Ativar som da finalização</button>
    </div>
  </section>
</template>

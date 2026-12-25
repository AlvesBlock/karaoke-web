<script setup lang="ts">
import { Download } from "lucide-vue-next";
import { installPrompt, installed, requestInstall } from "../services/pwa";
</script>
<template>
  <section class="panel settings-card">
    <div class="panel-head">
      <div class="icon-tile"><Download :size="20" /></div>
      <div>
        <h2>Instalar aplicativo</h2>
        <p>Karaoke Star PWA</p>
      </div>
    </div>
    <p v-if="installed">O aplicativo está aberto no modo instalado.</p>
    <template v-else
      ><button v-if="installPrompt" class="primary" @click="requestInstall">
        <Download :size="17" /> Instalar Karaoke Star
      </button>
      <p v-else>
        Use o menu do navegador e escolha Instalar aplicativo ou Adicionar à
        tela inicial. No iPhone/iPad, use Compartilhar → Adicionar à Tela de
        Início.
      </p></template
    >
    <div class="hint">
      A interface, fila e histórico local funcionam offline após o primeiro
      acesso. Reprodução, catálogo remoto e salas precisam de internet.
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  Heart,
  LibraryBig,
  ListMusic,
  Music2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  TrendingUp,
  X,
  Youtube,
} from "lucide-vue-next";
import { useLibrary } from "../stores/library";
import {
  GENRES,
  matchesTrack,
  scopeTracks,
  type LibraryTrack,
} from "../domain/library";
import { loadCatalog, type CatalogSong } from "../services/catalog";
import { videoIdFromInput, type Song } from "../domain/session";
const emit = defineEmits<{ queue: [song: Song]; manual: [] }>();
const lib = useLibrary();
const query = ref(""),
  scope = ref("all"),
  category = ref(""),
  page = ref(1);
const layout = ref<"catalog" | "sources">("catalog"),
  editor = ref<string | null>(null);
const sourceName = ref(""),
  sourceLink = ref(""),
  sourceCategory = ref(""),
  addBusy = ref(false);
const collectionName = ref(""),
  videoLink = ref(""),
  videoAuthorized = ref(false),
  videoBusy = ref(false);
const external = ref<CatalogSong[]>([]),
  externalBusy = ref(false),
  externalError = ref(""),
  externalQuery = ref(""),
  searched = ref(false);
const note = ref("");
const LIMIT = 24;
const pills = computed(() => [
  { id: "all", label: "Todas", icon: LibraryBig, count: lib.tracks.length },
  {
    id: "favorites",
    label: "Favoritas",
    icon: Heart,
    count: lib.tracks.filter((t) => t.favorite).length,
  },
  {
    id: "popular",
    label: "Mais cantadas",
    icon: TrendingUp,
    count: lib.tracks.filter((t) => t.plays).length,
  },
  {
    id: "saved",
    label: "Salvas",
    icon: BookOpen,
    count: lib.tracks.filter((t) => t.saved).length,
  },
]);
const genres = computed(() =>
  GENRES.map((name) => ({
    name,
    count: lib.tracks.filter((t) => t.category === name).length,
  })).filter((g) => g.count > 0),
);
const filtered = computed(() =>
  scopeTracks(lib.state, lib.tracks, scope.value).filter(
    (t) =>
      (!category.value || t.category === category.value) &&
      matchesTrack(t, query.value),
  ),
);
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filtered.value.length / LIMIT)),
);
const visible = computed(() =>
  filtered.value.slice((page.value - 1) * LIMIT, page.value * LIMIT),
);
watch([query, scope, category], () => {
  page.value = 1;
  editor.value = null;
  searched.value = false;
  external.value = [];
  externalError.value = "";
});
watch(totalPages, (n) => {
  page.value = Math.min(page.value, n);
});
function selectScope(value: string) {
  if (layout.value === "sources") query.value = "";
  scope.value = value;
  layout.value = "catalog";
  category.value = "";
}
function categoryFilter(value: string) {
  category.value = category.value === value ? "" : value;
  scope.value = "all";
}
function sourceNames(song: LibraryTrack) {
  return song.sourceIds
    .map((id) => lib.state.sources.find((s) => s.id === id)?.name)
    .filter(Boolean)
    .join(" · ");
}
function jump(n: number) {
  page.value = Math.min(totalPages.value, Math.max(1, n));
}
async function addSource() {
  if (addBusy.value || lib.busy) return;
  addBusy.value = true;
  note.value = "";
  try {
    if (
      await lib.addSource(
        sourceLink.value,
        sourceName.value,
        sourceCategory.value,
      )
    ) {
      note.value = "Playlist adicionada. Confira o resultado da sincronização.";
      sourceName.value = "";
      sourceLink.value = "";
      sourceCategory.value = "";
    }
  } finally {
    addBusy.value = false;
  }
}
function removeSource(id: string) {
  lib.removeSource(id);
  if (scope.value === "source:" + id) scope.value = "all";
  note.value = "Playlist removida apenas do repertório local.";
}
function createCollection() {
  const id = lib.addCollection(collectionName.value);
  if (id) {
    collectionName.value = "";
    query.value = "";
    category.value = "";
    scope.value = "collection:" + id;
    note.value = "Lista criada. Adicione músicas pelas opções de cada faixa.";
    layout.value = "catalog";
  }
}
function removeCollection(id: string) {
  lib.removeCollection(id);
  if (scope.value === "collection:" + id) scope.value = "all";
  note.value = "Lista removida sem alterar o YouTube.";
}
async function addVideo() {
  if (videoBusy.value || !videoAuthorized.value) return;
  const id = videoIdFromInput(videoLink.value);
  if (!id) {
    lib.error = "Informe um link ou ID de vídeo válido.";
    return;
  }
  videoBusy.value = true;
  note.value = "";
  try {
    if (await lib.addVideo(id)) {
      videoLink.value = "";
      videoAuthorized.value = false;
      note.value = "Vídeo verificado e salvo no repertório.";
      selectScope("saved");
    }
  } finally {
    videoBusy.value = false;
  }
}
let searchRequest = 0;
async function searchYoutube() {
  const q = query.value.trim();
  if (q.length < 3 || q.length > 120 || externalBusy.value) return;
  const token = ++searchRequest;
  externalBusy.value = true;
  externalError.value = "";
  external.value = [];
  searched.value = false;
  externalQuery.value = q;
  try {
    const result = await loadCatalog(undefined, undefined, { q });
    if (token === searchRequest && query.value.trim() === q) {
      external.value = result.songs;
      searched.value = true;
    }
  } catch (e) {
    if (token === searchRequest && query.value.trim() === q)
      externalError.value =
        e instanceof Error ? e.message : "Não foi possível buscar no YouTube.";
  } finally {
    if (token === searchRequest) externalBusy.value = false;
  }
}
function saveExternal(song: CatalogSong) {
  if (lib.saveSong(song, true)) {
    note.value = "Música autorizada salva.";
    external.value = external.value.filter((s) => s.id !== song.id);
  }
}
function fmt(at: number) {
  return at
    ? new Date(at).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Ainda não sincronizada";
}
const shareOptions = computed(() => [
  { id: "all", label: "Todo repertório (até 500)" },
  { id: "favorites", label: "Favoritas" },
  ...lib.state.sources.map((s) => ({
    id: "source:" + s.id,
    label: "Fonte · " + s.name,
  })),
  ...lib.state.collections.map((c) => ({
    id: "collection:" + c.id,
    label: "Lista · " + c.name,
  })),
]);
</script>
<template>
  <section class="panel library-panel">
    <div class="library-head">
      <div>
        <h2>Biblioteca musical</h2>
        <p class="library-subtitle">
          {{ lib.tracks.length }} músicas disponíveis ·
          {{ lib.state.sources.length }} fontes
        </p>
      </div>
      <div class="library-head-actions">
        <button
          class="secondary"
          :disabled="lib.busy"
          @click="lib.refresh(true)"
        >
          <RefreshCw :size="18" :class="{ spin: lib.busy }" />
          {{ lib.busy ? "Sincronizando…" : "Atualizar" }}
        </button>
        <button
          class="primary"
          @click="layout = layout === 'sources' ? 'catalog' : 'sources'"
        >
          <Settings2 :size="18" />
          {{
            layout === "sources"
              ? "Voltar ao repertório"
              : "Gerenciar repertório"
          }}
        </button>
      </div>
    </div>
    <p v-if="note" class="banner" role="status">
      <Check :size="16" /> {{ note }}
      <button
        class="plain library-close"
        aria-label="Fechar mensagem"
        @click="note = ''"
      >
        <X :size="16" />
      </button>
    </p>
    <p v-if="lib.storageError" class="error" role="alert">
      {{ lib.storageError }}
    </p>
    <p v-if="lib.error" class="error" role="alert">{{ lib.error }}</p>
    <p v-if="lib.truncated" class="hint">
      Alguma fonte atingiu o limite de 500 vídeos. Divida playlists maiores em
      mais fontes.
    </p>
    <template v-if="layout === 'sources'">
      <div class="library-management-grid">
        <div class="library-manage-card">
          <div class="library-section-title">
            <Youtube :size="24" />
            <h3>Fontes do YouTube</h3>
          </div>
          <p class="hint">
            Adicione até oito playlists públicas ou não listadas além da
            original. As alterações não modificam o YouTube.
          </p>
          <div
            v-for="source in lib.state.sources"
            :key="source.id"
            class="library-source"
          >
            <div class="library-source-main">
              <div>
                <strong>{{ source.name }}</strong
                ><small
                  >{{ source.songs.length }} disponíveis ·
                  {{ source.unavailable }} indisponíveis</small
                ><small>{{ fmt(source.syncedAt) }}</small>
              </div>
              <button
                class="secondary icon-button"
                :disabled="lib.busy || lib.sourceBusy[source.id]"
                :aria-label="'Sincronizar ' + source.name"
                @click="lib.syncSource(source.id, true)"
              >
                <RefreshCw
                  :size="16"
                  :class="{ spin: lib.sourceBusy[source.id] }"
                />
              </button>
              <button
                v-if="source.id !== 'default'"
                class="secondary icon-button"
                :aria-label="'Remover ' + source.name"
                :disabled="lib.sourceBusy[source.id]"
                @click="removeSource(source.id)"
              >
                <Trash2 :size="16" />
              </button>
            </div>
            <label class="field library-compact-field"
              >Categoria da fonte<select
                :value="source.category"
                @change="
                  lib.setSourceCategory(
                    source.id,
                    ($event.target as HTMLSelectElement).value,
                  )
                "
              >
                <option value="">Sem categoria</option>
                <option v-for="g in GENRES" :key="g">{{ g }}</option>
              </select></label
            >
            <p v-if="lib.sourceErrors[source.id]" class="error">
              {{ lib.sourceErrors[source.id] }}
            </p>
          </div>
          <form class="library-stack" @submit.prevent="addSource">
            <label class="field"
              >Nome da playlist<input
                v-model="sourceName"
                maxlength="64"
                placeholder="Ex.: Pagode"
                required
            /></label>
            <label class="field"
              >URL ou ID da playlist<input
                v-model="sourceLink"
                maxlength="320"
                placeholder="https://www.youtube.com/playlist?list=..."
                required
            /></label>
            <label class="field"
              >Categoria<select v-model="sourceCategory">
                <option value="">Sem categoria</option>
                <option v-for="g in GENRES" :key="g">{{ g }}</option>
              </select></label
            >
            <button
              class="primary"
              type="submit"
              :disabled="addBusy || lib.busy"
            >
              <Plus :size="17" />{{
                addBusy ? "Importando…" : "Adicionar playlist"
              }}
            </button>
          </form>
        </div>
        <div class="library-stack library-manage-right">
          <div class="library-manage-card">
            <div class="library-section-title">
              <ListMusic :size="24" />
              <h3>Minhas listas</h3>
            </div>
            <div
              v-for="c in lib.state.collections"
              :key="c.id"
              class="library-simple-row"
            >
              <button
                class="plain library-list-name"
                @click="selectScope('collection:' + c.id)"
              >
                {{ c.name }} <small>{{ c.ids.length }} músicas</small>
              </button>
              <button
                class="secondary icon-button"
                :aria-label="'Remover lista ' + c.name"
                @click="removeCollection(c.id)"
              >
                <Trash2 :size="16" />
              </button>
            </div>
            <form class="library-inline" @submit.prevent="createCollection">
              <label class="field"
                >Nome da lista<input
                  v-model="collectionName"
                  maxlength="64"
                  placeholder="Ex.: Festa da família"
                  required
              /></label>
              <button class="primary" type="submit">
                <Plus :size="17" /> Criar lista
              </button>
            </form>
          </div>
          <div class="library-manage-card">
            <div class="library-section-title">
              <Music2 :size="24" />
              <h3>Salvar vídeo por link</h3>
            </div>
            <form class="library-stack" @submit.prevent="addVideo">
              <label class="field"
                >URL ou ID do vídeo<input
                  v-model="videoLink"
                  maxlength="320"
                  placeholder="https://www.youtube.com/watch?v=..."
                  required
              /></label>
              <label class="check-field"
                ><input type="checkbox" v-model="videoAuthorized" required />
                Confirmo que tenho autorização para usar este conteúdo.</label
              >
              <button
                class="primary"
                type="submit"
                :disabled="videoBusy || !videoAuthorized"
              >
                <Plus :size="17" />{{
                  videoBusy ? "Verificando…" : "Salvar no repertório"
                }}
              </button>
            </form>
            <div
              v-for="s in lib.state.saved.filter((s) => !s.song)"
              :key="s.id"
              class="library-simple-row"
            >
              <small>Vídeo indisponível · {{ s.id }}</small
              ><button
                class="secondary icon-button"
                :aria-label="'Remover vídeo ' + s.id"
                @click="lib.removeSaved(s.id)"
              >
                <Trash2 :size="16" />
              </button>
            </div>
            <button class="plain" @click="emit('manual')">
              Adicionar vídeo autorizado diretamente à fila
            </button>
          </div>
          <div class="library-manage-card">
            <div class="library-section-title">
              <Disc3 :size="24" />
              <h3>Compartilhar com convidados</h3>
            </div>
            <label class="field"
              >Seleção da sala<select
                :value="lib.state.share"
                @change="
                  lib.setShare(($event.target as HTMLSelectElement).value)
                "
              >
                <option v-for="o in shareOptions" :key="o.id" :value="o.id">
                  {{ o.label }}
                </option>
              </select></label
            >
            <p class="hint">
              {{ lib.roomSongs.length }} músicas compartilhadas
              {{
                lib.shared.length > 500
                  ? "(primeiras 500, priorizando favoritos e mais cantadas)."
                  : "na sala interativa."
              }}
              Outras músicas podem ser solicitadas por link.
            </p>
          </div>
          <p class="hint">
            Seus favoritos, listas e categorias são salvos neste navegador.
            Metadados são atualizados periodicamente; os vídeos permanecem no
            YouTube.
          </p>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="library-search-row">
        <label class="search"
          ><Search :size="20" /><input
            v-model="query"
            maxlength="120"
            placeholder="Buscar música, artista ou canal"
            aria-label="Buscar no repertório"
        /></label>
        <button
          class="secondary"
          :disabled="query.trim().length < 3 || externalBusy"
          @click="searchYoutube"
        >
          <Youtube :size="18" />{{
            externalBusy ? "Buscando…" : "Buscar no YouTube"
          }}
        </button>
      </div>
      <div class="library-pills" aria-label="Filtros rápidos">
        <button
          v-for="p in pills"
          :key="p.id"
          class="library-pill"
          :class="{ selected: scope === p.id }"
          :aria-pressed="scope === p.id"
          @click="selectScope(p.id)"
        >
          <component :is="p.icon" :size="17" /><span>{{ p.label }}</span
          ><small>{{ p.count }}</small>
        </button>
      </div>
      <div class="library-filters">
        <label class="field"
          >Fonte ou lista<select v-model="scope" aria-label="Fonte ou lista">
            <option value="all">Todo repertório</option>
            <option value="favorites">Favoritas</option>
            <option value="popular">Mais cantadas</option>
            <option value="saved">Salvas</option>
            <optgroup label="Playlists do YouTube">
              <option
                v-for="s in lib.state.sources"
                :key="s.id"
                :value="'source:' + s.id"
              >
                {{ s.name }}
              </option>
            </optgroup>
            <optgroup v-if="lib.state.collections.length" label="Minhas listas">
              <option
                v-for="c in lib.state.collections"
                :key="c.id"
                :value="'collection:' + c.id"
              >
                {{ c.name }}
              </option>
            </optgroup>
          </select></label
        >
        <label class="field"
          >Gênero<select v-model="category" aria-label="Filtrar por gênero">
            <option value="">Todos os gêneros</option>
            <option v-for="g in GENRES" :key="g">{{ g }}</option>
          </select></label
        >
        <button class="secondary" @click="layout = 'sources'">
          <Plus :size="17" /> Nova playlist ou vídeo
        </button>
      </div>
      <div v-if="genres.length" class="library-genres">
        <button
          v-for="g in genres"
          :key="g.name"
          :class="{ selected: category === g.name }"
          class="library-genre"
          @click="categoryFilter(g.name)"
        >
          {{ g.name }} <small>{{ g.count }}</small>
        </button>
      </div>
      <p v-if="lib.readableError" class="hint">
        Alguma sincronização está indisponível. Consulte as fontes para
        detalhes. A biblioteca preserva os dados válidos já sincronizados.
      </p>
      <div v-if="lib.busy && !lib.tracks.length" class="empty">
        <Disc3 :size="40" class="spin" />
        <p>Carregando repertório…</p>
      </div>
      <div v-else-if="!filtered.length" class="empty">
        <Search :size="40" />
        <h3>Nenhum resultado no repertório</h3>
        <p>Altere os filtros, importe playlists ou pesquise no YouTube.</p>
      </div>
      <template v-else>
        <div class="library-results-heading">
          <strong
            >{{ filtered.length }}
            {{ filtered.length === 1 ? "música" : "músicas" }}</strong
          ><small>Página {{ page }} de {{ totalPages }}</small>
        </div>
        <div class="song-grid library-grid">
          <article
            v-for="song in visible"
            :key="song.id"
            class="song-card library-track"
          >
            <div class="song-image library-track-image">
              <img
                v-if="song.thumbnail"
                :src="song.thumbnail"
                alt=""
                loading="lazy"
              /><Music2 v-else :size="35" />
              <button
                class="library-favorite"
                :class="{ active: song.favorite }"
                :aria-pressed="song.favorite"
                :aria-label="
                  (song.favorite ? 'Remover favorito ' : 'Favoritar ') +
                  song.title
                "
                @click="lib.toggleFavorite(song)"
              >
                <Heart
                  :size="21"
                  :fill="song.favorite ? 'currentColor' : 'none'"
                />
              </button>
            </div>
            <div class="song-details">
              <strong :title="song.title">{{ song.title }}</strong>
              <small v-if="song.channel" class="library-channel">{{
                song.channel
              }}</small>
              <div class="library-track-meta">
                <span v-if="song.category" class="library-tag">{{
                  song.category
                }}</span
                ><span v-if="song.plays" class="library-tag"
                  >{{ song.plays }}x cantada</span
                ><small v-if="sourceNames(song)" :title="sourceNames(song)">{{
                  sourceNames(song)
                }}</small>
              </div>
              <div class="library-track-actions">
                <button class="secondary full" @click="emit('queue', song)">
                  <Plus :size="17" /> Adicionar à fila</button
                ><button
                  class="secondary icon-button"
                  :aria-label="'Organizar ' + song.title"
                  :aria-expanded="editor === song.id"
                  @click="editor = editor === song.id ? null : song.id"
                >
                  <ChevronDown :size="17" />
                </button>
              </div>
              <div v-if="editor === song.id" class="library-track-editor">
                <label class="field"
                  >Gênero da música<select
                    :value="lib.state.categoryById[song.id] ?? ''"
                    @change="
                      lib.setCategory(
                        song.id,
                        ($event.target as HTMLSelectElement).value,
                      )
                    "
                  >
                    <option value="">Herdar categoria da fonte</option>
                    <option v-for="g in GENRES" :key="g">{{ g }}</option>
                  </select></label
                >
                <label
                  v-for="c in lib.state.collections"
                  :key="c.id"
                  class="check-field"
                  ><input
                    type="checkbox"
                    :checked="c.ids.includes(song.id)"
                    @change="lib.toggleCollection(c.id, song)"
                  />
                  {{ c.name }}</label
                >
                <button
                  v-if="!song.saved"
                  class="plain"
                  @click="lib.toggleFavorite(song)"
                >
                  <Heart :size="15" /> Salvar como favorita
                </button>
                <button
                  v-else
                  class="plain danger-text"
                  @click="lib.removeSaved(song.id)"
                >
                  Remover dos salvos e listas
                </button>
                <a
                  :href="'https://www.youtube.com/watch?v=' + song.id"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="plain"
                  ><ExternalLink :size="15" /> Ver no YouTube</a
                >
              </div>
            </div>
          </article>
        </div>
        <div v-if="totalPages > 1" class="library-pagination">
          <button
            class="secondary"
            :disabled="page === 1"
            @click="jump(page - 1)"
          >
            <ChevronLeft :size="17" /> Anterior</button
          ><span>{{ page }} / {{ totalPages }}</span
          ><button
            class="secondary"
            :disabled="page === totalPages"
            @click="jump(page + 1)"
          >
            Próxima <ChevronRight :size="17" />
          </button>
        </div>
      </template>
      <section
        v-if="searched || externalBusy || externalError"
        class="library-external"
      >
        <div class="library-section-title">
          <Youtube :size="21" />
          <h3>Resultados do YouTube</h3>
        </div>
        <p v-if="externalBusy" class="hint">
          Consultando vídeos disponíveis para incorporação…
        </p>
        <p v-if="externalError" class="error">{{ externalError }}</p>
        <p v-if="searched && !external.length" class="hint">
          Nenhum resultado adicional para "{{ externalQuery }}".
        </p>
        <p v-if="external.length" class="hint">
          Salve somente vídeos autorizados para seu uso. A disponibilidade pode
          mudar.
        </p>
        <div class="library-external-grid">
          <article
            v-for="s in external"
            :key="s.id"
            class="library-external-row"
          >
            <img
              v-if="s.thumbnail"
              :src="s.thumbnail"
              alt=""
              loading="lazy"
            /><span v-else class="library-ext-icon"><Music2 :size="20" /></span>
            <div>
              <strong>{{ s.title }}</strong
              ><small>{{ s.channel }}</small>
            </div>
            <button
              class="secondary"
              :disabled="lib.tracks.some((t) => t.id === s.id)"
              @click="saveExternal(s)"
            >
              {{
                lib.tracks.some((t) => t.id === s.id)
                  ? "No catálogo"
                  : "Salvar autorizado"
              }}
            </button>
          </article>
        </div>
      </section>
    </template>
  </section>
</template>

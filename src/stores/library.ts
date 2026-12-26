import { defineStore } from "pinia";
import { computed, reactive, ref, watch } from "vue";
import { useSession } from "./session";
import {
  loadCatalog,
  playlistIdFromInput,
  type CatalogSong,
  type CatalogResult,
} from "../services/catalog";
import {
  LIBRARY_KEY,
  MAX_SOURCES,
  MAX_SAVED,
  MAX_COLLECTIONS,
  GENRES,
  due,
  purgeExpired,
  restoreLibrary,
  emptyLibrary,
  tracksFrom,
  playCounts,
  sharedTracks,
  validShare,
  type Genre,
  type Source,
} from "../domain/library";
import { isVideoId } from "../domain/session";
const msg = (error: unknown) =>
  error instanceof Error ? error.message : "Não foi possível sincronizar.";
export const useLibrary = defineStore("library", () => {
  const session = useSession();
  let initial = emptyLibrary(),
    initialError = "";
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (raw) initial = restoreLibrary(JSON.parse(raw));
  } catch {
    initialError = "Não foi possível restaurar o repertório local.";
  }
  const state = reactive(initial),
    storageError = ref(initialError),
    busy = ref(false),
    error = ref(""),
    ready = ref(false);
  const sourceErrors = reactive<Record<string, string>>({}),
    sourceBusy = reactive<Record<string, boolean>>({});
  const now = ref(Date.now()),
    attempts = new Map<string, number>();
  function persist() {
    try {
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(state));
      storageError.value = "";
    } catch {
      storageError.value =
        "Repertório não salvo neste navegador (armazenamento indisponível).";
    }
  }
  // Persist normalized data and purge expired API metadata at startup.
  persist();
  watch(state, persist, { deep: true, flush: "post" });
  const counts = computed(() =>
    playCounts([
      ...session.state.entries,
      ...session.state.history.flatMap((r) => r.entries),
    ]),
  );
  const tracks = computed(() => tracksFrom(state, counts.value, now.value));
  const shared = computed(() => sharedTracks(state, tracks.value));
  const songs = computed(() =>
    tracks.value.map(({ id, title, thumbnail }) => ({
      id,
      title,
      ...(thumbnail ? { thumbnail } : {}),
    })),
  );
  const roomSongs = computed(() =>
    shared.value.slice(0, 500).map(({ id, title }) => ({ id, title })),
  );
  const truncated = computed(() => state.sources.some((s) => s.truncated));
  function updateTime() {
    now.value = Date.now();
    purgeExpired(state, now.value);
  }
  function applySource(source: Source, result: CatalogResult) {
    source.songs = result.songs.slice(0, 500);
    source.syncedAt = Date.now();
    source.truncated = result.truncated;
    source.unavailable = result.unavailable;
    now.value = source.syncedAt;
    ready.value = true;
  }
  async function syncSource(id: string, force = false) {
    const source = state.sources.find((s) => s.id === id);
    if (!source || sourceBusy[id]) return false;
    const time = Date.now();
    if (
      !force &&
      (!due(source.syncedAt, time) || time - (attempts.get(id) ?? 0) < 600000)
    )
      return true;
    sourceBusy[id] = true;
    sourceErrors[id] = "";
    attempts.set(id, time);
    try {
      const result = await loadCatalog(
        undefined,
        undefined,
        source.playlistId ? { playlistId: source.playlistId } : undefined,
      );
      const current = state.sources.find((s) => s.id === id);
      if (current) applySource(current, result);
      return true;
    } catch (e) {
      sourceErrors[id] = msg(e);
      return false;
    } finally {
      sourceBusy[id] = false;
    }
  }
  async function syncSaved(force = false) {
    const t = Date.now(),
      ids = state.saved
        .filter((s) => force || due(s.checkedAt, t))
        .map((s) => s.id);
    if (!ids.length || (!force && t - (attempts.get("saved") ?? 0) < 600000))
      return true;
    attempts.set("saved", t);
    let ok = true;
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      try {
        const result = await loadCatalog(undefined, undefined, {
            videoIds: batch,
          }),
          values = new Map(result.songs.map((s) => [s.id, s]));
        for (const id of batch) {
          const saved = state.saved.find((s) => s.id === id);
          if (saved) {
            saved.song = values.get(id) ?? null;
            saved.checkedAt = Date.now();
          }
        }
      } catch (e) {
        ok = false;
        error.value = msg(e);
        break;
      }
    }
    now.value = Date.now();
    return ok;
  }
  async function refresh(force = false) {
    if (busy.value) return false;
    busy.value = true;
    error.value = "";
    updateTime();
    try {
      const ids = state.sources.map((s) => s.id);
      for (let i = 0; i < ids.length; i += 2)
        await Promise.all(
          ids.slice(i, i + 2).map((id) => syncSource(id, force)),
        );
      await syncSaved(force);
      return !Object.values(sourceErrors).some(Boolean) && !error.value;
    } finally {
      busy.value = false;
      ready.value =
        state.sources.some((s) => s.syncedAt > 0) ||
        state.saved.some((s) => s.checkedAt > 0) ||
        tracks.value.length > 0;
    }
  }
  async function addSource(input: string, name: string, category: string) {
    error.value = "";
    const playlistId = playlistIdFromInput(input);
    if (!playlistId || !name.trim()) {
      error.value = "Informe um nome e uma URL ou ID de playlist válido.";
      return false;
    }
    if (state.sources.some((s) => s.playlistId === playlistId)) {
      error.value = "Esta playlist já foi adicionada.";
      return false;
    }
    if (state.sources.length >= MAX_SOURCES) {
      error.value = "Limite de oito playlists adicionais atingido.";
      return false;
    }
    const id = crypto.randomUUID();
    state.sources.push({
      id,
      playlistId,
      name: name.trim().slice(0, 64),
      category: GENRES.includes(category as Genre) ? (category as Genre) : "",
      songs: [],
      syncedAt: 0,
      truncated: false,
      unavailable: 0,
    });
    await syncSource(id, true);
    ready.value = ready.value || tracks.value.length > 0;
    return true;
  }
  function removeSource(id: string) {
    if (id === "default" || sourceBusy[id]) return;
    state.sources = state.sources.filter((s) => s.id !== id);
    delete sourceErrors[id];
    if (!validShare(state, state.share)) state.share = "all";
  }
  function setSourceCategory(id: string, category: string) {
    const source = state.sources.find((s) => s.id === id);
    if (source)
      source.category = GENRES.includes(category as Genre)
        ? (category as Genre)
        : "";
  }
  function saveSong(song: CatalogSong, fresh = false) {
    const entry = state.saved.find((s) => s.id === song.id);
    const checkedAt = fresh
      ? Date.now()
      : Math.max(
          entry?.checkedAt ?? 0,
          ...state.sources
            .filter((s) => s.songs.some((t) => t.id === song.id))
            .map((s) => s.syncedAt),
        );
    if (!checkedAt) {
      error.value = "Sincronize esta música novamente antes de salvá-la.";
      return false;
    }
    now.value = Date.now();
    if (entry) {
      entry.song = {
        id: song.id,
        title: song.title,
        channel: song.channel,
        thumbnail: song.thumbnail,
      };
      entry.checkedAt = checkedAt;
      return true;
    }
    if (state.saved.length >= MAX_SAVED) {
      error.value = "Limite de 500 músicas salvas individualmente atingido.";
      return false;
    }
    state.saved.push({
      id: song.id,
      song: {
        id: song.id,
        title: song.title,
        channel: song.channel,
        thumbnail: song.thumbnail,
      },
      checkedAt,
    });
    now.value = Date.now();
    ready.value = true;
    return true;
  }
  async function addVideo(id: string) {
    error.value = "";
    if (!isVideoId(id)) {
      error.value = "Informe um link ou ID de vídeo do YouTube válido.";
      return false;
    }
    try {
      const result = await loadCatalog(undefined, undefined, {
        videoIds: [id],
      });
      const song = result.songs.find((s) => s.id === id);
      if (!song) {
        error.value =
          "Vídeo indisponível, privado ou não permite incorporação.";
        return false;
      }
      return saveSong(song, true);
    } catch (e) {
      error.value = msg(e);
      return false;
    }
  }
  function toggleFavorite(song: CatalogSong) {
    if (state.favoriteIds.includes(song.id)) {
      state.favoriteIds = state.favoriteIds.filter((id) => id !== song.id);
      return true;
    }
    if (state.favoriteIds.length >= MAX_SAVED) {
      error.value = "Limite de favoritos atingido.";
      return false;
    }
    // Keep the bookmark independently of its original source.
    if (!saveSong(song)) return false;
    state.favoriteIds.push(song.id);
    return true;
  }
  function removeSaved(id: string) {
    state.saved = state.saved.filter((s) => s.id !== id);
    state.favoriteIds = state.favoriteIds.filter((x) => x !== id);
    for (const c of state.collections) c.ids = c.ids.filter((x) => x !== id);
  }
  function setCategory(id: string, category: string) {
    if (!isVideoId(id)) return;
    if (GENRES.includes(category as Genre))
      state.categoryById[id] = category as Genre;
    else delete state.categoryById[id];
  }
  function addCollection(name: string) {
    const text = name.trim().slice(0, 64);
    if (
      !text ||
      state.collections.some(
        (c) =>
          c.name.toLocaleLowerCase("pt-BR") === text.toLocaleLowerCase("pt-BR"),
      ) ||
      state.collections.length >= MAX_COLLECTIONS
    ) {
      error.value = "Informe um nome único (máximo de 24 listas).";
      return null;
    }
    const id = crypto.randomUUID();
    state.collections.push({ id, name: text, ids: [] });
    return id;
  }
  function removeCollection(id: string) {
    state.collections = state.collections.filter((c) => c.id !== id);
    if (!validShare(state, state.share)) state.share = "all";
  }
  function toggleCollection(id: string, song: CatalogSong) {
    const c = state.collections.find((c) => c.id === id);
    if (!c) return false;
    if (c.ids.includes(song.id)) {
      c.ids = c.ids.filter((x) => x !== song.id);
      return true;
    }
    if (c.ids.length >= MAX_SAVED || !saveSong(song)) {
      error.value = "Limite de músicas salvas atingido.";
      return false;
    }
    c.ids.push(song.id);
    return true;
  }
  function setShare(value: string) {
    if (validShare(state, value)) state.share = value;
  }
  const readableError = computed(
    () => error.value || Object.values(sourceErrors).find(Boolean) || "",
  );
  return {
    state,
    tracks,
    songs,
    shared,
    roomSongs,
    truncated,
    busy,
    ready,
    sourceErrors,
    sourceBusy,
    error,
    readableError,
    storageError,
    refresh,
    syncSource,
    addSource,
    removeSource,
    setSourceCategory,
    saveSong,
    addVideo,
    toggleFavorite,
    removeSaved,
    setCategory,
    addCollection,
    removeCollection,
    toggleCollection,
    setShare,
  };
});

import { configureRound, type RoundPolicy } from "../domain/arena";
import { defineStore } from "pinia";
import { computed, reactive, ref, watch } from "vue";
import {
  addEntry,
  beginEntry,
  blankSession,
  cancelEntry,
  cleanName,
  closeRound,
  finishEntry,
  migrateLegacy,
  moveEntry,
  restoreSession,
  STORAGE_KEY,
  type Song,
  type Evaluation,
  type Entry,
} from "../domain/session";
export const useSession = defineStore("session", () => {
  const persistenceError = ref(false);
  let initial = blankSession();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    initial = raw
      ? (restoreSession(raw) ?? blankSession())
      : migrateLegacy(
          localStorage.getItem("singerQueue"),
          localStorage.getItem("karaoke_rounds"),
        );
    if (raw && !restoreSession(raw)) persistenceError.value = true;
  } catch {
    persistenceError.value = true;
  }
  const state = reactive(initial);
  const persist = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      persistenceError.value = false;
    } catch {
      persistenceError.value = true;
    }
  };
  watch(state, persist, { deep: true, flush: "sync" });
  const waiting = computed(() =>
    state.entries.filter((e) => e.status === "waiting"),
  );
  const completed = computed(() =>
    state.entries.filter((e) => e.status === "finished"),
  );
  const active = computed(
    () => state.entries.find((e) => e.id === state.activeId) ?? null,
  );
  function add(singer: string, song: Song | null) {
    return addEntry(state, singer, song, crypto.randomUUID());
  }
  function edit(id: string, singer: string, song: Song | null) {
    const e = state.entries.find((e) => e.id === id && e.status === "waiting");
    if (!e || !cleanName(singer)) return false;
    e.singer = cleanName(singer);
    e.song = song;
    e.legacyTitle = undefined;
    return true;
  }
  function remove(id: string) {
    const i = state.entries.findIndex(
      (e) => e.id === id && e.status === "waiting",
    );
    if (i < 0) return false;
    state.entries.splice(i, 1);
    return true;
  }
  return {
    state,
    persistenceError,
    waiting,
    completed,
    active,
    add,
    importRequest: (id: string, singer: string, song: Song) => {
      if (
        state.entries.some((e) => e.id === id) ||
        state.history.some((r) => r.entries.some((e) => e.id === id))
      )
        return true;
      return addEntry(state, singer, song, id);
    },
    edit,
    remove,
    configureRound: (policy: RoundPolicy) => configureRound(state, policy),
    begin: (id: string) => beginEntry(state, id),
    finish: (
      score: number | null,
      skip = false,
      evaluation?: Evaluation,
      ambient?: Entry["ambient"],
    ) => finishEntry(state, score, skip, evaluation, ambient),
    cancel: () => cancelEntry(state),
    move: (id: string, delta: -1 | 1) => moveEntry(state, id, delta),
    archive: () => closeRound(state, crypto.randomUUID(), new Date()),
  };
});

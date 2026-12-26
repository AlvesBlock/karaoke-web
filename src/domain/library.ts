import { isVideoId, type Entry } from "./session";
import {
  playlistIdFromInput,
  safeSong,
  type CatalogSong,
} from "../services/catalog";
export const LIBRARY_KEY = "karaoke-star:library:v1";
export const SYNC_INTERVAL = 6 * 60 * 60 * 1000;
export const CACHE_LIMIT = 7 * 24 * 60 * 60 * 1000;
export const MAX_SOURCES = 9; // original + eight additional sources
export const MAX_SAVED = 500;
export const MAX_COLLECTIONS = 24;
export const GENRES = [
  "Sertanejo",
  "Pagode",
  "MPB",
  "Rock",
  "Gospel",
  "Internacional",
  "Pop",
  "Samba",
  "Forró",
  "Outros",
] as const;
export type Genre = (typeof GENRES)[number];
export type Source = {
  id: string;
  playlistId: string | null;
  name: string;
  category: Genre | "";
  songs: CatalogSong[];
  syncedAt: number;
  truncated: boolean;
  unavailable: number;
};
export type SavedTrack = {
  id: string;
  song: CatalogSong | null;
  checkedAt: number;
};
export type Collection = { id: string; name: string; ids: string[] };
export type LibraryState = {
  version: 1;
  sources: Source[];
  saved: SavedTrack[];
  favoriteIds: string[];
  categoryById: Record<string, Genre>;
  collections: Collection[];
  share: string;
};
export type LibraryTrack = CatalogSong & {
  sourceIds: string[];
  category: Genre | "";
  favorite: boolean;
  plays: number;
  saved: boolean;
};

export function emptyLibrary(): LibraryState {
  return {
    version: 1,
    sources: [
      {
        id: "default",
        playlistId: null,
        name: "Playlist original",
        category: "",
        songs: [],
        syncedAt: 0,
        truncated: false,
        unavailable: 0,
      },
    ],
    saved: [],
    favoriteIds: [],
    categoryById: {},
    collections: [],
    share: "all",
  };
}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Record<string, any> =>
  value && typeof value === "object" ? (value as Record<string, any>) : {};
const clean = (value: unknown, limit = 64) =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";
const genre = (value: unknown): Genre | "" =>
  GENRES.includes(value as Genre) ? (value as Genre) : "";
const validTime = (value: unknown, now: number) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value > 0 &&
  value <= now
    ? value
    : 0;
const count = (value: unknown) =>
  Number.isInteger(value) && Number(value) >= 0
    ? Math.min(500, Number(value))
    : 0;
const validSourceId = (value: unknown) =>
  typeof value === "string" && /^[\w-]{1,120}$/.test(value);
const keepIds = (raw: unknown, limit = MAX_SAVED) =>
  [...new Set(list(raw).filter(isVideoId))].slice(0, limit);
export function validCache(at: number, now = Date.now()) {
  return at > 0 && now >= at && now - at < CACHE_LIMIT;
}
export function due(at: number, now = Date.now()) {
  return !validCache(at, now) || now - at >= SYNC_INTERVAL;
}
function songsFrom(raw: unknown) {
  const result = new Map<string, CatalogSong>();
  for (const item of list(raw).slice(0, 500)) {
    const song = safeSong(item as CatalogSong);
    if (song) result.set(song.id, song);
  }
  return [...result.values()];
}
export function restoreLibrary(raw: unknown, now = Date.now()): LibraryState {
  const state = emptyLibrary(),
    value = record(raw);
  if (value.version !== 1) return state;
  const playlistIds = new Set<string>(),
    sourceIds = new Set<string>();
  for (const rawSource of list(value.sources)) {
    if (
      state.sources.length >= MAX_SOURCES &&
      record(rawSource).id !== "default"
    )
      continue;
    const s = record(rawSource),
      id = s.id;
    if (!validSourceId(id) || sourceIds.has(id)) continue;
    if (id === "default") {
      sourceIds.add(id);
      const syncedAt = validTime(s.syncedAt, now);
      Object.assign(state.sources[0]!, {
        name: "Playlist original",
        category: genre(s.category),
        syncedAt: validCache(syncedAt, now) ? syncedAt : 0,
        songs: validCache(syncedAt, now) ? songsFrom(s.songs) : [],
        unavailable: count(s.unavailable),
        truncated: s.truncated === true,
      });
      continue;
    }
    const playlistId = playlistIdFromInput(clean(s.playlistId, 120));
    if (!playlistId || playlistIds.has(playlistId) || !clean(s.name)) continue;
    playlistIds.add(playlistId);
    sourceIds.add(id);
    const syncedAt = validTime(s.syncedAt, now);
    state.sources.push({
      id,
      playlistId,
      name: clean(s.name),
      category: genre(s.category),
      syncedAt: validCache(syncedAt, now) ? syncedAt : 0,
      songs: validCache(syncedAt, now) ? songsFrom(s.songs) : [],
      unavailable: count(s.unavailable),
      truncated: s.truncated === true,
    });
  }
  const saved = new Set<string>();
  for (const rawSaved of list(value.saved)) {
    const s = record(rawSaved);
    if (state.saved.length >= MAX_SAVED || !isVideoId(s.id) || saved.has(s.id))
      continue;
    saved.add(s.id);
    const checkedAt = validTime(s.checkedAt, now),
      song = safeSong(s.song as CatalogSong);
    state.saved.push({
      id: s.id,
      checkedAt: validCache(checkedAt, now) ? checkedAt : 0,
      song: validCache(checkedAt, now) && song?.id === s.id ? song : null,
    });
  }
  state.favoriteIds = keepIds(value.favoriteIds);
  for (const [id, c] of Object.entries(record(value.categoryById)).slice(
    0,
    5000,
  )) {
    const g = genre(c);
    if (isVideoId(id) && g) state.categoryById[id] = g;
  }
  const collectionIds = new Set<string>();
  for (const rawCollection of list(value.collections)) {
    const c = record(rawCollection);
    if (
      state.collections.length >= MAX_COLLECTIONS ||
      !validSourceId(c.id) ||
      collectionIds.has(c.id) ||
      !clean(c.name)
    )
      continue;
    collectionIds.add(c.id);
    state.collections.push({
      id: c.id,
      name: clean(c.name),
      ids: keepIds(c.ids),
    });
  }
  state.share =
    typeof value.share === "string" && validShare(state, value.share)
      ? value.share
      : "all";
  return state;
}
export function validShare(state: LibraryState, value: string) {
  return (
    value === "all" ||
    value === "favorites" ||
    state.sources.some((s) => value === "source:" + s.id) ||
    state.collections.some((c) => value === "collection:" + c.id)
  );
}
export function purgeExpired(state: LibraryState, now = Date.now()) {
  for (const s of state.sources)
    if (!validCache(s.syncedAt, now)) {
      s.songs = [];
      s.syncedAt = 0;
    }
  for (const s of state.saved)
    if (!validCache(s.checkedAt, now)) {
      s.song = null;
      s.checkedAt = 0;
    }
}
export function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}
export function playCounts(entries: Entry[]) {
  const counts = new Map<string, number>();
  for (const e of entries)
    if (e.status === "finished" && e.song)
      counts.set(e.song.id, (counts.get(e.song.id) ?? 0) + 1);
  return counts;
}
export function tracksFrom(
  state: LibraryState,
  counts = new Map<string, number>(),
  now = Date.now(),
): LibraryTrack[] {
  const tracks = new Map<string, LibraryTrack>(),
    favorites = new Set(state.favoriteIds),
    saved = new Set(state.saved.map((s) => s.id));
  for (const s of state.sources) {
    if (!validCache(s.syncedAt, now)) continue;
    for (const song of s.songs) {
      const previous = tracks.get(song.id);
      if (previous) {
        previous.sourceIds.push(s.id);
        if (!previous.category && s.category) previous.category = s.category;
        continue;
      }
      tracks.set(song.id, {
        ...song,
        sourceIds: [s.id],
        category: state.categoryById[song.id] || s.category,
        favorite: favorites.has(song.id),
        plays: counts.get(song.id) ?? 0,
        saved: saved.has(song.id),
      });
    }
  }
  for (const s of state.saved) {
    if (s.song && validCache(s.checkedAt, now) && !tracks.has(s.id))
      tracks.set(s.id, {
        ...s.song,
        sourceIds: [],
        category: state.categoryById[s.id] || "",
        favorite: favorites.has(s.id),
        plays: counts.get(s.id) ?? 0,
        saved: true,
      });
  }
  return [...tracks.values()];
}
export function scopeTracks(
  state: LibraryState,
  tracks: LibraryTrack[],
  scope: string,
) {
  if (scope === "favorites") return tracks.filter((t) => t.favorite);
  if (scope === "popular")
    return tracks
      .filter((t) => t.plays > 0)
      .sort(
        (a, b) => b.plays - a.plays || a.title.localeCompare(b.title, "pt-BR"),
      );
  if (scope === "saved") return tracks.filter((t) => t.saved);
  if (scope.startsWith("source:"))
    return tracks.filter((t) => t.sourceIds.includes(scope.slice(7)));
  if (scope.startsWith("collection:")) {
    const ids = new Set(
      state.collections.find((c) => c.id === scope.slice(11))?.ids ?? [],
    );
    return tracks.filter((t) => ids.has(t.id));
  }
  return tracks;
}
export function sharedTracks(state: LibraryState, tracks: LibraryTrack[]) {
  return [...scopeTracks(state, tracks, state.share)].sort(
    (a, b) =>
      Number(b.favorite) - Number(a.favorite) ||
      b.plays - a.plays ||
      Number(b.saved) - Number(a.saved) ||
      a.title.localeCompare(b.title, "pt-BR"),
  );
}
export function matchesTrack(track: LibraryTrack, query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const text = fold(
    [track.title, track.channel ?? "", track.category].join(" "),
  );
  return words.every((w) => text.includes(w));
}

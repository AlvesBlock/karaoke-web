import { describe, expect, it } from "vitest";
import { playlistIdFromInput } from "../src/services/catalog";
import {
  emptyLibrary,
  restoreLibrary,
  tracksFrom,
  matchesTrack,
  scopeTracks,
  sharedTracks,
  CACHE_LIMIT,
  purgeExpired,
} from "../src/domain/library";
const now = Date.UTC(2026, 11, 25);
const a = {
  id: "fakeVideo01",
  title: "Canção fictícia",
  channel: "Canal de teste",
};
const b = { id: "fakeVideo02", title: "Outro exercício" };
describe("biblioteca local", () => {
  it("aceita URLs e IDs de playlists legítimos", () => {
    expect(
      playlistIdFromInput(
        "https://www.youtube.com/playlist?list=PLFakeTest12345",
      ),
    ).toBe("PLFakeTest12345");
    expect(
      playlistIdFromInput("https://example.test/?list=PLFakeTest12345"),
    ).toBeNull();
    expect(playlistIdFromInput("PLFakeTest12345")).toBe("PLFakeTest12345");
  });
  it("deduplica fontes, busca sem acentos, aplica categoria, lista e seleção compartilhada", () => {
    const s = emptyLibrary();
    Object.assign(s.sources[0]!, { syncedAt: now, songs: [a] });
    s.sources.push({
      id: "source2",
      name: "Testes",
      playlistId: "PLFakeTest12345",
      category: "MPB",
      songs: [a, b],
      syncedAt: now,
      truncated: false,
      unavailable: 0,
    });
    s.favoriteIds = [a.id];
    s.categoryById[a.id] = "Rock";
    s.collections = [{ id: "list1", name: "Festa", ids: [a.id] }];
    s.share = "collection:list1";
    const tracks = tracksFrom(s, new Map([[b.id, 2]]), now);
    expect(tracks).toHaveLength(2);
    const t = tracks.find((t) => t.id === a.id)!;
    expect(t).toMatchObject({
      favorite: true,
      category: "Rock",
      sourceIds: ["default", "source2"],
    });
    expect(matchesTrack(t, "cancao teste")).toBe(true);
    expect(scopeTracks(s, tracks, "favorites").map((t) => t.id)).toEqual([
      a.id,
    ]);
    expect(scopeTracks(s, tracks, "popular").map((t) => t.id)).toEqual([b.id]);
    expect(sharedTracks(s, tracks).map((t) => t.id)).toEqual([a.id]);
  });
  it("descarta metadados expirados sem apagar referências pessoais", () => {
    const s = emptyLibrary();
    Object.assign(s.sources[0]!, {
      songs: [a],
      syncedAt: now - CACHE_LIMIT - 1,
    });
    s.saved = [{ id: a.id, song: a, checkedAt: now - CACHE_LIMIT - 1 }];
    s.favoriteIds = [a.id];
    const restored = restoreLibrary(s, now);
    purgeExpired(restored, now);
    expect(tracksFrom(restored, new Map(), now)).toEqual([]);
    expect(restored.favoriteIds).toEqual([a.id]);
    expect(restored.saved[0]?.song).toBeNull();
  });
});

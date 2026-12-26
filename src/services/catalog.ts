import { isVideoId, type Song } from "../domain/session";
export type CatalogStatus = "idle" | "loading" | "ready" | "error";
export type CatalogSong = Song & { channel?: string };
type LegacyConfig = { apiKey: string; playlistId: string };
export type CatalogResult = {
  songs: CatalogSong[];
  truncated: boolean;
  unavailable: number;
};
export type CatalogQuery =
  | { playlistId: string }
  | { videoIds: string[] }
  | { q: string }
  | undefined;
const PLAYLIST_ID = /^[\w-]{12,120}$/;
export function playlistIdFromInput(raw: string): string | null {
  const value = raw.trim();
  if (PLAYLIST_ID.test(value)) return value;
  try {
    const u = new URL(value);
    const id = u.searchParams.get("list");
    return u.protocol === "https:" &&
      ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(
        u.hostname.toLowerCase(),
      ) &&
      id &&
      PLAYLIST_ID.test(id)
      ? id
      : null;
  } catch {
    return null;
  }
}
export function safeSong(s: CatalogSong): CatalogSong | null {
  if (!isVideoId(s?.id) || typeof s?.title !== "string" || !s.title.trim())
    return null;
  return {
    id: s.id,
    title: s.title.trim().slice(0, 180),
    ...(typeof s.channel === "string"
      ? { channel: s.channel.slice(0, 100) }
      : {}),
    ...(typeof s.thumbnail === "string" &&
    /^https:\/\/i\.ytimg\.com\//.test(s.thumbnail)
      ? { thumbnail: s.thumbnail }
      : {}),
  };
}
// Compatibility for homologation only. Never introduce a new public key.
function readLegacyConfig(): LegacyConfig | null {
  if (typeof document === "undefined") return null;
  const apiKey = document.querySelector<HTMLMetaElement>(
    'meta[name="karaoke-legacy-api-key"]',
  )?.content;
  const playlistId = document.querySelector<HTMLMetaElement>(
    'meta[name="karaoke-legacy-playlist-id"]',
  )?.content;
  return apiKey && playlistId ? { apiKey, playlistId } : null;
}
export async function loadLegacyCatalog(
  fetcher: typeof fetch,
  config: LegacyConfig,
  query?: CatalogQuery,
): Promise<CatalogResult> {
  const deadline = Date.now() + 22000;
  async function get(resource: string, params: Record<string, string>) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("timeout");
    const u = new URL("https://www.googleapis.com/youtube/v3/" + resource);
    u.search = new URLSearchParams({
      ...params,
      key: config.apiKey,
    }).toString();
    const r = await fetcher(u, {
      signal: AbortSignal.timeout(Math.min(6000, remaining)),
    });
    if (!r.ok) throw new Error("upstream");
    const data = await r.json();
    if (!Array.isArray(data.items)) throw new Error("invalid metadata");
    return data;
  }
  async function verify(ids: string[]) {
    const verified = new Map<string, CatalogSong>();
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      const data = await get("videos", {
        part: "snippet,status",
        id: batch.join(","),
      });
      for (const item of data.items) {
        if (
          item?.status?.embeddable !== true ||
          item?.status?.privacyStatus === "private" ||
          !batch.includes(item?.id)
        )
          continue;
        const song = safeSong({
          id: item.id,
          title: item.snippet?.title,
          channel: item.snippet?.channelTitle,
          thumbnail:
            item.snippet?.thumbnails?.medium?.url ??
            item.snippet?.thumbnails?.default?.url,
        });
        if (song && !/^(private|deleted) video$/i.test(song.title))
          verified.set(song.id, song);
      }
    }
    return ids
      .map((id) => verified.get(id))
      .filter((s): s is CatalogSong => !!s);
  }
  try {
    if (query && "videoIds" in query) {
      const ids = [...new Set(query.videoIds)];
      if (!ids.length || ids.length > 50 || !ids.every(isVideoId))
        throw new Error("invalid");
      const songs = await verify(ids);
      return {
        songs,
        truncated: false,
        unavailable: ids.length - songs.length,
      };
    }
    if (query && "q" in query) {
      const value = query.q.trim();
      if (value.length < 3 || value.length > 120) throw new Error("invalid");
      const q = /karaok[eêé]|karaoke/i.test(value) ? value : value + " karaoke";
      const data = await get("search", {
        part: "snippet",
        type: "video",
        q,
        videoEmbeddable: "true",
        videoSyndicated: "true",
        safeSearch: "moderate",
        maxResults: "20",
      });
      const ids: string[] = [
        ...new Set<string>(
          data.items.map((it: any) => it?.id?.videoId).filter(isVideoId),
        ),
      ].slice(0, 20);
      const songs = await verify(ids);
      return {
        songs,
        truncated: !!data.nextPageToken,
        unavailable: ids.length - songs.length,
      };
    }
    const playlistId =
      query && "playlistId" in query ? query.playlistId : config.playlistId;
    if (query && !PLAYLIST_ID.test(playlistId)) throw new Error("invalid");
    const ids = new Set<string>(),
      unavailable = new Set<string>(),
      seen = new Set<string>();
    let token = "";
    for (let page = 0; page < 10; page++) {
      const data = await get("playlistItems", {
        part: "snippet,status",
        maxResults: "50",
        playlistId,
        ...(token ? { pageToken: token } : {}),
      });
      for (const item of data.items) {
        const id = item?.snippet?.resourceId?.videoId;
        if (!isVideoId(id)) continue;
        if (
          item?.status?.privacyStatus === "private" ||
          /^(private|deleted) video$/i.test(item?.snippet?.title ?? "")
        )
          unavailable.add(id);
        else ids.add(id);
      }
      token = typeof data.nextPageToken === "string" ? data.nextPageToken : "";
      if (!token) break;
      if (seen.has(token)) throw new Error("repeated page");
      seen.add(token);
    }
    const tracks = [...ids].filter((id) => !unavailable.has(id)).slice(0, 500),
      songs = await verify(tracks);
    return {
      songs,
      truncated: !!token,
      unavailable: unavailable.size + tracks.length - songs.length,
    };
  } catch {
    throw new Error(
      "Não foi possível consultar o YouTube. Confira acesso, disponibilidade e cota da API.",
    );
  }
}
export async function loadCatalog(
  fetcher = fetch,
  legacyConfig = readLegacyConfig(),
  query?: CatalogQuery,
): Promise<CatalogResult> {
  const params = new URLSearchParams();
  if (query) {
    if ("playlistId" in query) params.set("playlistId", query.playlistId);
    else if ("videoIds" in query)
      params.set("videoIds", query.videoIds.join(","));
    else params.set("q", query.q);
  }
  const r = await fetcher(
    "/.netlify/functions/catalog" + (params.toString() ? "?" + params : ""),
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(27000),
    },
  );
  if (!(r.headers.get("content-type") ?? "").includes("application/json")) {
    if (legacyConfig) return loadLegacyCatalog(fetcher, legacyConfig, query);
    throw new Error("Catálogo não configurado neste ambiente.");
  }
  const result = await r.json();
  if (!r.ok) {
    if (
      r.status === 503 &&
      legacyConfig &&
      (!result.code || result.code === "catalog_unconfigured")
    )
      return loadLegacyCatalog(fetcher, legacyConfig, query);
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : "Não foi possível carregar o catálogo.",
    );
  }
  if (!Array.isArray(result.songs))
    throw new Error("Resposta inválida do catálogo.");
  const unique = new Map<string, CatalogSong>();
  for (const s of result.songs) {
    const song = safeSong(s);
    if (song) unique.set(song.id, song);
  }
  return {
    songs: [...unique.values()],
    truncated: result.truncated === true,
    unavailable: Number.isSafeInteger(result.unavailable)
      ? Math.max(0, Math.min(500, result.unavailable))
      : 0,
  };
}

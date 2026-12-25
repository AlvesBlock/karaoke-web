import { isVideoId, type Song } from "../domain/session";
export type CatalogStatus = "idle" | "loading" | "ready" | "error";
type LegacyConfig = { apiKey: string; playlistId: string };
type CatalogResult = { songs: Song[]; truncated: boolean };

function safeSong(s: Song): Song | null {
  if (!isVideoId(s?.id) || typeof s?.title !== "string" || !s.title.trim())
    return null;
  return {
    id: s.id,
    title: s.title.slice(0, 180),
    ...(typeof s.thumbnail === "string" &&
    /^https:\/\/i\.ytimg\.com\//.test(s.thumbnail)
      ? { thumbnail: s.thumbnail }
      : {}),
  };
}

// Compatibility for homologation only. Only the existing public index.html
// configuration is read. Remove both meta elements after the key rotation.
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
): Promise<CatalogResult> {
  const songs = new Map<string, Song>();
  const seen = new Set<string>();
  let token = "";
  const deadline = Date.now() + 18000;
  try {
    for (let page = 0; page < 10; page++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("timeout");
      const url = new URL(
        "https://www.googleapis.com/youtube/v3/playlistItems",
      );
      url.search = new URLSearchParams({
        part: "snippet,status",
        maxResults: "50",
        playlistId: config.playlistId,
        key: config.apiKey,
        ...(token ? { pageToken: token } : {}),
      }).toString();
      const response = await fetcher(url, {
        signal: AbortSignal.timeout(Math.min(6000, remaining)),
      });
      if (!response.ok) throw new Error("upstream");
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error("invalid metadata");
      for (const item of data.items) {
        const snippet = item?.snippet;
        if (
          item?.status?.privacyStatus === "private" ||
          /^(private|deleted) video$/i.test(snippet?.title ?? "")
        )
          continue;
        const song = safeSong({
          id: snippet?.resourceId?.videoId,
          title: snippet?.title,
          thumbnail:
            snippet?.thumbnails?.medium?.url ??
            snippet?.thumbnails?.default?.url,
        });
        if (song) songs.set(song.id, song);
      }
      token = typeof data.nextPageToken === "string" ? data.nextPageToken : "";
      if (!token) break;
      if (seen.has(token)) throw new Error("repeated page");
      seen.add(token);
    }
    return { songs: [...songs.values()], truncated: Boolean(token) };
  } catch {
    throw new Error(
      "O repertório está indisponível. Confira a chave, as restrições e a cota da API do YouTube.",
    );
  }
}

export async function loadCatalog(
  fetcher = fetch,
  legacyConfig = readLegacyConfig(),
): Promise<CatalogResult> {
  // Prefer the protected function. Fallback is strictly for unavailable configuration.
  const response = await fetcher("/.netlify/functions/catalog", {
    headers: { Accept: "application/json" },
  });
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    if (legacyConfig) return loadLegacyCatalog(fetcher, legacyConfig);
    throw new Error("Catálogo não configurado neste ambiente.");
  }
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 503 && legacyConfig)
      return loadLegacyCatalog(fetcher, legacyConfig);
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : "Não foi possível carregar o catálogo.",
    );
  }
  if (!Array.isArray(result.songs))
    throw new Error("Resposta inválida do catálogo.");
  const songs = result.songs
    .map(safeSong)
    .filter((song: Song | null): song is Song => song !== null);
  return { songs, truncated: result.truncated === true };
}

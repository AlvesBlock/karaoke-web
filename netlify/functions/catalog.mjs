const MAX_PAGES = 10;
const idPattern = /^[\w-]{11}$/;
const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};
const json = (body, status = 200, cache = false) =>
  new Response(JSON.stringify(body), {
    status,
    headers: cache
      ? { ...headers, "cache-control": "public, max-age=60, s-maxage=300" }
      : headers,
  });
export function createCatalogHandler({
  env = process.env,
  fetcher = fetch,
} = {}) {
  return async (request) => {
    if (request.method !== "GET")
      return json({ error: "Método não permitido." }, 405);
    const key = env.YOUTUBE_API_KEY;
    const playlist = env.YOUTUBE_PLAYLIST_ID;
    if (!key || !playlist)
      return json(
        {
          error:
            "Catálogo não configurado. Adicione um vídeo autorizado manualmente ou configure a playlist no Netlify.",
        },
        503,
      );
    const songs = new Map();
    let token = "";
    const tokens = new Set();
    const deadline = Date.now() + 18000;
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error("Catalog timeout");
        const url = new URL(
          "https://www.googleapis.com/youtube/v3/playlistItems",
        );
        url.search = new URLSearchParams({
          part: "snippet,status",
          maxResults: "50",
          playlistId: playlist,
          ...(token ? { pageToken: token } : {}),
        });
        const response = await fetcher(url, {
          headers: { "x-goog-api-key": key },
          signal: AbortSignal.timeout(Math.min(6000, remaining)),
        });
        if (!response.ok)
          return json(
            {
              error:
                "O catálogo está temporariamente indisponível. Verifique a configuração e a cota da API.",
            },
            502,
          );
        const data = await response.json();
        if (!Array.isArray(data.items)) throw new Error("Invalid metadata");
        for (const item of data.items) {
          const snippet = item.snippet;
          const id = snippet?.resourceId?.videoId;
          const title = snippet?.title;
          if (
            !idPattern.test(id ?? "") ||
            typeof title !== "string" ||
            item.status?.privacyStatus === "private" ||
            /^(private|deleted) video$/i.test(title)
          )
            continue;
          const thumb =
            snippet?.thumbnails?.medium?.url ??
            snippet?.thumbnails?.default?.url;
          songs.set(id, {
            id,
            title: title.slice(0, 180),
            ...(typeof thumb === "string" &&
            /^https:\/\/i\.ytimg\.com\//.test(thumb)
              ? { thumbnail: thumb }
              : {}),
          });
        }
        token =
          typeof data.nextPageToken === "string" ? data.nextPageToken : "";
        if (!token) break;
        if (tokens.has(token)) throw new Error("Repeated page");
        tokens.add(token);
      }
      return json(
        { songs: [...songs.values()], truncated: Boolean(token) },
        200,
        true,
      );
    } catch {
      return json({ error: "Não foi possível consultar o catálogo." }, 502);
    }
  };
}
export default createCatalogHandler();

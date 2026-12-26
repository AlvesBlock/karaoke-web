import { getStore, getDeployStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

const MAX_PAGES = 10;
const ID = /^[\w-]{11}$/;
const PLAYLIST = /^[\w-]{12,120}$/;
const headers = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};
const json = (body, status = 200, cache = false) =>
  new Response(JSON.stringify(body), {
    status,
    headers: cache
      ? { ...headers, "cache-control": "private, max-age=60" }
      : headers,
  });
const failure = (message, status = 502, code) =>
  json({ error: message, ...(code ? { code } : {}) }, status);

function operation(request, env) {
  const p = new URL(request.url).searchParams;
  const distinct = ["playlistId", "videoIds", "q"].filter((k) => p.has(k));
  if (
    distinct.length > 1 ||
    [...p.keys()].some((k) => !["playlistId", "videoIds", "q"].includes(k)) ||
    distinct.some((k) => p.getAll(k).length !== 1)
  )
    return null;
  if (p.has("q")) {
    const q = p.get("q").trim();
    return q.length >= 3 && q.length <= 120 ? { kind: "search", q } : null;
  }
  if (p.has("videoIds")) {
    const ids = [...new Set(p.get("videoIds").split(","))];
    return ids.length && ids.length <= 50 && ids.every((id) => ID.test(id))
      ? { kind: "videos", ids }
      : null;
  }
  const playlist = p.get("playlistId") ?? env.YOUTUBE_PLAYLIST_ID;
  if (p.has("playlistId") && !PLAYLIST.test(playlist ?? "")) return null;
  return { kind: "playlist", playlist, custom: p.has("playlistId") };
}

// Conservative shared daily API budget plus a short per-client allowance.
// The counter reserves a worst-case number of requests before calling Google.
export function createBudget(store, ip, clock = () => Date.now()) {
  const hash = ip
    ? createHash("sha256").update(ip).digest("hex").slice(0, 24)
    : "";
  async function reserve(key, units, search, maximum, maxSearch) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const item = await store.getWithMetadata(key, { type: "json" });
      const old = item?.data ?? { units: 0, searches: 0 };
      if (old.units + units > maximum || old.searches + search > maxSearch)
        return false;
      const result = await store.setJSON(
        key,
        { units: old.units + units, searches: old.searches + search },
        item ? { onlyIfMatch: item.etag } : { onlyIfNew: true },
      );
      if (result.modified) return true;
    }
    return false;
  }
  return async (op) => {
    const units = op.kind === "playlist" ? 20 : 1;
    const searches = op.kind === "search" ? 1 : 0;
    const now = clock();
    // YouTube's daily quota resets in Pacific time.
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .format(new Date(now))
      .replace(/[^0-9]/g, "");
    if (
      hash &&
      !(await reserve(
        "client-" + hash + "-" + Math.floor(now / 1200000),
        units,
        searches,
        300,
        15,
      ))
    )
      return false;
    return reserve("day-" + day, units, searches, 3500, 80);
  };
}

function songFromVideo(item) {
  const s = item?.snippet,
    id = item?.id;
  if (
    !ID.test(id ?? "") ||
    typeof s?.title !== "string" ||
    !s.title.trim() ||
    item?.status?.privacyStatus === "private" ||
    item?.status?.embeddable !== true ||
    /^(private|deleted) video$/i.test(s.title)
  )
    return null;
  const thumb = s.thumbnails?.medium?.url ?? s.thumbnails?.default?.url;
  return {
    id,
    title: s.title.trim().slice(0, 180),
    ...(typeof s.channelTitle === "string"
      ? { channel: s.channelTitle.slice(0, 100) }
      : {}),
    ...(typeof thumb === "string" && /^https:\/\/i\.ytimg\.com\//.test(thumb)
      ? { thumbnail: thumb }
      : {}),
  };
}

export function createCatalogHandler({
  env = process.env,
  fetcher = fetch,
  budget,
} = {}) {
  return async (request) => {
    if (request.method !== "GET") return failure("Método não permitido.", 405);
    const op = operation(request, env);
    if (!op)
      return failure(
        "Informe uma playlist, uma busca ou IDs de vídeos válidos.",
        400,
      );
    const key = env.YOUTUBE_API_KEY;
    if (!key || (op.kind === "playlist" && !op.playlist))
      return failure(
        "Catálogo não configurado. Configure a chave e a playlist no Netlify.",
        503,
        "catalog_unconfigured",
      );
    try {
      if (budget && !(await budget(op)))
        return failure(
          "Limite de consultas atingido. Aguarde ou use o repertório já sincronizado.",
          429,
          "catalog_limit",
        );
    } catch {
      return failure(
        "Controle de cota indisponível. Tente novamente.",
        503,
        "budget_unavailable",
      );
    }
    const deadline = Date.now() + 22000;
    async function get(resource, params) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("timeout");
      const url = new URL("https://www.googleapis.com/youtube/v3/" + resource);
      url.search = new URLSearchParams(params);
      const response = await fetcher(url, {
        headers: { "x-goog-api-key": key },
        signal: AbortSignal.timeout(Math.min(6000, remaining)),
      });
      if (!response.ok) throw new Error("upstream");
      const data = await response.json();
      if (!Array.isArray(data.items)) throw new Error("invalid metadata");
      return data;
    }
    async function verify(ids) {
      const verified = new Map();
      for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const data = await get("videos", {
          part: "snippet,status",
          id: batch.join(","),
        });
        for (const item of data.items) {
          const song = songFromVideo(item);
          if (song && batch.includes(song.id)) verified.set(song.id, song);
        }
      }
      return ids.map((id) => verified.get(id)).filter(Boolean);
    }
    try {
      if (op.kind === "videos") {
        const songs = await verify(op.ids);
        return json(
          {
            songs,
            truncated: false,
            unavailable: op.ids.length - songs.length,
          },
          200,
          true,
        );
      }
      if (op.kind === "search") {
        const q = /karaok[eêé]|karaoke/i.test(op.q) ? op.q : op.q + " karaoke";
        const data = await get("search", {
          part: "snippet",
          type: "video",
          q,
          videoEmbeddable: "true",
          videoSyndicated: "true",
          safeSearch: "moderate",
          maxResults: "20",
        });
        const ids = [
          ...new Set(
            data.items
              .map((it) => it?.id?.videoId)
              .filter((id) => ID.test(id ?? "")),
          ),
        ].slice(0, 20);
        const songs = await verify(ids);
        return json(
          {
            songs,
            truncated: Boolean(data.nextPageToken),
            unavailable: ids.length - songs.length,
          },
          200,
          true,
        );
      }
      const ids = new Set(),
        unavailable = new Set(),
        tokens = new Set();
      let token = "";
      for (let page = 0; page < MAX_PAGES; page++) {
        const data = await get("playlistItems", {
          part: "snippet,status",
          maxResults: "50",
          playlistId: op.playlist,
          ...(token ? { pageToken: token } : {}),
        });
        for (const item of data.items) {
          const id = item?.snippet?.resourceId?.videoId;
          if (!ID.test(id ?? "")) continue;
          if (
            item?.status?.privacyStatus === "private" ||
            /^(private|deleted) video$/i.test(item.snippet?.title ?? "")
          )
            unavailable.add(id);
          else ids.add(id);
        }
        token =
          typeof data.nextPageToken === "string" ? data.nextPageToken : "";
        if (!token) break;
        if (tokens.has(token)) throw new Error("repeated page");
        tokens.add(token);
      }
      const tracks = [...ids]
        .filter((id) => !unavailable.has(id))
        .slice(0, 500);
      const songs = await verify(tracks);
      return json(
        {
          songs,
          truncated: Boolean(token),
          unavailable: unavailable.size + tracks.length - songs.length,
        },
        200,
        true,
      );
    } catch {
      return failure(
        "Não foi possível consultar o YouTube. Verifique disponibilidade, acesso e cota da API.",
      );
    }
  };
}

export default async function catalog(request, context) {
  // The original public-key compatibility path is handled only by the client.
  if (!process.env.YOUTUBE_API_KEY) return createCatalogHandler()(request);
  try {
    const production =
      (context?.deploy?.context ?? process.env.CONTEXT) === "production";
    const options = {
      name: "karaoke-catalog-budget-v1",
      consistency: "strong",
    };
    const store = production ? getStore(options) : getDeployStore(options);
    return await createCatalogHandler({
      budget: createBudget(store, context?.ip),
    })(request);
  } catch {
    return failure(
      "Controle de cota indisponível. Tente novamente.",
      503,
      "budget_unavailable",
    );
  }
}

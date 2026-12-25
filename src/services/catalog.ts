import { isVideoId, type Song } from "../domain/session";
export type CatalogStatus = "idle" | "loading" | "ready" | "error";
export async function loadCatalog(
  fetcher = fetch,
): Promise<{ songs: Song[]; truncated: boolean }> {
  const response = await fetcher("/.netlify/functions/catalog", {
    headers: { Accept: "application/json" },
  });
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("application/json"))
    throw new Error("Catálogo não configurado neste ambiente.");
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : "Não foi possível carregar o catálogo.",
    );
  if (!Array.isArray(result.songs))
    throw new Error("Resposta inválida do catálogo.");
  const songs: Song[] = result.songs
    .filter(
      (s: Song) =>
        isVideoId(s?.id) && typeof s?.title === "string" && s.title.trim(),
    )
    .map((s: Song) => ({
      id: s.id,
      title: s.title,
      ...(typeof s.thumbnail === "string" &&
      /^https:\/\/i\.ytimg\.com\//.test(s.thumbnail)
        ? { thumbnail: s.thumbnail }
        : {}),
    }));
  return { songs, truncated: result.truncated === true };
}

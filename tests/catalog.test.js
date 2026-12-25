import { describe, expect, it, vi } from "vitest";
import { createCatalogHandler } from "../netlify/functions/catalog.mjs";
const env = {
  YOUTUBE_API_KEY: "fake-test-key",
  YOUTUBE_PLAYLIST_ID: "fake-playlist",
};
const request = new Request("https://example.test/.netlify/functions/catalog");
const item = (id, title, status = "public") => ({
  snippet: { resourceId: { videoId: id }, title },
  status: { privacyStatus: status },
});
describe("função de catálogo (rede simulada)", () => {
  it("não vaza chave e retorna 503 sem configuração", async () => {
    const fetcher = vi.fn();
    const res = await createCatalogHandler({ env: {}, fetcher })(request);
    expect(res.status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("pagina, remove duplicados e vídeos privados e envia a chave só no header", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          items: [
            item("fakeVideo01", "Teste 1"),
            item("fakeVideo02", "Privado", "private"),
          ],
          nextPageToken: "page2",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [
            item("fakeVideo01", "Teste 1"),
            item("fakeVideo03", "Teste 3"),
          ],
        }),
      );
    const res = await createCatalogHandler({ env, fetcher })(request);
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(result.songs).toHaveLength(2);
    expect(result.truncated).toBe(false);
    expect(fetcher.mock.calls[0][0].searchParams.has("key")).toBe(false);
    expect(fetcher.mock.calls[0][1].headers["x-goog-api-key"]).toBe(
      env.YOUTUBE_API_KEY,
    );
    expect(fetcher.mock.calls[1][0].searchParams.get("pageToken")).toBe(
      "page2",
    );
    expect(JSON.stringify(result)).not.toContain(env.YOUTUBE_API_KEY);
  });
  it("trata indisponibilidade da API sem vazar resposta upstream", async () => {
    const res = await createCatalogHandler({
      env,
      fetcher: vi
        .fn()
        .mockResolvedValue(new Response("secret upstream", { status: 403 })),
    })(request);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret upstream");
  });
  it("bloqueia métodos que não sejam GET", async () => {
    const res = await createCatalogHandler({ env, fetcher: vi.fn() })(
      new Request(request.url, { method: "POST" }),
    );
    expect(res.status).toBe(405);
  });
  it("detecta paginação circular", async () => {
    const res = await createCatalogHandler({
      env,
      fetcher: vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(
            Response.json({ items: [], nextPageToken: "repeat" }),
          ),
        ),
    })(request);
    expect(res.status).toBe(502);
  });
});

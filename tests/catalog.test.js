import { describe, expect, it, vi } from "vitest";
import { MemoryStore } from "./fixtures/memory-store.js";
import {
  createBudget,
  createCatalogHandler,
} from "../netlify/functions/catalog.mjs";
const env = {
  YOUTUBE_API_KEY: "fake-test-key",
  YOUTUBE_PLAYLIST_ID: "fake-playlist",
};
const request = new Request("https://example.test/.netlify/functions/catalog");
const item = (id, title, status = "public") => ({
  snippet: { resourceId: { videoId: id }, title },
  status: { privacyStatus: status },
});
const video = (id, title, embeddable = true, privacyStatus = "public") => ({
  id,
  snippet: { title, channelTitle: "Canal de teste" },
  status: { embeddable, privacyStatus },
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
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [
            video("fakeVideo01", "Teste 1"),
            video("fakeVideo03", "Teste 3"),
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

describe("compatibilidade temporária de homologação", () => {
  it("prefere o catálogo serverless e não usa a chave legada se disponível", async () => {
    const { loadCatalog } = await import("../src/services/catalog");
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        songs: [{ id: "fakeVideo01", title: "Teste" }],
        truncated: false,
      }),
    );
    const result = await loadCatalog(fetcher, {
      apiKey: "fake-only",
      playlistId: "fake-playlist",
    });
    expect(result.songs).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("usa a configuração pública original quando a função retorna 503, com paginação", async () => {
    const { loadCatalog } = await import("../src/services/catalog");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error: "não configurado" }, { status: 503 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [item("fakeVideo01", "Teste 1")],
          nextPageToken: "page2",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [
            item("fakeVideo03", "Teste 3"),
            item("fakeVideo04", "Privado", "private"),
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [
            video("fakeVideo01", "Teste 1"),
            video("fakeVideo03", "Teste 3"),
          ],
        }),
      );
    const result = await loadCatalog(fetcher, {
      apiKey: "fake-only",
      playlistId: "fake-playlist",
    });
    expect(result.songs.map((s) => s.id)).toEqual([
      "fakeVideo01",
      "fakeVideo03",
    ]);
    expect(fetcher.mock.calls[1][0].searchParams.get("key")).toBe("fake-only");
    expect(fetcher.mock.calls[2][0].searchParams.get("pageToken")).toBe(
      "page2",
    );
  });
  it("não mascara erros da função protegida com fallback", async () => {
    const { loadCatalog } = await import("../src/services/catalog");
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: "indisponível" }, { status: 502 }),
      );
    await expect(
      loadCatalog(fetcher, {
        apiKey: "fake-only",
        playlistId: "fake-playlist",
      }),
    ).rejects.toThrow("indisponível");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("biblioteca 2.6", () => {
  it("verifica incorporação e ignora privados, IDs estranhos e duplicados", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          items: [
            video("fakeVideo01", "Teste 1"),
            video("fakeVideo02", "Bloqueado", false),
            video("fakeVideo03", "Privado", true, "private"),
            video("fakeVideo99", "Estranho"),
          ],
        }),
      );
    const handler = createCatalogHandler({ env, fetcher });
    const res = await handler(
      new Request(
        request.url +
          "?videoIds=fakeVideo01,fakeVideo01,fakeVideo02,fakeVideo03,fakeVideo04",
      ),
    );
    expect(await res.json()).toMatchObject({
      songs: [{ id: "fakeVideo01", title: "Teste 1" }],
      unavailable: 3,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("consulta playlist adicional e pesquisa somente quando solicitada", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ items: [item("fakeVideo01", "Teste")] }),
      )
      .mockResolvedValueOnce(
        Response.json({ items: [video("fakeVideo01", "Teste")] }),
      )
      .mockResolvedValueOnce(
        Response.json({ items: [{ id: { videoId: "fakeVideo01" } }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ items: [video("fakeVideo01", "Teste")] }),
      );
    const handler = createCatalogHandler({ env, fetcher });
    expect(
      (await handler(new Request(request.url + "?playlistId=PLFakeTest123456")))
        .status,
    ).toBe(200);
    expect(fetcher.mock.calls[0][0].searchParams.get("playlistId")).toBe(
      "PLFakeTest123456",
    );
    expect(
      (await handler(new Request(request.url + "?q=exercicio"))).status,
    ).toBe(200);
    expect(fetcher.mock.calls[2][0].searchParams.get("q")).toBe(
      "exercicio karaoke",
    );
    expect(
      (await handler(new Request(request.url + "?q=abc&videoIds=fakeVideo01")))
        .status,
    ).toBe(400);
    expect(
      (await handler(new Request(request.url + "?playlistId=x"))).status,
    ).toBe(400);
  });
  it("aplica orçamento e não abre fallback se a cota estiver indisponível", async () => {
    const fetcher = vi.fn();
    const store = new MemoryStore(),
      budget = createBudget(store, "teste", () => Date.UTC(2026, 11, 25));
    for (let i = 0; i < 15; i++)
      expect(await budget({ kind: "playlist" })).toBe(true);
    expect(await budget({ kind: "playlist" })).toBe(false);
    const res = await createCatalogHandler({ env, fetcher, budget })(request);
    expect(res.status).toBe(429);
    expect(fetcher).not.toHaveBeenCalled();
    const { loadCatalog } = await import("../src/services/catalog");
    const denied = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: "Cota indisponível", code: "budget_unavailable" },
          { status: 503 },
        ),
      );
    await expect(
      loadCatalog(denied, { apiKey: "fake", playlistId: "fake" }),
    ).rejects.toThrow("Cota indisponível");
    expect(denied).toHaveBeenCalledTimes(1);
  });
});

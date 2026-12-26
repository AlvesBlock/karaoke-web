import { test, expect } from "@playwright/test";
import { createRoomHandler } from "../../server/room-service.mjs";
import { MemoryStore } from "../fixtures/memory-store.js";
test("host e convidados independentes: QR, pedido moderado, voto e histórico", async ({
  browser,
  page,
}) => {
  const handler = createRoomHandler({ store: new MemoryStore() });
  async function mockRooms(p) {
    await p.route("**/.netlify/functions/rooms", async (route) => {
      const r = route.request();
      const response = await handler(
        new Request(r.url(), {
          method: r.method(),
          headers: r.headers(),
          body: r.postData(),
        }),
      );
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
  }
  await mockRooms(page);
  await page.route("**/.netlify/functions/catalog", (route) =>
    route.fulfill({
      json: {
        songs: [{ id: "fakeVideo01", title: "Faixa fictícia" }],
        truncated: false,
      },
    }),
  );
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.YT={Player:class {constructor(el,o){this.o=o;setTimeout(()=>o.events.onReady({target:this}),0)}cueVideoById(){}setVolume(){}getCurrentTime(){return 0}getDuration(){return 180}pauseVideo(){}stopVideo(){}destroy(){}}};window.onYouTubeIframeAPIReady();`,
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Arena", exact: true }).click();
  await page.getByRole("radio", { name: /Modo competição/ }).check();
  await page.getByLabel("Modalidade da competição").selectOption("audience");
  await page.getByLabel("Mínimo de votos por apresentação").fill("2");
  await page.getByRole("button", { name: "Salvar regras da rodada" }).click();
  await page
    .getByRole("button", { name: "Sala interativa", exact: true })
    .click();
  await page.getByLabel("Nome da sala").fill("Sala Teste");
  await page.getByRole("button", { name: "Criar sala", exact: true }).click();
  const link = await page.getByLabel("Link de participação").inputValue();
  await expect(page.getByAltText("QR Code para entrar na sala")).toBeVisible();
  const contexts = [];
  async function guest(name) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    contexts.push(context);
    const p = await context.newPage();
    await mockRooms(p);
    await p.goto(link);
    await p.getByLabel("Seu nome").fill(name);
    await p.getByRole("checkbox").check();
    await p.getByRole("button", { name: "Entrar na sala" }).click();
    await expect(p.getByRole("heading", { name: "Sala Teste" })).toBeVisible();
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    return p;
  }
  try {
    const singer = await guest("Cantor Teste"),
      audience = await guest("Ouvinte Teste");
    await singer.getByRole("button", { name: "Músicas", exact: true }).click();
    await singer.getByText("Não encontrou? Sugerir vídeo por link").click();
    await singer.getByLabel("Título da música").fill("Faixa sugerida");
    await singer.getByLabel("URL ou ID do vídeo").fill("fakeVideo14");
    await singer
      .getByRole("checkbox", { name: /Confirmo que tenho autorização/ })
      .check();
    await singer.getByRole("button", { name: "Enviar sugestão" }).click();
    await expect(
      singer.getByText("Faixa sugerida", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Atualizar pedidos" }).click();
    const suggestion = page
      .locator(".request-row")
      .filter({ hasText: "Faixa sugerida" });
    await expect(
      suggestion.getByText("Link sugerido · conferir antes de aprovar"),
    ).toBeVisible();
    await suggestion.getByRole("button", { name: "Recusar" }).click();
    await singer.getByRole("button", { name: "Músicas", exact: true }).click();
    await singer
      .getByRole("button", { name: "Solicitar", exact: true })
      .click();
    await expect(
      singer.getByText("Pedido enviado ao anfitrião."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Atualizar pedidos" }).click();
    await page.getByRole("button", { name: "Aprovar", exact: true }).click();
    await expect(page.getByText("Aprovado", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Estúdio", exact: true }).click();
    await expect(page.getByText("Cantor Teste", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Preparar próximo" }).click();
    await page.getByRole("button", { name: "Abrir votação" }).click();
    await expect(
      page.getByRole("button", { name: "Encerrar votação" }),
    ).toBeVisible();
    await singer.reload();
    await expect(
      singer.getByText("Você não pode votar na própria apresentação."),
    ).toBeVisible();
    await audience.reload();
    await audience
      .getByRole("button", { name: "5 estrelas", exact: true })
      .click();
    await audience.getByRole("button", { name: "Confirmar voto" }).click();
    await expect(
      audience.getByText("Seu voto de 5 estrela(s) está registrado."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Encerrar votação" }).click();
    await expect(
      page.getByText("1 voto(s) · Encerrada · 100 pts"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Encerrar apresentação" }).click();
    await expect(
      page.getByRole("checkbox", { name: /Registrar nota do público/ }),
    ).toBeChecked();
    await page.getByRole("button", { name: "Concluir", exact: true }).click();
    await expect(page.getByText("Concluída · 100 pts (público)")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Concluída · 100 pts (público)")).toBeVisible();
    await page.getByRole("button", { name: "Arena", exact: true }).click();
    await expect(page.locator(".arena-entry")).toHaveCount(0);
    await expect(page.locator(".arena-excluded-entry")).toContainText(
      "Quantidade de votos abaixo do mínimo",
    );
    await expect(page.locator(".arena-excluded-entry")).toContainText(
      "100 pts",
    );
    await expect(page.getByText("Sem classificação disponível")).toBeVisible();
    await page
      .getByRole("button", { name: "Sala interativa", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Encerrar sala", exact: true })
      .click();
    await page.getByRole("button", { name: "Confirmar encerramento" }).click();
    await audience.reload();
    await expect(
      audience.getByRole("heading", { name: "A sala foi encerrada" }),
    ).toBeVisible();
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});

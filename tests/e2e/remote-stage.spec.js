import { test, expect } from "@playwright/test";
import { createRemoteStageHandler } from "../../server/remote-stage.mjs";
import { MemoryStore } from "../fixtures/memory-store.js";
test("Smart TV e celular em contextos separados: QR, controle, nota, pódio e desconexão", async ({
  browser,
}) => {
  test.setTimeout(70000);
  const phone = await browser.newContext(),
    tv = await browser.newContext();
  const handler = createRemoteStageHandler({ store: new MemoryStore() });
  for (const ctx of [phone, tv]) {
    await ctx.route("**/.netlify/functions/remote-stage", async (route) => {
      const req = route.request();
      const response = await handler(
        new Request(req.url(), {
          method: req.method(),
          headers: req.headers(),
          body: req.postData(),
        }),
      );
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    await ctx.route("**/.netlify/functions/catalog", (route) =>
      route.fulfill({
        json: {
          songs: [{ id: "fakeVideo01", title: "Faixa fictícia" }],
          truncated: false,
        },
      }),
    );
    await ctx.route("https://www.youtube.com/iframe_api", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `
    window.YT={Player:class {constructor(el,o){this.o=o;this.el=el;el.dataset.testPlayer="true";setTimeout(()=>o.events.onReady({target:this}),0)}cueVideoById(){}setVolume(v){this.el.dataset.volume=v}getCurrentTime(){return 20}getDuration(){return 180}playVideo(){this.o.events.onStateChange({data:1,target:this})}pauseVideo(){this.o.events.onStateChange({data:2,target:this})}stopVideo(){this.o.events.onStateChange({data:2,target:this})}seekTo(){}destroy(){}}};window.onYouTubeIframeAPIReady();`,
      }),
    );
  }
  const screen = await tv.newPage(),
    page = await phone.newPage();
  await screen.goto("http://127.0.0.1:4173/tv");
  await screen.getByRole("button", { name: "Iniciar modo TV" }).click();
  await expect(
    screen.getByAltText("QR Code de pareamento da Smart TV"),
  ).toBeVisible();
  const link = await screen
    .getByRole("link", { name: "Parear pelo celular" })
    .getAttribute("href");
  await page.goto(link);
  await expect(page).toHaveURL("http://127.0.0.1:4173/");
  await page.getByRole("button", { name: "Confirmar pareamento" }).click();
  await expect(page.getByText("Conectado · áudio na TV")).toBeVisible();
  await expect(
    screen.getByRole("heading", { name: "Vamos cantar?" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Adicionar cantor", exact: true })
    .first()
    .click();
  await page.getByLabel("Nome do cantor").fill("Cantor remoto");
  await page
    .getByRole("combobox", { name: "Música", exact: true })
    .selectOption("fakeVideo01");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  await expect(
    screen.getByRole("heading", { name: "Cantor remoto" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preparar próximo" }).click();
  await expect(page.getByText("Vídeo na TV")).toBeVisible();
  await expect(screen.locator("[data-test-player]")).toBeVisible();
  await expect(page.locator("[data-test-player]")).toHaveCount(0);
  await expect(
    page.getByText("A avaliação técnica vocal não está disponível", {
      exact: false,
    }),
  ).toBeVisible();
  const play = page.getByRole("button", { name: "Reproduzir", exact: true });
  await expect(play).toBeEnabled({ timeout: 12000 });
  await play.click();
  await expect(
    screen.getByRole("button", { name: "Pausar", exact: true }),
  ).toBeVisible({ timeout: 10000 });
  await page
    .getByRole("button", { name: "Pausar", exact: true })
    .click({ timeout: 10000 });
  await expect(
    screen.getByRole("button", { name: "Reproduzir", exact: true }),
  ).toBeVisible({ timeout: 10000 });
  await page.getByLabel("Volume da música").fill("37");
  await expect(screen.locator("[data-test-player]")).toHaveAttribute(
    "data-volume",
    "37",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: "Encerrar apresentação" }).click();
  await page.getByLabel("Nota manual (opcional, 0–100)").fill("95");
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(screen.locator("[data-test-player]")).toHaveCount(0, {
    timeout: 10000,
  });
  await page.getByRole("button", { name: "Exibir pódio" }).click();
  await expect(
    screen.getByRole("heading", { name: "Resultado da rodada" }),
  ).toBeVisible({ timeout: 10000 });
  await expect(screen.getByText("95 pts")).toBeVisible();
  await page.getByRole("button", { name: "Desconectar TV" }).click();
  await expect(
    screen.getByRole("heading", { name: "Conectar Smart TV" }),
  ).toBeVisible({ timeout: 10000 });
  await phone.close();
  await tv.close();
});

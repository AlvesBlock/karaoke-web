import { test, expect } from "@playwright/test";
test("telão independente, player único, controle remoto, pódio e perda de conexão", async ({
  page,
  context,
}) => {
  await context.route("**/.netlify/functions/catalog", (route) =>
    route.fulfill({
      json: {
        songs: [{ id: "fakeVideo01", title: "Faixa fictícia" }],
        truncated: false,
      },
    }),
  );
  await context.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
 window.YT={Player:class {constructor(el,o){this.o=o;el.dataset.testPlayer="true";setTimeout(()=>o.events.onReady({target:this}),0)}cueVideoById(){}setVolume(){}getCurrentTime(){return 20}getDuration(){return 180}playVideo(){this.o.events.onStateChange({data:1,target:this})}pauseVideo(){this.o.events.onStateChange({data:2,target:this})}stopVideo(){this.o.events.onStateChange({data:2,target:this})}seekTo(){}destroy(){}}};window.onYouTubeIframeAPIReady();`,
    }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Configurações", exact: true })
    .click();
  await page.getByLabel("Nome do evento").fill("Noite de teste");
  await page
    .getByRole("combobox", { name: "Tema", exact: true })
    .selectOption("gold");
  await page.getByRole("button", { name: "Salvar identidade" }).click();
  await page.getByRole("button", { name: "Estúdio", exact: true }).click();
  await page
    .getByRole("button", { name: "Adicionar cantor", exact: true })
    .first()
    .click();
  await page.getByLabel("Nome do cantor").fill("Cantor A");
  await page
    .getByRole("combobox", { name: "Música", exact: true })
    .selectOption("fakeVideo01");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Abrir telão", exact: true }).click();
  const screen = await popupPromise;
  await expect(page.getByText("Conectado · áudio no telão")).toBeVisible();
  await expect(
    screen.getByRole("heading", { name: "Cantor A", exact: true }),
  ).toBeVisible();
  await expect(screen.getByText("Noite de teste")).toBeVisible();
  await expect(screen.locator(".theme-gold")).toBeVisible();
  await page.getByRole("button", { name: "Preparar próximo" }).click();
  await expect(page.getByText("Vídeo no telão")).toBeVisible();
  await expect(screen.locator("[data-test-player]")).toBeVisible();
  expect(await page.locator("[data-test-player]").count()).toBe(0);
  await expect(
    page.getByRole("button", { name: "Reproduzir", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Reproduzir", exact: true }).click();
  await expect(
    screen.getByRole("button", { name: "Pausar", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(
    screen.getByRole("button", { name: "Reproduzir", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Encerrar apresentação" }).click();
  await page.getByLabel("Nota manual (opcional, 0–100)").fill("92");
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(screen.locator("[data-test-player]")).toHaveCount(0);
  await page.getByRole("button", { name: "Exibir pódio" }).click();
  await expect(
    screen.getByRole("heading", { name: "Resultado da rodada" }),
  ).toBeVisible();
  await expect(screen.getByText("92 pts")).toBeVisible();
  await screen.close();
  await expect(
    page.getByText("Desconectado · reabra antes de cantar"),
  ).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Retornar ao modo local" }).click();
  await expect(
    page.getByRole("button", { name: "Abrir telão", exact: true }),
  ).toBeEnabled();
});
test("PWA instala cache somente da interface e restaura fila offline", async ({
  page,
  context,
}) => {
  await page.route("**/.netlify/functions/catalog", (route) =>
    route.fulfill({
      json: {
        songs: [{ id: "fakeVideo01", title: "Faixa fictícia" }],
        truncated: false,
      },
    }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "Adicionar cantor", exact: true })
    .first()
    .click();
  await page.getByLabel("Nome do cantor").fill("Cantor Offline");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  await expect(page.getByText("Cantor Offline", { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  const keys = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open(
      names.find((n) => n.startsWith("karaoke-shell-"))!,
    );
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(keys.some((k) => k.startsWith("/assets/"))).toBe(true);
  expect(keys.some((k) => k.includes(".netlify"))).toBe(false);
  await page.unroute("**/.netlify/functions/catalog");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Cantor Offline", { exact: true })).toBeVisible();
  await context.setOffline(false);
});

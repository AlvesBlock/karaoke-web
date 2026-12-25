import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.route("**/.netlify/functions/catalog", (route) =>
    route.fulfill({
      json: {
        songs: [{ id: "fakeVideo01", title: "Faixa fictícia para teste" }],
        truncated: false,
      },
    }),
  );
  // No actual YouTube content is fetched or reproduced. All playback events are simulated.
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
    window.YT={Player: class {
      constructor(el,opts){this.opts=opts;this.el=el;setTimeout(()=>opts.events.onReady({target:this}),0)}
      cueVideoById(){} setVolume(){} getCurrentTime(){return 0} getDuration(){return 180}
      playVideo(){this.opts.events.onStateChange({data:1,target:this})}
      pauseVideo(){this.opts.events.onStateChange({data:2,target:this})}
      stopVideo(){this.opts.events.onStateChange({data:2,target:this})}
      seekTo(){} destroy(){}
    }};window.onYouTubeIframeAPIReady();
  `,
    }),
  );
  await page.goto("/");
});
test("fila, player simulado, nota manual, histórico e refresh", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Adicionar cantor", exact: true })
    .first()
    .click();
  await page.getByLabel("Nome do cantor").fill("Cantor Teste");
  await page
    .getByRole("combobox", { name: "Música", exact: true })
    .selectOption("fakeVideo01");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  await expect(page.getByText("Cantor Teste", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Cantor Teste", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preparar próximo" }).click();
  await page.getByRole("button", { name: "Reproduzir", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar" })).toBeVisible();
  await page.getByRole("button", { name: "Pausar" }).click();
  await page.getByRole("button", { name: "Encerrar apresentação" }).click();
  await page.getByLabel("Nota manual (opcional, 0–100)").fill("88");
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(page.getByText("Concluída · 88 pts (manual)")).toBeVisible();
  await page.getByRole("button", { name: "Encerrar rodada" }).click();
  await page.getByRole("button", { name: "Arquivar rodada" }).click();
  await expect(page.getByText("Cantor Teste · 88 pts")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByText("Cantor Teste · 88 pts")).toBeVisible();
});
test("busca e cadastro pelo repertório, mobile sem overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("button", { name: "Repertório", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Buscar no repertório" })
    .fill("fictícia");
  await expect(page.getByText("Faixa fictícia para teste")).toBeVisible();
  await page
    .getByRole("button", { name: "Adicionar à fila", exact: true })
    .click();
  await page.getByLabel("Nome do cantor").fill("Participante");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  await expect(page.getByText("Participante", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("microfone negado não bloqueia o estúdio", async ({ page }) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: () => Promise.reject(new Error("denied")),
    }),
  );
  await page.getByRole("button", { name: "Testar microfone" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Não foi possível acessar o microfone",
  );
  await expect(
    page.getByRole("button", { name: "Adicionar cantor", exact: true }).first(),
  ).toBeEnabled();
});

test("repertório legado funciona quando a função não está configurada", async ({
  page,
}) => {
  await page.unroute("**/.netlify/functions/catalog");
  await page.route("**/.netlify/functions/catalog", (route) =>
    route.fulfill({ status: 503, json: { error: "não configurado" } }),
  );
  await page.route(
    "https://www.googleapis.com/youtube/v3/playlistItems?*",
    (route) =>
      route.fulfill({
        json: {
          items: [
            {
              snippet: {
                resourceId: { videoId: "fakeVideo01" },
                title: "Faixa simulada do repertório anterior",
              },
              status: { privacyStatus: "public" },
            },
          ],
        },
      }),
  );
  await page.reload();
  await page.getByRole("button", { name: "Repertório", exact: true }).click();
  await expect(
    page.getByText("Faixa simulada do repertório anterior", { exact: true }),
  ).toBeVisible();
});

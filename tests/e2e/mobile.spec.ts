import { test, expect } from "@playwright/test";
// @ts-expect-error The Netlify handler is a JavaScript module.
import { createMobileHandler } from "../../server/mobile-session.mjs";
// @ts-expect-error Shared in-memory server fixture.
import { MemoryStore } from "../fixtures/memory-store.js";
test("mobile: QR, aprovação, alternância, player do cantor silenciado, voto por critérios e resultado compartilhado", async ({
  browser,
  page,
}) => {
  test.setTimeout(90000);
  const handler = createMobileHandler({ store: new MemoryStore() });
  async function routes(p: any) {
    await p.route(
      "**/.netlify/functions/mobile-session",
      async (route: any) => {
        const r = route.request(),
          res = await handler(
            new Request(r.url(), {
              method: r.method(),
              headers: r.headers(),
              body: r.postData(),
            }),
          );
        await route.fulfill({
          status: res.status,
          headers: Object.fromEntries(res.headers),
          body: await res.text(),
        });
      },
    );
    await p.route("**/.netlify/functions/catalog", (route: any) =>
      route.fulfill({
        json: {
          songs: [
            { id: "fakeVideo01", title: "Faixa fictícia A" },
            { id: "fakeVideo02", title: "Faixa fictícia B" },
          ],
          truncated: false,
          unavailable: 0,
        },
      }),
    );
    await p.route("https://www.youtube.com/iframe_api", (route: any) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `window.YT={Player:class{constructor(el,o){this.el=el;this.o=o;this.pos=0;el.dataset.mobilePlayer="true";setTimeout(()=>o.events.onReady({target:this}),0);window.__end=()=>o.events.onStateChange({data:0,target:this});}cueVideoById(){}setVolume(n){this.el.dataset.volume=n}getCurrentTime(){return this.pos}getDuration(){return 180}seekTo(n){this.pos=n}playVideo(){this.el.dataset.playing="true";this.o.events.onStateChange({data:1,target:this})}pauseVideo(){this.el.dataset.playing="false";this.o.events.onStateChange({data:2,target:this})}stopVideo(){}destroy(){}}};window.onYouTubeIframeAPIReady();`,
      }),
    );
  }
  await routes(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Modo mobile" }).click();
  await expect(page).toHaveURL(/mobile=host/);
  await page.getByLabel("Seu nome").fill("Host Teste");
  await page.getByRole("button", { name: "Criar sessão mobile" }).click();
  await expect(page.getByAltText("QR Code da sessão mobile")).toBeVisible();
  const link = await page.getByLabel("Link da sessão mobile").inputValue();
  const ca = await browser.newContext({
      viewport: { width: 390, height: 844 },
    }),
    cb = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const a = await ca.newPage(),
      b = await cb.newPage();
    await routes(a);
    await routes(b);
    async function join(p: any, name: string) {
      await p.goto(link);
      await p.getByLabel("Seu nome").fill(name);
      await p.getByRole("checkbox").check();
      await p.getByRole("button", { name: "Solicitar entrada" }).click();
      await expect(
        p.getByRole("heading", { name: "Aguardando aprovação" }),
      ).toBeVisible();
    }
    await join(a, "Cantora A");
    await join(b, "Cantor B");
    await page.getByRole("button", { name: /aguardando/ }).click();
    await page
      .locator(".mobile-list-row")
      .filter({ hasText: "Cantora A" })
      .getByRole("button", { name: "Aprovar" })
      .click();
    await page
      .locator(".mobile-list-row")
      .filter({ hasText: "Cantor B" })
      .getByRole("button", { name: "Aprovar" })
      .click();
    await expect(
      a.getByRole("heading", { name: "Escolher música" }),
    ).toBeVisible({ timeout: 10000 });
    await expect(
      b.getByRole("heading", { name: "Escolher música" }),
    ).toBeVisible({ timeout: 10000 });
    async function choose(p: any, title: string) {
      await p.getByRole("button", { name: "Músicas", exact: true }).click();
      await p
        .locator(".mobile-list-row")
        .filter({ hasText: title })
        .getByRole("button", { name: "Escolher" })
        .click();
    }
    await choose(a, "Faixa fictícia A");
    await choose(a, "Faixa fictícia B");
    await choose(b, "Faixa fictícia A");
    await page.getByRole("button", { name: /Fila \(/ }).click();
    await expect(page.locator(".mobile-queue-title").nth(0)).toContainText(
      "Cantora A",
      { timeout: 10000 },
    );
    await expect(page.locator(".mobile-queue-title").nth(1)).toContainText(
      "Cantor B",
      { timeout: 10000 },
    );
    await expect(page.locator(".mobile-queue-title").nth(2)).toContainText(
      "Cantora A",
    );
    await page.getByRole("button", { name: "Preparar Cantora A" }).click();
    await expect(page.locator("[data-mobile-player]")).toBeVisible();
    await page.getByRole("button", { name: "Caixa pronta" }).click();
    await expect(
      page.getByRole("button", { name: "Iniciar juntos" }),
    ).toBeDisabled();
    await expect(
      a.getByRole("button", { name: "Acompanhar letra / estou pronto" }),
    ).toBeVisible({ timeout: 10000 });
    await a
      .getByRole("button", { name: "Acompanhar letra / estou pronto" })
      .click();
    await expect(a.locator("[data-mobile-player]")).toHaveAttribute(
      "data-volume",
      "0",
    );
    await expect(
      a.getByRole("button", { name: "Iniciar juntos" }),
    ).toBeEnabled();
    await a.getByRole("button", { name: "Iniciar juntos" }).click();
    await expect(a.getByText(/Começando em/)).toBeVisible();
    await expect(page.locator("[data-mobile-player]")).toHaveAttribute(
      "data-playing",
      "true",
      { timeout: 10000 },
    );
    await expect(a.locator("[data-mobile-player]")).toHaveAttribute(
      "data-playing",
      "true",
      { timeout: 10000 },
    );
    await a.getByRole("button", { name: "Pausar juntos" }).click();
    await expect(page.locator("[data-mobile-player]")).toHaveAttribute(
      "data-playing",
      "false",
    );
    await expect(a.locator("[data-mobile-player]")).toHaveAttribute(
      "data-playing",
      "false",
    );
    await page.getByRole("button", { name: "Retomar juntos" }).click();
    await expect(a.locator("[data-mobile-player]")).toHaveAttribute(
      "data-playing",
      "true",
      { timeout: 10000 },
    );
    await expect(
      b.getByRole("heading", { name: "Avalie o cantor" }),
    ).toBeVisible({ timeout: 10000 });
    await expect(
      a.getByRole("heading", { name: "Avalie o cantor" }),
    ).toHaveCount(0);
    for (const label of [
      "Afinação",
      "Letra",
      "Animação",
      "Interpretação",
      "Ritmo",
    ])
      await b
        .getByRole("button", { name: label + " 5 estrelas", exact: true })
        .click();
    await b.getByRole("button", { name: "Confirmar avaliação" }).click();
    await expect(b.getByText("Sua avaliação foi registrada.")).toBeVisible();
    await b.getByRole("button", { name: "Amei", exact: true }).click();
    await expect(a.locator(".mobile-live-score")).toContainText("99.5", {
      timeout: 10000,
    });
    await a.getByRole("button", { name: "Encerrar música" }).click();
    await page.getByRole("button", { name: "Mostrar resultado agora" }).click();
    for (const p of [page, a, b]) {
      await expect(p.locator(".mobile-result")).toContainText("99.5", {
        timeout: 10000,
      });
      await expect(p.locator(".mobile-ranking")).toContainText("Cantora A");
    }
    await expect(
      page.getByRole("button", { name: "Preparar Cantor B" }),
    ).toBeVisible();
    const overflow = await a.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: innerWidth,
      elements: Array.from(document.querySelectorAll("main *"))
        .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
        .slice(0, 6)
        .map((el) => el.className),
    }));
    expect(overflow.width, JSON.stringify(overflow)).toBeLessThanOrEqual(
      overflow.viewport,
    );
    await a.reload();
    await expect(a.locator(".mobile-result")).toContainText("99.5", {
      timeout: 10000,
    });
  } finally {
    await ca.close();
    await cb.close();
  }
});

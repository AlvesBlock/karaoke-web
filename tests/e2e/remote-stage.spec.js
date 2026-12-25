import { test, expect } from "@playwright/test";
import { createRemoteStageHandler } from "../../server/remote-stage.mjs";
import { createRoomHandler } from "../../server/room-service.mjs";
import { MemoryStore } from "../fixtures/memory-store.js";
test("Smart TV e celular em contextos separados: QR sem rolagem, vídeo em tela inteira, bloqueio de autoplay, fim natural, pódio e desconexão", async ({
  browser,
}, testInfo) => {
  test.setTimeout(120000);
  const phone = await browser.newContext(),
    tv = await browser.newContext({ viewport: { width: 1280, height: 720 } }),
    guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Simulate a TV browser without native fullscreen support. The CSS layout
  // must still fill the available viewport after a rejected request.
  await tv.addInitScript(() => {
    Element.prototype.requestFullscreen = () => {
      window.__fullscreenRequested = true;
      return Promise.reject(new Error("Fullscreen unavailable"));
    };
    window.__effectStarts = 0;
    window.__effectBuffers = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__effectStarts++;
      window.__effectBuffers.push({ channels: this.buffer.numberOfChannels, duration: this.buffer.duration });
      return start.apply(this, args);
    };
  });
  const handler = createRemoteStageHandler({ store: new MemoryStore() });
  const roomHandler = createRoomHandler({ store: new MemoryStore() });
  for (const ctx of [phone, tv, guest]) {
    await ctx.route("**/.netlify/functions/rooms", async (route) => {
      const req = route.request();
      const response = await roomHandler(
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
          songs: [{ id: "fakeVideo01", title: "Faixa fictícia" }, { id: "fakeVideo02", title: "Próxima música de teste com título comprido para a lateral" }],
          truncated: false,
        },
      }),
    );
    await ctx.route("https://www.youtube.com/iframe_api", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `
    window.YT={Player:class {constructor(el,o){this.o=o;this.el=el;el.dataset.testPlayer="true";window.__finishMock=()=>o.events.onStateChange({data:0,target:this});setTimeout(()=>o.events.onReady({target:this}),0)}cueVideoById(){}setVolume(v){this.el.dataset.volume=v}getCurrentTime(){return 20}getDuration(){return 180}playVideo(){if(!this.attempted){this.attempted=true;this.o.events.onAutoplayBlocked();return}this.o.events.onStateChange({data:1,target:this})}pauseVideo(){this.o.events.onStateChange({data:2,target:this})}stopVideo(){this.o.events.onStateChange({data:2,target:this})}seekTo(){}destroy(){}}};window.onYouTubeIframeAPIReady();`,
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
  expect(await screen.evaluate(() => window.__fullscreenRequested)).toBe(true);
  for (const viewport of [
    { width: 960, height: 540 },
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
    { width: 3840, height: 2160 },
  ]) {
    await screen.setViewportSize(viewport);
    const qrBox = await screen
      .getByAltText("QR Code de pareamento da Smart TV")
      .boundingBox();
    const buttonBox = await screen
      .getByRole("button", { name: "Novo pareamento" })
      .boundingBox();
    expect(qrBox.y + qrBox.height).toBeLessThanOrEqual(viewport.height);
    expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(viewport.height);
    expect(
      await screen.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(viewport.height);
    expect(
      await screen.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width);
  }
  await screen.setViewportSize({ width: 1280, height: 720 });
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
  await page.getByRole("button", { name: "Adicionar cantor", exact: true }).first().click();
  await page.getByLabel("Nome do cantor").fill("Próxima cantora");
  await page.getByRole("combobox", { name: "Música", exact: true }).selectOption("fakeVideo02");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  await page.getByRole("button", { name: "Preparar próximo" }).click();
  await expect(page.getByText("Vídeo na TV")).toBeVisible();
  await expect(screen.locator("[data-test-player]")).toBeVisible();
  await expect(page.locator("[data-test-player]")).toHaveCount(0);
  await expect(
    page.getByText("Análise do ambiente", {
      exact: false,
    }),
  ).toBeVisible();
  // Synthetic single tone: verifies opt-in local capture, no downloaded track.
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext(),
          oscillator = ctx.createOscillator(),
          gain = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        oscillator.frequency.value = 440;
        gain.gain.value = 0;
        oscillator.connect(gain).connect(out);
        oscillator.start();
        await ctx.resume();
        window.__environmentGain = gain;
        window.__environmentStream = out.stream;
        return out.stream;
      },
    });
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [],
    });
  });
  await page
    .getByRole("button", { name: "Ativar microfone do celular" })
    .click();
  await page.getByRole("button", { name: "Calibrar silêncio" }).click();
  await expect(page.getByText(/Calibrado · limiar/)).toBeVisible({
    timeout: 6000,
  });
  const play = page.getByRole("button", { name: "Reproduzir", exact: true });
  await expect(play).toBeEnabled({ timeout: 12000 });
  await play.click();
  await expect(screen.getByRole("alert")).toContainText(
    "A reprodução automática foi bloqueada",
    { timeout: 10000 },
  );
  // A click on the TV remains possible when remote autoplay is rejected.
  await screen.getByRole("button", { name: "Reproduzir", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pausar", exact: true }),
  ).toBeVisible({ timeout: 10000 });
  await expect(screen.locator(".tv-player-actions")).toHaveCount(0);
  await expect(screen.locator(".screen-header")).not.toBeVisible();
  await expect(screen.locator(".screen-footer")).not.toBeVisible();
  for (const viewport of [
    { width: 960, height: 540 },
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
    { width: 3840, height: 2160 },
  ]) {
    await screen.setViewportSize(viewport);
    const box = await screen.locator("[data-test-player]").boundingBox();
    expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
    const rail = await screen.locator(".tv-stage-rail").boundingBox();
    expect(box.width + rail.width).toBeCloseTo(viewport.width, 0);
    expect(box.x + box.width).toBeLessThanOrEqual(rail.x + 1);
    await expect(screen.locator(".tv-now")).toContainText("Cantor remoto");
    await expect(screen.locator(".tv-now")).toContainText("Faixa fictícia");
    await expect(screen.locator(".tv-next-up")).toContainText("Próxima cantora");
    await expect(screen.locator(".tv-next-up")).toContainText("Próxima música de teste");
    expect(box.height).toBeCloseTo(viewport.height, 0);
    expect(
      await screen.evaluate(() => document.documentElement.scrollHeight),
    ).toBeLessThanOrEqual(viewport.height);
    expect(
      await screen.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport.width);
  }
  await screen.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    window.__environmentGain.gain.value = 0.2;
  });
  await expect(page.getByText("Lá4", { exact: true })).toBeVisible({
    timeout: 8000,
  });
  await expect(page.getByText(/Nenhuma pontuação é inventada/)).toBeVisible();
  await page.getByRole("button", { name: "Ativar votação na TV" }).click();
  await expect(screen.getByAltText("QR Code para votar e reagir")).toBeVisible({
    timeout: 15000,
  });
  for (const viewport of [
    { width: 960, height: 540 },
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
    { width: 3840, height: 2160 },
  ]) {
    await screen.setViewportSize(viewport);
    const videoBox = await screen.locator("[data-test-player]").boundingBox();
    const voteBox = await screen.locator(".tv-stage-rail").boundingBox();
    const qrBox = await screen.getByAltText("QR Code para votar e reagir").boundingBox();
    const now = await screen.locator(".tv-now").boundingBox();
    const next = await screen.locator(".tv-next-up").boundingBox();
    const reactions = await screen.locator(".tv-reactions").boundingBox();
    const sound = await screen.locator(".tv-sound-button").boundingBox();
    expect(videoBox.x + videoBox.width).toBeLessThanOrEqual(voteBox.x + 1);
    expect(qrBox.y).toBeGreaterThanOrEqual(now.y + now.height - 1);
    expect(qrBox.height).toBeGreaterThanOrEqual(viewport.height * 0.19);
    expect(qrBox.width).toBeCloseTo(qrBox.height, 0);
    expect(reactions.y + reactions.height).toBeLessThanOrEqual(next.y + 1);
    expect(sound.y + sound.height).toBeLessThanOrEqual(viewport.height);
    expect(await screen.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(viewport.height);
  }
  await screen.setViewportSize({ width: 1280, height: 720 });
  const audience = await guest.newPage();
  await audience.goto(
    await screen
      .getByRole("link", { name: "Abrir votação pelo celular" })
      .getAttribute("href"),
  );
  await audience.getByLabel("Seu nome").fill("Convidado");
  await audience.getByRole("checkbox").check();
  await audience.getByRole("button", { name: "Entrar na sala" }).click();
  await audience.getByRole("button", { name: "Amei", exact: true }).click();
  await expect(audience.getByText("Reação enviada ao palco!")).toBeVisible();
  await expect(screen.locator(".tv-reaction")).toContainText("❤️", {
    timeout: 10000,
  });
  await screen.screenshot({ path: testInfo.outputPath("tv-painel.png") });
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
  await page.getByRole("button", { name: "Reproduzir", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pausar", exact: true }),
  ).toBeVisible({ timeout: 10000 });
  await screen.evaluate(() => window.__finishMock());
  await expect(screen.getByText("APRESENTAÇÃO CONCLUÍDA")).toBeVisible({
    timeout: 10000,
  });
  await expect(screen.locator("[data-test-player]")).not.toBeVisible();
  await expect(screen.locator(".screen-header")).not.toBeVisible();
  await expect(screen.getByAltText("QR Code para votar e reagir")).toBeVisible();
  await expect(screen.locator(".tv-stage-rail")).toContainText("ÚLTIMOS VOTOS");
  // End event opens evaluation on the mobile host; the TV remains on the event panel.
  await expect(page.getByLabel("Nota manual (opcional, 0–100)")).toBeVisible({
    timeout: 10000,
  });
  await expect(
    screen.getByText("Aguardando avaliação pelo anfitrião."),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      window.__environmentStream
        .getTracks()
        .every((t) => t.readyState === "ended"),
    ),
  ).toBe(true);
  // No votes or valid melody reference: score comes exclusively from actual reactions.
  await expect(screen.getByRole("button", { name: "Efeitos sonoros ligados", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(screen.locator(".tv-result")).toHaveAttribute("data-phase", "counting", { timeout: 10000 });
  await expect(screen.getByText("Revelando a sua nota…")).toBeVisible();
  await expect(screen.locator(".tv-result")).toHaveAttribute("data-phase", "revealed", { timeout: 10000 });
  await expect(screen.locator(".result-score")).toContainText("95", {
    timeout: 12000,
  });
  await expect(screen.getByText("Interação · 95 pts")).toBeVisible();
  await expect(screen.locator(".result-champion")).toBeVisible();
  await expect(screen.getByText("Espetacular!")).toBeVisible();
  await expect(screen.getByText("Você brilhou no palco!", { exact: false })).toBeVisible();
  await expect(screen.locator(".result-confetti i")).toHaveCount(48);
  await expect.poll(() => screen.evaluate(() => window.__effectStarts)).toBe(2);
  const buffers = await screen.evaluate(() => window.__effectBuffers);
  expect(buffers[0].channels).toBe(2);
  expect(buffers[0].duration).toBeGreaterThanOrEqual(2.7);
  expect(buffers[1].channels).toBe(2);
  expect(buffers[1].duration).toBeGreaterThanOrEqual(4.4);
  for (const viewport of [{width: 960,height: 540},{width:1280,height:720},{width:1920,height:1080}]) {
    await screen.setViewportSize(viewport);
    const hero = await screen.locator(".result-hero").boundingBox();
    const summary = await screen.locator(".result-summary").boundingBox();
    expect(hero.y).toBeGreaterThanOrEqual(0);
    expect(hero.y + hero.height).toBeLessThanOrEqual(viewport.height);
    expect(summary.y + summary.height).toBeLessThanOrEqual(viewport.height);
    expect(hero.x + hero.width).toBeLessThanOrEqual(summary.x + 1);
  }
  await screen.setViewportSize({width:1280,height:720});
  await screen.screenshot({ path: testInfo.outputPath("tv-resultado.png") });
  const entry = await page.evaluate(
    () => JSON.parse(localStorage.getItem("karaoke-star:v2")).entries[0],
  );
  expect(entry.scoreSource).toBe("interactive");
  expect(entry.interactive.reactions.count).toBe(1);
  expect(entry.interactive.ambient).toBeNull();
  await expect(screen.locator("[data-test-player]")).toHaveCount(0, {
    timeout: 10000,
  });
  await page.getByRole("button", { name: "Exibir pódio" }).click();
  await expect(
    screen.getByRole("heading", { name: "Resultado da rodada" }),
  ).toBeVisible({ timeout: 10000 });
  await expect(screen.getByText("95 pts")).toBeVisible();
  expect(await screen.evaluate(() => window.__effectStarts)).toBe(2);
  // Second performance: no votes, reference, or reactions. Automatic completion
  // still reveals the participation score and both recorded CDN effects.
  await screen.getByRole("button", { name: "Efeitos sonoros ligados", exact: true }).click();
  await expect(screen.getByRole("button", { name: "Ativar efeitos sonoros", exact: true })).toBeVisible();
  await screen.getByRole("button", { name: "Ativar efeitos sonoros", exact: true }).click();
  await expect(screen.getByRole("button", { name: "Efeitos sonoros ligados", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Preparar próximo", exact: true }).click();
  await expect(screen.locator(".tv-now")).toContainText("Próxima cantora");
  await expect(screen.getByAltText("QR Code para votar e reagir")).toBeVisible({ timeout: 15000 });
  await expect(screen.locator("[data-test-player]")).toBeVisible();
  await screen.evaluate(() => window.__finishMock());
  await expect(screen.getByText("APRESENTAÇÃO CONCLUÍDA")).toBeVisible();
  await expect(page.getByText(/Apuração em/)).toBeVisible({ timeout: 10000 });
  await expect(screen.locator(".tv-result")).toHaveAttribute("data-phase", "counting", { timeout: 25000 });
  await expect(screen.locator(".tv-result")).toHaveAttribute("data-phase", "revealed", { timeout: 10000 });
  await expect(screen.locator(".result-score")).toContainText("75");
  await expect(screen.getByText("Valeu pelo show!")).toBeVisible();
  await expect(screen.getByText("Pontos por participação · sem medição vocal")).toBeVisible();
  await expect(screen.locator(".result-rank-source")).toHaveText("Participação");
  await expect.poll(() => screen.evaluate(() => window.__effectStarts)).toBe(4);
  const secondEntry = await page.evaluate(() => JSON.parse(localStorage.getItem("karaoke-star:v2")).entries[1]);
  expect(secondEntry.score).toBe(75);
  expect(secondEntry.scoreSource).toBe("participation");
  await screen.screenshot({ path: testInfo.outputPath("tv-participacao.png") });
  await page.getByRole("button", { name: "Desconectar TV" }).click();
  await expect(
    screen.getByRole("heading", { name: "Conectar Smart TV" }),
  ).toBeVisible({ timeout: 10000 });
  await phone.close();
  await tv.close();
  await guest.close();
});

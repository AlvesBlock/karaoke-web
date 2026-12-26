import { test, expect } from "@playwright/test";
import midiPackage from "@tonejs/midi";
const { Midi } = midiPackage;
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
  await page.route("https://www.googleapis.com/youtube/v3/videos?*", (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: "fakeVideo01",
            snippet: { title: "Faixa simulada do repertório anterior" },
            status: { privacyStatus: "public", embeddable: true },
          },
        ],
      },
    }),
  );
  // Reset before the new document initializes, avoiding a race with the first sync.
  await page.addInitScript(() => localStorage.removeItem("karaoke-star:library:v1"));
  await page.reload();
  await page.getByRole("button", { name: "Repertório", exact: true }).click();
  await expect(
    page.getByText("Faixa simulada do repertório anterior", { exact: true }),
  ).toBeVisible();
});

test("referência autorizada persistida, voz sintética isolada e nota técnica real", async ({
  page,
}) => {
  // A single isolated tone for a synthetic exercise; no song or external audio.
  await page.unroute("https://www.youtube.com/iframe_api");
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.YT={Player:class {
      constructor(el,opts){this.opts=opts;this.t=0;this.started=0;setTimeout(()=>opts.events.onReady({target:this}),0)}
      cueVideoById(){} setVolume(){} getCurrentTime(){return this.started?(performance.now()-this.started)/1000+this.t:this.t} getDuration(){return 8}
      playVideo(){this.started=performance.now();this.opts.events.onStateChange({data:1,target:this})}
      pauseVideo(){this.t=this.getCurrentTime();this.started=0;this.opts.events.onStateChange({data:2,target:this})}
      stopVideo(){this.pauseVideo();this.t=0} seekTo(){this.t=0;this.started=0} destroy(){}
    }};window.onYouTubeIframeAPIReady();`,
    }),
  );
  await page.getByText("Referências melódicas (0)", { exact: true }).click();
  await page.getByLabel("Vídeo de referência (ID ou URL)").fill("fakeVideo01");
  await page.getByLabel("Arquivo melódico (JSON ou MIDI)").setInputFiles({
    name: "exercicio.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        videoId: "fakeVideo01",
        notes: [{ start: 0, end: 4, midi: 69 }],
      }),
    ),
  });
  await page
    .getByLabel("Tenho autorização para utilizar a referência.")
    .check();
  await page.getByRole("button", { name: "Vincular referência" }).click();
  await expect(
    page.getByText("Referência local vinculada ao vídeo fakeVideo01."),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Referências melódicas (1)", { exact: true }),
  ).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext();
        const oscillator = ctx.createOscillator(),
          gain = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        oscillator.frequency.value = 440;
        gain.gain.value = 0;
        oscillator.connect(gain).connect(out);
        oscillator.start();
        await ctx.resume();
        (window as any).__exerciseGain = gain;
        return out.stream;
      },
    });
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      value: async () => [],
    });
  });
  await page.getByRole("button", { name: "Testar microfone" }).click();
  await page.getByRole("button", { name: "Calibrar silêncio" }).click();
  await expect(page.getByText(/Calibrado · limiar/)).toBeVisible({
    timeout: 6000,
  });
  await page
    .getByRole("button", { name: "Adicionar cantor", exact: true })
    .first()
    .click();
  await page.getByLabel("Nome do cantor").fill("Exercício");
  await page
    .getByRole("combobox", { name: "Música", exact: true })
    .selectOption("fakeVideo01");
  await page.getByRole("button", { name: "Salvar apresentação" }).click();
  await page.getByRole("button", { name: "Preparar próximo" }).click();
  await expect(
    page.getByText("Referência melódica vinculada", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Nota técnica indisponível: aguardando/),
  ).toBeVisible();
  await page.evaluate(() => {
    (window as any).__exerciseGain.gain.value = 0.2;
  });
  await page.getByRole("button", { name: "Reproduzir", exact: true }).click();
  await expect(page.getByText(/Nota técnica disponível:/)).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("button", { name: "Pausar" }).click();
  await page.getByRole("button", { name: "Encerrar apresentação" }).click();
  await page.getByLabel("Modo de pontuação técnica").selectOption("technical");
  await page.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(
    page.getByText(/Concluída · \d+(\.\d+)? pts \(técnica\)/),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(/Concluída · \d+(\.\d+)? pts \(técnica\)/),
  ).toBeVisible();
});

test("MIDI monofônico autorizado é importado e painel permanece responsivo", async ({
  page,
}) => {
  const midi = new Midi();
  midi.addTrack().addNote({ midi: 69, time: 0, duration: 4 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Referências melódicas (0)", { exact: true }).click();
  await page.getByLabel("Vídeo de referência (ID ou URL)").fill("fakeVideo01");
  await page.getByLabel("Arquivo melódico (JSON ou MIDI)").setInputFiles({
    name: "exercicio.mid",
    mimeType: "audio/midi",
    buffer: Buffer.from(midi.toArray()),
  });
  await expect(page.getByLabel("Faixa melódica vocal")).toBeVisible();
  await page
    .getByLabel("Tenho autorização para utilizar a referência.")
    .check();
  await page.getByRole("button", { name: "Vincular referência" }).click();
  await expect(
    page.getByText("Referência local vinculada ao vídeo fakeVideo01."),
  ).toBeVisible();
  await expect(page.getByText("fakeVideo01 · 1 notas · 0 ms")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.reload();
  await expect(
    page.getByText("Referências melódicas (1)", { exact: true }),
  ).toBeVisible();
});

import { test, expect } from "@playwright/test";
test("Arena: critérios fixos, empate, conquistas, telão, arquivo e mobile", async ({
  page,
  context,
}) => {
  await context.route("**/.netlify/functions/catalog", (r) =>
    r.fulfill({
      json: {
        songs: [{ id: "fakeVideo01", title: "Exercício fictício" }],
        truncated: false,
      },
    }),
  );
  await context.route("https://www.youtube.com/iframe_api", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `window.YT={Player:class {constructor(el,o){this.o=o;setTimeout(()=>o.events.onReady({target:this}),0)}cueVideoById(){}setVolume(){}getCurrentTime(){return 0}getDuration(){return 4}pauseVideo(){}stopVideo(){}destroy(){}}};window.onYouTubeIframeAPIReady();`,
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Arena", exact: true }).click();
  await page.getByRole("radio", { name: /Modo competição/ }).check();
  await page.getByLabel("Modalidade da competição").selectOption("manual");
  await page.getByRole("button", { name: "Salvar regras da rodada" }).click();
  await expect(page.getByText("Regras da rodada salvas.")).toBeVisible();
  await page.getByRole("button", { name: "Estúdio", exact: true }).click();
  for (const singer of ["Cantor Alfa", "Cantor Beta", "Cantor Gama"]) {
    await page
      .getByRole("button", { name: "Adicionar cantor", exact: true })
      .first()
      .click();
    await page.getByLabel("Nome do cantor").fill(singer);
    await page
      .getByRole("combobox", { name: "Música", exact: true })
      .selectOption("fakeVideo01");
    await page.getByRole("button", { name: "Salvar apresentação" }).click();
  }
  await page.getByRole("button", { name: "Preparar próximo" }).click();
  await page.getByRole("button", { name: "Devolver à fila" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Arena", exact: true }).click();
  await expect(page.getByText("Bloqueadas", { exact: true })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Modo livre/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Estúdio", exact: true }).click();
  for (const score of ["94", "94", ""]) {
    await page.getByRole("button", { name: "Preparar próximo" }).click();
    await page.getByRole("button", { name: "Encerrar apresentação" }).click();
    if (score)
      await page.getByLabel("Nota manual (opcional, 0–100)").fill(score);
    await page.getByRole("button", { name: "Concluir", exact: true }).click();
  }
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Abrir telão", exact: true }).click();
  const screen = await popup;
  await expect(page.getByText("Conectado · áudio no telão")).toBeVisible();
  await page.getByRole("button", { name: "Arena", exact: true }).click();
  await expect(page.locator(".arena-entry")).toHaveCount(2);
  await expect(page.locator(".arena-entry .arena-place strong")).toHaveText([
    "1º",
    "1º",
  ]);
  await expect(page.locator(".arena-awards")).toHaveCount(2);
  await expect(page.locator(".arena-excluded-entry")).toContainText(
    "Cantor Gama",
  );
  await expect(page.getByText(/Empate na primeira posição/)).toBeVisible();
  await page
    .getByRole("button", { name: "Exibir classificação no telão" })
    .click();
  await expect(
    screen.getByRole("heading", { name: "Classificação da competição" }),
  ).toBeVisible();
  await expect(screen.getByText(/Competição · Manual · Parcial/)).toBeVisible();
  await expect(screen.locator(".podium-place")).toHaveCount(2);
  await expect(screen.locator(".podium-place .place-number")).toHaveText([
    "1º",
    "1º",
  ]);
  await page.getByRole("button", { name: "Estúdio", exact: true }).click();
  await page.getByRole("button", { name: "Encerrar rodada" }).click();
  await page.getByRole("button", { name: "Arquivar rodada" }).click();
  await expect(screen.getByText(/Competição · Manual · Final/)).toBeVisible();
  await expect(page.getByText(/Maior nota · empate/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Arena", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: /Modo competição/ }),
  ).toBeChecked();
  await page
    .getByRole("combobox", { name: "Rodada", exact: true })
    .selectOption({ label: "Rodada 1" });
  await expect(page.locator(".arena-entry")).toHaveCount(2);
  await expect(page.getByText("Final", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await screen.close();
});

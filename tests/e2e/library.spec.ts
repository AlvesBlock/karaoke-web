import { test, expect } from "@playwright/test";
const a = {
  id: "fakeVideo01",
  title: "Canção fictícia",
  channel: "Canal de teste",
};
const b = {
  id: "fakeVideo02",
  title: "Exercício de pagode",
  channel: "Canal de teste",
};
const c = {
  id: "fakeVideo03",
  title: "Faixa por link",
  channel: "Canal de teste",
};
const d = {
  id: "fakeVideo04",
  title: "Faixa de pesquisa",
  channel: "Canal de teste",
};
test("biblioteca híbrida: fontes, deduplicação, favoritos, lista, busca, vídeo autorizado e persistência", async ({
  page,
}) => {
  await page.route("**/.netlify/functions/catalog**", (route) => {
    const p = new URL(route.request().url()).searchParams;
    const songs = p.has("playlistId")
      ? [a, b]
      : p.has("videoIds")
        ? [a, b, c, d].filter((s) =>
            p.get("videoIds")?.split(",").includes(s.id),
          )
        : p.has("q")
          ? [d]
          : [a];
    return route.fulfill({ json: { songs, truncated: false, unavailable: 0 } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Repertório", exact: true }).click();
  await expect(page.getByText(a.title, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Gerenciar repertório" }).click();
  await page.getByLabel("Nome da playlist").fill("Pagode teste");
  await page
    .getByLabel("URL ou ID da playlist")
    .fill("https://www.youtube.com/playlist?list=PLFakeTest12345");
  await page
    .getByRole("combobox", { name: "Categoria", exact: true })
    .selectOption("Pagode");
  await page.getByRole("button", { name: "Adicionar playlist" }).click();
  await expect(
    page.getByText("2 disponíveis · 0 indisponíveis", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Voltar ao repertório" }).click();
  await expect(page.locator(".library-track")).toHaveCount(2);
  await page.getByRole("button", { name: "Favoritar " + b.title }).click();
  await page.getByRole("button", { name: /Favoritas 1/ }).click();
  await expect(page.locator(".library-track")).toHaveCount(1);
  await page.getByRole("button", { name: "Gerenciar repertório" }).click();
  await page.getByLabel("Nome da lista").fill("Festa");
  await page.getByRole("button", { name: "Criar lista" }).click();
  await page.getByLabel("Fonte ou lista").selectOption("all");
  await page.getByRole("button", { name: "Organizar " + b.title }).click();
  await page.getByRole("checkbox", { name: "Festa", exact: true }).check();
  await page.getByLabel("Gênero da música").selectOption("Samba");
  await page.getByLabel("Fonte ou lista").selectOption({ label: "Festa" });
  await expect(page.locator(".library-track")).toHaveCount(1);
  await expect(page.locator(".library-track")).toContainText("Samba");
  await page.getByLabel("Fonte ou lista").selectOption("all");
  await page.getByLabel("Buscar no repertório").fill("cancao");
  await expect(page.locator(".library-track")).toHaveCount(1);
  await expect(page.getByText(a.title, { exact: true })).toBeVisible();
  await page.getByLabel("Buscar no repertório").fill("faixa externa");
  await page.getByRole("button", { name: "Buscar no YouTube" }).click();
  await expect(page.getByText(d.title, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Salvar autorizado" }).click();
  await page.getByRole("button", { name: "Gerenciar repertório" }).click();
  await page.getByLabel("URL ou ID do vídeo").fill(c.id);
  await page
    .getByRole("checkbox", { name: /Confirmo que tenho autorização/ })
    .check();
  await page.getByRole("button", { name: "Salvar no repertório" }).click();
  await page.getByLabel("Buscar no repertório").clear();
  await expect(page.getByText(c.title, { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Repertório", exact: true }).click();
  await expect(page.locator(".library-track")).toHaveCount(4);
  await page.getByLabel("Fonte ou lista").selectOption({ label: "Festa" });
  await expect(page.locator(".library-track")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Remover favorito " + b.title }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

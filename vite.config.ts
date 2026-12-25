import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
export default defineConfig({
  plugins: [
    vue(),
    {
      name: "karaoke-pwa",
      transformIndexHtml: () => [
        {
          tag: "link",
          attrs: { rel: "manifest", href: "/manifest.webmanifest" },
          injectTo: "head",
        },
        {
          tag: "link",
          attrs: { rel: "apple-touch-icon", href: "/icon-192.png" },
          injectTo: "head",
        },
      ],
      closeBundle() {
        const assets = readdirSync("dist/assets")
          .filter((f) => /\.(js|css)$/.test(f))
          .map((f) => "/assets/" + f);
        const paths = [
          "/",
          "/manifest.webmanifest",
          "/icon-192.png",
          "/icon-512.png",
          "/favicon.svg",
          ...assets,
        ];
        const version = createHash("sha256")
          .update(assets.join("|"))
          .update(readFileSync("dist/index.html"))
          .update(readFileSync("scripts/sw.template.js"))
          .digest("hex")
          .slice(0, 16);
        writeFileSync(
          "dist/sw.js",
          readFileSync("scripts/sw.template.js", "utf8")
            .replace("__CACHE__", JSON.stringify("karaoke-shell-" + version))
            .replace("__PATHS__", JSON.stringify(paths)),
        );
      },
    },
  ],
});

import { describe, expect, it } from "vitest";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { check } from "../scripts/harness-check.mjs";

const root = resolve(import.meta.dirname, "..");
function fixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), "karaoke-harness-"));
  try {
    for (const p of [
      "docs",
      "src",
      "server",
      "netlify",
      "tests",
      "AGENTS.md",
      "package.json",
    ])
      cpSync(join(root, p), join(dir, p), { recursive: true });
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
describe("harness repository guardrails", () => {
  it("accepts the checked-in baseline", () => expect(check(root)).toEqual([]));
  it("rejects an unregistered test and a new domain-to-UI import", () =>
    fixture((dir) => {
      writeFileSync(join(dir, "tests/unregistered.test.js"), "");
      writeFileSync(
        join(dir, "src/domain/invalid.ts"),
        'import App from "../App.vue";',
      );
      expect(check(dir)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Unit test not registered"),
          expect.stringContaining("Layer violation"),
        ]),
      );
    }));
  it("rejects broken docs, missing specs and dependency cycles", () =>
    fixture((dir) => {
      const file = join(dir, "docs/harness/backlog.json");
      const data = JSON.parse(readFileSync(file, "utf8"));
      data.features[0].dependsOn = ["SEC-01"];
      data.features[0].spec = "specs/OTHER-01.md";
      writeFileSync(file, JSON.stringify(data));
      writeFileSync(join(dir, "docs/harness/new.md"), "[missing](absent.md)");
      expect(check(dir)).toEqual(
        expect.arrayContaining([
          expect.stringContaining("Missing or invalid feature spec"),
          expect.stringContaining("dependency cycle"),
          expect.stringContaining("Broken link"),
        ]),
      );
    }));
});

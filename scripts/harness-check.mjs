// No network, secrets, build or write operations. Existing exceptions are ratchets,
// not permission to bypass boundaries in new code.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const allowedEdges = new Set([
  "src/domain/library.ts -> src/services/catalog",
  "src/domain/ambient.ts -> src/services/stage",
]);
const sizeLimits = {
  "src/App.vue": 1917,
  "src/MobileApp.vue": 1193,
  "src/style.css": 4070,
};
const statuses = new Set(["draft", "ready", "in_progress", "done", "blocked"]);
const norm = (path) => path.replaceAll("\\", "/");
const source = /\.(?:[cm]?[jt]s|tsx|jsx)$/;
function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(join(dir, e.name))
      : e.isFile()
        ? [join(dir, e.name)]
        : [],
  );
}
export function check(root = rootDir) {
  const errors = [],
    fail = (message) => errors.push(message);
  const read = (p) => readFileSync(resolve(root, p), "utf8");
  const exists = (p) => existsSync(resolve(root, p));
  const required = [
    "docs/README.md",
    "docs/evolucao-produto.md",
    "docs/harness/README.md",
    "docs/harness/arquitetura.md",
    "docs/harness/quality-gates.md",
    "docs/harness/decisoes.md",
    "docs/harness/spec-template.md",
    "docs/harness/backlog.json",
    "AGENTS.md",
    "package.json",
  ];
  for (const p of required) if (!exists(p)) fail("Missing: " + p);
  if (errors.length) return errors;

  // Only validate relative local links in the live documentation (historic
  // phase records are preserved as-is).
  for (const file of [
    resolve(root, "docs/README.md"),
    resolve(root, "docs/evolucao-produto.md"),
    ...walk(resolve(root, "docs/harness")).filter((p) => p.endsWith(".md")),
  ]) {
    for (const m of readFileSync(file, "utf8").matchAll(/\]\(([^)\s]+)\)/g)) {
      const url = m[1].split("#")[0];
      if (!url || /^[a-z]+:|^\/\//i.test(url)) continue;
      if (!existsSync(resolve(dirname(file), url)))
        fail("Broken link: " + norm(relative(root, file)) + " -> " + url);
    }
  }

  let backlog, pkg;
  try {
    backlog = JSON.parse(read("docs/harness/backlog.json"));
    pkg = JSON.parse(read("package.json"));
  } catch {
    fail("Invalid backlog/package JSON");
    return errors;
  }
  if (backlog.baseline !== pkg.version)
    fail("Backlog baseline must match package version");
  const features = Array.isArray(backlog.features) ? backlog.features : [];
  if (!features.length) fail("Backlog has no features");
  const ids = new Map();
  for (const f of features) {
    if (
      !f ||
      typeof f.id !== "string" ||
      !/^[A-Z]+-\d{2}$/.test(f.id) ||
      ids.has(f.id)
    ) {
      fail("Invalid or duplicate feature ID");
      continue;
    }
    ids.set(f.id, f);
    if (
      !statuses.has(f.status) ||
      !f.title ||
      !f.release ||
      !/^P[0-3]$/.test(f.priority) ||
      !Array.isArray(f.dependsOn)
    )
      fail("Invalid feature: " + f.id);
    if (["ready", "in_progress", "done"].includes(f.status) || f.spec) {
      if (
        typeof f.spec !== "string" ||
        !/^specs\/[A-Z]+-\d{2}\.md$/.test(f.spec) ||
        f.spec !== "specs/" + f.id + ".md" ||
        !exists("docs/harness/" + f.spec)
      )
        fail("Missing or invalid feature spec: " + f.id);
    }
    if (
      f.status === "done" &&
      (typeof f.evidence !== "string" || !f.evidence.trim())
    )
      fail("Completed feature needs recorded evidence: " + f.id);
  }
  const complete = new Set(),
    visiting = new Set();
  function visit(id) {
    if (complete.has(id)) return;
    if (visiting.has(id)) {
      fail("Feature dependency cycle: " + id);
      return;
    }
    const f = ids.get(id);
    if (!f) {
      fail("Unknown dependency: " + id);
      return;
    }
    visiting.add(id);
    for (const d of Array.isArray(f.dependsOn) ? f.dependsOn : []) visit(d);
    visiting.delete(id);
    complete.add(id);
  }
  for (const id of ids.keys()) visit(id);

  // Explicit scripts currently enumerate unit tests. Prevent silent omissions.
  const registered = new Set((pkg.scripts?.test ?? "").split(/\s+/));
  for (const file of walk(resolve(root, "tests"))) {
    const p = norm(relative(root, file));
    if (p.includes("/e2e/") || !/\.test\.[cm]?[jt]s$/.test(p)) continue;
    if (!registered.has(p)) fail("Unit test not registered in npm test: " + p);
  }
  for (const p of registered)
    if (p.startsWith("tests/") && !exists(p))
      fail("Registered test missing: " + p);

  const layers = [
    "src/domain",
    "src/services",
    "src/stores",
    "server",
    "netlify/functions",
  ];
  for (const layer of layers) {
    for (const file of walk(resolve(root, layer)).filter((p) =>
      source.test(p),
    )) {
      const p = norm(relative(root, file));
      const ast = ts.createSourceFile(
        file,
        readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
      );
      function checkImport(spec) {
        if (typeof spec !== "string") return;
        // Domain should be independent of UI, I/O and framework. Existing
        // two cross-layer dependencies are explicitly bounded above.
        if (layer === "src/domain" && !spec.startsWith(".")) {
          fail("Domain external import: " + p + " -> " + spec);
          return;
        }
        if (!spec.startsWith(".")) return;
        const target = norm(relative(root, resolve(dirname(file), spec)));
        const edge = p + " -> " + target.replace(/\.[cm]?[jt]s$/, "");
        const forbidden =
          (layer === "src/domain" && !target.startsWith("src/domain/")) ||
          (layer === "src/services" &&
            !(
              target.startsWith("src/domain/") ||
              target.startsWith("src/services/")
            )) ||
          (layer === "src/stores" &&
            !(
              target.startsWith("src/domain/") ||
              target.startsWith("src/services/") ||
              target.startsWith("src/stores/")
            )) ||
          ((layer === "server" || layer === "netlify/functions") &&
            target.startsWith("src/")) ||
          (layer === "server" && target.startsWith("netlify/"));
        if (forbidden && !allowedEdges.has(edge))
          fail("Layer violation: " + edge);
      }
      function inspect(node) {
        if (
          (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
          node.moduleSpecifier &&
          ts.isStringLiteralLike(node.moduleSpecifier)
        )
          checkImport(node.moduleSpecifier.text);
        if (
          ts.isCallExpression(node) &&
          (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            node.expression.getText(ast) === "require") &&
          node.arguments.length &&
          ts.isStringLiteralLike(node.arguments[0])
        )
          checkImport(node.arguments[0].text);
        ts.forEachChild(node, inspect);
      }
      inspect(ast);
    }
  }
  for (const [p, limit] of Object.entries(sizeLimits)) {
    if (!exists(p)) continue; // Refactoring/removal is permitted.
    const lines =
      read(p).split(/\r?\n/).length - 1 + Number(!/\n$/.test(read(p)));
    if (lines > limit)
      fail(
        "Size ratchet exceeded: " +
          p +
          " (" +
          lines +
          " > " +
          limit +
          "); extract a module or record an explicit decision",
      );
  }
  return errors;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const errors = check();
  if (errors.length) {
    for (const error of errors) console.error("[harness] " + error);
    process.exitCode = 1;
  } else
    console.log(
      "[harness] PASS: documentation, backlog, tests, boundaries and size ratchets",
    );
}

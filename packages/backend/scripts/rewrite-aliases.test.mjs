// Tests for the post-build alias rewriter (scripts/rewrite-aliases.mjs).
// Run via: node --test scripts/rewrite-aliases.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { relativeSpecifier, resolveAliasTarget, rewriteDist, rewriteSource } from "./rewrite-aliases.mjs";

/** Create a temp dist tree with the given relative files. */
function makeDist(files) {
  const root = mkdtempSync(path.join(tmpdir(), "rewrite-aliases-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

const cleanup = [];
after(() => {
  for (const dir of cleanup) rmSync(dir, { recursive: true, force: true });
});

function dist(files) {
  const root = makeDist(files);
  cleanup.push(root);
  return root;
}

const BASE_TREE = {
  "main.js": 'require("@/core/logger");\n',
  "core/logger.js": "module.exports = {};\n",
  "app/tokens.js": "module.exports = {};\n",
  "modules/chat/chat.routes.js": 'require("@/app/tokens");\n',
};

test("require() specifier is rewritten to a relative path", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "modules/chat/chat.routes.js");
  const out = rewriteSource('const x = require("@/core/logger");', importer, root);
  assert.equal(out, 'const x = require("../../core/logger");');
});

test("deeper nesting produces the correct number of ../ segments", () => {
  const root = dist({ "a/b/c/d.js": "", "app/tokens.js": "" });
  const importer = path.join(root, "a/b/c/d.js");
  const out = rewriteSource('require("@/app/tokens")', importer, root);
  assert.equal(out, 'require("../../../app/tokens")');
});

test("import ... from / export * from / export {...} from forms are rewritten", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "main.js");
  assert.equal(
    rewriteSource('import { logger } from "@/core/logger";', importer, root),
    'import { logger } from "./core/logger";',
  );
  assert.equal(
    rewriteSource('export * from "@/app/tokens";', importer, root),
    'export * from "./app/tokens";',
  );
  assert.equal(
    rewriteSource('export { Tokens } from "@/app/tokens";', importer, root),
    'export { Tokens } from "./app/tokens";',
  );
});

test("dynamic import() and side-effect import are rewritten", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "main.js");
  assert.equal(
    rewriteSource('const m = await import("@/app/tokens");', importer, root),
    'const m = await import("./app/tokens");',
  );
  assert.equal(rewriteSource('import "@/app/tokens";', importer, root), 'import "./app/tokens";');
});

test("package specifiers and plain relative specifiers are untouched", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "main.js");
  const src = [
    'require("@umechan/shared");',
    'require("@fastify/cors");',
    'import { x } from "./sibling";',
    'require("../rel");',
    'import { y } from "./sub/deep";',
  ].join("\n");
  assert.equal(rewriteSource(src, importer, root), src);
});

test("@/ occurrences outside specifier positions are untouched", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "main.js");
  const src = [
    'const s = "@/core/logger";',
    "// see @/core/logger for details",
    "const tpl = `path @/app/tokens here`;",
  ].join("\n");
  assert.equal(rewriteSource(src, importer, root), src);
});

test("directory (index.js) targets resolve", () => {
  const root = dist({ "plugins/index.js": "", "main.js": "" });
  const importer = path.join(root, "main.js");
  assert.equal(
    rewriteSource('require("@/plugins")', importer, root),
    'require("./plugins/index")',
  );
});

test("file target takes precedence over directory index", () => {
  const root = dist({ "u/format.js": "", "u/format/index.js": "", "main.js": "" });
  const importer = path.join(root, "main.js");
  assert.equal(rewriteSource('require("@/u/format")', importer, root), 'require("./u/format")');
});

test("unresolved specifier throws with a helpful message", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "main.js");
  assert.throws(
    () => rewriteSource('require("@/does/not/exist")', importer, root),
    (err) => err.message.includes("unresolved specifier") && err.message.includes("@/does/not/exist"),
  );
});

test("rewriting is idempotent", () => {
  const root = dist(BASE_TREE);
  const importer = path.join(root, "modules/chat/chat.routes.js");
  const once = rewriteSource('require("@/core/logger")', importer, root);
  const twice = rewriteSource(once, importer, root);
  assert.equal(once, twice);
});

test("resolveAliasTarget and relativeSpecifier behave as documented", () => {
  const root = dist(BASE_TREE);
  assert.equal(resolveAliasTarget("@/core/logger", root), path.join(root, "core/logger.js"));
  assert.equal(resolveAliasTarget("@/nope", root), null);
  assert.equal(
    relativeSpecifier(path.join(root, "a/b.js"), path.join(root, "core/logger.js")),
    "../core/logger",
  );
  assert.equal(
    relativeSpecifier(path.join(root, "core/logger.js"), path.join(root, "app/tokens.js")),
    "../app/tokens",
  );
});

const FLAT_MAP = { "@/": "", "@test/": "" };

test("rewriteDist rewrites all .js files in place and skips others", () => {
  const root = dist({
    ...BASE_TREE,
    "main.js.map": '{"sources":["../src/main.ts"]}',
    "notes.txt": "@/not/js",
  });
  const changed = rewriteDist(root, FLAT_MAP);
  assert.ok(changed >= 2); // main.js + chat.routes.js carry alias specifiers
  assert.equal(readFileSync(path.join(root, "main.js"), "utf8"), 'require("./core/logger");\n');
  assert.equal(
    readFileSync(path.join(root, "modules/chat/chat.routes.js"), "utf8"),
    'require("../../app/tokens");\n',
  );
  // Non-.js files are untouched.
  assert.ok(readFileSync(path.join(root, "main.js.map"), "utf8").includes("../src/main.ts"));
  assert.equal(readFileSync(path.join(root, "notes.txt"), "utf8"), "@/not/js");
  // Second run is a no-op.
  assert.equal(rewriteDist(root, FLAT_MAP), 0);
});

test("rewriteDist fails when dist does not exist", () => {
  assert.throws(() => rewriteDist(path.join(tmpdir(), "definitely-missing-dist")), /not found/);
});

test("rewriteDist reports every unresolved specifier before failing", () => {
  const root = dist({
    "a.js": 'require("@/missing-one");\nrequire("@/missing-two");\n',
  });
  assert.throws(
    () => rewriteDist(root),
    (err) => err.message.includes("@/missing-one") && err.message.includes("@/missing-two"),
  );
});

test("rewriteDist uses the production layout: @/ -> src/, @test/ -> test/", () => {
  // Mirrors the real dist tree (tsconfig rootDir "."): production code under
  // src/, compiled tests under test/.
  const root = dist({
    "src/core/logger.js": "module.exports = {};\n",
    "src/main.js": 'require("@/core/logger");\n',
    "test/support/db.js": "module.exports = {};\n",
    "test/modules/chat.routes.test.js":
      'require("@test/support/db");\nrequire("@/core/logger");\n',
  });
  const changed = rewriteDist(root); // default production alias map
  assert.equal(changed, 2);
  assert.equal(
    readFileSync(path.join(root, "src/main.js"), "utf8"),
    'require("./core/logger");\n',
  );
  assert.equal(
    readFileSync(path.join(root, "test/modules/chat.routes.test.js"), "utf8"),
    'require("../support/db");\nrequire("../../src/core/logger");\n',
  );
  assert.equal(rewriteDist(root), 0); // idempotent
});

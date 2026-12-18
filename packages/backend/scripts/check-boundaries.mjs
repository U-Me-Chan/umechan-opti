#!/usr/bin/env node
/**
 * Layer boundary check (zero-dep).
 *
 * ESLint's no-restricted-imports cannot match relative import specifiers
 * (paths/patterns only match bare module names), so the architectural
 * boundaries are enforced here instead:
 *
 *  1. repositories-are-private-to-core-db: nothing outside core/db may
 *     import core/db/repositories/* (resolve repositories via DI tokens,
 *     Tokens.*Repo). Imports inside core/db use "./repositories/x", which
 *     does not contain the "core/db/repositories/" segment, so they pass.
 *  2. test-support-is-tests-only: production code (non-*.test.ts) must
 *     never import from test-support/.
 *
 * Usage: node scripts/check-boundaries.mjs  (exit 1 on violations)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(packageRoot, "src");

const rules = [
  {
    name: "repositories-are-private-to-core-db",
    pattern: /(^|\/)core\/db\/repositories\//,
    message:
      "Repositories are private to core/db. Resolve them via DI tokens (Tokens.*Repo) instead of importing directly.",
    applies: () => true,
  },
  {
    name: "test-support-is-tests-only",
    pattern: /(^|\/)test-support\//,
    message: "test-support/ is for tests only; do not import it from production code.",
    applies: (relPath) => !relPath.endsWith(".test.ts"),
  },
];

/** Matches static imports (incl. `import type`), side-effect imports, dynamic import(). */
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g;

const walk = (dir) => {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else if (entry.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
};

const violations = [];
for (const file of walk(srcDir)) {
  const rel = path.relative(packageRoot, file).split(path.sep).join("/");
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(IMPORT_RE)) {
    const specifier = match[1];
    for (const rule of rules) {
      if (rule.applies(rel) && rule.pattern.test(specifier)) {
        violations.push(`${rel}: restricted import "${specifier}"\n    rule: ${rule.name}\n    ${rule.message}`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`check-boundaries: ${violations.length} violation(s):\n`);
  for (const v of violations) {
    console.error(`  ${v}`);
  }
  process.exit(1);
}

console.log("check-boundaries: OK");
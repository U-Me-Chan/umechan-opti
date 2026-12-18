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
 *  3. types-have-a-home: type declarations must live in *.types.ts files
 *     (or core/db/entities). Routes and services must not declare or
 *     export types; src/types/ must not exist (contracts live in
 *     sources/contracts/).
 *  4. no-parent-relative-imports: cross-directory imports must use the
 *     "@/" alias (tsconfig paths; rewritten in dist by
 *     scripts/rewrite-aliases.mjs). Same-directory "./x" imports are
 *     fine; any specifier containing "../" is not.
 *
 * Usage: node scripts/check-boundaries.mjs  (exit 1 on violations)
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
    // Rule 4: no parent-relative imports; use the "@/" alias instead.
    if (specifier.startsWith(".") && specifier.split("/").includes("..")) {
      violations.push(
        `${rel}: parent-relative import "${specifier}"\n    rule: no-parent-relative-imports\n` +
          '    Use the "@/" alias (e.g. "@/core/db/db.types") instead of "../" paths. Same-directory "./x" imports are fine.',
      );
    }
  }
}

/** Rule 3: type declarations must live in *.types.ts / entities files. */
// No type/interface declarations in routes or services at all — they
// import everything from the module's *.types.ts file.
const LOGIC_TYPE_DECL_RE = /^\s*(?:export\s+)?(?:declare\s+)?(?:type|interface)\s+[A-Z]/m;
const TYPES_MSG =
  "Types must live in a *.types.ts file (or core/db/entities). Move the declaration out of this logic file.";
if (existsSync(path.join(srcDir, "types"))) {
  violations.push(
    `src/types/: legacy directory\n    rule: types-have-a-home\n    Upstream API contracts live in sources/contracts/; delete src/types/.`,
  );
}
for (const file of walk(srcDir)) {
  const rel = path.relative(packageRoot, file).split(path.sep).join("/");
  const base = path.basename(file);
  const isTypesFile = base.endsWith(".types.ts") || base.endsWith(".d.ts");
  const isEntities = rel.includes("core/db/entities/");
  if (isTypesFile || isEntities) continue;
  const isRoute = base.endsWith(".routes.ts");
  const isService = /service/i.test(base) && !base.endsWith(".test.ts");
  if (!isRoute && !isService) continue;
  const source = readFileSync(file, "utf8");
  const lineNo = source.split("\n").findIndex((l) => LOGIC_TYPE_DECL_RE.test(l));
  if (lineNo !== -1) {
    const what = "declare types";
    violations.push(
      `${rel}:${lineNo + 1}: ${what}\n    rule: types-have-a-home\n    ${TYPES_MSG}`,
    );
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
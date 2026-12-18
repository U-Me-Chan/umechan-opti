#!/usr/bin/env node
// Post-build step for the "@" alias.
//
// tsconfig.json maps "@/*" -> "./src/*" for the TypeScript compiler and the
// editor, but plain `node` cannot resolve alias specifiers at runtime. This
// script walks `dist/` and rewrites every alias specifier into the equivalent
// extensionless relative path, matching what tsc emits for plain relative
// imports (Node CJS resolution then appends `.js` / resolves `index.js`).
//
// Handled specifier forms (static and dynamic):
//   require("@/x")          import("@/x")
//   import x from "@/x"     export * from "@/x"     export {a} from "@/x"
//   import "@/x"            (side-effect import)
//
// Deliberately NOT touched:
//   - package specifiers such as "@fastify/cors" or "@umechan/shared"
//     (the alias regex requires the literal "@/");
//   - plain relative specifiers ("./x", "../x");
//   - "@/" occurrences that are not in a specifier position (strings,
//     comments, template literals) — the regex only matches after
//     require(/import(/from/import.
//
// The script is idempotent: running it on already-rewritten output is a
// no-op. It exits non-zero if an alias specifier cannot be resolved against
// the dist tree, or if any "@/..." specifier survives the rewrite.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DIST_ROOT = path.join(BACKEND_ROOT, "dist");

// Specifier-position leads. Group 1 = the lead, group 2 = the quoted spec.
const ALIAS_REQUIRE_OR_DYNAMIC_IMPORT_RE = /((?:require|import)\(\s*)("@\/[^"]*")/g;
const ALIAS_FROM_OR_SIDE_EFFECT_RE = /((?:from|import)\s+)("@\/[^"]*")/g;
// Safety net: alias specifiers still in a specifier position after rewriting
// (i.e. a module form the rewriter does not know about). Plain strings or
// comments that happen to contain "@/..." are NOT specifiers and must not
// match this pattern.
const LEFTOVER_RE = /((?:require|import)\(\s*|(?:from|import)\s+)(["'])@\/[^"']*\2/;

/**
 * Resolve an alias specifier (e.g. "@core/logger") against the dist tree.
 * Returns the absolute target file path, or null when it cannot be resolved.
 */
export function resolveAliasTarget(specifier, distRoot) {
  const rel = specifier.slice("@/".length);
  const base = path.join(distRoot, rel);
  if (existsSync(base) && statSync(base).isFile()) return base;
  if (existsSync(`${base}.js`) && statSync(`${base}.js`).isFile()) return `${base}.js`;
  const indexJs = path.join(base, "index.js");
  if (existsSync(indexJs) && statSync(indexJs).isFile()) return indexJs;
  return null;
}

/** Relative, extensionless, POSIX-separator specifier from importer to target. */
export function relativeSpecifier(importerFile, targetFile) {
  let rel = path
    .relative(path.dirname(importerFile), targetFile)
    .split(path.sep)
    .join("/");
  rel = rel.replace(/\.js$/, "");
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return rel;
}

/**
 * Rewrite all alias specifiers in `source` emitted for `importerFile`.
 * Throws when a specifier cannot be resolved (typo / missing build output).
 */
export function rewriteSource(source, importerFile, distRoot) {
  const unresolved = [];
  const rewrite = (match, lead, quoted) => {
    const spec = quoted.slice(1, -1);
    const target = resolveAliasTarget(spec, distRoot);
    if (target === null) {
      unresolved.push(spec);
      return match; // keep the line as-is; reported after all replacements
    }
    return `${lead}"${relativeSpecifier(importerFile, target)}"`;
  };
  let out = source.replace(ALIAS_REQUIRE_OR_DYNAMIC_IMPORT_RE, rewrite);
  out = out.replace(ALIAS_FROM_OR_SIDE_EFFECT_RE, rewrite);
  if (unresolved.length > 0) {
    const where = path.relative(distRoot, importerFile);
    const details = unresolved
      .map((spec) => `  "${spec}" (expected ${spec.slice(2)}(.js|/index.js) under dist)`)
      .join("\n");
    throw new Error(`rewrite-aliases: unresolved specifier(s) in ${where}:\n${details}`);
  }
  if (LEFTOVER_RE.test(out)) {
    throw new Error(
      `rewrite-aliases: alias specifier survived rewriting in ${importerFile} ` +
        `(unsupported module form?)`,
    );
  }
  return out;
}

function walkJsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkJsFiles(full));
    else if (full.endsWith(".js")) out.push(full);
  }
  return out;
}

/**
 * Rewrite every .js file under distRoot. Returns the number of changed files.
 * Collects all resolution errors before failing.
 */
export function rewriteDist(distRoot = DEFAULT_DIST_ROOT) {
  if (!existsSync(distRoot)) {
    throw new Error(`rewrite-aliases: dist directory not found: ${distRoot}`);
  }
  const errors = [];
  let changed = 0;
  for (const file of walkJsFiles(distRoot)) {
    const source = readFileSync(file, "utf8");
    if (!source.includes("@/")) continue; // fast path; also keeps it idempotent
    try {
      const rewritten = rewriteSource(source, file, distRoot);
      if (rewritten !== source) {
        writeFileSync(file, rewritten);
        changed += 1;
      }
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (errors.length > 0) {
    throw new Error(`rewrite-aliases failed:\n  ${errors.join("\n  ")}`);
  }
  return changed;
}

// CLI entry point.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const distRoot = process.argv[2]
    ? path.resolve(process.argv[2])
    : DEFAULT_DIST_ROOT;
  const changed = rewriteDist(distRoot);
  console.log(`rewrite-aliases: rewrote ${changed} file(s) in ${path.relative(BACKEND_ROOT, distRoot) || "."}`);
}
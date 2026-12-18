#!/usr/bin/env node
// Post-build step for the "@/" and "@test/" aliases.
//
// tsconfig.json maps "@/*" -> "./src/*" and "@test/*" -> "./test/*" for the
// TypeScript compiler and the editor, but plain `node` cannot resolve alias
// specifiers at runtime. This script walks `dist/` and rewrites every alias
// specifier into the equivalent extensionless relative path, matching what
// tsc emits for plain relative imports (Node CJS resolution then appends
// `.js` / resolves `index.js`).
//
// dist mirrors the repo layout (tsconfig rootDir "."): dist/src/** holds the
// production code, dist/test/** the compiled tests. An "@/" specifier inside
// dist/test/** therefore resolves to a "../../src/..." relative path.
//
// Handled specifier forms (static and dynamic):
//   require("@/x")          import("@/x")
//   import x from "@/x"     export * from "@/x"     export {a} from "@/x"
//   import "@/x"            (side-effect import)
//   same for the "@test/" prefix.
//
// Deliberately NOT touched:
//   - package specifiers such as "@fastify/cors" or "@umechan/shared"
//     (the alias regexes require the literal "@/" or "@test/" prefix);
//   - plain relative specifiers ("./x", "../x");
//   - alias occurrences that are not in a specifier position (strings,
//     comments, template literals) — the regex only matches after
//     require(/import(/from/import.
//
// The script is idempotent: running it on already-rewritten output is a
// no-op. It exits non-zero if an alias specifier cannot be resolved against
// the dist tree, or if any alias specifier survives the rewrite.
//
// Keep DEFAULT_ALIAS_MAP in sync with the "paths" entries in tsconfig.json.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DIST_ROOT = path.join(BACKEND_ROOT, "dist");

/** Alias prefix -> subdirectory under dist (mirrors tsconfig "paths"). */
const PRODUCTION_ALIAS_MAP = { "@/": "src", "@test/": "test" };
/** Layout-neutral default: aliases resolve directly under the given root. */
const FLAT_ALIAS_MAP = { "@/": "", "@test/": "" };

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function aliasRegexes(aliasMap) {
  const alt = Object.keys(aliasMap).map(escapeRe).join("|");
  return {
    requireOrDynamic: new RegExp(`((?:require|import)\\(\\s*)("(?:${alt})[^"]*")`, "g"),
    fromOrSideEffect: new RegExp(`((?:from|import)\\s+)("(?:${alt})[^"]*")`, "g"),
    leftover: new RegExp(`((?:require|import)\\(\\s*|(?:from|import)\\s+)(["'])(?:${alt})[^"']*\\2`),
    any: new RegExp(`(?:${alt})`),
  };
}

/**
 * Resolve an alias specifier (e.g. "@core/logger") against the dist tree.
 * `aliasMap` maps specifier prefixes to subdirectories under distRoot
 * (e.g. { "@/": "src" }). Returns the absolute target file path, or null
 * when it cannot be resolved.
 */
export function resolveAliasTarget(specifier, distRoot, aliasMap = FLAT_ALIAS_MAP) {
  for (const [prefix, subdir] of Object.entries(aliasMap)) {
    if (!specifier.startsWith(prefix)) continue;
    const base = path.join(distRoot, subdir, specifier.slice(prefix.length));
    if (existsSync(base) && statSync(base).isFile()) return base;
    if (existsSync(`${base}.js`) && statSync(`${base}.js`).isFile()) return `${base}.js`;
    const indexJs = path.join(base, "index.js");
    if (existsSync(indexJs) && statSync(indexJs).isFile()) return indexJs;
    return null;
  }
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
 * `aliasMap` defaults to the flat layout (alias targets sit directly under
 * distRoot); production passes { "@/": "src", "@test/": "test" }.
 * Throws when a specifier cannot be resolved (typo / missing build output).
 */
export function rewriteSource(source, importerFile, distRoot, aliasMap = FLAT_ALIAS_MAP) {
  const re = aliasRegexes(aliasMap);
  const unresolved = [];
  const rewrite = (match, lead, quoted) => {
    const spec = quoted.slice(1, -1);
    const target = resolveAliasTarget(spec, distRoot, aliasMap);
    if (target === null) {
      unresolved.push(spec);
      return match; // keep the line as-is; reported after all replacements
    }
    return `${lead}"${relativeSpecifier(importerFile, target)}"`;
  };
  let out = source.replace(re.requireOrDynamic, rewrite);
  out = out.replace(re.fromOrSideEffect, rewrite);
  if (unresolved.length > 0) {
    const where = path.relative(distRoot, importerFile);
    const details = unresolved
      .map((spec) => `  "${spec}" (expected under dist${Object.values(aliasMap).map((d) => "/" + d).join(" | ")}...)`)
      .join("\n");
    throw new Error(`rewrite-aliases: unresolved specifier(s) in ${where}:\n${details}`);
  }
  if (re.leftover.test(out)) {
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
 * Collects all resolution errors before failing. `aliasMap` defaults to the
 * production layout ({ "@/": "src", "@test/": "test" }, matching dist).
 */
export function rewriteDist(distRoot = DEFAULT_DIST_ROOT, aliasMap = PRODUCTION_ALIAS_MAP) {
  if (!existsSync(distRoot)) {
    throw new Error(`rewrite-aliases: dist directory not found: ${distRoot}`);
  }
  const re = aliasRegexes(aliasMap);
  const errors = [];
  let changed = 0;
  for (const file of walkJsFiles(distRoot)) {
    const source = readFileSync(file, "utf8");
    if (!re.any.test(source)) continue; // fast path; also keeps it idempotent
    try {
      const rewritten = rewriteSource(source, file, distRoot, aliasMap);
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

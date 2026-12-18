import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

// NOTE: architectural layer boundaries (repositories private to core/db,
// test-support not reachable from production code) are enforced by
// scripts/check-boundaries.mjs instead of eslint no-restricted-imports:
// the eslint rule cannot match relative import specifiers.
export default defineConfig(
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.recommended],
    ignores: ["dist/**", "node_modules/**"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "warn",
      "eol-last": ["error", "always"],
    },
  },
);
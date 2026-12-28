import js from "@eslint/js";
import { importX } from "eslint-plugin-import-x";
import perfectionist from "eslint-plugin-perfectionist";
import { defineConfig } from "eslint/config";
import globals from "globals";
import path from "path";
import tseslint from "typescript-eslint";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig([
  {
    ignores: ["dist/**", "node_modules/**", "rust/target/**", "src/ai/engines/rust/generated/**"],
  },
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: __dirname,
      },
    },
  },
  {
    files: ["**/*.{js,mjs,cjs,ts,mts,cts}"],
    plugins: { js },
    extends: ["js/recommended"],
    languageOptions: { globals: globals.browser },
  },
  tseslint.configs.recommended,
  {
    // Consumer fixtures explicitly exercise TypeScript's CommonJS import syntax.
    files: ["scripts/fixtures/package/*.cts"],
    rules: {
      "@typescript-eslint/no-require-imports": ["error", { allowAsImport: true }],
    },
  },
  {
    plugins: {
      "import-x": importX,
      perfectionist,
    },
    settings: {
      "import-x/internal-regex": "^@/",
      "import-x/resolver": {
        typescript: true,
      },
    },
    rules: {
      "no-case-declarations": "off",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
          fixStyle: "separate-type-imports",
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-console": "off",
      "perfectionist/sort-imports": [
        "error",
        {
          type: "alphabetical",
          order: "asc",
          ignoreCase: true,
          newlinesBetween: 1,
          tsconfig: { rootDir: "." },
          internalPattern: ["^@/"],
          groups: [
            "type-import",
            ["value-builtin", "value-external"],
            "value-internal",
            ["value-parent", "value-sibling", "value-index"],
            "side-effect",
            "unknown",
          ],
        },
      ],
      "import-x/no-cycle": [
        "error",
        {
          ignoreExternal: true,
        },
      ],
    },
  },
  {
    // Runtime code refers to enumeration members through their constant
    // objects, so a member is renamed or added in one place. Type positions,
    // tests and the defining modules keep the literals; see the
    // t3core-enumerations skill.
    files: ["src/**/*.ts"],
    ignores: ["src/tests/**", "src/game/constants.ts", "src/ai/providers/players.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: ":not(TSLiteralType) > Literal[value=/^(classic-3x3|four-in-row-5x5|five-in-row-7x7|gomoku-15x15|ultimate-9x9|vanishing-3x3|vanishing-5x5|vanishing-7x7)$/]",
          message: "Use VARIANT.<NAME> from @/game/constants instead of a variant ID literal.",
        },
        {
          selector: ":not(TSLiteralType) > Literal[value=/^(alphabeta|mcts|random)$/]",
          message: "Use BUILTIN_ENGINE.<NAME> from @/ai/providers/players instead of an engine ID literal.",
        },
        {
          selector: ":not(TSLiteralType) > Literal[value='external']",
          message: "Use externalPlayer() or EXTERNAL_PLAYER from @/ai/providers/players instead of the external engine literal.",
        },
      ],
    },
  },
]);

// @ts-check
import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * NFR-06: zero provider SDKs in packages/*. Matched as exact names or subpaths.
 * Mirrored by scripts/check-provider-sdks.mjs (dependency-graph guard in CI).
 */
export const PROVIDER_SDK_PATTERNS = [
  "openai",
  "openai/**",
  "anthropic",
  "anthropic/**",
  "@anthropic-ai/**",
  "langgraph",
  "langgraph/**",
  "@langchain/**",
  "langchain",
  "langchain/**",
  "strands-agents",
  "strands-agents/**",
  "@strands-agents/**",
  "@aws-sdk/**",
  "boto3",
  "ai",
  "ai/**",
  "@ai-sdk/**",
];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/storybook-static/**",
      "**/coverage/**",
      "**/.venv/**",
      "packages/protocol-py/**",
      "examples/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,mts,cts}"],
    languageOptions: {
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  {
    files: ["**/*.{jsx,tsx}"],
    ...jsxA11y.flatConfigs.recommended,
    languageOptions: {
      ...jsxA11y.flatConfigs.recommended.languageOptions,
      globals: { ...globals.browser },
    },
  },
  {
    files: ["**/*.{jsx,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },
  {
    // Import boundary: library packages must never import a model-provider SDK.
    files: ["packages/**/*.{js,mjs,cjs,ts,tsx,mts,cts}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: PROVIDER_SDK_PATTERNS,
              message:
                "NFR-06: provider SDKs are not allowed in packages/*. Normalise onto @avrel/protocol instead.",
            },
          ],
        },
      ],
    },
  },
);

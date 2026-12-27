import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    settings: { next: { rootDir: "apps/web/" } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Next's link asks the server for every page it can see a link to; ours waits until someone is about to open one.
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: ["apps/web/src/components/link.tsx"],
    rules: { "no-restricted-imports": ["error", { paths: [{ name: "next/link", importNames: ["default"], message: "Use @/components/link (docs/performance.md › Server use)." }] }] },
  },
  {
    // Playwright fixtures call `use()`, which is not a React hook.
    files: ["e2e/**/*.ts"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  globalIgnores(["**/.next/**", "**/out/**", "**/build/**", "**/next-env.d.ts", "**/node_modules/**", "coverage/**", "playwright-report/**", "test-results/**", "packages/db/src/database.types.ts"]),
]);

export default eslintConfig;

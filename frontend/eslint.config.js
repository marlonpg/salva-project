// Catches what the build does not: components or helpers used without being imported
// (they would only fail when the page opens). Runs before every Docker build: `npm run lint`.
import globals from "globals";

export default [
  { ignores: ["dist/**", "dev-dist/**", "node_modules/**"] },
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser }
    },
    rules: {
      "no-undef": "error",
      "no-unused-vars": ["warn", { args: "none" }]
    }
  }
];

import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "node_modules", "public", "scripts/picker/index.html"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/sw/**/*.js"],
    languageOptions: {
      globals: {
        __BUILD__: "readonly",
        self: "readonly",
        caches: "readonly",
        fetch: "readonly",
        Request: "readonly",
        setTimeout: "readonly",
      },
    },
  },
  {
    files: ["scripts/**/*.mjs", "scripts/**/*.js"],
    languageOptions: {
      globals: {
        process: "readonly",
        console: "readonly",
        Buffer: "readonly",
        URL: "readonly",
        document: "readonly",
        devicePixelRatio: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
      },
    },
  },
);

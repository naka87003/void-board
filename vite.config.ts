import { fileURLToPath } from "node:url";
import ui from "@nuxt/ui/vite";
import { voidVue } from "@void/vue/plugin";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";

export default defineConfig({
  lint: {
    jsPlugins: [{ name: "@stylistic", specifier: "@stylistic/eslint-plugin" }],
    rules: {
      "typescript/no-explicit-any": "error",
      "typescript/no-unsafe-assignment": "error",
      "@stylistic/padding-line-between-statements": [
        "error",
        {
          blankLine: "always",
          prev: "*",
          next: ["return", "block-like", "multiline-const", "multiline-let"],
        },
        {
          blankLine: "always",
          prev: ["block-like", "multiline-const", "multiline-let"],
          next: "*",
        },
      ],
    },
    options: {
      typeAware: true,
    },
  },
  plugins: [
    voidPlugin(),
    voidVue(),
    ui({
      router: false,
      colorMode: false,
      ui: { colors: { primary: "neutral", neutral: "neutral" } },
    }),
  ],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});

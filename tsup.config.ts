import { defineConfig } from "tsup";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/extract.ts",
  ],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: true,
  format: ["esm", "cjs"],
  target: "es2022",
});

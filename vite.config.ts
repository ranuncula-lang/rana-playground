import { defineConfig } from "vitest/config";

export default defineConfig({
  // 静的ファイルだけで動く。相対パスで出力し、Cloudflare Pages / Workers の
  // 静的アセットどちらに置いても壊れないようにする。
  base: "./",
  worker: {
    format: "es",
  },
  build: {
    outDir: "dist",
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});

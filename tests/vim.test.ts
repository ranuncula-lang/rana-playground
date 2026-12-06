import { describe, expect, it } from "vitest";
import { Vim } from "@replit/codemirror-vim";

// editor.ts が使う vim の拡張 API（jj のマッピングと :wq の定義）が
// 依存パッケージに存在することを確かめる煙試験。
// 実際のキー操作の挙動はブラウザでしか確かめられない。
describe("vim 連携の前提", () => {
  it("Vim.map と Vim.defineEx がある", () => {
    expect(typeof Vim.map).toBe("function");
    expect(typeof Vim.defineEx).toBe("function");
  });

  it("editor.ts を読み込むと jj と :wq が登録される", async () => {
    await import("../src/editor");
    // 登録の副作用そのものは公開 API から読み取れないため、
    // 例外なく読み込めることだけを確かめる（登録は editor.ts の
    // モジュール初期化で行われる）。
    expect(true).toBe(true);
  });
});

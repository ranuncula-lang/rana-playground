import { describe, expect, it } from "vitest";
import { shouldTokenize, TOKENIZE_MAX_CHARS } from "../src/editor";
import { mockRana } from "../src/rana/mock";
import { isPositionless, type Diagnostic } from "../src/rana/types";

// 位置は UTF-16 コード単位（サロゲートペアは2つ分）。
// 本物の Rana でも同じ前提を scripts/verify-rana.mjs で確かめている。
// ここではモックで、playground 側の扱い（位置の数え方と表示の振り分け）を確かめる。

describe("日本語・絵文字を含むソースの位置（UTF-16）", () => {
  it("tokenize: 絵文字は2単位、日本語は1文字1単位で数える", async () => {
    const src = '"😀" 注 ;; 注釈\nx : 1';
    const tokens = await mockRana.tokenize(src);
    const slices = tokens.map((t) => [src.slice(t.from, t.to), t.kind]);
    expect(slices).toEqual([
      ['"😀"', "string"],
      ["注", "identifier"],
      [";; 注釈", "comment"],
      ["x", "identifier"],
      [":", "symbol"],
      ["1", "number"],
    ]);
    // 文字列トークンは " + 絵文字(2) + " で 0..4
    expect(tokens[0]).toMatchObject({ from: 0, to: 4 });
  });

  it("診断: 日本語と絵文字の後ろにある対象の位置がずれない", async () => {
    const src = ";; 日本語の注釈 😀\nmock:error";
    const result = await mockRana.check(src);
    const at = src.indexOf("mock:error");
    // ';; ' + 日本語6文字 + ' ' + 絵文字(2単位) + 改行 = 13
    expect(at).toBe(13);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toMatchObject({
      from: at,
      to: at + "mock:error".length,
    });
    expect(src.slice(result.diagnostics[0].from, result.diagnostics[0].to)).toBe(
      "mock:error",
    );
  });
});

describe("位置のない診断の判定", () => {
  const diag = (from: number, to: number): Diagnostic => ({
    severity: "error",
    message: "x",
    from,
    to,
  });

  it("from と to が 0 なら位置なし（実行時のエラーなど）", () => {
    expect(isPositionless(diag(0, 0))).toBe(true);
  });

  it("末尾位置のエラー（from == to でも 0 でない）は位置あり", () => {
    expect(isPositionless(diag(27, 27))).toBe(false);
  });

  it("範囲のある診断は位置あり", () => {
    expect(isPositionless(diag(0, 5))).toBe(false);
  });
});

describe("tokenize を呼ぶ大きさの上限", () => {
  it("上限以下は呼び、上限を超えたら呼ばない", () => {
    expect(shouldTokenize("x".repeat(TOKENIZE_MAX_CHARS))).toBe(true);
    expect(shouldTokenize("x".repeat(TOKENIZE_MAX_CHARS + 1))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { buildDecorations } from "../src/editor";
import type { Token } from "../src/rana/types";

// 0.8 の文字列の埋め込み: "one: \(x)" は string / interpolation /
// identifier / interpolation / string と分かれて返る。
// 装飾が欠けずに入ることと、埋め込みの中の普通の identifier には
// 色が付かないことを確かめる。
describe("色付けの範囲（文字列の埋め込み）", () => {
  const source = '"one: \\(x)"';
  const tokens: Token[] = [
    { from: 0, to: 6, kind: "string" }, // "one: 
    { from: 6, to: 8, kind: "interpolation" }, // \(
    { from: 8, to: 9, kind: "identifier" }, // x
    { from: 9, to: 10, kind: "interpolation" }, // )
    { from: 10, to: 11, kind: "string" }, // "
  ];

  it("装飾が作れ、色の付く範囲が全部入る", () => {
    const set = buildDecorations(tokens, []);
    const ranges: { from: number; to: number }[] = [];
    const iter = set.iter();
    while (iter.value) {
      ranges.push({ from: iter.from, to: iter.to });
      iter.next();
    }
    expect(ranges).toContainEqual({ from: 0, to: 6 });
    expect(ranges).toContainEqual({ from: 6, to: 8 });
    expect(ranges).toContainEqual({ from: 9, to: 10 });
    expect(ranges).toContainEqual({ from: 10, to: 11 });
    // identifier は無色なので装飾には入らない
    expect(ranges).not.toContainEqual({ from: 8, to: 9 });
    expect(source.slice(8, 9)).toBe("x");
  });

  it("診断の範囲とトークンが重なっても作れる", () => {
    const set = buildDecorations(tokens, [
      { severity: "error", message: "x", from: 6, to: 10 },
    ]);
    expect(set.size).toBeGreaterThan(4);
  });
});

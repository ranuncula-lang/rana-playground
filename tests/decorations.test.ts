import { describe, expect, it } from "vitest";
import { buildDecorations } from "../src/editor";
import type { Token } from "../src/rana/types";

// #fmt の文字列の中では、文字列の範囲の内側に sugar（{ と }）や
// escape（{{ と }}）、identifier（{名前} の名前）の範囲が重なって返る。
// CodeMirror の mark 装飾が重なりを受け付けることと、
// 内側の範囲が欠けずに装飾へ入ることを確かめる。
// {名前} の名前は、前後を sugar に挟まれた identifier として色が付く。
describe("色付けの重なる範囲（#fmt の文字列の中）", () => {
  // #fmt("{name} は {{x}}") を想定したトークン列
  const source = '#fmt("{name} は {{x}}")';
  const tokens: Token[] = [
    { from: 0, to: 4, kind: "sugar" }, // #fmt
    { from: 5, to: 21, kind: "string" }, // 文字列全体
    { from: 6, to: 7, kind: "sugar" }, // {
    { from: 7, to: 11, kind: "identifier" }, // name
    { from: 11, to: 12, kind: "sugar" }, // }
    { from: 15, to: 17, kind: "escape" }, // {{
    { from: 18, to: 20, kind: "escape" }, // }}
  ];

  it("重なる範囲でも装飾が作れ、内側の範囲が全部入る", () => {
    const set = buildDecorations(tokens, []);
    const ranges: { from: number; to: number }[] = [];
    const iter = set.iter();
    while (iter.value) {
      ranges.push({ from: iter.from, to: iter.to });
      iter.next();
    }
    expect(ranges).toContainEqual({ from: 5, to: 21 }); // 文字列
    expect(ranges).toContainEqual({ from: 6, to: 7 }); // {
    expect(ranges).toContainEqual({ from: 7, to: 11 }); // name
    expect(ranges).toContainEqual({ from: 15, to: 17 }); // {{
    expect(ranges).toContainEqual({ from: 18, to: 20 }); // }}
    expect(source.slice(7, 11)).toBe("name");
  });

  it("診断の範囲とトークンが重なっても作れる", () => {
    const set = buildDecorations(tokens, [
      { severity: "error", message: "x", from: 6, to: 12 },
    ]);
    expect(set.size).toBeGreaterThan(tokens.length);
  });
});

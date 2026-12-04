import { describe, expect, it } from "vitest";
import {
  WRAP_PREFIX,
  needsWrap,
  unwrapPosition,
  wrapSource,
} from "../src/wrap";

describe("自動で包む処理", () => {
  it("#ns( で始まらない入力は包む対象", () => {
    expect(needsWrap("fact 5")).toBe(true);
    expect(needsWrap("  ;; 注釈\nfact 5")).toBe(true);
  });

  it("#ns( / #project( で始まる入力は包まない", () => {
    expect(needsWrap("#ns(main x : 1)")).toBe(false);
    expect(needsWrap("#project(x)")).toBe(false);
  });

  it("包む形は #ns(main main : 入力 )", () => {
    const w = wrapSource("fact 5", true);
    expect(w.wrapped).toBe(true);
    expect(w.code).toBe(`${WRAP_PREFIX}fact 5 )`);
    expect(w.prefixLength).toBe(WRAP_PREFIX.length);
  });

  it("診断の位置を元の入力に戻せる", () => {
    const w = wrapSource("fact 5", true);
    // 包んだコードで入力先頭（位置 prefixLength）に出た診断は 0 に戻る
    expect(unwrapPosition(w, w.prefixLength)).toBe(0);
    expect(unwrapPosition(w, w.prefixLength + 4)).toBe(4);
    // 接頭辞の中の位置は 0 に丸める
    expect(unwrapPosition(w, 3)).toBe(0);
  });

  it("切り替えが切れている／既に包まれている場合はそのまま", () => {
    expect(wrapSource("fact 5", false)).toEqual({
      code: "fact 5",
      wrapped: false,
      prefixLength: 0,
    });
    const w = wrapSource("#ns(main x : 1)", true);
    expect(w.wrapped).toBe(false);
    expect(unwrapPosition(w, 7)).toBe(7);
  });
});

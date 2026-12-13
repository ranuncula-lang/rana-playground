import { describe, expect, it } from "vitest";
import {
  MAIN_PREFIX,
  MAIN_SUFFIX,
  PROJECT_HEADER,
  needsWrap,
  unwrapPosition,
  wrapSource,
} from "../src/wrap";

describe("自動で足す処理（project { entry: … }）", () => {
  it("project { がない入力は足す対象", () => {
    expect(needsWrap("fact 5")).toBe(true);
    expect(needsWrap("main: 42,")).toBe(true);
    expect(needsWrap("  ; 注釈\nmain: 42,")).toBe(true);
  });

  it("project { がある入力はそのまま", () => {
    expect(needsWrap("project { entry: Main.main, },\n\nmain: 42,")).toBe(false);
  });

  it("式だけの入力は main: の束縛にして包む（終わりの , も足す）", () => {
    const w = wrapSource("fact 5", true);
    expect(w.wrapped).toBe(true);
    expect(w.code).toBe(`${PROJECT_HEADER}${MAIN_PREFIX}fact 5${MAIN_SUFFIX}`);
    expect(w.prefixLength).toBe(PROJECT_HEADER.length + MAIN_PREFIX.length);
  });

  it("main: の束縛がある入力はヘッダだけ足す", () => {
    const w = wrapSource("main: 42,", true);
    expect(w.code).toBe(`${PROJECT_HEADER}main: 42,`);
    expect(w.prefixLength).toBe(PROJECT_HEADER.length);
  });

  it("診断の位置を元の入力に戻せる", () => {
    const w = wrapSource("fact 5", true);
    expect(unwrapPosition(w, w.prefixLength)).toBe(0);
    expect(unwrapPosition(w, w.prefixLength + 4)).toBe(4);
    expect(unwrapPosition(w, 3)).toBe(0);
  });

  it("切り替えが切れている／project がある場合はそのまま", () => {
    expect(wrapSource("fact 5", false)).toEqual({
      code: "fact 5",
      wrapped: false,
      prefixLength: 0,
    });
    const src = "project { entry: Main.main, },\n\nmain: 42,";
    const w = wrapSource(src, true);
    expect(w.wrapped).toBe(false);
    expect(unwrapPosition(w, 7)).toBe(7);
  });
});

import { describe, expect, it } from "vitest";
import {
  REQUIRED_FEATURES,
  missingFeatures,
  unsupportedNotice,
  type WasmFeature,
} from "../src/browser-support";

const feature = (name: string, result: boolean | Error): WasmFeature => ({
  name,
  detect: async () => {
    if (result instanceof Error) throw result;
    return result;
  },
});

describe("ブラウザの対応状況", () => {
  it("0.12 で要る4つの機能を調べる", () => {
    expect(REQUIRED_FEATURES.map((f) => f.name)).toEqual([
      "WasmGC",
      "tail calls",
      "exnref",
      "js-string builtins",
    ]);
  });

  it("対応していない機能と、調べる途中で例外が出た機能を返す", async () => {
    const missing = await missingFeatures([
      feature("A", true),
      feature("B", false),
      feature("C", new Error("x")),
    ]);
    expect(missing).toEqual(["B", "C"]);
  });

  it("案内には足りない機能と、動くブラウザの版が入る", () => {
    const notice = unsupportedNotice(["exnref", "js-string builtins"]);
    const text = notice.lines.join("\n");
    expect(text).toContain("exnref、js-string builtins");
    expect(text).toContain("Chrome 137、Firefox 134、Safari 26.2 以降");
  });
});

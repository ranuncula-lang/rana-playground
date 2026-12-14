import { describe, expect, it } from "vitest";
import { STORAGE_KEY, loadState, saveState, type StorageLike } from "../src/storage";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("入力の保存", () => {
  it("保存したものを読み戻せ、patch は重ねて保存される", () => {
    const s = memoryStorage();
    saveState(s, { code: "main: 1,", vim: false });
    saveState(s, { stdin: "abc" });
    expect(loadState(s)).toEqual({ code: "main: 1,", vim: false, stdin: "abc" });
  });

  it("壊れた内容や型の違う値は無視する", () => {
    const s = memoryStorage();
    s.data.set(STORAGE_KEY, "{not json");
    expect(loadState(s)).toEqual({});
    s.data.set(STORAGE_KEY, JSON.stringify({ code: 1, vim: "yes", args: "a b" }));
    expect(loadState(s)).toEqual({ args: "a b" });
  });

  it("storage が無い・書き込みで例外が出ても落ちない", () => {
    expect(loadState(undefined)).toEqual({});
    saveState(undefined, { code: "x" });
    const broken: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(() => saveState(broken, { code: "x" })).not.toThrow();
  });
});

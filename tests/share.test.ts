import { describe, expect, it } from "vitest";
import { decodeShareCode, encodeShareCode, readSharedCode } from "../src/share";

describe("共有URLの往復", () => {
  it("日本語と絵文字を含むコードが往復する", async () => {
    const code = '#ns(main main : io.println "こんにちは 😀") ;; 注釈';
    const hash = await encodeShareCode(code);
    expect(await decodeShareCode(hash)).toBe(code);
    expect(await readSharedCode(`#${hash}`)).toBe(code);
  });

  it("空文字列も往復する", async () => {
    expect(await decodeShareCode(await encodeShareCode(""))).toBe("");
  });

  it("繰り返しの多いコードは圧縮で短くなる", async () => {
    const code = "fact : \\ _ , ".repeat(200);
    const hash = await encodeShareCode(code);
    expect(hash.length).toBeLessThan(code.length);
    expect(await decodeShareCode(hash)).toBe(code);
  });

  it("壊れた hash は null（例外にしない）", async () => {
    expect(await readSharedCode("#!!!not-base64!!!")).toBeNull();
    expect(await readSharedCode("")).toBeNull();
    expect(await readSharedCode("#")).toBeNull();
  });
});

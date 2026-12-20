import { describe, expect, it } from "vitest";
import { mockRana } from "../src/rana/mock";

const opts = { stdin: "", args: [] as string[], maxMemoryBytes: 256 * 1024 * 1024 };

describe("モック Rana の取り決め", () => {
  it("version と languageVersion を公開する", () => {
    expect(mockRana.version).toBe("mock-0.13.0");
    expect(mockRana.languageVersion).toBe("Ranuncula 0.13 Beta");
  });

  it("run: fact を含むと値 120 を返す", async () => {
    const r = await mockRana.run("main: fact 5,", opts);
    expect(r.value).toBe("120");
    expect(r.exitCode).toBe(0);
  });

  it("run: Io.read-line は標準入力の1行目を使う", async () => {
    const r = await mockRana.run("main: do { name <- Io.read-line, },", {
      ...opts,
      stdin: "rei\n",
    });
    expect(r.events).toEqual([{ stream: "out", text: "hello, rei\n" }]);
  });

  it("run: Io.args は引数を返す", async () => {
    const r = await mockRana.run("main: Io.args,", { ...opts, args: ["a", "b"] });
    expect(r.events[0]).toEqual({ stream: "out", text: "a b\n" });
  });

  it("run: mock:exit N で終了コードが N になる", async () => {
    const r = await mockRana.run("; mock:exit 3\nmain: 1,", opts);
    expect(r.exitCode).toBe(3);
  });

  it("run: mock:stderr で err イベントが出る", async () => {
    const r = await mockRana.run("; mock:stderr\nmain: 1,", opts);
    expect(r.events.some((e) => e.stream === "err")).toBe(true);
  });

  it("run: error 診断があると終了コード 2（検査のエラー）で値は返らない", async () => {
    const r = await mockRana.run("; mock:error\nmain: fact 5", opts);
    expect(r.exitCode).toBe(2);
    expect(r.value).toBeNull();
    expect(r.diagnostics[0].severity).toBe("error");
  });

  it("check: mock:warning で警告、位置は引き金の位置", async () => {
    const source = "x : 1 ;; mock:warning";
    const r = await mockRana.check(source);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.diagnostics[0].from).toBe(source.indexOf("mock:warning"));
  });

  it("check: 閉じていない括弧は error", async () => {
    const r = await mockRana.check("#ns(main x : 1");
    expect(r.diagnostics.some((d) => d.severity === "error")).toBe(true);
  });

  it("test: 通常は成功、mock:fail で失敗", async () => {
    const ok = await mockRana.test("main: 1,");
    expect(ok.results.every((r) => r.pass)).toBe(true);
    const ng = await mockRana.test("; mock:fail\nmain: 1,");
    expect(ng.results.some((r) => !r.pass)).toBe(true);
  });

  it("tokenize: 取り決めの形（from/to/kind）で返る", async () => {
    const tokens = await mockRana.tokenize("Int");
    expect(tokens).toEqual([{ from: 0, to: 3, kind: "type" }]);
  });
});

describe("モックの runAsync（0.13 の取り決め）", () => {
  it("run と同じ結果を Promise で返す", async () => {
    const opts = { stdin: "", args: [], maxMemoryBytes: 1024 };
    const src = "project { entry: Main.main, },\nmain: 1,";
    expect(await mockRana.runAsync!(src, opts)).toEqual(mockRana.run(src, opts));
  });
});

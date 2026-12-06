import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../src/examples";
import { mockRana } from "../src/rana/mock";
import { tokenize } from "../src/rana/tokenize";

const opts = { stdin: "rei\n", args: [] as string[], maxMemoryBytes: 1024 };

describe("例の一覧（仕様 Draft 0.27 の書き方）", () => {
  it("例が12件あり、すべて #ns(main で始まる", () => {
    expect(EXAMPLES.map((e) => e.id)).toEqual([
      "fact",
      "case",
      "io",
      "random",
      "regex",
      "pipe",
      "text",
      "map",
      "set",
      "fmt",
      "num",
      "path",
    ]);
    for (const e of EXAMPLES) expect(e.code.startsWith("#ns(main")).toBe(true);
  });

  it("どの例にも if という語は出てこない（分岐は #case）", () => {
    for (const e of EXAMPLES) {
      const words = tokenize(e.code).map((t) => e.code.slice(t.from, t.to));
      expect(words).not.toContain("if");
    }
    expect(EXAMPLES.find((e) => e.id === "fact")?.code).toContain("#case(");
  });

  it("古い名前（? なしの io.exists / regex.matches / num.eq、廃止された Int と int.*）が出てこない", () => {
    for (const e of EXAMPLES) {
      expect(e.code).not.toMatch(/io\.exists([^?]|$)/);
      expect(e.code).not.toMatch(/regex\.matches([^?]|$)/);
      expect(e.code).not.toMatch(/int\.eq([^?]|$)/);
      expect(e.code).not.toMatch(/\bInt\b/);
      expect(e.code).not.toMatch(/\bint\./);
    }
    expect(EXAMPLES.find((e) => e.id === "regex")?.code).toContain(
      "regex.matches?",
    );
  });

  it("#pipe の例: 段の開始位置が揃っている", () => {
    const lines = EXAMPLES.find((e) => e.id === "pipe")!.code.split("\n");
    const first = lines.find((l) => l.includes("(list.range"))!;
    const second = lines.find((l) => l.includes("(list.filter"))!;
    const last = lines.find((l) => l.includes("list.sum"))!;
    expect(second.indexOf("(list.filter")).toBe(first.indexOf("(list.range"));
    expect(last.indexOf("list.sum")).toBe(first.indexOf("(list.range"));
  });

  it("#map の例: (pair …) の開始位置が揃っている", () => {
    const lines = EXAMPLES.find((e) => e.id === "map")!.code.split("\n");
    const pairs = lines.filter((l) => l.includes("(pair"));
    expect(pairs).toHaveLength(3);
    const at = pairs[0].indexOf("(pair");
    for (const l of pairs) expect(l.indexOf("(pair")).toBe(at);
  });

  it("階乗の例: #case の2つ目のアームが1つ目と開始位置を揃えている", () => {
    const lines = EXAMPLES.find((e) => e.id === "fact")!.code.split("\n");
    const first = lines.find((l) => l.includes("(true ,"))!;
    const second = lines.find((l) => l.includes("(false ,"))!;
    expect(second.indexOf("(false")).toBe(first.indexOf("(true"));
  });

  it("モックで実行できる（階乗は 120、正規表現は true）", async () => {
    const fact = await mockRana.run(
      EXAMPLES.find((e) => e.id === "fact")!.code,
      opts,
    );
    expect(fact.value).toBe("120");
    const regex = await mockRana.run(
      EXAMPLES.find((e) => e.id === "regex")!.code,
      opts,
    );
    expect(regex.value).toBe("true");
    const io = await mockRana.run(EXAMPLES.find((e) => e.id === "io")!.code, opts);
    expect(io.events).toEqual([{ stream: "out", text: "hello, rei\n" }]);
    const random = await mockRana.run(
      EXAMPLES.find((e) => e.id === "random")!.code,
      opts,
    );
    expect(random.events[0].text).toMatch(/^[1-6]\n$/);
  });
});

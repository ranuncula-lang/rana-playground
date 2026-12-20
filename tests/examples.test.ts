import { describe, expect, it } from "vitest";
import { EXAMPLES } from "../src/examples";
import { mockRana } from "../src/rana/mock";
import { tokenize } from "../src/rana/tokenize";

const opts = { stdin: "rei\n", args: [] as string[], maxMemoryBytes: 1024 };

describe("例の一覧（言語仕様 0.11 の書き方）", () => {
  it("例が13件あり、すべて project { で始まる", () => {
    expect(EXAMPLES.map((e) => e.id)).toEqual([
      "io",
      "fact",
      "case",
      "pipe",
      "text",
      "map",
      "set",
      "interp",
      "num",
      "regex",
      "random",
      "http",
      "path",
    ]);
    for (const e of EXAMPLES) expect(e.code.startsWith("project {")).toBe(true);
  });

  it("廃止された形（#ns / #case / #list / #fmt / %1 / 小文字の名前空間 / show）が出てこない", () => {
    for (const e of EXAMPLES) {
      expect(e.code).not.toMatch(/#ns|#case|#list|#sum|#fmt|#pipe|#io|%1/);
      expect(e.code).not.toMatch(/\b(list|text|num|io|map|set|regex|path|random)\./);
      expect(e.code).not.toMatch(/\bshow\b/);
    }
  });

  it("0.11 で消えた・改名された名前を使わない", () => {
    const removed =
      /\b(List\.(filter|length|concat-map|concat|append|empty\?|reverse|of)|Set\.(to-list|size)|Map\.to-list|Io\.seed|Io\.all|Pair\.(fst|snd)|Maybe\.(flatten|get-or)|Result\.(flatten|get-or)|Text\.(concat|empty\?|reverse)|Num\.to-text|Float\.to-text|map-index)\b/;
    for (const e of EXAMPLES) expect(e.code).not.toMatch(removed);
    // 乱数は効果 Random（種を指定して Random.with-seed で受け止める）
    expect(EXAMPLES.find((e) => e.id === "random")?.code).toContain(
      "Random.with-seed (Random.seed-of 42)",
    );
  });

  it("分岐は case で書く（fact の例）", () => {
    expect(EXAMPLES.find((e) => e.id === "fact")?.code).toContain("case n");
    expect(EXAMPLES.find((e) => e.id === "regex")?.code).toContain(
      "Regex.matches?",
    );
  });

  it("|> の例: 段の開始位置が揃っている", () => {
    const lines = EXAMPLES.find((e) => e.id === "pipe")!.code.split("\n");
    const stages = lines.filter((l) => l.includes("|>"));
    expect(stages).toHaveLength(3);
    const at = stages[0].indexOf("|>");
    for (const l of stages) expect(l.indexOf("|>")).toBe(at);
  });

  it("階乗の例: case の枝の -> の位置が揃っている", () => {
    const lines = EXAMPLES.find((e) => e.id === "fact")!.code.split("\n");
    const arms = lines.filter((l) => l.trimStart().startsWith("|"));
    expect(arms).toHaveLength(3);
    const at = arms[0].indexOf("->");
    for (const l of arms) expect(l.indexOf("->")).toBe(at);
  });

  it("モックで実行できる（階乗は 120、正規表現は True）", async () => {
    const fact = await mockRana.run(
      EXAMPLES.find((e) => e.id === "fact")!.code,
      opts,
    );
    expect(fact.value).toBe("120");
    const regex = await mockRana.run(
      EXAMPLES.find((e) => e.id === "regex")!.code,
      opts,
    );
    expect(regex.value).toBe("True");
    const io = await mockRana.run(EXAMPLES.find((e) => e.id === "io")!.code, opts);
    expect(io.events).toEqual([{ stream: "out", text: "hello, rei\n" }]);
    const random = await mockRana.run(
      EXAMPLES.find((e) => e.id === "random")!.code,
      opts,
    );
    expect(random.events[0].text).toMatch(/^[1-6]\n$/);
  });

  it("例はモックの字句解析で最後まで読める", () => {
    for (const e of EXAMPLES) {
      const tokens = tokenize(e.code);
      expect(tokens.length).toBeGreaterThan(0);
    }
  });
});

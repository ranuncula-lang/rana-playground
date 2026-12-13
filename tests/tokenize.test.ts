import { describe, expect, it } from "vitest";
import { tokenize } from "../src/rana/tokenize";

function kinds(source: string) {
  return tokenize(source).map((t) => [source.slice(t.from, t.to), t.kind] as const);
}

describe("tokenize（言語仕様 0.8 の字句規則）", () => {
  it("コメントは ; から行末まで、;;; は文書コメント", () => {
    expect(kinds("x: 1, ; 注釈")).toContainEqual(["; 注釈", "comment"]);
    expect(kinds(";;; 説明\nx: 1,")).toContainEqual([";;; 説明", "doc-comment"]);
  });

  it(", は記号のトークン（ブロックの終わり）", () => {
    expect(kinds("f 1, 2")).toEqual([
      ["f", "identifier"],
      ["1", "number"],
      [",", "symbol"],
      ["2", "number"],
    ]);
  });

  it("ソース先頭の #! の行はコメント", () => {
    const tokens = kinds("#!/usr/bin/env rana\nx: 1,");
    expect(tokens[0]).toEqual(["#!/usr/bin/env rana", "comment"]);
  });

  it("予約語は keyword（effect / handle / resume を含む、ns は含まない）", () => {
    for (const kw of ["project", "case", "do", "type", "extern", "effect", "handle", "resume"]) {
      expect(kinds(kw)).toEqual([[kw, "keyword"]]);
    }
    expect(kinds("entry")).toEqual([["entry", "identifier"]]);
    expect(kinds("ns")).toEqual([["ns", "identifier"]]);
  });

  it("文字列の埋め込みは \\( と ) で分かれ、中身はコード", () => {
    expect(kinds('"one: \\(x)"')).toEqual([
      ['"one: ', "string"],
      ["\\(", "interpolation"],
      ["x", "identifier"],
      [")", "interpolation"],
      ['"', "string"],
    ]);
  });

  it("埋め込みの中の括弧の対応を数える", () => {
    expect(kinds('"\\(f (g x))"')).toEqual([
      ['"', "string"],
      ["\\(", "interpolation"],
      ["f", "identifier"],
      ["(", "symbol"],
      ["g", "identifier"],
      ["x", "identifier"],
      [")", "symbol"],
      [")", "interpolation"],
      ['"', "string"],
    ]);
  });

  it("エスケープ（\\\\( や \\n）は escape、{ } はただの文字", () => {
    const tokens = kinds('"a\\\\(b\\n {x}"');
    expect(tokens).toContainEqual(["\\\\", "escape"]);
    expect(tokens).toContainEqual(["\\n", "escape"]);
    expect(tokens.map(([, k]) => k)).not.toContain("interpolation");
  });

  it("数は -3、分数 1/3、小数 0.5f が1トークン、1..5 は分かれる", () => {
    expect(kinds("-3 1/3 0.5f 42")).toEqual([
      ["-3", "number"],
      ["1/3", "number"],
      ["0.5f", "number"],
      ["42", "number"],
    ]);
    expect(kinds("[1 ..= 5]")).toEqual([
      ["[", "symbol"],
      ["1", "number"],
      ["..=", "symbol"],
      ["5", "number"],
      ["]", "symbol"],
    ]);
  });

  it("点つなぎの名前は1トークン、大文字始まりは type", () => {
    expect(kinds("List.map Num")).toEqual([
      ["List.map", "identifier"],
      ["Num", "type"],
    ]);
    expect(kinds("Some")).toEqual([["Some", "type"]]);
  });

  it("_ は wildcard、_x は private、演算子は identifier、| は symbol", () => {
    expect(kinds("_ _x")).toEqual([
      ["_", "wildcard"],
      ["_x", "private"],
    ]);
    expect(kinds("a |> b")).toContainEqual(["|>", "identifier"]);
    expect(kinds("| 0 -> 1")).toContainEqual(["|", "symbol"]);
  });

  it("糖衣は %{ と #re( など", () => {
    expect(kinds("%{")).toEqual([["%{", "sugar"]]);
    expect(kinds('#re("a")')).toContainEqual(["#re(", "sugar"]);
  });

  it("文字列の中ではコメント規則は働かない", () => {
    const tokens = tokenize('"a;b"');
    expect(tokens.every((t) => t.kind === "string")).toBe(true);
  });
});

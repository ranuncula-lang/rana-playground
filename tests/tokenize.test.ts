import { describe, expect, it } from "vitest";
import { tokenize } from "../src/rana/tokenize";

function kinds(source: string) {
  return tokenize(source).map((t) => [source.slice(t.from, t.to), t.kind] as const);
}

describe("tokenize（言語仕様 0.2 の字句規則）", () => {
  it("コメントは ; から行末まで、;;; は文書コメント", () => {
    expect(kinds("x: 1 ; 注釈")).toContainEqual(["; 注釈", "comment"]);
    expect(kinds(";;; 説明\nx: 1")).toContainEqual([";;; 説明", "doc-comment"]);
  });

  it(", は空白として扱う（トークンにならない）", () => {
    expect(kinds('%{"a" 1, "b" 2}').map(([text]) => text)).not.toContain(",");
    expect(kinds("f 1, 2")).toEqual([
      ["f", "identifier"],
      ["1", "number"],
      ["2", "number"],
    ]);
  });

  it("ソース先頭の #! の行はコメント", () => {
    const tokens = kinds("#!/usr/bin/env rana\nx: 1");
    expect(tokens[0]).toEqual(["#!/usr/bin/env rana", "comment"]);
  });

  it("予約語は keyword", () => {
    for (const kw of ["project", "case", "do", "ns", "type", "extern"]) {
      expect(kinds(kw)).toEqual([[kw, "keyword"]]);
    }
    expect(kinds("entry")).toEqual([["entry", "identifier"]]);
  });

  it("文字列の埋め込みは interpolation で分かれ、中身はコード", () => {
    expect(kinds('"one: {x}"')).toEqual([
      ['"one: ', "string"],
      ["{", "interpolation"],
      ["x", "identifier"],
      ["}", "interpolation"],
      ['"', "string"],
    ]);
  });

  it("エスケープ（\\{ や \\n）は escape", () => {
    const tokens = kinds('"a\\{b\\n"');
    expect(tokens).toContainEqual(["\\{", "escape"]);
    expect(tokens).toContainEqual(["\\n", "escape"]);
  });

  it("数は -3、分数 1/3、小数 0.5f が1トークン", () => {
    expect(kinds("-3 1/3 0.5f 42")).toEqual([
      ["-3", "number"],
      ["1/3", "number"],
      ["0.5f", "number"],
      ["42", "number"],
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

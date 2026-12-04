import { describe, expect, it } from "vitest";
import { tokenize } from "../src/rana/tokenize";

function kinds(source: string) {
  return tokenize(source).map((t) => [source.slice(t.from, t.to), t.kind] as const);
}

describe("tokenize（仕様 Draft 0.18.0 の字句規則）", () => {
  it("行末までのコメント", () => {
    expect(kinds("x : 1 , ;; 注釈")).toContainEqual([";; 注釈", "comment"]);
  });

  it("範囲コメントの後ろはコードに戻る", () => {
    const tokens = kinds("f : \\ ;; 引数 ;; Int ,");
    expect(tokens).toContainEqual([";; 引数 ;;", "comment"]);
    expect(tokens).toContainEqual(["Int", "type"]);
  });

  it(";;; は文書コメント", () => {
    expect(kinds(";;; 説明\nx : 1")).toContainEqual([";;; 説明", "doc-comment"]);
  });

  it("トークンの途中で始まるコメントはトークンを区切る", () => {
    const tokens = kinds("ab;;c;;cd : 1");
    expect(tokens).toContainEqual(["ab", "identifier"]);
    expect(tokens).toContainEqual(["cd", "identifier"]);
  });

  it("文字列の中ではコメント規則は働かない", () => {
    const tokens = tokenize('"a;;b"');
    expect(tokens.every((t) => t.kind === "string")).toBe(true);
  });

  it("文字列のエスケープは escape として分かれる", () => {
    const tokens = kinds('"a\\n\\u{3042}"');
    expect(tokens).toContainEqual(["\\n", "escape"]);
    expect(tokens).toContainEqual(["\\u{3042}", "escape"]);
    expect(tokens).toContainEqual(['"a', "string"]);
  });

  it("数値の形（16進・区切り・負数・指数）", () => {
    const tokens = kinds("0xff 1_000 ~5 1.5e-3 0b1010");
    expect(tokens).toEqual([
      ["0xff", "number"],
      ["1_000", "number"],
      ["~5", "number"],
      ["1.5e-3", "number"],
      ["0b1010", "number"],
    ]);
  });

  it("範囲を超える Float リテラルも数値（0.17.0: IEEE 754 で丸める）", () => {
    const tokens = kinds("1e400 1e-400");
    expect(tokens).toEqual([
      ["1e400", "number"],
      ["1e-400", "number"],
    ]);
  });

  it("型の世界: 大文字で始まる名前と ->", () => {
    const tokens = kinds("-> Int Bool a");
    expect(tokens).toContainEqual(["->", "type"]);
    expect(tokens).toContainEqual(["Int", "type"]);
    expect(tokens).toContainEqual(["a", "identifier"]);
  });

  it("構文糖・位置参照・wildcard・private", () => {
    const tokens = kinds("#ns(main %1 _ _go)");
    expect(tokens).toContainEqual(["#ns", "sugar"]);
    expect(tokens).toContainEqual(["%1", "positional"]);
    expect(tokens).toContainEqual(["_", "wildcard"]);
    expect(tokens).toContainEqual(["_go", "private"]);
  });

  it("記号は空白がなくても1トークン", () => {
    const tokens = kinds("f:\\Int,+ %1 1");
    expect(tokens).toContainEqual(["\\", "symbol"]);
    expect(tokens).toContainEqual([":", "symbol"]);
    expect(tokens).toContainEqual([",", "symbol"]);
    expect(tokens).toContainEqual(["+", "identifier"]);
  });

  it("if は特別な語ではなく普通の識別子（0.17.0 でプレリュードからも消えた）", () => {
    const tokens = kinds("if even? int.eq?");
    expect(tokens).toContainEqual(["if", "identifier"]);
    // ? 付きの名前も識別子のまま
    expect(tokens).toContainEqual(["even?", "identifier"]);
    expect(tokens).toContainEqual(["int.eq?", "identifier"]);
  });

  it("ドットや ? を含む識別子", () => {
    const tokens = kinds("math.fact even? io.read-line");
    expect(tokens).toEqual([
      ["math.fact", "identifier"],
      ["even?", "identifier"],
      ["io.read-line", "identifier"],
    ]);
  });

  it("位置は UTF-16 コード単位（絵文字は2単位）", () => {
    const source = '"😀" x';
    const tokens = tokenize(source);
    const x = tokens.find((t) => source.slice(t.from, t.to) === "x");
    // " 😀 " = 引用符1 + 絵文字2 + 引用符1 + 空白1 = 5
    expect(x?.from).toBe(5);
  });
});

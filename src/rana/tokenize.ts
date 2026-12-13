import type { Token } from "./types";

// 言語仕様（Ranuncula 0.8）の字句規則に合わせた字句解析（モック用）。
// 本物の Rana を使うときは、色付けも Rana の tokenize の結果になる。
//
// 規則の要点（0.8）:
// - 文字列の外では `;` から行末までがコメント。`;;;` は文書コメント。
//   ソース先頭の `#!` の行もコメントとして扱う。
// - 文字列: エスケープ（\n、\\、\u{...} など）は escape、
//   `\(` から対応する `)` までは埋め込みで、その括弧は interpolation、
//   中身は普通のコードとして字句解析する。`{` と `}` はただの文字。
// - 数: 整数・小数・指数・分数（1/3）・0x / 0b・桁区切り _・f 接尾辞、
//   `-3` のような負の数も1トークン。`1..5` は `1`、`..`、`5` に分かれる。
// - 予約語14個は keyword: type alias case if where has derive deprecated
//   do project extern effect handle resume。
// - 名前: `List.map` のような点つなぎは1トークン。大文字始まりは type、
//   `_` は wildcard、`_` で始まる名前は private、演算子（+、|> など）は
//   identifier。
// - 記号: \ . -> <- | .. ..= @ : , ( ) { } [ ]。
//   糖衣は %{ と #record( #copy( #re(。

const KEYWORDS = new Set([
  "type",
  "alias",
  "case",
  "if",
  "where",
  "has",
  "derive",
  "deprecated",
  "do",
  "project",
  "extern",
  "effect",
  "handle",
  "resume",
]);

const SUGARS = ["#record(", "#copy(", "#re("];

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isNameStart(ch: string): boolean {
  return /[\p{L}_]/u.test(ch);
}

function isNameChar(ch: string): boolean {
  return /[\p{L}\p{N}_?'-]/u.test(ch);
}

type Ctx = { kind: "interp"; depth: number };

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const n = source.length;
  let i = 0;
  const stack: Ctx[] = [];

  const push = (kind: Token["kind"], from: number, to: number) => {
    if (to > from) tokens.push({ kind, from, to });
  };

  // 文字列の中身を読む。segStart はこの部分の開始位置
  //（開き引用符の位置、または埋め込みの閉じ括弧の次の位置）。
  function readString(segStart: number) {
    while (i < n) {
      const ch = source[i];
      if (ch === "\\" && source[i + 1] === "(") {
        push("string", segStart, i);
        push("interpolation", i, i + 2);
        i += 2;
        stack.push({ kind: "interp", depth: 0 });
        return;
      }
      if (ch === "\\") {
        push("string", segStart, i);
        let end = i + 2;
        if (source[i + 1] === "u" && source[i + 2] === "{") {
          const close = source.indexOf("}", i + 3);
          end = close === -1 ? n : close + 1;
        }
        push("escape", i, Math.min(end, n));
        i = Math.min(end, n);
        segStart = i;
        continue;
      }
      if (ch === '"') {
        i++;
        push("string", segStart, i);
        return;
      }
      i++;
    }
    push("string", segStart, i);
  }

  while (i < n) {
    const ch = source[i];

    // 埋め込みの中のコードから文字列に戻る
    if (ch === ")" && stack.length > 0 && stack[stack.length - 1].depth === 0) {
      push("interpolation", i, i + 1);
      i++;
      stack.pop();
      readString(i);
      continue;
    }

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
      continue;
    }

    if (ch === ";" || (i === 0 && source.startsWith("#!"))) {
      const start = i;
      while (i < n && source[i] !== "\n") i++;
      push(source.startsWith(";;;", start) ? "doc-comment" : "comment", start, i);
      continue;
    }

    if (ch === '"') {
      i++;
      readString(i - 1);
      continue;
    }

    if (source.startsWith("%{", i)) {
      push("sugar", i, i + 2);
      i += 2;
      continue;
    }

    const sugar = SUGARS.find((s) => source.startsWith(s, i));
    if (sugar) {
      push("sugar", i, i + sugar.length);
      i += sugar.length;
      continue;
    }

    if (source.startsWith("->", i) || source.startsWith("<-", i)) {
      push("symbol", i, i + 2);
      i += 2;
      continue;
    }

    if (source.startsWith("..=", i)) {
      push("symbol", i, i + 3);
      i += 3;
      continue;
    }

    if (source.startsWith("..", i)) {
      push("symbol", i, i + 2);
      i += 2;
      continue;
    }

    if ("\\()[]{}:@,.".includes(ch)) {
      const top = stack[stack.length - 1];
      if (top && ch === "(") top.depth++;
      if (top && ch === ")" && top.depth > 0) top.depth--;
      push("symbol", i, i + 1);
      i++;
      continue;
    }

    // 数（-3 のような負の数も含む）
    if (isDigit(ch) || (ch === "-" && isDigit(source[i + 1] ?? ""))) {
      const start = i;
      if (source[i] === "-") i++;
      if (source.startsWith("0x", i) || source.startsWith("0b", i)) {
        i += 2;
        while (i < n && /[0-9a-fA-F_]/.test(source[i])) i++;
      } else {
        while (i < n && (isDigit(source[i]) || source[i] === "_")) i++;
        // 分数 1/3（空白なし）
        if (source[i] === "/" && isDigit(source[i + 1] ?? "")) {
          i++;
          while (i < n && (isDigit(source[i]) || source[i] === "_")) i++;
        } else {
          // 小数点。ただし 1..5 の .. は範囲の記号なので読まない
          if (source[i] === "." && source[i + 1] !== ".") {
            i++;
            while (i < n && (isDigit(source[i]) || source[i] === "_")) i++;
          }
          if (source[i] === "e" || source[i] === "E") {
            let j = i + 1;
            if (source[j] === "-" || source[j] === "+") j++;
            if (isDigit(source[j] ?? "")) {
              i = j;
              while (i < n && isDigit(source[i])) i++;
            }
          }
        }
      }
      if (source[i] === "f") i++;
      push("number", start, i);
      continue;
    }

    // 演算子（ただし | 単独は記号）
    if ("+-*/=<>~^|".includes(ch)) {
      const start = i;
      while (i < n && "+-*/=<>~^|".includes(source[i])) i++;
      const text = source.slice(start, i);
      push(text === "|" ? "symbol" : "identifier", start, i);
      continue;
    }

    // 名前（点つなぎも1トークン）
    if (isNameStart(ch)) {
      const start = i;
      while (i < n && isNameChar(source[i])) i++;
      while (source[i] === "." && isNameStart(source[i + 1] ?? "")) {
        i++;
        while (i < n && isNameChar(source[i])) i++;
      }
      const text = source.slice(start, i);
      if (!text.includes(".") && KEYWORDS.has(text)) push("keyword", start, i);
      else if (text === "_") push("wildcard", start, i);
      else if (text.startsWith("_")) push("private", start, i);
      // 点つなぎの名前（List.map など）は identifier、単独の大文字始まりは type
      else if (!text.includes(".") && /^\p{Lu}/u.test(text)) push("type", start, i);
      else push("identifier", start, i);
      continue;
    }

    // それ以外の1文字は記号として読み飛ばす
    push("symbol", i, i + 1);
    i++;
  }

  return tokens;
}

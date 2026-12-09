import type { Token } from "./types";

// 言語仕様（Ranuncula 0.1、字句規則は Draft 0.27〜0.28 で確定した形）に合わせた字句解析（モック用／色付け確認用）。
// 本物の Rana が来たら、色付けも Rana の tokenize の結果に差し替わる。
//
// 規則の要点:
// - 文字列リテラルを最優先で読む。中では他の規則は働かない。
// - 文字列の外では `;` が現れた位置（トークンの途中を含む）から行末までが
//   コメント（0.22 で範囲コメントは廃止。`;` の数による区別はない）。
//   コメントは空白と同じく、前後のトークンを区切る。
// - `;;;` で始まるコメントは文書コメント（doc-comment）として分ける。
// - ソース先頭の `#!` の行はコメントとして扱う。
// - 記号は \ : , ( ) # の6つ。前後に空白がなくても1トークン。
// - `%n` は位置による参照、`_` は wildcard、`_` で始まる名前は private。
// - 大文字で始まる名前と `->` は型の世界（type）。
// - 数値: 10進 / 0x / 0b / 小数 / 指数、`_` 区切り、`~` と `-` の負数。

const SYMBOLS = new Set(["\\", ":", ",", "(", ")"]);
const WHITESPACE = new Set([" ", "\t", "\n", "\r"]);

function isDelimiter(source: string, i: number): boolean {
  const ch = source[i];
  if (WHITESPACE.has(ch) || SYMBOLS.has(ch) || ch === "#" || ch === '"') return true;
  if (ch === ";") return true;
  return false;
}

/** 識別子などの「並び」を i から区切りまで読む（`;;` と `"` でも止まる）。 */
function readRun(source: string, i: number): number {
  let j = i;
  while (j < source.length && !isDelimiter(source, j)) j++;
  return j;
}

function tokenizeString(source: string, start: number, tokens: Token[]): number {
  // source[start] === '"'
  let segmentFrom = start;
  let i = start + 1;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") {
      if (segmentFrom < i) tokens.push({ from: segmentFrom, to: i, kind: "string" });
      let end: number;
      if (source[i + 1] === "u" && source[i + 2] === "{") {
        const close = source.indexOf("}", i + 3);
        end = close === -1 ? source.length : close + 1;
      } else {
        end = Math.min(i + 2, source.length);
      }
      tokens.push({ from: i, to: end, kind: "escape" });
      i = end;
      segmentFrom = i;
      continue;
    }
    if (ch === '"') {
      tokens.push({ from: segmentFrom, to: i + 1, kind: "string" });
      return i + 1;
    }
    i++;
  }
  // 閉じられていない文字列（仕様では構文エラー。色付けでは文字列として扱う）
  if (segmentFrom < source.length)
    tokens.push({ from: segmentFrom, to: source.length, kind: "string" });
  return source.length;
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];

    // 文字列を最優先
    if (ch === '"') {
      i = tokenizeString(source, i, tokens);
      continue;
    }

    // コメント（トークンの途中でも `;` から行末まで。0.22 で範囲コメントは廃止）
    if (ch === ";") {
      const lineEnd = source.indexOf("\n", i);
      const end = lineEnd === -1 ? source.length : lineEnd;
      const kind = source.startsWith(";;;", i) ? "doc-comment" : "comment";
      tokens.push({ from: i, to: end, kind });
      i = end;
      continue;
    }

    // ソース先頭の `#!` の行はコメント
    if (i === 0 && ch === "#" && source[1] === "!") {
      const lineEnd = source.indexOf("\n", i);
      const end = lineEnd === -1 ? source.length : lineEnd;
      tokens.push({ from: i, to: end, kind: "comment" });
      i = end;
      continue;
    }

    if (WHITESPACE.has(ch)) {
      i++;
      continue;
    }

    if (SYMBOLS.has(ch)) {
      tokens.push({ from: i, to: i + 1, kind: "symbol" });
      i++;
      continue;
    }

    // 構文糖 `#名前` / `#(`
    if (ch === "#") {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_?.!\-]/.test(source[j])) j++;
      tokens.push({ from: i, to: j, kind: "sugar" });
      i = j;
      continue;
    }

    // 位置による参照 %n
    if (ch === "%") {
      const j = readRun(source, i);
      tokens.push({ from: i, to: j, kind: "positional" });
      i = j;
      continue;
    }

    // 数値（~ と - の負数を含む）。数字で始まる並びは全体で数値として扱う。
    if (
      /[0-9]/.test(ch) ||
      ((ch === "~" || ch === "-") && /[0-9]/.test(source[i + 1] ?? ""))
    ) {
      const j = readRun(source, i);
      tokens.push({ from: i, to: j, kind: "number" });
      i = j;
      continue;
    }

    // それ以外は識別子
    const j = readRun(source, i);
    const text = source.slice(i, j);
    let kind: Token["kind"] = "identifier";
    if (text === "_") kind = "wildcard";
    else if (text.startsWith("_")) kind = "private";
    else if (/^[A-Z]/.test(text) || text === "->") kind = "type";
    tokens.push({ from: i, to: j, kind });
    i = j;
  }
  return tokens;
}

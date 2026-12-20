// 本物の Rana（public/rana/rana.js、ビルド時に取得したもの）で
// 取り決めと動作を確かめる確認スクリプト。Node 24 以降で動く（0.12 の Scala 版は Node 22 では読み込めない）。
// Http の例は外のネットワークに出るので、プロキシの内側では NODE_USE_ENV_PROXY=1 を付けて流す。
//
//   npm run fetch-rana   （先に成果物を取得）
//   npm run verify-rana
//
// vitest の試験とは別に、リリース物の差し替え時に手で回すためのもの。
// 失敗した項目は「Rana 側の話」として報告するための材料になる。

import { performance } from "node:perf_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "ok" : "NG"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const t0 = performance.now();
const rana = (await import(path.join(root, "public", "rana", "rana.js"))).default;
console.log(`読み込み: ${Math.round(performance.now() - t0)}ms`);

check("default export に4関数がある",
  ["run", "check", "test", "tokenize"].every((k) => typeof rana[k] === "function"));
check("version / languageVersion がある",
  typeof rana.version === "string" && typeof rana.languageVersion === "string",
  `${rana.version} / ${rana.languageVersion}`);

const OPTS = { stdin: "rei\n", args: [], maxMemoryBytes: 256 * 1024 * 1024 };
const P = "project { entry: Main.main, },\n\n";

// 位置（UTF-16）: 絵文字と日本語
{
  const src = '"😀" 注 ; 注釈\nx: 1,';
  const toks = rana.tokenize(src);
  check("tokenize の位置が UTF-16 で合っている",
    toks.length === 7 && toks[0].from === 0 && toks[0].to === 4 &&
    src.slice(toks[2].from, toks[2].to) === "; 注釈",
    JSON.stringify(toks));
  const src2 = P + 'main: + 1 "あ",';
  const d = rana.check(src2).diagnostics[0];
  check("診断の位置が UTF-16 で合っている",
    d && src2.slice(d.from, d.to) === '"あ"',
    JSON.stringify(d));
}

// 字句（0.8）: コメント、, は記号、予約語、埋め込みは \( )
{
  const semi = rana.tokenize("a;b");
  check("; 1つでもコメントが始まり、トークンを区切る",
    semi.length === 2 && semi[1].kind === "comment");
  const doc = rana.tokenize(";;; 説明\nx: 1,");
  check(";;; は doc-comment", doc[0]?.kind === "doc-comment");
  const comma = rana.tokenize("f 1, 2");
  check(", は symbol のトークンになる",
    comma.length === 4 && comma[2].kind === "symbol", JSON.stringify(comma));
  const kw = rana.tokenize("project case do effect handle resume");
  check("予約語は keyword", kw.every((t) => t.kind === "keyword"), JSON.stringify(kw));
  const interp = rana.tokenize('"one: \\(x)"');
  check("文字列の埋め込みは interpolation で分かれる",
    JSON.stringify(interp.map((t) => t.kind)) ===
      JSON.stringify(["string", "interpolation", "identifier", "interpolation", "string"]),
    JSON.stringify(interp));
  const map = rana.tokenize('%{"a" 1}');
  check("%{ は sugar", map[0]?.kind === "sugar");
}

// entry の要否（run には project { entry: … } が要る）
{
  const bare = rana.run("main: 42,", OPTS);
  check("project がないソースは E0457 で終了コード 2",
    bare.exitCode === 2 && bare.diagnostics[0]?.code === "E0457",
    JSON.stringify(bare).slice(0, 140));
  const withProj = rana.run(P + "main: 42,", OPTS);
  check("project があれば main の値が返る",
    withProj.exitCode === 0 && withProj.value === "42");
}

// 対になっていないサロゲート: ソースはエラー、tokenize は止まらない
{
  const bad = P + 'main: "a' + "\uD800" + '",';
  const d = rana.check(bad).diagnostics;
  check("対になっていないサロゲートを含むソースは構文エラー",
    d.length >= 1 && d[0].severity === "error");
  let threw = false;
  try { rana.tokenize(bad); } catch { threw = true; }
  check("tokenize は対になっていないサロゲートでも例外にならない", !threw);
  const echo = rana.run(P + `main: do {
  name <- Io.read-line,
  case name
    | Some s -> Io.print s
    | None   -> Io.print "",
},`, { stdin: "a\uD800b\n", args: [], maxMemoryBytes: OPTS.maxMemoryBytes });
  check("標準入力の対になっていないサロゲートは U+FFFD になる",
    echo.events[0]?.text === "a\uFFFDb", JSON.stringify(echo.events));
}

// 終了コード（検査のエラーは 2、実行時の失敗は 3）
{
  const typeErr = rana.run(P + 'main: + 1 "a",', OPTS);
  check("検査のエラーで終わると終了コード 2", typeErr.exitCode === 2, `exitCode=${typeErr.exitCode}`);
  const deep = rana.run(P + `loop: Num -> Num,
loop: \\n. loop (+ n 1),

main: loop 0,`, OPTS);
  const dd = deep.diagnostics[0];
  check("実行時の失敗は終了コード 3 で、メモリ不足が位置なし（0, 0）",
    deep.exitCode === 3 && dd && dd.from === 0 && dd.to === 0 &&
    dd.message.includes("out of memory"),
    `exitCode=${deep.exitCode} ${JSON.stringify(deep.diagnostics)}`);
  const t = rana.test('a: Test.eq "x" 1 2,\nmain: 1,');
  check("test は全体の exitCode を返す（失敗で 1）",
    t.exitCode === 1 && t.results[0]?.pass === false, JSON.stringify(t));
}

// 例の一覧（src/examples.ts）をすべて実行する
{
  const { EXAMPLES } = await import(path.join(root, "src", "examples.ts"));
  const expected = {
    fact: "120",
    case: '"one: 7"',
    pipe: "171700",
    text: '"8 語のうち、違う単語は 5 種類です"',
    map: "Some 120",
    set: "[1 2 3 4]",
    interp: '"rei は 20 歳です。波括弧は { } と書きます"',
    num: "2/3",
    regex: "True",
    path: '"ファイル名は report.txt です"',
  };
  for (const e of EXAMPLES) {
    // 画面と同じく、runAsync があれば（0.13〜）それで実行する
    const r = typeof rana.runAsync === "function" ? await rana.runAsync(e.code, OPTS) : rana.run(e.code, OPTS);
    let ok = r.exitCode === 0 && r.diagnostics.length === 0;
    if (expected[e.id]) ok = ok && r.value === expected[e.id];
    if (e.id === "io") ok = ok && r.events[0]?.text === "hello, rei\n";
    if (e.id === "random") ok = ok && /^[1-6]\n$/.test(r.events[0]?.text ?? "");
    // Http の例は外のネットワークに出る。届けばリリースの名前、届かない環境では
    // 失敗の表示（NetworkError など）になる。どちらも例として正しい動き。
    if (e.id === "http") {
      ok = ok && /^(Rana の最新のリリース: v\d|失敗しました: )/.test(r.events[0]?.text ?? "");
    }
    check(`例「${e.title}」`, ok, JSON.stringify(r).slice(0, 140));
  }
}

// runAsync と Http（0.13〜）
if (typeof rana.runAsync === "function") {
  const plain = await rana.runAsync(P + "main: + 1 2,", OPTS);
  check("runAsync は run と同じ結果を Promise で返す", plain.exitCode === 0 && plain.value === "3",
    JSON.stringify(plain));
  const http = P + `main: do {
  r <- Fail.to-result (Http.get-text "http://127.0.0.1:1/"),
  Io.println (inspect r),
},`;
  const refused = await rana.runAsync(http, OPTS);
  check("応答のない相手への Http は Err (NetworkError …) になる（runAsync）",
    (refused.events[0]?.text ?? "").startsWith("Err (NetworkError"), JSON.stringify(refused.events).slice(0, 200));
  const sync = rana.run(http, OPTS);
  check("Http を使うプログラムは run（同期）では動かない（R0001、終了コード 3）",
    sync.exitCode === 3 && sync.diagnostics[0]?.code === "R0001", JSON.stringify(sync).slice(0, 200));
} else {
  check("runAsync がある（0.13〜）", false, "default export に runAsync がありません");
}

// Num は正確な有理数（据え置き）
{
  const frac = rana.run(P + "main: + 1/3 1/3,", OPTS);
  check("分数リテラルの計算は正確（1/3 + 1/3 = 2/3）", frac.value === "2/3", JSON.stringify(frac));
  const toks = rana.tokenize("1/3");
  check("分数リテラル 1/3 は1つの number トークン", toks.length === 1 && toks[0].kind === "number", JSON.stringify(toks));
}

// ブラウザで使えない入出力（0.8: Fail 効果を起こす。受け止めれば Err の値）
{
  const unhandled = rana.run(P + `main: do {
  r <- Io.remove-file "x",
  Io.println (inspect r),
},`, OPTS);
  check("受け止めていない Fail 効果は検査エラー（E0540、終了コード 2）",
    unhandled.exitCode === 2 && unhandled.diagnostics[0]?.code === "E0540",
    JSON.stringify(unhandled).slice(0, 160));
  const rm = rana.run(P + `main: do {
  r <- Fail.to-result (Io.remove-file "x"),
  Io.println (inspect r),
},`, OPTS);
  check("Fail.to-result で受け止めると Err (IoError …) が返る",
    (rm.events[0]?.text ?? "").startsWith("Err (IoError"), JSON.stringify(rm.events));
  const ex = rana.run(P + `main: do {
  b <- Io.exists? "x",
  Io.println (inspect b),
},`, OPTS);
  check("Io.exists? は False を返す", ex.events[0]?.text === "False\n", JSON.stringify(ex.events));
  const cd = rana.run(P + `main: do {
  d <- Io.current-dir,
  Io.println d,
},`, OPTS);
  check("Io.current-dir は \"/\" を返す", cd.events[0]?.text === "/\n", JSON.stringify(cd.events));
}

// tokenize の応答（大きな入力: 1万行）
{
  let body = "";
  for (let i = 0; i < 10000; i++) body += `f${i}: \\x. + x 1, ; 注釈 😀\n`;
  const big = P + body + "main: 1,\n";
  const s = performance.now();
  const toks = rana.tokenize(big);
  console.log(`tokenize 10000行 (${big.length}文字): ${Math.round(performance.now() - s)}ms, ${toks.length}トークン`);
  check("tokenize は1万行でも例外にならない", toks.length > 0);
}

console.log(failures === 0 ? "すべて ok" : `${failures} 件 NG`);
process.exit(failures === 0 ? 0 : 1);

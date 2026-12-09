// 本物の Rana（public/rana/rana.js、ビルド時に取得したもの）で
// 取り決めと動作を確かめる確認スクリプト。Node 22 以降で動く。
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

// 位置（UTF-16）: 絵文字と日本語
{
  const src = '"😀" 注 ; 注釈\nx : 1';
  const toks = rana.tokenize(src);
  check("tokenize の位置が UTF-16 で合っている",
    toks.length === 6 && toks[0].from === 0 && toks[0].to === 4 &&
    src.slice(toks[2].from, toks[2].to) === "; 注釈",
    JSON.stringify(toks));
  const src2 = '#ns(main\nmain : + 1 "あ")';
  const d = rana.check(src2).diagnostics[0];
  check("診断の位置が UTF-16 で合っている",
    d && src2.slice(d.from, d.to) === '"あ"',
    JSON.stringify(d));
}

// コメント規則（0.22: ; から行末まで、範囲コメントは廃止）
{
  const src = "f : \\ ;; 引数 ;; Int ,";
  const toks = rana.tokenize(src);
  const comment = toks.find((t) => t.kind === "comment");
  check(";; の後ろは行末まで全部コメント（範囲コメント廃止）",
    comment && src.slice(comment.from, comment.to) === ";; 引数 ;; Int ,",
    JSON.stringify(toks));
  const doc = rana.tokenize(";;; 説明\nx");
  check(";;; は doc-comment", doc[0]?.kind === "doc-comment");
  const semi = rana.tokenize("a;b");
  check("; 1つでもコメントが始まり、トークンを区切る",
    semi.length === 2 && semi[1].kind === "comment");
}

// 対になっていないサロゲート: ソースはエラー、tokenize は止まらない
{
  const bad = '#ns(main main : "a' + "\uD800" + '")';
  const d = rana.check(bad).diagnostics;
  check("対になっていないサロゲートを含むソースは構文エラー",
    d.length === 1 && d[0].severity === "error");
  let threw = false;
  try { rana.tokenize(bad); } catch { threw = true; }
  check("tokenize は対になっていないサロゲートでも例外にならない", !threw);
  const echo = rana.run('#ns(main main : #io(io.read-all (\\ _ , io.print %1)))',
    { stdin: "a\uD800b", args: [], maxMemoryBytes: OPTS.maxMemoryBytes });
  check("標準入力の対になっていないサロゲートは U+FFFD になる",
    echo.events[0]?.text === "a\uFFFDb", JSON.stringify(echo.events));
}

// 終了コード（0.21〜: 検査のエラーは 2、実行時の失敗は 3）
{
  const typeErr = rana.run('#ns(main main : + 1 "a")', OPTS);
  check("検査のエラーで終わると終了コード 2", typeErr.exitCode === 2, `exitCode=${typeErr.exitCode}`);
  const deep = rana.run(`#ns(main
loop : -> Num Num ,
loop : \\ _ , loop (+ %1 1) ,
main : loop 0
)`, OPTS);
  const dd = deep.diagnostics[0];
  check("実行時の失敗は終了コード 3 で、メモリ不足が位置なし（0, 0）",
    deep.exitCode === 3 && dd && dd.from === 0 && dd.to === 0 &&
    (dd.message.includes("out of memory") || dd.message.includes("メモリが足りません")),
    `exitCode=${deep.exitCode} ${JSON.stringify(deep.diagnostics)}`);
  const t = rana.test('#ns(main a : test.eq "x" 1 2 , main : 1)');
  check("test は全体の exitCode を返す（失敗で 1）",
    t.exitCode === 1 && t.results[0]?.pass === false, JSON.stringify(t));
}

// 例の一覧（src/examples.ts）をすべて実行する
{
  const { EXAMPLES } = await import(path.join(root, "src", "examples.ts"));
  const expected = {
    fact: "120",
    case: '"many"',
    regex: "true",
    pipe: "171700",
    text: '"8 語のうち、違う単語は 5 種類です"',
    map: "some 2",
    set: "#list(1 2 3 4)",
    fmt: '"rei は 20 歳です。波括弧は { } と書きます"',
    num: "2/3",
    path: '"ファイル名は report.txt です"',
  };
  for (const e of EXAMPLES) {
    const r = rana.run(e.code, OPTS);
    let ok = r.exitCode === 0 && r.diagnostics.length === 0;
    if (expected[e.id]) ok = ok && r.value === expected[e.id];
    if (e.id === "io") ok = ok && r.events[0]?.text === "hello, rei\n";
    if (e.id === "random") ok = ok && /^[1-6]\n$/.test(r.events[0]?.text ?? "");
    check(`例「${e.title}」`, ok, JSON.stringify(r).slice(0, 140));
  }
}

// 0.23〜: Num は正確な有理数、単独ソースのモード（N81）
{
  const frac = rana.run("#ns(main main : + 1/3 1/3)", OPTS);
  check("分数リテラルの計算は正確（1/3 + 1/3 = 2/3）", frac.value === "2/3", JSON.stringify(frac));
  const bare = rana.run("main : 42", OPTS);
  check("#ns に包まない単独ソースもそのまま動く", bare.value === "42" && bare.exitCode === 0, JSON.stringify(bare).slice(0, 120));
  const toks = rana.tokenize("1/3");
  check("分数リテラル 1/3 は1つの number トークン", toks.length === 1 && toks[0].kind === "number", JSON.stringify(toks));
}

// ブラウザで使えない入出力の値
{
  const prog = (call, arms) =>
    `#ns(main main : #io((${call}) (\\ _ , #case(%1 ${arms}))))`;
  const okErr = '(ok _ , io.println "ok") (err e , io.println "err")';
  for (const name of ["io.read-file", "io.remove-file", "io.make-dir", "io.real-path", "io.glob"]) {
    const arg = name === "io.glob" ? '"*"' : '"x"';
    const r = rana.run(prog(`${name} ${arg}`, okErr), OPTS);
    check(`${name} は err を返す`, r.events[0]?.text === "err\n", JSON.stringify(r.events));
  }
  for (const name of ["io.exists?", "io.file?", "io.dir?"]) {
    const r = rana.run(`#ns(main main : #io((${name} "x") (\\ _ , io.println (show %1))))`, OPTS);
    check(`${name} は false を返す`, r.events[0]?.text === "false\n", JSON.stringify(r.events));
  }
  const cd = rana.run('#ns(main main : #io(io.current-dir (\\ _ , io.println %1)))', OPTS);
  check("io.current-dir は \"/\" を返す", cd.events[0]?.text === "/\n", JSON.stringify(cd.events));
}

// tokenize の応答（大きな入力: 1万行）
{
  let body = "";
  for (let i = 0; i < 10000; i++) body += `f${i} : \\ _ , + %1 1 , ; 注釈 😀\n`;
  const big = "#ns(main\n" + body + "main : 1\n)\n";
  const s = performance.now();
  const toks = rana.tokenize(big);
  console.log(`tokenize 10000行 (${big.length}文字): ${Math.round(performance.now() - s)}ms, ${toks.length}トークン`);
  check("tokenize は1万行でも例外にならない", toks.length > 0);
}

console.log(failures === 0 ? "すべて ok" : `${failures} 件 NG`);
process.exit(failures === 0 ? 0 : 1);

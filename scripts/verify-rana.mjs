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
check("version / specVersion がある",
  typeof rana.version === "string" && typeof rana.specVersion === "string",
  `${rana.version} / ${rana.specVersion}`);

const OPTS = { stdin: "rei\n", args: [], maxMemoryBytes: 256 * 1024 * 1024 };

// 位置（UTF-16）: 絵文字と日本語
{
  const src = '"😀" 注 ;; 注釈\nx : 1';
  const toks = rana.tokenize(src);
  check("tokenize の位置が UTF-16 で合っている",
    toks.length === 6 && toks[0].from === 0 && toks[0].to === 4 &&
    src.slice(toks[2].from, toks[2].to) === ";; 注釈",
    JSON.stringify(toks));
  const src2 = '#ns(main\nmain : + 1 "あ")';
  const d = rana.check(src2).diagnostics[0];
  check("診断の位置が UTF-16 で合っている",
    d && src2.slice(d.from, d.to) === '"あ"',
    JSON.stringify(d));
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

// 例と基本動作
{
  const fact = rana.run(`#ns(main
fact : -> Int Int ,
fact : \\ _ , #case((= %1 0) (true , 1)
                            (false , * %1 (fact (- %1 1)))) ,
main : fact 5
)`, OPTS);
  check("階乗の例が 120 を返す", fact.value === "120", JSON.stringify(fact));
  const deep = rana.run(`#ns(main
loop : -> Int Int ,
loop : \\ _ , loop (+ %1 1) ,
main : loop 0
)`, OPTS);
  const dd = deep.diagnostics[0];
  check("深い再帰は「メモリが足りません」で、位置なし（0, 0）で返る",
    deep.exitCode === 1 && dd && dd.from === 0 && dd.to === 0 &&
    dd.message.includes("メモリが足りません"),
    JSON.stringify(deep.diagnostics));
}

// ブラウザで使えない入出力の値
{
  const prog = (call, arms) =>
    `#ns(main main : #io((${call}) (\\ _ , #case(%1 ${arms}))))`;
  const rf = rana.run(prog('io.read-file "x"', '(ok _ , io.println "ok") (err e , io.println "err")'), OPTS);
  check("io.read-file は err を返す", rf.events[0]?.text === "err\n");
  const env = rana.run(prog('io.env "HOME"', '(some _ , io.println "some") (none , io.println "none")'), OPTS);
  check("io.env は none を返す", env.events[0]?.text === "none\n");
  const ex = rana.run('#ns(main main : #io((io.exists? "x") (\\ _ , io.println (show %1))))', OPTS);
  check("io.exists? は false を返す", ex.events[0]?.text === "false\n");
  const rn = rana.run(prog('io.run "echo" #list() ""', '(ok _ , io.println "ok") (err e , io.println "err")'), OPTS);
  check("io.run は err を返す", rn.events[0]?.text === "err\n");
}

// tokenize の応答（大きな入力）
{
  let body = "";
  for (let i = 0; i < 1000; i++) body += `f${i} : \\ _ , + %1 1 , ;; 注釈 😀\n`;
  const big = "#ns(main\n" + body + "main : 1\n)\n";
  const s = performance.now();
  const toks = rana.tokenize(big);
  console.log(`tokenize 1000行 (${big.length}文字): ${Math.round(performance.now() - s)}ms, ${toks.length}トークン`);
}

console.log(failures === 0 ? "すべて ok" : `${failures} 件 NG`);
process.exit(failures === 0 ? 0 : 1);

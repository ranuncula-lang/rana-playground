// ビルド時に Rana の wasm 版リリース成果物を取得し、public/rana/ に置く。
// 実行時には GitHub から読まない（成果物は静的ファイルとして同梱する）。
//
// 取得する版は public/rana-config.json の ranaVersion が唯一の指定場所。
// リリースは設定の ranaRepo のリポジトリのタグ v<ranaVersion>、成果物は
// rana.js / rana_web.js / code-*.wasm（と、あれば regex.wasm）で、同じフォルダに置く。
// 0.12.0 から Rana は Scala 版になり、リポジトリは ranuncula-lang/Rana に移った
// （本番の設定は ranaRepo: "ranuncula-lang/Rana"）。ranaRepo を省略すると、
// 0.11.1 までの OCaml 版のリポジトリ ranuncula-lang/Ranuncula（アーカイブ済み）から取る。
// ファイル名は OCaml 版と同じで、Scala 版は正規表現を内蔵するので regex.wasm は無くてもよい。
// mode が "mock" のときは何もしない。

import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(
  await readFile(path.join(root, "public", "rana-config.json"), "utf8"),
);

if (config.mode !== "wasm") {
  console.log(`fetch-rana: mode が "${config.mode}" なので取得しません`);
  process.exit(0);
}

const version = config.ranaVersion;
const outDir = path.join(root, "public", "rana");
const marker = path.join(outDir, ".version");
if (
  existsSync(marker) &&
  (await readFile(marker, "utf8")).trim() === version &&
  existsSync(path.join(outDir, "rana.js"))
) {
  console.log(`fetch-rana: Rana ${version} は取得済みです`);
  process.exit(0);
}

const tag = `v${version}`;
// GitHub の API（api.github.com）は使わず、リリースの成果物を URL で直接取得する。
// API は認証なしだと 1 時間に 60 回までで、ビルド環境（Cloudflare など）は
// IP を共有しているため、この制限に当たってビルドが落ちることがある。
// リリースのリポジトリは設定の ranaRepo（省略時は OCaml 版の ranuncula-lang/Ranuncula）。
const repo = config.ranaRepo ?? "ranuncula-lang/Ranuncula";
const base = `https://github.com/${repo}/releases/download/${tag}/`;

/**
 * 取得する。通信の一時的な失敗に備えて、間を空けて 3 回まで試す。
 * optional なら、リリースに無い（404）ときは null を返す。
 */
async function download(name, { optional = false } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(base + name, {
        headers: { "User-Agent": "rana-playground-build" },
      });
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      if (res.status === 404 && optional) return null;
      lastError = new Error(`${name} が取得できません (${res.status})`);
      // 404 は版の指定違いなので、やり直しても変わらない
      if (res.status === 404) break;
    } catch (e) {
      lastError = e;
    }
    if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  throw new Error(`リリース ${tag}: ${lastError instanceof Error ? lastError.message : lastError}`);
}

console.log(`fetch-rana: ${base} から取得します`);
const files = new Map();
for (const name of ["rana.js", "rana_web.js"]) {
  files.set(name, await download(name));
}
// regex.wasm は OCaml 版の正規表現の拡張。Scala 版（0.12〜）は正規表現を内蔵していて
// 使わないので、リリースに無くても続ける。
const regex = await download("regex.wasm", { optional: true });
if (regex) files.set("regex.wasm", regex);
else console.log("fetch-rana: regex.wasm はリリースにないので取得しません");
// 本体の wasm は code-<ハッシュ>.wasm という名前で、その名前は rana_web.js の中に書かれている。
// 書き方は版によって違う: OCaml 版は "code-<ハッシュ>"、Scala 版は ./code-<ハッシュ>.wasm。
const webJs = new TextDecoder().decode(files.get("rana_web.js"));
const codeNames = [
  ...new Set([...webJs.matchAll(/code-([0-9a-f]+)(?:\.wasm)?["'\s]/g)].map((m) => `code-${m[1]}`)),
];
if (codeNames.length !== 1) {
  throw new Error(
    `rana_web.js から本体の wasm の名前（code-*.wasm）を1つに決められません: ${codeNames.join(", ") || "見つかりません"}`,
  );
}
const codeName = `${codeNames[0]}.wasm`;
files.set(codeName, await download(codeName));

await mkdir(outDir, { recursive: true });
// 古い code-*.wasm が残ると、どの版の本体か分からなくなるので消す。
const { rm } = await import("node:fs/promises");
for (const name of await readdir(outDir)) {
  if (/^code-.+\.wasm$/.test(name)) await rm(path.join(outDir, name));
}

for (const [name, buf] of files) {
  await writeFile(path.join(outDir, name), buf);
  console.log(`fetch-rana: ${name} (${buf.length} bytes)`);
}
await writeFile(marker, version + "\n");
console.log(`fetch-rana: Rana ${version} を public/rana/ に置きました`);

// ビルド時に Rana の wasm 版リリース成果物を取得し、public/rana/ に置く。
// 実行時には GitHub から読まない（成果物は静的ファイルとして同梱する）。
//
// 取得する版は public/rana-config.json の ranaVersion が唯一の指定場所。
// リリースは ranuncula-lang/Ranuncula のタグ v<ranaVersion>、成果物は
// rana.js / rana_web.js / code-*.wasm / regex.wasm の4つで、同じフォルダに置く。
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
const api = `https://api.github.com/repos/ranuncula-lang/Ranuncula/releases/tags/${tag}`;
console.log(`fetch-rana: ${api} を確認しています`);
const relRes = await fetch(api, {
  headers: { "User-Agent": "rana-playground-build" },
});
if (!relRes.ok) {
  throw new Error(`リリース ${tag} が取得できません (${relRes.status})`);
}
const rel = await relRes.json();
const wanted = (name) =>
  name === "rana.js" ||
  name === "rana_web.js" ||
  name === "regex.wasm" ||
  /^code-.+\.wasm$/.test(name);
const assets = rel.assets.filter((a) => wanted(a.name));
if (assets.length !== 4) {
  throw new Error(
    `リリース ${tag} の成果物が4つ揃いません: ${assets.map((a) => a.name).join(", ")}`,
  );
}

await mkdir(outDir, { recursive: true });
// 古い code-*.wasm が残ると、どの版の本体か分からなくなるので消す。
const { rm } = await import("node:fs/promises");
for (const name of await readdir(outDir)) {
  if (/^code-.+\.wasm$/.test(name)) await rm(path.join(outDir, name));
}

for (const asset of assets) {
  const res = await fetch(asset.browser_download_url, {
    headers: { "User-Agent": "rana-playground-build" },
  });
  if (!res.ok) {
    throw new Error(`${asset.name} が取得できません (${res.status})`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  await writeFile(path.join(outDir, asset.name), buf);
  console.log(`fetch-rana: ${asset.name} (${buf.length} bytes)`);
}
await writeFile(marker, version + "\n");
console.log(`fetch-rana: Rana ${version} を public/rana/ に置きました`);

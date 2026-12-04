# Ranuncula Playground

Ranuncula（静的型付き・遅延評価の関数型言語）のブラウザ playground です。
コードを書いて、その場で実行・型検査・テストができます。サーバ側の処理はなく、
静的ファイルだけで動きます。処理系 Rana は Web Worker の中で動かします。

現在は、本物の wasm 版 Rana がまだないため、取り決めに合わせた
**モック Rana**（JavaScript 製）で動いています。

## 画面

- コード欄（CodeMirror 6。vim キー操作を切り替え可能）
- 標準入力欄 / 引数欄（空白区切り、`io.args` 用）
- 出力欄（`io.print` / `io.println` は通常色、`io.eprint` は赤で、出た順に表示）
- 診断欄（エラー / 警告。クリックで該当位置へ移動）
- 実行 / 型検査 / テスト / 停止ボタン
- 使っている Rana と仕様の版、メモリ上限（256MB）、打ち切り時間（10秒）の表示

実行は10秒で打ち切ります。打ち切りと停止ボタンは、どちらも Worker ごと
終了させて新しい Worker を作り直します。

入力が `#ns(` で始まらない場合は、`#ns(main main : 入力 )` の形に自動で
包んで実行するモードがあります（切り替え可能）。診断の位置は、包んだ
接頭辞の分を差し引いて元の入力の位置に戻して表示します。

コードは gzip 圧縮して URL の `#` 以降に埋め込めます（共有ボタン）。
その URL を開くと、同じコードが入った状態で開きます。

## 開発

```sh
npm install   # .npmrc で legacy-peer-deps を有効にしている
npm run dev   # 開発サーバ
npm test      # 自動テスト（vitest）
npm run build # dist/ に静的ファイルを出力
```

## モック Rana

モックは `src/rana/mock.ts`。`tokenize` だけは仕様 Draft 0.16.0 の
字句規則に合わせて実装してあり（`src/rana/tokenize.ts`）、色付けの
確認に使えます。色付けは別に文法を書かず、`tokenize` の結果を使います。

`run` / `check` / `test` は決まった応答を返しますが、画面の確認用に
コメントで引き金を用意しています。

| 書き方 | ふるまい |
|---|---|
| `;; mock:error` | 診断（error）を返す |
| `;; mock:warning` | 診断（warning）を返す |
| `;; mock:exit 3` | 終了コード 3 で終わる |
| `;; mock:stderr` | 標準エラーへの出力を出す |
| `;; mock:fail` | テスト結果を失敗にする |
| `;; mock:hang` | 終わらない（打ち切り／停止の確認用） |

また `io.read-line` を含むソースでは標準入力の1行目で挨拶し、
`fact` を含むソースでは値 `120` を返します。括弧が閉じていない場合は
error の診断を出します。

## 設定ファイル（モックと本物の切り替え）

`public/rana-config.json` が唯一の設定ファイルです
（ビルド後は `dist/rana-config.json` として配信され、再ビルドなしで書き換えられます）。

```json
{
  "mode": "mock",
  "ranaVersion": "mock-0.1.0",
  "specVersion": "Draft 0.16.0",
  "wasmUrl": "https://github.com/rei78-4e/Ranuncula/releases/download/rana-wasm-0.1.0/rana-wasm.js",
  "maxMemoryBytes": 268435456,
  "timeoutMs": 10000
}
```

- `mode`: `"mock"` で同梱モック、`"wasm"` で `wasmUrl` から本物を読み込む
- `ranaVersion` / `specVersion`: 画面に表示する版
- `wasmUrl`: wasm 版 Rana を取る URL（GitHub リリースの添付ファイルを想定）
- `maxMemoryBytes`: `run` に渡すメモリ上限（256MB）
- `timeoutMs`: 実行の打ち切り（10秒）

## 本物の wasm 版 Rana への差し替え

1. wasm 版 Rana を ES モジュールとして読み込める形で配る。
   モジュールは **default export として** 取り決めの4関数
   （`run` / `check` / `test` / `tokenize`）を持つオブジェクトを返すか、
   `globalThis.Rana` に置くこと（現状の Worker はこの2通りに対応）。
2. `rana-config.json` の `mode` を `"wasm"` にし、`wasmUrl` と
   `ranaVersion` / `specVersion` を実際の値に書き換える。
3. 位置（`from` / `to`）が UTF-16 コード単位であることを本物側でも守る。
   OCaml 側がバイト位置で返す場合は、変換層が要る（取り決めへの報告参照）。

調査済みの前提（Rana 側）: 多倍長整数は ocaml-wasm の `zarith_stubs_js`
（wasm-latest ブランチ）で動作。拡張は公開関数4つだけなのでブラウザの
WebAssembly 機構に差し替え済み。試作 wasm 版は約1.4MB、Node で
448件中440件のテストが通過（残りは WASI を使う拡張と `io.run` で、
どちらもブラウザでは使わない）。速さはネイティブの約1.6倍の時間。

## Cloudflare への置き方（rana.rei78.cc）

静的ファイルだけなので、どちらでも動きます。

### Workers（静的アセット）

同梱の `wrangler.toml` を使う場合:

```sh
npm run build
npx wrangler deploy
```

カスタムドメイン `rana.rei78.cc` は `wrangler.toml` の `routes` で指定済みです。
Cloudflare 側で対象ゾーン（rei78.cc）にこの Worker を向けてください。

### Pages

```sh
npm run build
npx wrangler pages deploy dist --project-name rana-playground
```

プロジェクト作成後、Pages の設定でカスタムドメイン `rana.rei78.cc` を
割り当ててください。

## Rana との取り決めについて（報告メモ）

作業中に見つけた不足・不都合は、取り決めを変えずに次のとおり報告します
（詳細は playground の課題として別途共有）。

1. **読み込み方法が未定義**: 「Worker の中で読み込まれ、オブジェクトとして
   使える」までは決まっているが、そのオブジェクトをどう受け取るか
   （ES モジュールの default export か、グローバル変数か）が未定義。
   案: default export を正とし、名前は `Rana` に統一する。
2. **初期化と版情報の取得手段がない**: 4関数に版を返す口がないため、
   playground は設定ファイルの値を表示するしかない。wasm 側の版違いを
   検出できない。案: `run` 等の結果に版を含めるか、5つ目の関数ではなく
   モジュール export に `version` / `specVersion` を持たせる。
3. **位置の単位の変換責任が曖昧**: UTF-16 コード単位と決まっているが、
   OCaml 側の内部位置（バイト位置想定）からの変換を Rana 側が担うのか
   明記がない。案: 変換は Rana 側の責務と明記する。
4. **非同期か同期か未定義**: 4関数が Promise を返してよいか未定義。
   playground は両対応にしている。案: 「同期でも Promise でもよい」と明記。
5. **`tokenize` の呼び出し頻度**: 色付けのため編集のたびに呼ぶ。
   大きな入力での応答性は本物で要確認。現状はデバウンスで吸収している。
6. **`io.exit` の値と `exitCode` の対応、`value` が表示用文字列である点**は
   取り決めどおりで問題なし。

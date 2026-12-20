# Ranuncula Playground

Ranuncula（静的型付き・遅延評価の関数型言語）のブラウザ playground です。
コードを書いて、その場で実行・型検査・テストができます。サーバ側の処理はなく、
静的ファイルだけで動きます。処理系 Rana は Web Worker の中で動かします。

現在は **本物の wasm 版 Rana 0.13.0**（言語 Ranuncula 0.13 Beta、Scala 版）で動いています。
Rana の成果物はビルド時に GitHub リリースから取得して同梱します
（実行時に GitHub からは読みません）。試験用のモック Rana
（JavaScript 製）も残してあり、設定で切り替えられます。

## 画面

- コード欄（CodeMirror 6。vim キー操作はデフォルト有効で、切り替え可能。
  挿入モードの `jj` は Esc、`:w` / `:wq` と Ctrl-Enter（Mac は Cmd-Enter も）は即時実行。
  Ctrl-Enter は標準入力欄・引数欄からも効く。
  Tab はインデント（キーボードでエディタの外へ出るときは Esc の直後に Tab）。
  Esc でフォーカスがエディタの外に落ちたら自動で戻す。
  ツールバーのボタンをマウスで押してもフォーカスはエディタに残る）
- 書きかけのコード・標準入力・引数・vim と自動追加の設定は localStorage に
  保存し、再読み込みしても残る（共有 URL で開いた場合は共有コードが優先。
  編集すると URL の `#` は外れる）
- 例の一覧（入出力（do と Io）、階乗、パターン、|> と List、テキスト処理、
  Map、Set、文字列の埋め込み、数、正規表現、乱数、ネットワーク（Http）、パス）。
  `src/examples.ts`、言語仕様（Ranuncula 0.13）の書き方の慣習に従う）
- 実行は、Rana の `runAsync`（0.13〜）で行う（Http を使うかどうかに関わらず）。
  実行中は経過秒数と「停止ボタンで止められます」を出す。Http の応答を待っている間も
  停止と 10 秒の打ち切りが効く（どちらも Worker ごと終了させる）
- 終了コードの意味の表示（2 は「検査のエラー」、3 は「実行時の失敗」。
  仕様 0.21〜）。テスト結果には全体の成功／失敗のまとめも出す
- 画面の見た目は Rust Playground に寄せた（ベージュの背景、オレンジの
  実行ボタン、白いエディタ、淡い実行結果パネル）
- 実行時間の計測（実行・型検査・テストのたびに、Worker の中で Rana の処理に
  かかった時間と、通信・待ちを含む全体の時間を表示。直近10回は履歴の表に残す。
  打ち切り・停止は経過時間だけ記録する。関数ごとの内訳は Rana 側に計測の
  仕組みがないため出せない）
- 処理時間の内訳（「処理時間の内訳も測る」をオンにしたとき）。最小のプログラムの
  型検査（固定分）、このコードの型検査、本体を交互に3回ずつ測り直し、中央値の差から
  「固定分（標準ライブラリの準備など）／このコードの検査／評価と出力（テストの実行）」
  を見積もる。ブラウザは wasm を使ううちに最適化して速くなるので、1回空回ししてから測る。
  本体が 500ms 以上かかるときは本体は測り直さない
- 標準入力欄 / 引数欄（空白区切り、`io.args` 用）
- 出力欄（`io.print` / `io.println` は通常色、`io.eprint` は赤で、出た順に表示）
- 診断欄（エラー / 警告。クリックで該当位置へ移動。
  実行時のエラーなど位置のない診断（`from` と `to` が 0）は、
  位置を示さず下線も引かない）
- 実行 / 型検査 / テスト / 停止ボタン
- 使っている Rana と言語の版（モジュールが返した値）、メモリ上限（256MB）、
  打ち切り時間（10秒）の表示。設定ファイルの版と食い違う場合は警告も出す

実行は10秒で打ち切ります。打ち切りと停止ボタンは、どちらも Worker ごと
終了させて新しい Worker を作り直します。

Worker の中では Rana はメモリ使用量を測れないため、深い再帰は
「メモリが足りません」の実行時エラーで止まりますが、大きなデータを
作るプログラムでは Worker ごと落ちることがあります。その場合は
Worker の異常終了を検知して「メモリが足りないか、実行が異常終了
しました」と表示し、Worker を作り直すので、続けて実行できます。

run には `project { entry: Main.main, },` が要るので、入力に
`project {` がない場合は自動で足すモードがあります（切り替え可能）。
`main:` の束縛があればヘッダだけ、式だけの入力なら `main: ` と
終わりの `,` も足します。
診断の位置は、足した接頭辞の分を差し引いて元の入力の位置に戻して
表示します。

コードは gzip 圧縮して URL の `#` 以降に埋め込めます（共有ボタン）。
その URL を開くと、同じコードが入った状態で開きます。

## 開発

```sh
npm install        # .npmrc で legacy-peer-deps を有効にしている
npm run dev        # 開発サーバ（起動前に Rana の成果物を取得する）
npm test           # 自動テスト（vitest、モックで回す）
npm run build      # dist/ に静的ファイルを出力（前に Rana の成果物を取得）
npm run verify-rana # 本物の Rana で取り決めと動作を確認（Node 24 以降）
```

`npm run build` と `npm run dev` の前には `scripts/fetch-rana.mjs` が
自動で走り、`public/rana-config.json` の `ranaRepo` と `ranaVersion` が指すリリース
（今は ranuncula-lang/Rana のタグ `v<版>`）から成果物
（`rana.js` / `rana_web.js` / `code-*.wasm`、あれば `regex.wasm`）を取得して
`public/rana/` に置きます。取得済みなら何もしません。
GitHub の API は使わず、リリースの成果物を URL で直接取得します
（API は認証なしだと 1 時間に 60 回までで、IP を共有するビルド環境では
制限に当たることがあるため）。本体の `code-*.wasm` の名前は `rana_web.js` の
中から読み取ります（OCaml 版の `"code-<ハッシュ>"` と Scala 版の
`./code-<ハッシュ>.wasm` のどちらの書き方も読めます）。通信の一時的な失敗は
3 回まで試し直します。`regex.wasm` は OCaml 版の正規表現の拡張で、Scala 版
（0.12〜）は正規表現を内蔵しているため、リリースに無ければ取得しません。
リリースのリポジトリは設定の `ranaRepo` で指定します。0.12.0 から Rana は
Scala 版になり、リポジトリは `ranuncula-lang/Rana` に移ったので、本番の設定は
`"ranaRepo": "ranuncula-lang/Rana"` です。省略すると、0.11.1 までの OCaml 版の
リポジトリ `ranuncula-lang/Ranuncula`（アーカイブ済み）から取得します。
`public/rana/` は `.gitignore` 済みで、リポジトリには入れません。

## モック Rana

モックは `src/rana/mock.ts`。`tokenize` だけは言語仕様の
字句規則に合わせて実装してあり（`src/rana/tokenize.ts`）、色付けの
確認に使えます。色付けは別に文法を書かず、`tokenize` の結果を使います。
モックも本物と同じく `version`（`mock-0.13.0`）と `languageVersion`
（`Ranuncula 0.13 Beta`）を返します。モックで動かす場合は設定ファイルの
`mode` を `"mock"` にしてください（版はモックのものが表示され、
本物の版を書いた設定ファイルとは食い違うため警告が出ます。これは
モック動作の確認として想定どおりです）。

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
| `;; mock:wait` | `runAsync` が 3 秒待ってから終わる（応答待ちの表示の確認用） |

また `io.read-line` を含むソースでは標準入力の1行目で挨拶し、
`fact` を含むソースでは値 `120` を返します。括弧が閉じていない場合は
error の診断を出します。

## 設定ファイル（モックと本物の切り替え）

`public/rana-config.json` が唯一の設定ファイルです
（ビルド後は `dist/rana-config.json` として配信され、再ビルドなしで書き換えられます）。

```json
{
  "mode": "wasm",
  "ranaRepo": "ranuncula-lang/Rana",
  "ranaVersion": "0.13.0",
  "languageVersion": "Ranuncula 0.13 Beta",
  "wasmUrl": "./rana/rana.js",
  "maxMemoryBytes": 268435456,
  "timeoutMs": 10000
}
```

- `mode`: `"wasm"` で本物、`"mock"` で同梱モックを読み込む
- `ranaRepo`: リリースを取得する GitHub のリポジトリ（`scripts/fetch-rana.mjs` だけが使う）
- `ranaVersion` / `languageVersion`: 期待する版。**Rana の版を書く場所は
  このファイルだけ**で、ビルド時の取得（`scripts/fetch-rana.mjs`）も
  この `ranaVersion` からリリースのタグを決める。画面に表示するのは
  モジュールが返した版で、ここと食い違う場合は画面に警告を出す
- `wasmUrl`: 同梱した `rana.js` の場所。ページの URL から解決して
  Worker に渡す。`rana.js` は自分の場所から `rana_web.js` と
  `code-*.wasm` を読むので、同じフォルダに置く（OCaml 版の 0.11.1 までは `regex.wasm` も）
- `maxMemoryBytes`: `run` に渡すメモリ上限（256MB）
- `timeoutMs`: 実行の打ち切り（10秒）

## Rana の版を上げるとき

1. `public/rana-config.json` の `ranaVersion` と `languageVersion` を
   新しい版に書き換える（変更はこの1ファイルだけ）。
2. `npm run build` で新しいリリースの成果物が取得され、`dist/` に
   同梱される。版がモジュールと食い違うと画面に警告が出るので、
   それで確認できる。
3. 差し替え前に `npm run verify-rana` で取り決め（4関数、版、
   UTF-16 の位置、対になっていないサロゲートの扱い、ブラウザで
   使えない入出力の値）を確認する。

位置（`from` / `to`）の UTF-16 コード単位への変換は Rana 側の責任で、
playground は変換しません。

## Cloudflare への置き方（rana.rei78.cc）

静的ファイルだけなので、どちらでも動きます。配置側の設定は次のとおりです。

- **ビルドの命令**: `npm run build`
  （`prebuild` で Rana の成果物を GitHub リリースから取得してから
  Vite がビルドします。ビルド環境から github.com への通信が必要です）
- **出力のフォルダ**: `dist/`
- **wasm の MIME 型**: `dist/rana/*.wasm` は `application/wasm` で
  配信してください。同梱の `public/_headers`（ビルドで `dist/_headers`
  になる）が `/rana/*.wasm` に `Content-Type: application/wasm` を
  指定しているので、Workers / Pages のどちらでもそのまま効きます。
  念のため配置後に `curl -I https://rana.rei78.cc/rana/code-<ハッシュ>.wasm` で
  `content-type: application/wasm` が返ることを確認してください
  （`rana.js` が `fetch` で読むため、MIME 型が違うと読み込みに失敗します）。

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
割り当ててください。Pages の Git 連携で置く場合は、ビルドコマンドに
`npm run build`、出力ディレクトリに `dist` を指定します。

## Rana との取り決め（確定）

playground と wasm 版 Rana の間の取り決めは、次の内容で確定しています。

1. **配り方と読み込み**: wasm 版 Rana は ES モジュールとして配り、
   4つの関数（`run` / `check` / `test` / `tokenize`）を持つオブジェクトを
   **default export** する。playground は Worker の中で
   `import(wasmUrl)` して、その default export だけを使う
   （globalThis への対応はしない）。
2. **版の公開**: モジュールは `version`（Rana の版）と `languageVersion`
   （言語の版、例: `Ranuncula 0.8 Beta`）も公開する。画面に表示する版は、設定ファイルの値ではなく
   **モジュールが返した値**とする。設定ファイルに書いた版とモジュールの版が
   食い違う場合は、画面に警告を出す。モックも同じく `version` と
   `languageVersion` を返す。
3. **位置の単位**: 診断と `tokenize` の位置（`from` / `to`）は
   UTF-16 コード単位で数える。内部の位置（バイト位置など）から
   UTF-16 への変換は **Rana の側の責任**とし、playground では変換しない。
4. **同期・非同期**: 4つの関数は、値をそのまま返しても Promise を
   返してもよい。playground は両方に対応する。0.13 から `runAsync(source, options)`
   （`run` と同じ結果を Promise で返す）が加わった。Http を使うプログラムは
   `runAsync` でしか動かない（`run` では R0001 の実行時エラー、終了コード 3）ので、
   playground は `runAsync` があれば常にそれで実行する（`src/rana/worker.ts`）。
5. **入出力の形**（従来どおり）: 入出力はすべて JSON にできる値。
   `run(source, { stdin, args, maxMemoryBytes })` →
   `{ events, exitCode, value, diagnostics }`、
   `check(source)` → `{ diagnostics }`、
   `test(source)` → `{ results, exitCode, diagnostics }`
   （`exitCode` は全体が成功なら 0、失敗があれば 1。0.22 から）、
   `tokenize(source)` → `{ from, to, kind }` の並び。
   診断は `{ severity, message, from, to }`。
6. **位置のない診断**: 実行時のエラーなど位置を持たない診断は、
   `from` と `to` を 0 にして返す。playground は位置なしとして表示し、
   下線は引かない（末尾位置のエラーは `from == to` でも 0 でない値で来る）。
7. **ソースの文字コード**（仕様 Draft 0.18.0〜）: 対になっていない
   サロゲートを含むソースは `check` / `run` で構文エラーになる。
   `tokenize` はエラーにせず色付けを続ける。引数と標準入力の
   対になっていないサロゲートは U+FFFD になる（どちらも Rana 側の処理）。

Rana 0.8.1 で確かめた数値（Node）:

- 起動（モジュールの読み込み）: 約38ms。
- `tokenize`: 10,000行（約259,000文字）で約96ms。
  編集のたびの呼び出しは 150ms のデバウンスのまま。
- 終了コード: 検査のエラーで終わる `run` は 2、実行時の失敗は 3
  （どちらも仕様どおり）。

0.23〜0.27 の主な変更と playground 側の対応:

- `Int` が廃止され、正確な有理数の `Num` になった（`int.*` は `num.*`）。
  例は `Num` に書き換え、分数リテラルの例（`1/3 + 1/3 = 2/3`）を足した。
- 診断に `code`（`E0406` など）が付くようになり、文面は英語になった
  （仕様 0.27 D65: 文面は処理系が定める）。playground はそのまま表示する。
- 単独ソースのモード（0.26 A-3、0.27 N81）: `#ns` に包まない
  束縛だけのソースも `run` でそのまま動くようになった。
  （この単独ソースの扱いは 0.2 で変わり、entry の宣言が要るように
  なった。下の 0.2.0 の節を見てください。）

0.13.0 での変更（ネットワーク）:

- 効果 `Http` が入った（`Http.get`、`Http.get-text`、`Http.post`、`Http.send`）。
  ブラウザ版の `Http.send` はブラウザの `fetch` で、CORS を許していない相手や
  届かない相手は `NetworkError "URL: the request failed (…); … (CORS)"` になる。
- `rana.js` に `runAsync` が加わった。playground は常に `runAsync` で実行する。
  `run`（同期）は fetch の応答を待てないので、Http を使うプログラムは動かない。
- 例に「ネットワーク（Http で公開 API に問い合わせる）」を足した。GitHub の公開 API
  （CORS を許している）から Rana の最新のリリースの名前を取り出す。url を
  `https://github.com/`（CORS を許していない）に替えると NetworkError が表示される。
  GitHub の API は認証なしだと 1 時間に 60 回まで（見る人の IP ごと）。
- `verify-rana` に `runAsync` と Http の確認を足した（応答のない相手は NetworkError、
  `run` では R0001）。例は `runAsync` で流し、Http の例は、ネットワークに届かない
  環境では失敗の表示で ok とする。プロキシの内側では `NODE_USE_ENV_PROXY=1` を付けて流す。

0.12.0 での変更（実装が Scala 版に）:

- Rana の実装が OCaml から Scala（Scala.js、WebAssembly）に替わり、リポジトリは
  `ranuncula-lang/Rana` に移った（`ranuncula-lang/Ranuncula` はアーカイブ）。
  設定に `"ranaRepo": "ranuncula-lang/Rana"` を書いて、そこから取得する。
- ブラウザ版のファイル名と4つの関数の取り決めは同じ。正規表現は本体に内蔵で、
  `regex.wasm` はリリースにない。本体の wasm は約2.7MB（0.11.1 は約0.6MB）。
- ブラウザに WasmGC、tail calls、exnref、js-string builtins が要る
  （Chrome 137、Firefox 134、Safari 26.2 以降）。足りないブラウザでは案内を出す
  （「対応ブラウザ」の節）。`verify-rana` は Node 24 以降で流す。
- 例は 0.11 のまま変えずに動き、`npm run verify-rana`（Node 24）はすべて ok。

0.11.1 での変更（0.8 から 0.9〜0.11 をまとめて対応）:

- 標準ライブラリの見直し（A68）で、例が使っていた名前のうち
  `List.filter`、`List.length`、`Set.to-list`、`Set.size` が消えた。
  共通の名前 `filter`、`length`、`to-list` に直した（`Set.size` も `length`）。
  消えた名前や改名の一覧は Rana のリポジトリの `docs/reference.typ` の
  「0.11 の変更」の章にある（`Set.size` はその一覧に載っていないが、
  Rana は E0562 で `length` を使うよう案内する）。
- 乱数が効果 `Random` になり、`Io.seed` は消えた。乱数の例は
  `Eff.run (Random.with-seed (Random.seed-of 42) (Random.int 1 6))` の形にした
  （同じ種なら、どの処理系でも同じ目が出る）。
- `npm run verify-rana` はすべて ok。

0.8.1 での変更（0.2 から 0.3〜0.8 をまとめて対応）:

- ブロックの中のものは、最後のものも含めて `,` で終える（A48）。
  改行と字下げは意味を持たない。`project { entry: Main.main, },`。
- ラムダは `\x. 本体`（引数の後の `.`）。文字列の埋め込みは `\(式)`。
  `show` は `inspect` に改名。名前空間は `Geo: { ... },` の束縛で作り、
  予約語 `ns` はなくなった（代わりに `effect`、`handle`、`resume`）。
- 効果（`Eff`、`Fail`、ハンドラ）が入った。ファイル入出力は
  `Fail Error` 効果を起こし、受け止めていないと entry で検査エラー
  （E0540）になる。`Fail.to-result` で受け止めると
  `Err (IoError "…: not available in the browser version")` が返る。
- `map`、`fold`、`then`、`pure` がプレリュードの共通の名前になった
  （`List.map` は置かれない。`List.filter` は残る）。
- 例は全部 0.8 の書き方に書き直し、本物で実行確認した。
  「自動で足す」は式だけの入力に終わりの `,` も足すようになった。

0.2.0 での変更（構文の全面刷新。0.1 の形は読まれない）:

- プログラムは `project { entry: Main.main }` + 束縛の並び。
  `run` に project がないソースを渡すと E0457 で終了コード 2 になる。
  playground の「自動で足す」はこのヘッダ（と必要なら `main: `）を足す。
- 構文: `ns Name { }`、束縛 `name: expr`（型注釈は同名の別の束縛）、
  `\x -> e`、`case e` と `| pat ->` の枝、`[1 2 3]`、`%{k v, ...}`、
  `do { x <- e }`、中置は `|>` と `>>` だけ、`,` はただの空白。
- 文字列の埋め込みは `{式}`（エスケープは `\{`）。tokenize は
  `interpolation` という kind で波括弧を返し、予約語は `keyword`。
- 標準ライブラリは大文字化（`List.map`、`Text.*`、`Io.*`）、
  構成子も大文字（`True`、`Some`、`Ok`）。例は全部 0.2 の書き方に
  書き直し、本物で実行確認した。
- ブラウザで使えない入出力は `Err (IoError "…")` の形で返る
  （0.1 の素の `err` から変更）。

0.1.0（Draft 0.28 相当、言語が Draft を抜けた版）での変更:

- 版の公開が `specVersion` から `languageVersion` に変わり、値は
  `Ranuncula 0.1 Beta` のような文字列になった。playground は
  `languageVersion` を見るように合わせた。
- リリースのリポジトリが `ranuncula-lang/Ranuncula` になり、タグは
  `v<版>` の形に戻った。`scripts/fetch-rana.mjs` も合わせた。
- 言語の意味は Draft 0.28 と同じ（0.28 の変更は `,` の意味の
  書き分けのみで、動作は変わらない）。例は全部そのまま動く。

## 対応ブラウザ

Rana 0.12.0 から実装が Scala 版に替わり、ブラウザに WebAssembly の
WasmGC、tail calls、exnref、js-string builtins が要る
（Chrome 137、Firefox 134、Safari 26.2 以降）。ブラウザ版のファイル名と
4つの関数の取り決めは変わらない。

Rana を読み込めなかったときは、この4つの機能に対応しているかを
`wasm-feature-detect` で調べ（`src/browser-support.ts`）、足りない機能が
あれば画面の上に「このブラウザでは Rana を動かせません」という案内
（足りない機能と、動くブラウザの版）を出し、実行・型検査・テストの
ボタンを押せなくする。コードの編集と共有はそのままできる。
機能がそろっているのに読み込めなかったときは、これまでどおり
「Rana を読み込めませんでした」と原因を出す。読み込めたときは調べない
（0.11 までは古いブラウザでも動くため）。

## CI と自動マージ

`.github/workflows/ci.yml` が、main への PR と main への push で
型検査・テスト・ビルド（Rana の成果物は取得せず `vite build` だけ）を回します。
CI が通った main への PR は自動でマージします（マージコミット）。
対象はこのリポジトリ内のブランチからの PR で、フォークからの PR と下書きの PR は
マージしません。テストしたコミットから PR が進んでいた場合もマージしません
（新しいコミットの CI が通った時点でマージされます）。

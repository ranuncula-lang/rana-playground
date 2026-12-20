// 例の一覧。すべて本物の Rana で実行して結果を確認してある。
// 言語仕様（Ranuncula 0.11）の書き方の慣習に従う:
// - プログラムは `project { entry: Main.main, },` で始め、
//   実行されるのは `main` の束縛（Io なら実行、それ以外は値が表示される）
// - ブロックの中のものは、最後のものも含めて `,` で終える
// - 型注釈は、同じ名前の別の束縛として分けて書く
// - 真偽の分岐は case で書く（Bool はただの直和型）
// - 並列の要素（case の枝など）は開始位置をそろえる
// - 真偽を返す名前は ? で終わらせる

export interface Example {
  id: string;
  title: string;
  code: string;
}

const HEADER = `project { entry: Main.main, },

`;

export const EXAMPLES: Example[] = [
  {
    id: "io",
    title: "入出力（do と Io）",
    code:
      HEADER +
      `main: do {
  name <- Io.read-line,
  case name
    | Some n -> Io.println "hello, \\(n)"
    | None   -> Io.exit 1,
},
`,
  },
  {
    id: "fact",
    title: "階乗（再帰と case）",
    code:
      HEADER +
      `fact: Num -> Num,
fact: \\n. case n
  | 0            -> 1
  | n if (< 0 n) -> * n (fact (- n 1))
  | _            -> 0,

main: fact 5,
`,
  },
  {
    id: "case",
    title: "パターン（リストの形で分ける）",
    code:
      HEADER +
      `describe: List Num -> Text,
describe: \\xs. case xs
  | []  -> "empty"
  | [x] -> "one: \\(x)"
  | _   -> "many",

main: describe [7],
`,
  },
  {
    id: "pipe",
    title: "|> と高階関数",
    code:
      HEADER +
      `even?: \\n. = (mod n 2) 0,

main: [1 ..= 100]
  |> filter even?
  |> map (\\x. * x x)
  |> fold + 0,
`,
  },
  {
    id: "text",
    title: "テキスト処理（Text と Set）",
    code:
      HEADER +
      `sentence: "the cat sat on the mat the cat",
total: length (Text.words sentence),
unique: length (Set.of (Text.words sentence)),

main: "\\(total) 語のうち、違う単語は \\(unique) 種類です",
`,
  },
  {
    id: "map",
    title: "Map リテラルと Map.get",
    code:
      HEADER +
      `prices: %{"apple" 120 "pear" 90},

main: Map.get "apple" prices,
`,
  },
  {
    id: "set",
    title: "Set.of と Set.union",
    code:
      HEADER +
      `main: Set.union (Set.of [3 1 2]) (Set.of [2 4]) |> to-list,
`,
  },
  {
    id: "interp",
    title: "文字列の埋め込み",
    code:
      HEADER +
      `name: "rei",
age: 20,

main: "\\(name) は \\(age) 歳です。波括弧は { } と書きます",
`,
  },
  {
    id: "num",
    title: "数（正確な有理数）",
    code:
      HEADER +
      `main: + 1/3 1/3,
`,
  },
  {
    id: "regex",
    title: "正規表現",
    code:
      HEADER +
      `email: #re("([a-z]+)@([a-z0-9.]+)"),

main: Regex.matches? email "rei@rei78.cc",
`,
  },
  {
    id: "random",
    title: "乱数（サイコロ）",
    code:
      HEADER +
      // 0.11 から乱数は効果 Random。種を指定するなら Random.with-seed で包む
      // （同じ種なら、どの処理系でも同じ目が出る）。
      `roll: Eff.run (Random.with-seed (Random.seed-of 42) (Random.int 1 6)),

main: Io.println (inspect roll),
`,
  },
  {
    id: "http",
    title: "ネットワーク（Http で公開 API に問い合わせる）",
    code:
      HEADER +
      // 0.13 から効果 Http が入った。ブラウザでは fetch で送るので、CORS を許している
      // 相手にしか届かない（許していない相手は NetworkError で失敗する）。
      `; GitHub の公開 API（CORS を許している）に問い合わせて、Rana の最新のリリースの名前を取り出す。
; ブラウザでは fetch で送るので、CORS を許していない相手（たとえば https://github.com/）は
; NetworkError で失敗する。url を書き換えて試せる。
url: "https://api.github.com/repos/ranuncula-lang/Rana/releases/latest",
tag-name: #re("\\"tag_name\\": *\\"([^\\"]+)\\""),

release: Text -> Text,
release: \\body. case Regex.groups tag-name body
  | Some [_ (Some name)] -> name
  | _                    -> "（tag_name が見つかりません）",

main: do {
  r <- Fail.to-result (Http.get-text url),
  case r
    | Ok body -> Io.println "Rana の最新のリリース: \\(release body)"
    | Err e   -> Io.println "失敗しました: \\(inspect e)",
},
`,
  },
  {
    id: "path",
    title: "パス（Path.name）",
    code:
      HEADER +
      `p: "docs/report.txt",

main: case (Path.name p)
  | Some name -> "ファイル名は \\(name) です"
  | None      -> "ファイル名がありません",
`,
  },
];

/** 起動時にエディタへ入れておくコード（入出力の例）。 */
export const DEFAULT_CODE: string = EXAMPLES[0].code;

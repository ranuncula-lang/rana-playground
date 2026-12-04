// 画面から選んで読み込める短い例。
// 仕様 Draft 0.17.0 の書き方の慣習に従う:
// - Bool の分岐は #case で書く（プレリュードに if はない）
// - 並列な要素（#case のアーム、#io の段）は開始位置を揃える
// - Bool を返す名前には ? を付ける（int.eq?、regex.matches?、io.exists? など）

export interface Example {
  id: string;
  title: string;
  code: string;
}

export const EXAMPLES: Example[] = [
  {
    id: "fact",
    title: "階乗（#case で分岐）",
    code: `#ns(main
fact : -> Int Int ,
fact : \\ _ , #case((= %1 0) (true , 1)
                            (false , * %1 (fact (- %1 1)))) ,
main : fact 5
)
`,
  },
  {
    id: "case",
    title: "#case とパターン",
    code: `#ns(main
describe : -> Int Text ,
describe : \\ #(n Int) ,
  #case(n (0 , "zero")
          (1 , "one")
          (_ , "many")) ,
first-or-zero : -> (Maybe (List Int)) Int ,
first-or-zero : \\ #(m (Maybe (List Int))) ,
  #case(m (some (cons x _) , x)
          (_ , 0)) ,
main : describe (first-or-zero (some #list(7 8)))
)
`,
  },
  {
    id: "io",
    title: "#io で標準入力を読む",
    code: `#ns(main
main : #io(io.read-line
           (\\ _ , #case(%1 (some name , io.println (text.concat "hello, " name))
                           (none , io.exit 1))))
)
`,
  },
  {
    id: "random",
    title: "乱数",
    code: `#ns(main
  main : #io(io.seed
             (\\ _ , r : random.int 1 6 %1 ,
                    io.println (show (pair.fst r))))
)
`,
  },
  {
    id: "regex",
    title: "正規表現",
    code: `#ns(main
email : #re("([a-z]+)@([a-z0-9.]+)") ,
main : regex.matches? email "rei@rei78.cc"
)
`,
  },
];

/** 初期表示のコード（標準入力を読む例）。 */
export const DEFAULT_CODE = EXAMPLES[2].code;

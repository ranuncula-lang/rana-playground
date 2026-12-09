// 画面から選んで読み込める短い例。
// 言語仕様（Ranuncula 0.1）の書き方の慣習に従う:
// - Bool の分岐は #case で書く（プレリュードに if はない）
// - 並列な要素（#case のアーム、#io の段）は開始位置を揃える
// - Bool を返す名前には ? を付ける（num.eq?、regex.matches?、io.exists? など）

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
fact : -> Num Num ,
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
describe : -> Num Text ,
describe : \\ #(n Num) ,
  #case(n (0 , "zero")
          (1 , "one")
          (_ , "many")) ,
first-or-zero : -> (Maybe (List Num)) Num ,
first-or-zero : \\ #(m (Maybe (List Num))) ,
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
  {
    id: "pipe",
    title: "#pipe と list.*（偶数の2乗の和）",
    code: `#ns(main
even? : -> Num Bool ,
even? : \\ _ , = (num.mod %1 2) 0 ,
main : #pipe((list.range 1 100)
             (list.filter even?)
             (list.map (\\ _ , * %1 %1))
             list.sum)
)
`,
  },
  {
    id: "text",
    title: "text.* で単語を数える",
    code: `#ns(main
sentence : "the cat sat on the mat the cat" ,
total : list.length (text.words sentence) ,
unique : set.size (set.from-list (text.words sentence)) ,
main : #fmt("{total} 語のうち、違う単語は {unique} 種類です")
)
`,
  },
  {
    id: "map",
    title: "#map で数える",
    code: `#ns(main
counts : map.from-list-with + #list((pair "apple" 1)
                                    (pair "pear" 1)
                                    (pair "apple" 1)) ,
main : map.get "apple" counts
)
`,
  },
  {
    id: "set",
    title: "#set と set.union",
    code: `#ns(main
main : set.to-list (set.union #set(3 1 2) #set(2 4))
)
`,
  },
  {
    id: "fmt",
    title: "#fmt で文字列に埋め込む",
    code: `#ns(main
name : "rei" ,
age : 20 ,
main : #fmt("{name} は {age} 歳です。波括弧は {{ }} と書きます")
)
`,
  },
  {
    id: "num",
    title: "Num は正確な有理数",
    code: `#ns(main
main : + 1/3 1/3
)
`,
  },
  {
    id: "path",
    title: "path.* でパスを加工する",
    code: `#ns(main
p : "docs/report.txt" ,
main : #case((path.name p) (some name , #fmt("ファイル名は {name} です"))
                           (none , "名前がありません"))
)
`,
  },
];

/** 初期表示のコード（標準入力を読む例）。 */
export const DEFAULT_CODE = EXAMPLES[2].code;

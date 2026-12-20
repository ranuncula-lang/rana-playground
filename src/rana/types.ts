// Rana とのやりとりの取り決め（playground 側の型）。
// 位置はすべてソース先頭からの UTF-16 コード単位（CodeMirror と同じ）。

export type TokenKind =
  | "comment"
  | "doc-comment"
  | "string"
  | "escape"
  | "interpolation"
  | "number"
  | "type"
  | "keyword"
  | "sugar"
  | "wildcard"
  | "private"
  | "identifier"
  | "symbol";

export interface Token {
  from: number;
  to: number;
  kind: TokenKind;
}

export type Severity = "error" | "warning";

export interface Diagnostic {
  severity: Severity;
  message: string;
  from: number;
  to: number;
}

/**
 * 位置のない診断かどうか。実行時のエラーなどは from と to が 0 で来る。
 * その場合は先頭に下線を引かず、位置なしの診断として表示する。
 * （末尾位置のエラーは from == to でも 0 でない値で来るので、位置ありとして扱う。）
 */
export function isPositionless(d: Diagnostic): boolean {
  return d.from === 0 && d.to === 0;
}

export interface OutputEvent {
  stream: "out" | "err";
  text: string;
}

export interface RunOptions {
  stdin: string;
  args: string[];
  maxMemoryBytes: number;
}

export interface RunResult {
  events: OutputEvent[];
  exitCode: number;
  /** main.main が Io でない場合に表示する文字列（show の結果）。Io なら null。 */
  value: string | null;
  diagnostics: Diagnostic[];
}

export interface CheckResult {
  diagnostics: Diagnostic[];
}

export interface TestCaseResult {
  name: string;
  pass: boolean;
  message: string;
}

export interface TestResult {
  results: TestCaseResult[];
  /** 全体が成功なら 0、失敗があれば 1（Rana 0.22 から返る。モックも返す）。 */
  exitCode?: number;
  diagnostics: Diagnostic[];
}

/** wasm 版 Rana（およびモック）が公開する4つの関数。 */
export interface RanaApi {
  run(source: string, options: RunOptions): RunResult | Promise<RunResult>;
  check(source: string): CheckResult | Promise<CheckResult>;
  test(source: string): TestResult | Promise<TestResult>;
  tokenize(source: string): Token[] | Promise<Token[]>;
  /**
   * run と同じだが Promise を返す（0.13〜）。プログラムがホストを待てる
   * （Http.send をブラウザの fetch で行う）。Http を使うプログラムはこれでしか動かない。
   * playground は、これがあれば Http を使うかどうかに関わらず常にこちらで実行する。
   */
  runAsync?(source: string, options: RunOptions): Promise<RunResult>;
}

/**
 * wasm 版 Rana の ES モジュールが default export するオブジェクト（確定した取り決め）。
 * 4関数に加えて、版もモジュール自身が公開する。
 * 画面に表示する版は設定ファイルではなく、こちらの値を使う。
 */
export interface RanaModule extends RanaApi {
  /** Rana 自身の版。 */
  version: string;
  /** 対応する言語の版（"Ranuncula 0.1 Beta" のような文字列）。 */
  languageVersion: string;
}

export interface RanaConfig {
  /**
   * リリースを取得する GitHub のリポジトリ（scripts/fetch-rana.mjs だけが使う）。
   * 0.12.0 からは ranuncula-lang/Rana。省略時は OCaml 版（〜0.11.1）の ranuncula-lang/Ranuncula。
   */
  ranaRepo?: string;
  /** "mock" の間は同梱のモック Rana を使う。"wasm" で wasmUrl から読み込む。 */
  mode: "mock" | "wasm";
  ranaVersion: string;
  languageVersion: string;
  wasmUrl: string;
  maxMemoryBytes: number;
  timeoutMs: number;
}

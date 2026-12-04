// Rana とのやりとりの取り決め（playground 側の型）。
// 位置はすべてソース先頭からの UTF-16 コード単位（CodeMirror と同じ）。

export type TokenKind =
  | "comment"
  | "doc-comment"
  | "string"
  | "escape"
  | "number"
  | "type"
  | "sugar"
  | "positional"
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
  diagnostics: Diagnostic[];
}

/** wasm 版 Rana（およびモック）が公開する4つの関数。 */
export interface RanaApi {
  run(source: string, options: RunOptions): RunResult | Promise<RunResult>;
  check(source: string): CheckResult | Promise<CheckResult>;
  test(source: string): TestResult | Promise<TestResult>;
  tokenize(source: string): Token[] | Promise<Token[]>;
}

export interface RanaConfig {
  /** "mock" の間は同梱のモック Rana を使う。"wasm" で wasmUrl から読み込む。 */
  mode: "mock" | "wasm";
  ranaVersion: string;
  specVersion: string;
  wasmUrl: string;
  maxMemoryBytes: number;
  timeoutMs: number;
}

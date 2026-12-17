// 実行時間の計測: 表示の書式と、直近の計測履歴。

export type TimingAction = "実行" | "型検査" | "テスト";

export interface TimingEntry {
  action: TimingAction;
  /** Rana の処理にかかった時間（ミリ秒）。打ち切り・停止などで分からなければ undefined。 */
  ranaMs: number | undefined;
  /** 呼び出しから結果までの全体の時間（ミリ秒）。 */
  totalMs: number;
  /** 結果の要約（「終了コード 0」「打ち切り」など）。 */
  outcome: string;
  /** 計測した時刻（Date.now()）。 */
  at: number;
}

export const HISTORY_LIMIT = 10;

/** 1秒未満は ms、それ以上は秒（小数2桁）で表す。 */
export function formatDuration(ms: number): string {
  if (ms < 1) return "1 ms 未満";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} 秒`;
}

/** 「実行時間 …（全体 …）」の1行。 */
export function describeTiming(entry: Pick<TimingEntry, "ranaMs" | "totalMs">): string {
  if (entry.ranaMs === undefined) return `経過時間 ${formatDuration(entry.totalMs)}`;
  return `処理時間 ${formatDuration(entry.ranaMs)}（通信・待ちを含む全体 ${formatDuration(entry.totalMs)}）`;
}

/** 新しい計測を先頭に足し、上限を超えた古いものを落とす。 */
export function pushHistory(history: TimingEntry[], entry: TimingEntry): TimingEntry[] {
  return [entry, ...history].slice(0, HISTORY_LIMIT);
}

// ---- 処理時間の内訳 ----
// Rana には関数ごとの計測の仕組みがないため、playground 側で呼び出しを
// 分けて測り、差から段階ごとの時間を見積もる:
// - 最小のプログラムの型検査 = どのプログラムでもかかる固定分（標準ライブラリの準備など）
// - このコードの型検査 − 固定分 = このコードの検査
// - 実行（またはテスト）− このコードの型検査 = 評価と出力（テストの実行）
// 別々の呼び出しの差なので、数 ms の揺れは出る（負になれば 0 にする）。

/** 内訳のために型検査を測り直す回数（中央値を使う）。 */
export const BREAKDOWN_SAMPLES = 3;

/** 本体がこれより速いときだけ、内訳のために本体も測り直す（ミリ秒）。 */
export const RERUN_LIMIT_MS = 500;

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 固定分を測るための最小のプログラム。 */
export const BASELINE_PROGRAM = "project { entry: Main.main, },\n\nmain: 1,\n";

export interface BreakdownItem {
  label: string;
  ms: number;
  /** 内訳の合計に対する割合（0〜1）。 */
  ratio: number;
}

export function computeBreakdown(
  action: TimingAction,
  times: { totalMs: number; checkMs: number; baselineMs: number },
): BreakdownItem[] {
  const fixed = Math.min(times.baselineMs, times.checkMs);
  const items: { label: string; ms: number }[] = [
    { label: "固定分（標準ライブラリの準備など、どのプログラムでもかかる）", ms: fixed },
    { label: "このコードの検査（構文・型）", ms: Math.max(0, times.checkMs - fixed) },
  ];
  if (action === "実行") {
    items.push({ label: "評価と出力", ms: Math.max(0, times.totalMs - times.checkMs) });
  } else if (action === "テスト") {
    items.push({ label: "テストの実行", ms: Math.max(0, times.totalMs - times.checkMs) });
  }
  const sum = items.reduce((a, b) => a + b.ms, 0);
  return items.map((i) => ({ ...i, ratio: sum > 0 ? i.ms / sum : 0 }));
}

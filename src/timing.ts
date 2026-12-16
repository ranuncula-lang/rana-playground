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

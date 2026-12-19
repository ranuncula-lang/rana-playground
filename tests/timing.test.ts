import { describe, expect, it } from "vitest";
import {
  HISTORY_LIMIT,
  describeTiming,
  formatDuration,
  pushHistory,
  computeBreakdown,
  median,
  type TimingEntry,
} from "../src/timing";

describe("実行時間の表示", () => {
  it("1秒未満は ms、それ以上は秒", () => {
    expect(formatDuration(0.2)).toBe("1 ms 未満");
    expect(formatDuration(12.4)).toBe("12 ms");
    expect(formatDuration(999.4)).toBe("999 ms");
    expect(formatDuration(1234)).toBe("1.23 秒");
  });

  it("Rana の処理時間が分からなければ経過時間だけ出す", () => {
    expect(describeTiming({ ranaMs: 120, totalMs: 130 })).toBe(
      "処理時間 120 ms（通信・待ちを含む全体 130 ms）",
    );
    expect(describeTiming({ ranaMs: undefined, totalMs: 10_000 })).toBe("経過時間 10.00 秒");
  });

  it("履歴は新しい順で、上限を超えたら古いものから落ちる", () => {
    let h: TimingEntry[] = [];
    for (let i = 0; i < HISTORY_LIMIT + 3; i++) {
      h = pushHistory(h, { action: "実行", ranaMs: i, totalMs: i, outcome: "", at: i });
    }
    expect(h).toHaveLength(HISTORY_LIMIT);
    expect(h[0].at).toBe(HISTORY_LIMIT + 2);
  });
});

describe("処理時間の内訳", () => {
  it("実行は固定分・検査・評価に分かれ、割合の合計は 1", () => {
    const items = computeBreakdown("実行", { totalMs: 300, checkMs: 120, baselineMs: 100 });
    expect(items.map((i) => i.ms)).toEqual([100, 20, 180]);
    expect(items.reduce((a, b) => a + b.ratio, 0)).toBeCloseTo(1);
  });

  it("型検査には評価の行がなく、揺れで負になる差は 0 にする", () => {
    const items = computeBreakdown("型検査", { totalMs: 95, checkMs: 95, baselineMs: 100 });
    expect(items.map((i) => i.ms)).toEqual([95, 0]);
    const run = computeBreakdown("実行", { totalMs: 90, checkMs: 95, baselineMs: 80 });
    expect(run[2].ms).toBe(0);
  });

  it("テストは「テストの実行」の行になる", () => {
    const items = computeBreakdown("テスト", { totalMs: 150, checkMs: 100, baselineMs: 90 });
    expect(items[2]).toMatchObject({ label: "テストの実行", ms: 50 });
  });
});

describe("中央値", () => {
  it("奇数個・偶数個", () => {
    expect(median([30, 10, 200])).toBe(30);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

import { describe, expect, it } from "vitest";
import {
  HISTORY_LIMIT,
  describeTiming,
  formatDuration,
  pushHistory,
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

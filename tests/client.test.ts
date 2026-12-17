import { describe, expect, it } from "vitest";
import {
  RanaClient,
  RanaCrashError,
  RanaStoppedError,
  RanaTimeoutError,
  type WorkerLike,
} from "../src/rana/client";
import type { RanaConfig } from "../src/rana/types";

const config: RanaConfig = {
  mode: "mock",
  ranaVersion: "test",
  languageVersion: "Ranuncula 0.1 Beta",
  wasmUrl: "",
  maxMemoryBytes: 1024,
  timeoutMs: 50,
};

class FakeWorker implements WorkerLike {
  terminated = false;
  private listeners: ((ev: { data: unknown }) => void)[] = [];
  private errorListeners: ((ev: { message?: string }) => void)[] = [];
  constructor(private hang: boolean) {}
  addEventListener(
    type: "message",
    listener: (ev: { data: unknown }) => void,
  ): void;
  addEventListener(
    type: "error",
    listener: (ev: { message?: string }) => void,
  ): void;
  addEventListener(type: "messageerror", listener: () => void): void;
  addEventListener(
    type: string,
    listener: ((ev: { data: unknown }) => void) &
      ((ev: { message?: string }) => void),
  ): void {
    if (type === "message") {
      this.listeners.push(listener as (ev: { data: unknown }) => void);
    } else {
      this.errorListeners.push(
        listener as (ev: { message?: string }) => void,
      );
    }
  }
  /** Worker の異常終了（error イベント）を起こす。 */
  simulateError(): void {
    for (const l of this.errorListeners) l({ message: "Worker が落ちた" });
  }
  postMessage(data: unknown): void {
    const msg = data as { type: string; id?: number; method?: string };
    if (msg.type === "init") {
      queueMicrotask(() =>
        this.emit({
          type: "ready",
          version: "test-1",
          languageVersion: "Ranuncula 0.1 Beta",
        }),
      );
      return;
    }
    if (msg.type === "call" && !this.hang) {
      queueMicrotask(() =>
        this.emit({
          type: "result",
          id: msg.id,
          ok: true,
          result: { method: msg.method },
        }),
      );
    }
    // hang の場合は何も返さない（打ち切り／停止の対象）
  }
  terminate(): void {
    this.terminated = true;
  }
  private emit(data: unknown): void {
    for (const l of this.listeners) l({ data });
  }
}

describe("Worker クライアント（打ち切りと停止）", () => {
  it("応答が返れば解決する", async () => {
    const client = new RanaClient(config, () => new FakeWorker(false));
    await expect(client.check("x")).resolves.toEqual({ method: "check" });
  });

  it("モジュールが返した版（version / languageVersion）が取れる", async () => {
    const client = new RanaClient(config, () => new FakeWorker(false));
    await expect(client.getModuleInfo()).resolves.toEqual({
      version: "test-1",
      languageVersion: "Ranuncula 0.1 Beta",
    });
  });

  it("制限時間を超えると Worker ごと終了し、作り直して次は使える", async () => {
    const workers: FakeWorker[] = [];
    let first = true;
    const client = new RanaClient(config, () => {
      const w = new FakeWorker(first);
      first = false;
      workers.push(w);
      return w;
    });
    await expect(client.run("hang", { stdin: "", args: [], maxMemoryBytes: 1 })).rejects.toBeInstanceOf(
      RanaTimeoutError,
    );
    expect(workers[0].terminated).toBe(true);
    expect(workers.length).toBe(2); // 作り直されている
    await expect(client.check("x")).resolves.toEqual({ method: "check" });
  });

  it("Worker が異常終了したら待ち中を異常終了で終わらせ、作り直して次は使える", async () => {
    const workers: FakeWorker[] = [];
    let first = true;
    const client = new RanaClient(config, () => {
      const w = new FakeWorker(first);
      first = false;
      workers.push(w);
      return w;
    });
    const pending = client.run("hang", {
      stdin: "",
      args: [],
      maxMemoryBytes: 1,
    });
    await new Promise((r) => setTimeout(r, 5));
    workers[0].simulateError();
    await expect(pending).rejects.toBeInstanceOf(RanaCrashError);
    expect(workers[0].terminated).toBe(true);
    expect(workers.length).toBe(2); // 作り直されている
    await expect(client.check("x")).resolves.toEqual({ method: "check" });
  });

  it("停止ボタンで実行中を止め、Worker を作り直す", async () => {
    const workers: FakeWorker[] = [];
    let first = true;
    const client = new RanaClient(config, () => {
      const w = new FakeWorker(first);
      first = false;
      workers.push(w);
      return w;
    });
    const pending = client.run("hang", {
      stdin: "",
      args: [],
      maxMemoryBytes: 1,
    });
    // ready を待ってから止める
    await new Promise((r) => setTimeout(r, 5));
    client.stop();
    await expect(pending).rejects.toBeInstanceOf(RanaStoppedError);
    expect(workers[0].terminated).toBe(true);
    await expect(client.check("x")).resolves.toEqual({ method: "check" });
  });
});

describe("実行時間の計測", () => {
  it("callTimed は値と全体の時間を返す（Worker が時間を返さなければ ranaMs は undefined）", async () => {
    const client = new RanaClient(config, () => new FakeWorker(false));
    const timed = await client.callTimed<{ method: string }>("check", ["x"]);
    expect(timed.value).toEqual({ method: "check" });
    expect(timed.ranaMs).toBeUndefined();
    expect(timed.totalMs).toBeGreaterThanOrEqual(0);
  });
});

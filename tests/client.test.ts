import { describe, expect, it } from "vitest";
import {
  RanaClient,
  RanaStoppedError,
  RanaTimeoutError,
  type WorkerLike,
} from "../src/rana/client";
import type { RanaConfig } from "../src/rana/types";

const config: RanaConfig = {
  mode: "mock",
  ranaVersion: "test",
  specVersion: "Draft 0.17.0",
  wasmUrl: "",
  maxMemoryBytes: 1024,
  timeoutMs: 50,
};

class FakeWorker implements WorkerLike {
  terminated = false;
  private listeners: ((ev: { data: unknown }) => void)[] = [];
  constructor(private hang: boolean) {}
  addEventListener(
    _type: "message",
    listener: (ev: { data: unknown }) => void,
  ): void {
    this.listeners.push(listener);
  }
  postMessage(data: unknown): void {
    const msg = data as { type: string; id?: number; method?: string };
    if (msg.type === "init") {
      queueMicrotask(() =>
        this.emit({
          type: "ready",
          version: "test-1",
          specVersion: "Draft 0.17.0",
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

  it("モジュールが返した版（version / specVersion）が取れる", async () => {
    const client = new RanaClient(config, () => new FakeWorker(false));
    await expect(client.getModuleInfo()).resolves.toEqual({
      version: "test-1",
      specVersion: "Draft 0.17.0",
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

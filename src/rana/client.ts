import type { RanaApi, RanaConfig } from "./types";

// Worker との通信クライアント。
// - 実行が制限時間（既定10秒）を超えたら Worker ごと終了し、作り直す。
// - 停止ボタンでも同じく Worker ごと終了し、作り直す。

export class RanaTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`実行が ${Math.round(timeoutMs / 1000)} 秒を超えたため、打ち切りました`);
    this.name = "RanaTimeoutError";
  }
}

export class RanaStoppedError extends Error {
  constructor() {
    super("停止しました");
    this.name = "RanaStoppedError";
  }
}

/**
 * Worker が異常終了した（error イベントなど）。
 * 大きなデータを作るプログラムでは、Rana が「メモリが足りません」で
 * 止まれず Worker ごと落ちることがある。その場合は作り直して次に備える。
 */
export class RanaCrashError extends Error {
  constructor() {
    super("メモリが足りないか、実行が異常終了しました（Worker を作り直しました）");
    this.name = "RanaCrashError";
  }
}

export interface WorkerLike {
  postMessage(data: unknown): void;
  terminate(): void;
  addEventListener(
    type: "message",
    listener: (ev: { data: unknown }) => void,
  ): void;
  addEventListener(type: "error", listener: (ev: { message?: string }) => void): void;
  addEventListener(type: "messageerror", listener: () => void): void;
}

interface Pending {
  resolve(value: never): void;
  reject(err: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/** 呼び出しの結果と、かかった時間。 */
export interface Timed<T> {
  value: T;
  /** Worker の中で Rana の処理にかかった時間（ミリ秒）。Worker が返さなければ undefined。 */
  ranaMs: number | undefined;
  /** 呼び出してから結果を受け取るまでの全体の時間（ミリ秒。読み込み待ちと通信を含む）。 */
  totalMs: number;
}

/** 読み込んだ Rana モジュールが返した版。画面表示はこちらを使う。 */
export interface ModuleInfo {
  version: string;
  languageVersion: string;
}

export class RanaClient {
  private worker: WorkerLike;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private readyPromise: Promise<ModuleInfo>;
  private readyResolve!: (info: ModuleInfo) => void;
  private readyReject!: (err: Error) => void;
  readonly timeoutMs: number;

  constructor(
    private config: RanaConfig,
    private factory: () => WorkerLike,
  ) {
    this.timeoutMs = config.timeoutMs;
    this.readyPromise = this.newReadyPromise();
    this.worker = this.spawn();
  }

  private newReadyPromise(): Promise<ModuleInfo> {
    return new Promise<ModuleInfo>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
  }

  /** モジュールの版（version / languageVersion）を待って返す。 */
  getModuleInfo(): Promise<ModuleInfo> {
    return this.readyPromise;
  }

  private spawn(): WorkerLike {
    const worker = this.factory();
    worker.addEventListener("message", (ev) => this.onMessage(ev.data));
    // Worker の異常終了（メモリ不足で Worker ごと落ちる場合など）を検知して、
    // 待ち中の呼び出しを異常終了として終わらせ、Worker を作り直す。
    const onCrash = () => {
      if (this.worker === worker) this.restart(new RanaCrashError());
    };
    worker.addEventListener("error", onCrash);
    worker.addEventListener("messageerror", onCrash);
    worker.postMessage({ type: "init", config: this.config });
    return worker;
  }

  private onMessage(data: unknown): void {
    const msg = data as {
      type: string;
      id?: number;
      ok?: boolean;
      result?: unknown;
      message?: string;
      elapsedMs?: number;
      version?: string;
      languageVersion?: string;
    };
    if (msg.type === "ready") {
      this.readyResolve({
        version: msg.version ?? "",
        languageVersion: msg.languageVersion ?? "",
      });
      return;
    }
    if (msg.type === "init-error") {
      this.readyReject(new Error(msg.message ?? "Rana の読み込みに失敗しました"));
      return;
    }
    if (msg.type === "result" && msg.id !== undefined) {
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.ok) {
        pending.resolve({ result: msg.result, elapsedMs: msg.elapsedMs } as never);
      }
      else pending.reject(new Error(msg.message ?? "Rana でエラーが起きました"));
    }
  }

  /** Worker を終了して作り直し、待ち中の呼び出しをすべて err で終わらせる。 */
  private restart(err: Error): void {
    const pendings = [...this.pending.values()];
    this.pending.clear();
    for (const p of pendings) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    // 読み込み完了を待っている呼び出しも終わらせる（解決済みなら何も起きない）。
    this.readyReject(err);
    this.worker.terminate();
    this.readyPromise = this.newReadyPromise();
    this.worker = this.spawn();
  }

  /** 停止ボタン: 実行中の処理を Worker ごと止める。 */
  stop(): void {
    this.restart(new RanaStoppedError());
  }

  async call<T>(
    method: keyof RanaApi,
    args: unknown[],
    timeoutMs: number = this.timeoutMs,
  ): Promise<T> {
    return (await this.callTimed<T>(method, args, timeoutMs)).value;
  }

  /** call と同じだが、かかった時間も返す（実行時間の計測用）。 */
  async callTimed<T>(
    method: keyof RanaApi,
    args: unknown[],
    timeoutMs: number = this.timeoutMs,
  ): Promise<Timed<T>> {
    const start = performance.now();
    await this.readyPromise;
    const id = this.nextId++;
    const raw = await new Promise<{ result: T; elapsedMs?: number }>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.restart(new RanaTimeoutError(timeoutMs));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (v: never) => void,
        reject,
        timer,
      });
      this.worker.postMessage({ type: "call", id, method, args });
    });
    return {
      value: raw.result,
      ranaMs: typeof raw.elapsedMs === "number" ? raw.elapsedMs : undefined,
      totalMs: performance.now() - start,
    };
  }

  run(...args: Parameters<RanaApi["run"]>): Promise<Awaited<ReturnType<RanaApi["run"]>>> {
    return this.call("run", args);
  }
  check(...args: Parameters<RanaApi["check"]>): Promise<Awaited<ReturnType<RanaApi["check"]>>> {
    return this.call("check", args);
  }
  test(...args: Parameters<RanaApi["test"]>): Promise<Awaited<ReturnType<RanaApi["test"]>>> {
    return this.call("test", args);
  }
  tokenize(
    ...args: Parameters<RanaApi["tokenize"]>
  ): Promise<Awaited<ReturnType<RanaApi["tokenize"]>>> {
    // 色付けは応答が遅れても Worker を作り直さないよう、長めに待つ。
    return this.call("tokenize", args, Math.max(this.timeoutMs, 30_000));
  }
}

/** ブラウザ用: 本物の Web Worker を作るファクトリ。 */
export function browserWorkerFactory(): WorkerLike {
  return new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  }) as unknown as WorkerLike;
}

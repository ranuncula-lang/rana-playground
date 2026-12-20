// Web Worker の入口。Rana（モックまたは wasm 版）を読み込み、
// 取り決めの4関数への呼び出しをメッセージで受ける。
import { mockRana } from "./mock";
import type { RanaApi, RanaConfig, RanaModule } from "./types";

interface InitMessage {
  type: "init";
  config: RanaConfig;
}

interface CallMessage {
  type: "call";
  id: number;
  method: keyof RanaApi;
  args: unknown[];
}

const ctx = self as unknown as {
  postMessage(data: unknown): void;
  onmessage: ((ev: MessageEvent) => void) | null;
};

let api: RanaModule | null = null;
let initError: string | null = null;

async function load(config: RanaConfig): Promise<RanaModule> {
  if (config.mode === "mock") return mockRana;
  // wasm 版（確定した取り決め）: ES モジュールとして読み込み、
  // default export のオブジェクトを使う。globalThis は使わない。
  const mod: { default?: unknown } = await import(
    /* @vite-ignore */ config.wasmUrl
  );
  const candidate = mod.default as Partial<RanaModule> | undefined;
  if (
    !candidate ||
    typeof candidate.run !== "function" ||
    typeof candidate.check !== "function" ||
    typeof candidate.test !== "function" ||
    typeof candidate.tokenize !== "function" ||
    typeof candidate.version !== "string" ||
    typeof candidate.languageVersion !== "string"
  ) {
    throw new Error(
      "wasm 版 Rana の形が取り決めと違います（default export に run / check / test / tokenize / version / languageVersion が必要です）",
    );
  }
  return candidate as RanaModule;
}

ctx.onmessage = async (ev: MessageEvent) => {
  const msg = ev.data as InitMessage | CallMessage;
  if (msg.type === "init") {
    try {
      api = await load(msg.config);
      ctx.postMessage({
        type: "ready",
        version: api.version,
        languageVersion: api.languageVersion,
      });
    } catch (e) {
      initError = e instanceof Error ? e.message : String(e);
      ctx.postMessage({ type: "init-error", message: initError });
    }
    return;
  }
  if (msg.type === "call") {
    if (!api) {
      ctx.postMessage({
        type: "result",
        id: msg.id,
        ok: false,
        message: initError ?? "Rana がまだ読み込まれていません",
      });
      return;
    }
    try {
      // run は、runAsync があれば（0.13〜）常にそちらで行う。Http を使うプログラムは
      // runAsync でしか動かない（run は fetch の応答を待てない）。待っている間も
      // Worker は止まらないので、停止（Worker の終了）と打ち切りはこれまでどおり効く。
      const fn = (
        msg.method === "run" && typeof api.runAsync === "function"
          ? api.runAsync
          : api[msg.method]
      ) as (...args: unknown[]) => unknown;
      // Rana の処理そのものにかかった時間（通信や順番待ちを含まない）。
      const start = performance.now();
      const result = await fn(...msg.args);
      const elapsedMs = performance.now() - start;
      ctx.postMessage({ type: "result", id: msg.id, ok: true, result, elapsedMs });
    } catch (e) {
      ctx.postMessage({
        type: "result",
        id: msg.id,
        ok: false,
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }
};

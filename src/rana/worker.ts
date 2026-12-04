// Web Worker の入口。Rana（モックまたは wasm 版）を読み込み、
// 取り決めの4関数への呼び出しをメッセージで受ける。
import { mockRana } from "./mock";
import type { RanaApi, RanaConfig } from "./types";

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

let api: RanaApi | null = null;
let initError: string | null = null;

async function load(config: RanaConfig): Promise<void> {
  if (config.mode === "mock") {
    api = mockRana;
    return;
  }
  // wasm 版: URL から ES モジュールとして読み込む。
  // モジュールは default export として RanaApi を返すか、
  // globalThis.Rana に RanaApi を置くこと（README の「差し替え手順」参照）。
  const mod: Record<string, unknown> = await import(/* @vite-ignore */ config.wasmUrl);
  const candidate =
    (mod.default as RanaApi | undefined) ??
    (globalThis as unknown as { Rana?: RanaApi }).Rana;
  if (!candidate) {
    throw new Error(
      "wasm 版 Rana が見つかりませんでした（default export か globalThis.Rana が必要です）",
    );
  }
  api = candidate;
}

ctx.onmessage = async (ev: MessageEvent) => {
  const msg = ev.data as InitMessage | CallMessage;
  if (msg.type === "init") {
    try {
      await load(msg.config);
      ctx.postMessage({ type: "ready" });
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
      const fn = api[msg.method] as (...args: unknown[]) => unknown;
      const result = await fn(...msg.args);
      ctx.postMessage({ type: "result", id: msg.id, ok: true, result });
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

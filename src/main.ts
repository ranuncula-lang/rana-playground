import { createEditor } from "./editor";
import { RanaClient, browserWorkerFactory } from "./rana/client";
import type { Diagnostic, RanaConfig, RunResult } from "./rana/types";
import { encodeShareCode, readSharedCode } from "./share";
import { unwrapPosition, wrapSource, type WrappedSource } from "./wrap";

const DEFAULT_CONFIG: RanaConfig = {
  mode: "mock",
  ranaVersion: "mock-0.1.0",
  specVersion: "Draft 0.16.0",
  wasmUrl: "",
  maxMemoryBytes: 256 * 1024 * 1024,
  timeoutMs: 10_000,
};

const SAMPLE = `;; Ranuncula のサンプル
#ns(main
fact : -> Int Int ,
fact : \\ _ , if (= %1 0) 1 (* %1 (fact (- %1 1))) ,
main : #io(io.read-line
(\\ _ , #case(%1 (some name , io.println (text.concat "hello, " name))
(none , io.println (show (fact 5))))))
)
`;

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} がありません`);
  return node as T;
}

async function loadConfig(): Promise<RanaConfig> {
  try {
    const res = await fetch("./rana-config.json");
    if (!res.ok) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...(await res.json()) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

async function main(): Promise<void> {
  const config = await loadConfig();
  el("versions").textContent =
    `Rana: ${config.ranaVersion}（${config.mode === "mock" ? "モック" : "wasm"}） / ` +
    `仕様: Ranuncula ${config.specVersion} / メモリ上限: ${Math.round(config.maxMemoryBytes / 1024 / 1024)}MB / ` +
    `実行の打ち切り: ${Math.round(config.timeoutMs / 1000)}秒`;

  const client = new RanaClient(config, browserWorkerFactory);
  const status = el("status");
  const output = el("output");
  const exitInfo = el("exitinfo");
  const diagnosticsList = el<HTMLUListElement>("diagnostics");
  const testsList = el<HTMLUListElement>("tests");
  const stdinBox = el<HTMLTextAreaElement>("stdin");
  const argsBox = el<HTMLInputElement>("args");
  const autowrapBox = el<HTMLInputElement>("autowrap");
  const vimBox = el<HTMLInputElement>("vim");
  const runButton = el<HTMLButtonElement>("run");
  const stopButton = el<HTMLButtonElement>("stop");

  const shared = await readSharedCode(location.hash);
  let highlightTimer: ReturnType<typeof setTimeout> | undefined;
  const editor = createEditor(el("editor"), shared ?? SAMPLE, () => {
    clearTimeout(highlightTimer);
    highlightTimer = setTimeout(() => void refreshHighlight(), 150);
  });

  async function refreshHighlight(): Promise<void> {
    try {
      const tokens = await client.tokenize(editor.getCode());
      editor.applyTokens(tokens);
    } catch {
      // 色付けの失敗は致命的でないので無視する
    }
  }

  function mapDiagnostics(
    diagnostics: Diagnostic[],
    wrapped: WrappedSource,
  ): Diagnostic[] {
    return diagnostics.map((d) => ({
      ...d,
      from: unwrapPosition(wrapped, d.from),
      to: unwrapPosition(wrapped, d.to),
    }));
  }

  function showDiagnostics(diagnostics: Diagnostic[]): void {
    diagnosticsList.replaceChildren();
    editor.applyDiagnostics(diagnostics);
    if (diagnostics.length === 0) {
      const li = document.createElement("li");
      li.textContent = "診断はありません";
      diagnosticsList.append(li);
      return;
    }
    for (const d of diagnostics) {
      const li = document.createElement("li");
      li.className = d.severity;
      li.textContent = `${d.severity === "error" ? "エラー" : "警告"}: ${d.message}（位置 ${d.from}）`;
      li.addEventListener("click", () => editor.gotoPosition(d.from));
      diagnosticsList.append(li);
    }
  }

  function setBusy(busy: boolean): void {
    runButton.disabled = busy;
    el<HTMLButtonElement>("check").disabled = busy;
    el<HTMLButtonElement>("test").disabled = busy;
    stopButton.disabled = !busy;
  }

  function prepare(): { wrapped: WrappedSource } {
    output.replaceChildren();
    exitInfo.textContent = "";
    testsList.replaceChildren();
    const wrapped = wrapSource(editor.getCode(), autowrapBox.checked);
    if (wrapped.wrapped) {
      status.textContent = "#ns(main …) で包んで実行します（診断の位置は元の入力に合わせて表示します）";
    } else {
      status.textContent = "";
    }
    return { wrapped };
  }

  function showRunResult(result: RunResult, wrapped: WrappedSource): void {
    for (const event of result.events) {
      const span = document.createElement("span");
      if (event.stream === "err") span.className = "err";
      span.textContent = event.text;
      output.append(span);
    }
    if (result.value !== null) {
      const span = document.createElement("span");
      span.textContent = `=> ${result.value}\n`;
      output.append(span);
    }
    exitInfo.textContent = `終了コード: ${result.exitCode}`;
    showDiagnostics(mapDiagnostics(result.diagnostics, wrapped));
  }

  async function withBusy<T>(job: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    try {
      return await job();
    } catch (e) {
      status.textContent = e instanceof Error ? e.message : String(e);
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  runButton.addEventListener("click", () => {
    void withBusy(async () => {
      const { wrapped } = prepare();
      const args = argsBox.value.split(/\s+/).filter((a) => a.length > 0);
      const result = await client.run(wrapped.code, {
        stdin: stdinBox.value,
        args,
        maxMemoryBytes: config.maxMemoryBytes,
      });
      showRunResult(result, wrapped);
      status.textContent = "実行が終わりました";
    });
  });

  el<HTMLButtonElement>("check").addEventListener("click", () => {
    void withBusy(async () => {
      const { wrapped } = prepare();
      const result = await client.check(wrapped.code);
      showDiagnostics(mapDiagnostics(result.diagnostics, wrapped));
      status.textContent = "型検査が終わりました";
    });
  });

  el<HTMLButtonElement>("test").addEventListener("click", () => {
    void withBusy(async () => {
      const { wrapped } = prepare();
      const result = await client.test(wrapped.code);
      showDiagnostics(mapDiagnostics(result.diagnostics, wrapped));
      testsList.replaceChildren();
      for (const r of result.results) {
        const li = document.createElement("li");
        li.className = r.pass ? "pass" : "fail";
        li.textContent = `${r.pass ? "成功" : "失敗"}: ${r.name} — ${r.message}`;
        testsList.append(li);
      }
      status.textContent = "テストが終わりました";
    });
  });

  stopButton.addEventListener("click", () => {
    client.stop();
    status.textContent = "停止しました（Worker を作り直しました）";
    setBusy(false);
  });

  el<HTMLButtonElement>("share").addEventListener("click", () => {
    void (async () => {
      const hash = await encodeShareCode(editor.getCode());
      const url = `${location.origin}${location.pathname}#${hash}`;
      history.replaceState(null, "", `#${hash}`);
      try {
        await navigator.clipboard.writeText(url);
        status.textContent = "共有URLをコピーしました";
      } catch {
        status.textContent = `共有URL: ${url}`;
      }
    })();
  });

  vimBox.addEventListener("change", () => editor.setVimEnabled(vimBox.checked));

  void refreshHighlight();
}

void main();

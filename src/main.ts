import { createEditor } from "./editor";
import { DEFAULT_CODE, EXAMPLES } from "./examples";
import {
  RanaClient,
  RanaCrashError,
  RanaStoppedError,
  RanaTimeoutError,
  browserWorkerFactory,
  type Timed,
} from "./rana/client";
import {
  isPositionless,
  type Diagnostic,
  type CheckResult,
  type RanaConfig,
  type RunResult,
  type TestResult,
} from "./rana/types";
import { encodeShareCode, readSharedCode } from "./share";
import { missingFeatures, unsupportedNotice } from "./browser-support";
import { defaultStorage, loadState, saveState } from "./storage";
import {
  BASELINE_PROGRAM,
  BREAKDOWN_SAMPLES,
  RERUN_LIMIT_MS,
  computeBreakdown,
  median,
  describeTiming,
  formatDuration,
  pushHistory,
  type TimingAction,
  type TimingEntry,
} from "./timing";
import { unwrapPosition, wrapSource, type WrappedSource } from "./wrap";

const DEFAULT_CONFIG: RanaConfig = {
  mode: "wasm",
  ranaVersion: "0.13.0",
  languageVersion: "Ranuncula 0.13 Beta",
  wasmUrl: "./rana/rana.js",
  maxMemoryBytes: 256 * 1024 * 1024,
  timeoutMs: 10_000,
};

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} がありません`);
  return node as T;
}

async function loadConfig(): Promise<RanaConfig> {
  let config = DEFAULT_CONFIG;
  try {
    const res = await fetch("./rana-config.json");
    if (res.ok) config = { ...DEFAULT_CONFIG, ...(await res.json()) };
  } catch {
    // 設定が読めなければ既定値で続ける
  }
  // wasmUrl はページの URL から解決した絶対 URL にしておく。
  // Worker の中では相対 URL の基準が Worker 自身の場所になってしまうため。
  // rana.js は自分の場所から rana_web.js と wasm を読むので、この解決で足りる。
  if (config.mode === "wasm" && config.wasmUrl) {
    config = { ...config, wasmUrl: new URL(config.wasmUrl, location.href).href };
  }
  return config;
}

async function main(): Promise<void> {
  const config = await loadConfig();
  const client = new RanaClient(config, browserWorkerFactory);
  // 色付け（tokenize）専用の Worker。実行と同じ Worker だと、
  // 重いプログラムの実行中（最大10秒）は色付けが順番待ちで止まり、
  // その間に打った文字に色が付かなかった。
  const highlighter = new RanaClient(config, browserWorkerFactory);

  // ブラウザが Rana の動作に要る機能に対応していないと分かったら true。
  let unsupportedBrowser = false;

  // 版は設定ファイルではなく、読み込んだモジュールが返した値を表示する。
  // 設定ファイルと食い違う場合は警告を出す。
  void client
    .getModuleInfo()
    .then((info) => {
      el("versions").textContent =
        `Rana: ${info.version}（${config.mode === "mock" ? "モック" : "wasm"}） / ` +
        `言語: ${info.languageVersion} / メモリ上限: ${Math.round(config.maxMemoryBytes / 1024 / 1024)}MB / ` +
        `実行の打ち切り: ${Math.round(config.timeoutMs / 1000)}秒`;
      if (
        info.version !== config.ranaVersion ||
        info.languageVersion !== config.languageVersion
      ) {
        const warning = el("version-warning");
        warning.hidden = false;
        warning.textContent =
          `警告: 設定ファイルの版（Rana ${config.ranaVersion} / 言語 ${config.languageVersion}）と` +
          `モジュールの版（Rana ${info.version} / 言語 ${info.languageVersion}）が食い違っています`;
      }
    })
    .catch(async (e: unknown) => {
      const warning = el("version-warning");
      warning.hidden = false;
      // 読み込めなかった原因が、ブラウザの WebAssembly の機能不足かを調べる。
      const missing = config.mode === "wasm" ? await missingFeatures() : [];
      if (missing.length > 0) {
        unsupportedBrowser = true;
        setBusy(false); // 実行・型検査・テストのボタンを無効にする
        const notice = unsupportedNotice(missing);
        warning.classList.add("unsupported-browser");
        warning.setAttribute("role", "alert");
        const title = document.createElement("strong");
        title.textContent = notice.title;
        warning.replaceChildren(title);
        for (const line of notice.lines) {
          const span = document.createElement("span");
          span.textContent = line;
          warning.append(document.createElement("br"), span);
        }
        el("versions").textContent = "Rana: 読み込めませんでした";
        return;
      }
      warning.textContent = `警告: Rana を読み込めませんでした（${e instanceof Error ? e.message : String(e)}）`;
    });
  const status = el("status");
  const output = el("output");
  const exitInfo = el("exitinfo");
  const timingLine = el("timing");
  const breakdownBox = el("breakdown");
  const profileBox = el<HTMLInputElement>("profile");
  const timingTable = el<HTMLTableSectionElement>("timing-history");
  const diagnosticsList = el<HTMLUListElement>("diagnostics");
  const testsList = el<HTMLUListElement>("tests");
  const stdinBox = el<HTMLTextAreaElement>("stdin");
  const argsBox = el<HTMLInputElement>("args");
  const autowrapBox = el<HTMLInputElement>("autowrap");
  const vimBox = el<HTMLInputElement>("vim");
  const runButton = el<HTMLButtonElement>("run");
  const stopButton = el<HTMLButtonElement>("stop");

  // 書きかけのコードと設定を復元する。共有 URL で開いた場合はそちらを優先する。
  const storage = defaultStorage();
  const saved = loadState(storage);
  if (saved.stdin !== undefined) stdinBox.value = saved.stdin;
  if (saved.args !== undefined) argsBox.value = saved.args;
  if (saved.vim !== undefined) vimBox.checked = saved.vim;
  if (saved.autowrap !== undefined) autowrapBox.checked = saved.autowrap;
  if (saved.profile !== undefined) profileBox.checked = saved.profile;

  const shared = await readSharedCode(location.hash);
  let highlightTimer: ReturnType<typeof setTimeout> | undefined;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const editor = createEditor(
    el("editor"),
    shared ?? saved.code ?? DEFAULT_CODE,
    () => {
      scheduleHighlight();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => saveState(storage, { code: editor.getCode() }), 300);
      // 共有 URL のコードを書き換えたら、URL の # を外す。
      // 残したままだと、再読み込みで編集前の共有コードに戻ってしまう。
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    },
    // :wq と Ctrl-Enter からの実行要求は、実行ボタンと同じ経路で受ける
    () => runButton.click(),
  );
  // vim はデフォルトで有効（チェックボックスの初期状態に合わせる）
  editor.setVimEnabled(vimBox.checked);

  function scheduleHighlight(delay = 150): void {
    clearTimeout(highlightTimer);
    highlightTimer = setTimeout(() => void refreshHighlight(), delay);
  }

  async function refreshHighlight(): Promise<void> {
    // IME の変換中は装飾を変えない（変換が切れるのを防ぐ）。確定後にやり直す。
    if (editor.isComposing()) {
      scheduleHighlight();
      return;
    }
    const code = editor.getCode();
    try {
      const tokens = await highlighter.tokenize(code);
      if (editor.isComposing()) {
        scheduleHighlight();
        return;
      }
      // 待っている間に入力が進んでいたら古い結果なので捨てる
      // （次の入力で予約された tokenize が新しい結果を付ける）。
      editor.applyTokens(tokens, code);
    } catch {
      // 色付けの失敗は致命的でないので無視する
    }
  }

  function mapDiagnostics(
    diagnostics: Diagnostic[],
    wrapped: WrappedSource,
    source: string,
  ): Diagnostic[] {
    // 足した `,` などを指す位置は、元の入力の末尾に収める。
    const max = source.length;
    return diagnostics.map((d) => ({
      ...d,
      from: Math.min(unwrapPosition(wrapped, d.from), max),
      to: Math.min(unwrapPosition(wrapped, d.to), max),
    }));
  }

  function showDiagnostics(diagnostics: Diagnostic[], source: string): void {
    diagnosticsList.replaceChildren();
    // 実行中に編集されていたら、位置がずれるので下線は引かない（一覧は出す）。
    const current = editor.applyDiagnostics(diagnostics, source);
    if (!current) editor.applyDiagnostics([], editor.getCode());
    if (diagnostics.length === 0) {
      const li = document.createElement("li");
      li.textContent = "診断はありません";
      diagnosticsList.append(li);
      return;
    }
    for (const d of diagnostics) {
      const li = document.createElement("li");
      li.className = d.severity;
      const label = `${d.severity === "error" ? "エラー" : "警告"}: ${d.message}`;
      // 位置のない診断（実行時のエラーなど、from と to が 0）は位置を示さない。
      // エディタ側の下線も、範囲がないので引かれない（editor.ts 参照）。
      if (isPositionless(d)) {
        li.textContent = label;
      } else {
        li.textContent = `${label}（位置 ${d.from}）`;
        if (current) li.addEventListener("click", () => editor.gotoPosition(d.from));
      }
      diagnosticsList.append(li);
    }
  }

  function setBusy(busy: boolean): void {
    // 対応していないブラウザでは、実行・型検査・テストは押せないままにする
    const off = busy || unsupportedBrowser;
    runButton.disabled = off;
    el<HTMLButtonElement>("check").disabled = off;
    el<HTMLButtonElement>("test").disabled = off;
    stopButton.disabled = !busy;
  }

  function prepare(action: string): { wrapped: WrappedSource; source: string } {
    output.replaceChildren();
    exitInfo.textContent = "";
    timingLine.textContent = "";
    breakdownBox.replaceChildren();
    testsList.replaceChildren();
    const source = editor.getCode();
    const wrapped = wrapSource(source, autowrapBox.checked);
    // 実行中であることを示す（重いプログラムでも反応がないように見えないように）。
    status.textContent = wrapped.wrapped
      ? `${action}しています…（project { entry: … } を足しています。診断の位置は元の入力に合わせて表示します）`
      : `${action}しています…`;
    return { wrapped, source };
  }

  function showRunResult(result: RunResult, wrapped: WrappedSource, source: string): void {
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
    // 終了コードの意味（仕様 0.21〜）: 2 は検査のエラー、3 は実行時の失敗。
    const meaning =
      result.exitCode === 2
        ? "（検査のエラー）"
        : result.exitCode === 3
          ? "（実行時の失敗）"
          : "";
    exitInfo.textContent = `終了コード: ${result.exitCode}${meaning}`;
    showDiagnostics(mapDiagnostics(result.diagnostics, wrapped, source), source);
  }

  // 実行時間の計測履歴（新しい順、ページを閉じるまで）
  let timingHistory: TimingEntry[] = [];

  function recordTiming(entry: TimingEntry): void {
    timingHistory = pushHistory(timingHistory, entry);
    timingLine.textContent = `${entry.action}: ${describeTiming(entry)}`;
    timingTable.replaceChildren();
    for (const h of timingHistory) {
      const tr = document.createElement("tr");
      const cells = [
        new Date(h.at).toLocaleTimeString("ja-JP"),
        h.action,
        h.ranaMs === undefined ? "—" : formatDuration(h.ranaMs),
        formatDuration(h.totalMs),
        h.outcome,
      ];
      for (const text of cells) {
        const td = document.createElement("td");
        td.textContent = text;
        tr.append(td);
      }
      timingTable.append(tr);
    }
  }

  function failureOutcome(e: unknown): string {
    if (e instanceof RanaTimeoutError) return "打ち切り";
    if (e instanceof RanaStoppedError) return "停止";
    if (e instanceof RanaCrashError) return "異常終了";
    return "エラー";
  }

  /**
   * 内訳を測る: 最小のプログラムとこのコードを型検査し直し、
   * 差から段階ごとの時間を見積もって表示する（timing.ts 参照）。
   */
  async function measureBreakdown(
    action: TimingAction,
    code: string,
    timed: Timed<unknown>,
    rerun: () => Promise<Timed<unknown>>,
  ): Promise<void> {
    if (timed.ranaMs === undefined) return;
    status.textContent = "内訳を測っています…";
    const ms = async (call: () => Promise<Timed<unknown>>): Promise<number> => {
      const t = (await call()).ranaMs;
      if (t === undefined) throw new Error("Rana が処理時間を返しませんでした");
      return t;
    };
    const checkOf = (src: string) => () => client.callTimed<CheckResult>("check", [src]);
    // ブラウザは wasm を使ううちに最適化するので、最初の数回は遅い（数倍になることもある）。
    // 1回空回ししてから、固定分・このコードの検査・本体を同じ条件で交互に
    // BREAKDOWN_SAMPLES 回ずつ測り、中央値を使う。
    // 本体が重い（RERUN_LIMIT_MS 以上）ときは揺れが相対的に小さいので、測り直さない。
    await ms(checkOf(BASELINE_PROGRAM));
    const baseline: number[] = [];
    const check: number[] = [];
    const total: number[] = [];
    const rerunTotal = action !== "型検査" && timed.ranaMs < RERUN_LIMIT_MS;
    for (let i = 0; i < BREAKDOWN_SAMPLES; i++) {
      baseline.push(await ms(checkOf(BASELINE_PROGRAM)));
      check.push(await ms(checkOf(code)));
      if (rerunTotal) total.push(await ms(rerun));
    }
    const checkMs = median(check);
    const items = computeBreakdown(action, {
      totalMs: action === "型検査" ? checkMs : rerunTotal ? median(total) : timed.ranaMs,
      checkMs,
      baselineMs: median(baseline),
    });
    const title = document.createElement("p");
    title.className = "breakdown-title";
    title.textContent =
      `${action}の内訳（見積もり。最適化が済んだ状態で測り直した値なので、` +
      `上の処理時間より短いことがあります）`;
    breakdownBox.replaceChildren(title);
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "breakdown-row";
      const label = document.createElement("span");
      label.className = "breakdown-label";
      label.textContent = item.label;
      const bar = document.createElement("span");
      bar.className = "breakdown-bar";
      const fill = document.createElement("span");
      fill.style.width = `${(item.ratio * 100).toFixed(1)}%`;
      bar.append(fill);
      const value = document.createElement("span");
      value.className = "breakdown-value";
      value.textContent = `${formatDuration(item.ms)}（${Math.round(item.ratio * 100)}%）`;
      row.append(label, bar, value);
      breakdownBox.append(row);
    }
  }

  /**
   * 実行・型検査・テストを1つ行い、かかった時間を記録する。
   * job は Rana の呼び出し結果（時間つき）と、結果の要約と、渡したコードを返す。
   */
  async function withBusy(
    action: TimingAction,
    job: () => Promise<{
      timed: Timed<unknown>;
      outcome: string;
      code: string;
      /** 同じ呼び出しをもう一度行う（内訳の測り直し用。結果は表示しない）。 */
      rerun: () => Promise<Timed<unknown>>;
    }>,
  ): Promise<void> {
    setBusy(true);
    const start = performance.now();
    // 実行中は経過秒数を出す。Http の応答待ちなど、Rana がホストを待っている間も
    // 動いていることと、止める手段があることが分かるようにする。
    let baseStatus = "";
    const ticker = setInterval(() => {
      if (!baseStatus) baseStatus = status.textContent ?? "";
      const sec = Math.floor((performance.now() - start) / 1000);
      status.textContent = `${baseStatus}（${sec} 秒経過。停止ボタンで止められます）`;
    }, 1000);
    try {
      let result: Awaited<ReturnType<typeof job>>;
      try {
        result = await job();
      } finally {
        clearInterval(ticker);
      }
      const { timed, outcome, code, rerun } = result;
      recordTiming({
        action,
        ranaMs: timed.ranaMs,
        totalMs: timed.totalMs,
        outcome,
        at: Date.now(),
      });
      if (profileBox.checked) await measureBreakdown(action, code, timed, rerun);
      status.textContent = `${action}が終わりました — ${describeTiming(timed)}`;
    } catch (e) {
      recordTiming({
        action,
        ranaMs: undefined,
        totalMs: performance.now() - start,
        outcome: failureOutcome(e),
        at: Date.now(),
      });
      status.textContent = e instanceof Error ? e.message : String(e);
    } finally {
      setBusy(false);
    }
  }

  runButton.addEventListener("click", () => {
    void withBusy("実行", async () => {
      const { wrapped, source } = prepare("実行");
      const args = argsBox.value.split(/\s+/).filter((a) => a.length > 0);
      const runArgs = [
        wrapped.code,
        { stdin: stdinBox.value, args, maxMemoryBytes: config.maxMemoryBytes },
      ];
      const timed = await client.callTimed<RunResult>("run", runArgs);
      showRunResult(timed.value, wrapped, source);
      return {
        timed,
        outcome: `終了コード ${timed.value.exitCode}`,
        code: wrapped.code,
        rerun: () => client.callTimed<RunResult>("run", runArgs),
      };
    });
  });

  el<HTMLButtonElement>("check").addEventListener("click", () => {
    void withBusy("型検査", async () => {
      const { wrapped, source } = prepare("型検査");
      const timed = await client.callTimed<CheckResult>("check", [wrapped.code]);
      const result = timed.value;
      showDiagnostics(mapDiagnostics(result.diagnostics, wrapped, source), source);
      const errors = result.diagnostics.filter((d) => d.severity === "error").length;
      return {
        timed,
        outcome: errors === 0 ? "エラーなし" : `エラー ${errors} 件`,
        code: wrapped.code,
        rerun: () => client.callTimed<CheckResult>("check", [wrapped.code]),
      };
    });
  });

  el<HTMLButtonElement>("test").addEventListener("click", () => {
    void withBusy("テスト", async () => {
      const { wrapped, source } = prepare("テスト");
      const timed = await client.callTimed<TestResult>("test", [wrapped.code]);
      const result = timed.value;
      showDiagnostics(mapDiagnostics(result.diagnostics, wrapped, source), source);
      testsList.replaceChildren();
      // 全体の成否を先頭にまとめて出す。
      const failed = result.results.filter((r) => !r.pass).length;
      const hasError = result.diagnostics.some((d) => d.severity === "error");
      const allPassed =
        result.exitCode !== undefined
          ? result.exitCode === 0
          : failed === 0 && !hasError;
      const summary = document.createElement("li");
      summary.className = allPassed ? "pass summary" : "fail summary";
      summary.textContent = allPassed
        ? `テスト全体: 成功（${result.results.length}件）`
        : `テスト全体: 失敗（${result.results.length}件中${failed}件失敗${hasError ? "、診断にエラーあり" : ""}）`;
      testsList.append(summary);
      for (const r of result.results) {
        const li = document.createElement("li");
        li.className = r.pass ? "pass" : "fail";
        li.textContent = `${r.pass ? "成功" : "失敗"}: ${r.name} — ${r.message}`;
        testsList.append(li);
      }
      return {
        timed,
        outcome: allPassed ? "成功" : `失敗 ${failed} 件`,
        code: wrapped.code,
        rerun: () => client.callTimed<TestResult>("test", [wrapped.code]),
      };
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

  // ツールバーのボタンはマウスで押してもフォーカスをエディタから奪わない。
  // 以前は押したボタンにフォーカスが移り、実行中はそのボタンが無効化されるため
  // フォーカスが body に落ちて、続けて打ったキーがどこにも入らなかった。
  // （Tab キーでボタンへ移ってからの操作はこれまでどおりできる）
  for (const button of document.querySelectorAll<HTMLButtonElement>(".toolbar button")) {
    button.addEventListener("mousedown", (e) => e.preventDefault());
  }

  vimBox.addEventListener("change", () => {
    editor.setVimEnabled(vimBox.checked);
    saveState(storage, { vim: vimBox.checked });
    editor.focus();
  });
  // 保存待ちのまま閉じたり再読み込みしたりしても、最後の入力を失わない。
  window.addEventListener("pagehide", () => {
    clearTimeout(saveTimer);
    saveState(storage, { code: editor.getCode() });
  });
  profileBox.addEventListener("change", () => {
    saveState(storage, { profile: profileBox.checked });
  });
  autowrapBox.addEventListener("change", () => {
    saveState(storage, { autowrap: autowrapBox.checked });
  });
  stdinBox.addEventListener("input", () => saveState(storage, { stdin: stdinBox.value }));
  argsBox.addEventListener("input", () => saveState(storage, { args: argsBox.value }));

  // 標準入力欄・引数欄にいるときも Ctrl-Enter / Cmd-Enter で実行する
  // （エディタの中ではエディタ側のキー割り当てが受ける）。
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.isComposing) return;
    if (editor.view.dom.contains(e.target as Node)) return;
    e.preventDefault();
    runButton.click();
  });

  const examplesSelect = el<HTMLSelectElement>("examples");
  for (const example of EXAMPLES) {
    const option = document.createElement("option");
    option.value = example.id;
    option.textContent = example.title;
    examplesSelect.append(option);
  }
  examplesSelect.addEventListener("change", () => {
    const example = EXAMPLES.find((e) => e.id === examplesSelect.value);
    if (!example) return;
    editor.setCode(example.code);
    status.textContent = `例「${example.title}」を読み込みました`;
    examplesSelect.value = "";
    void refreshHighlight();
    editor.focus();
  });

  void refreshHighlight();
}

void main();

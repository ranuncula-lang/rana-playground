import { tokenize } from "./tokenize";
import type {
  CheckResult,
  Diagnostic,
  RanaModule,
  RunOptions,
  RunResult,
  TestResult,
} from "./types";

// 仮の Rana（モック）。取り決めの4関数を持ち、決まった応答を返す。
// 画面で表示・打ち切りを確認するための「引き金」をコメントで用意する:
//
//   ;; mock:error     診断（error）を1件返す
//   ;; mock:warning   診断（warning）を1件返す
//   ;; mock:exit N    run の終了コードを N にする
//   ;; mock:stderr    run で標準エラーへの出力を出す
//   ;; mock:fail      test の結果を失敗にする
//   ;; mock:hang      run が終わらない（10秒の打ち切り／停止ボタンの確認用）
//   ;; mock:wait      runAsync が 3 秒待ってから終わる（Http の応答待ちの表示の確認用）
//
// それ以外では、括弧の対応が取れていない場合にだけ error を出す。
// Io.read-line を含むソースでは、標準入力の1行目を使って挨拶を返す。

function triggerDiagnostic(
  source: string,
  word: string,
  severity: Diagnostic["severity"],
  message: string,
): Diagnostic[] {
  const at = source.indexOf(word);
  if (at === -1) return [];
  return [{ severity, message, from: at, to: at + word.length }];
}

function commonDiagnostics(source: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [
    ...triggerDiagnostic(source, "mock:error", "error", "（モック）mock:error によるエラーです"),
    ...triggerDiagnostic(
      source,
      "mock:warning",
      "warning",
      "（モック）mock:warning による警告です",
    ),
  ];
  // 括弧の対応チェック（モックとして最低限の診断）
  let depth = 0;
  let lastOpen = -1;
  let inString = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "(") {
      depth++;
      lastOpen = i;
    } else if (ch === ")") depth--;
    if (depth < 0) {
      diagnostics.push({
        severity: "error",
        message: "（モック）対応する '(' がない ')' です",
        from: i,
        to: i + 1,
      });
      depth = 0;
    }
  }
  if (depth > 0) {
    diagnostics.push({
      severity: "error",
      message: "（モック）括弧が閉じていません",
      from: lastOpen,
      to: lastOpen + 1,
    });
  }
  return diagnostics;
}

export const mockRana: RanaModule = {
  version: "mock-0.13.0",
  languageVersion: "Ranuncula 0.13 Beta",

  tokenize(source) {
    return tokenize(source);
  },

  check(source) {
    const result: CheckResult = { diagnostics: commonDiagnostics(source) };
    return result;
  },

  // 本物（0.13〜）と同じく runAsync も持つ。mock:wait なら待ってから返す。
  async runAsync(source, options: RunOptions) {
    if (source.includes("mock:wait")) await new Promise((r) => setTimeout(r, 3000));
    return mockRana.run(source, options);
  },

  run(source, options: RunOptions) {
    if (source.includes("mock:hang")) {
      // 打ち切り／停止の確認用。Worker ごと終了させる前提で戻らない。
      for (;;) {
        // 意図的な無限ループ
      }
    }
    const diagnostics = commonDiagnostics(source);
    const events: RunResult["events"] = [];
    let exitCode = 0;

    const exitMatch = /mock:exit\s+(\d+)/.exec(source);
    if (exitMatch) exitCode = Number(exitMatch[1]);

    if (diagnostics.some((d) => d.severity === "error")) {
      // 検査のエラーは終了コード 2
      return { events, exitCode: 2, value: null, diagnostics };
    }

    if (source.includes("Io.eprint") || source.includes("mock:stderr")) {
      events.push({ stream: "err", text: "（モック）標準エラーへの出力です\n" });
    }

    let value: string | null = null;
    if (source.includes("Io.read-line")) {
      const name = (options.stdin.split(/\r?\n/)[0] ?? "").trim() || "world";
      events.push({ stream: "out", text: `hello, ${name}\n` });
    } else if (source.includes("Http.")) {
      // Http の例用: モックはネットワークに出ない
      events.push({ stream: "out", text: "Rana の最新のリリース: v0.13.0（モック）\n" });
    } else if (source.includes("Random.")) {
      // 乱数の例用: 種が固定なら決まった目を返す
      events.push({ stream: "out", text: "4\n" });
    } else if (source.includes("Regex.matches?")) {
      value = "True";
    } else if (source.includes("describe")) {
      value = '"one: 7"';
    } else if (source.includes("Io.read-all")) {
      events.push({ stream: "out", text: options.stdin });
    } else if (source.includes("Io.args")) {
      events.push({ stream: "out", text: `${options.args.join(" ")}\n` });
    } else if (source.includes("Io.println") || source.includes("Io.print")) {
      events.push({ stream: "out", text: "（モック）Io.println の出力です\n" });
      if (source.includes("fact")) value = null;
    } else if (source.includes("fact")) {
      value = "120";
    }

    if (exitCode !== 0) {
      events.push({ stream: "err", text: `（モック）mock:exit ${exitCode} で終了します\n` });
    }
    return { events, exitCode, value, diagnostics };
  },

  test(source) {
    const diagnostics = commonDiagnostics(source);
    const fail = source.includes("mock:fail");
    const result: TestResult = {
      diagnostics,
      exitCode:
        fail || diagnostics.some((d) => d.severity === "error") ? 1 : 0,
      results: [
        {
          name: "mock: サンプルのテスト",
          pass: !fail,
          message: fail
            ? "（モック）mock:fail があるため失敗しました"
            : "（モック）成功しました",
        },
        {
          name: "mock: 括弧の対応",
          pass: !diagnostics.some((d) => d.severity === "error"),
          message: "（モック）診断に error がなければ成功です",
        },
      ],
    };
    return result;
  },
};

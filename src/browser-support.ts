// ブラウザの対応状況: Rana を読み込めなかったときに、原因がブラウザの
// WebAssembly の機能不足かどうかを調べ、分かりやすい案内を出す。
//
// Rana 0.12 から実装が Scala 版になり、ブラウザに次の機能が要る:
// WasmGC、tail calls、exnref、js-string builtins
// （Chrome 137、Firefox 134、Safari 26.2 以降）。
// 0.11 までは古いブラウザでも動くことがあるので、調べるのは読み込みに失敗したときだけにする。
import { exceptionsFinal, gc, jsStringBuiltins, tailCall } from "wasm-feature-detect";

export interface WasmFeature {
  /** 画面に出す機能の名前。 */
  name: string;
  detect: () => Promise<boolean>;
}

export const REQUIRED_FEATURES: WasmFeature[] = [
  { name: "WasmGC", detect: gc },
  { name: "tail calls", detect: tailCall },
  { name: "exnref", detect: exceptionsFinal },
  { name: "js-string builtins", detect: jsStringBuiltins },
];

/** 動くブラウザの最低の版。 */
export const SUPPORTED_BROWSERS = "Chrome 137、Firefox 134、Safari 26.2";

/** 対応していない機能の名前を返す。調べる途中で例外が出たものも「対応していない」に数える。 */
export async function missingFeatures(
  features: WasmFeature[] = REQUIRED_FEATURES,
): Promise<string[]> {
  const results = await Promise.all(
    features.map(async (f) => {
      try {
        return (await f.detect()) ? null : f.name;
      } catch {
        return f.name;
      }
    }),
  );
  return results.filter((n): n is string => n !== null);
}

export interface UnsupportedNotice {
  title: string;
  lines: string[];
}

/** 機能が足りないときの案内の文言。 */
export function unsupportedNotice(missing: string[]): UnsupportedNotice {
  return {
    title: "このブラウザでは Rana を動かせません",
    lines: [
      `Rana は WebAssembly の新しい機能を使います。このブラウザは次の機能に対応していません: ${missing.join("、")}。`,
      `${SUPPORTED_BROWSERS} 以降のブラウザで開いてください。今のブラウザを最新版に更新しても使えるようになります。`,
      "コードの編集と共有はこのままできますが、実行・型検査・テストはできません。",
    ],
  };
}

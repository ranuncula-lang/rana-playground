import { Compartment, StateEffect, StateField } from "@codemirror/state";
import type { DecorationSet } from "@codemirror/view";
import { Decoration, EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { vim, Vim } from "@replit/codemirror-vim";
import type { Diagnostic, Token, TokenKind } from "./rana/types";

// 「実行してほしい」という要求の受け先（:wq と Ctrl-Enter から呼ぶ）。
// createEditor で差し替える。
let runRequestHandler: (() => void) | undefined;

// vim の全体設定（モジュールの読み込み時に1回だけ）:
// - 挿入モードで jj と打つと Esc（ノーマルモードへ戻る）
// - :wq で実行する（この playground に保存先はないので、wq = 実行）
Vim.map("jj", "<Esc>", "insert");
Vim.defineEx("wq", "wq", () => {
  runRequestHandler?.();
});

export const TOKEN_CLASS: Record<TokenKind, string> = {
  comment: "tok-comment",
  "doc-comment": "tok-doc-comment",
  string: "tok-string",
  escape: "tok-escape",
  number: "tok-number",
  type: "tok-type",
  sugar: "tok-sugar",
  positional: "tok-positional",
  wildcard: "tok-wildcard",
  private: "tok-private",
  identifier: "",
  symbol: "tok-symbol",
};

const setTokens = StateEffect.define<Token[]>();
const setDiagnostics = StateEffect.define<Diagnostic[]>();

/**
 * トークンと診断から装飾を作る。
 * トークンの範囲は重なってよい（例: #fmt の文字列の中の {名前} は、
 * 文字列の範囲の内側に sugar と identifier の範囲が来る）。
 * CodeMirror の mark 装飾は重なりを許すので、そのまま全部入れる。
 */
export function buildDecorations(tokens: Token[], diagnostics: Diagnostic[]): DecorationSet {
  const ranges = [];
  // #fmt の文字列の中の {名前} の名前は identifier で返るが、前後を
  // sugar の { と } に挟まれている。ふつうの identifier は無色のままにし、
  // この形の identifier だけ埋め込みの名前として色を付ける。
  // （Rana の tokenize は #fmt の文字列を部分ごとに string で返すので、
  // 「文字列の内側」ではなく前後のトークンで判定する。）
  const sorted = [...tokens].sort((a, b) => a.from - b.from);
  const isInterpName = (idx: number) => {
    const prev = sorted[idx - 1];
    const next = sorted[idx + 1];
    const t = sorted[idx];
    return (
      prev?.kind === "sugar" &&
      prev.to === t.from &&
      prev.to - prev.from === 1 &&
      next?.kind === "sugar" &&
      next.from === t.to &&
      next.to - next.from === 1
    );
  };
  sorted.forEach((t, idx) => {
    const cls =
      t.kind === "identifier" && isInterpName(idx)
        ? "tok-interp"
        : TOKEN_CLASS[t.kind];
    if (cls && t.to > t.from) ranges.push(Decoration.mark({ class: cls }).range(t.from, t.to));
  });
  for (const d of diagnostics) {
    if (d.to > d.from) {
      ranges.push(
        Decoration.mark({ class: `cm-diagnostic-${d.severity}` }).range(d.from, d.to),
      );
    }
  }
  return Decoration.set(ranges, true);
}

interface HighlightState {
  tokens: Token[];
  diagnostics: Diagnostic[];
  decorations: DecorationSet;
}

const highlightField = StateField.define<HighlightState>({
  create() {
    return { tokens: [], diagnostics: [], decorations: Decoration.none };
  },
  update(value, tr) {
    let { tokens, diagnostics } = value;
    let changed = false;
    for (const e of tr.effects) {
      if (e.is(setTokens)) {
        tokens = e.value;
        changed = true;
      }
      if (e.is(setDiagnostics)) {
        diagnostics = e.value;
        changed = true;
      }
    }
    if (changed) {
      return { tokens, diagnostics, decorations: buildDecorations(tokens, diagnostics) };
    }
    if (tr.docChanged) {
      // 位置がずれるので、次の tokenize 結果が来るまで装飾を落とす
      return { tokens, diagnostics, decorations: Decoration.none };
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
});

export interface EditorHandle {
  view: EditorView;
  getCode(): string;
  setCode(code: string): void;
  setVimEnabled(enabled: boolean): void;
  applyTokens(tokens: Token[]): void;
  applyDiagnostics(diagnostics: Diagnostic[]): void;
  gotoPosition(pos: number): void;
}

export function createEditor(
  parent: HTMLElement,
  initialCode: string,
  onChange: () => void,
  onRunRequest?: () => void,
): EditorHandle {
  runRequestHandler = onRunRequest;
  const vimCompartment = new Compartment();
  const view = new EditorView({
    doc: initialCode,
    parent,
    extensions: [
      basicSetup,
      highlightField,
      // Ctrl-Enter で即時実行。Esc でフォーカスがエディタの外に
      // 落ちてしまったら戻す（vim 自身の Esc 処理は妨げない）。
      EditorView.domEventHandlers({
        keydown(e, v) {
          if (e.ctrlKey && e.key === "Enter") {
            e.preventDefault();
            runRequestHandler?.();
            return true;
          }
          if (e.key === "Escape") {
            setTimeout(() => {
              const ae = document.activeElement;
              if (!v.hasFocus && (ae === document.body || ae == null)) {
                v.focus();
              }
            }, 0);
          }
          return false;
        },
      }),
      vimCompartment.of([]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onChange();
      }),
    ],
  });
  return {
    view,
    getCode: () => view.state.doc.toString(),
    setCode(code: string) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: code },
      });
    },
    setVimEnabled(enabled: boolean) {
      view.dispatch({
        effects: vimCompartment.reconfigure(enabled ? vim() : []),
      });
    },
    applyTokens(tokens: Token[]) {
      view.dispatch({ effects: setTokens.of(tokens) });
    },
    applyDiagnostics(diagnostics: Diagnostic[]) {
      view.dispatch({ effects: setDiagnostics.of(diagnostics) });
    },
    gotoPosition(pos: number) {
      const clamped = Math.max(0, Math.min(pos, view.state.doc.length));
      view.dispatch({ selection: { anchor: clamped } });
      view.focus();
    },
  };
}

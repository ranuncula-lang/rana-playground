import { Compartment, Prec, StateEffect, StateField } from "@codemirror/state";
import type { DecorationSet } from "@codemirror/view";
import { Decoration, EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { basicSetup } from "codemirror";
import { vim, Vim } from "@replit/codemirror-vim";
import type { Diagnostic, Token, TokenKind } from "./rana/types";

// 「実行してほしい」という要求の受け先（:wq と Ctrl-Enter から呼ぶ）。
// createEditor で差し替える。
let runRequestHandler: (() => void) | undefined;

// vim の全体設定（モジュールの読み込み時に1回だけ）:
// - 挿入モードで jj と打つと Esc（ノーマルモードへ戻る）
// - :w / :wq で実行する（この playground に保存先はないので、w = 実行）
Vim.map("jj", "<Esc>", "insert");
Vim.defineEx("write", "w", () => {
  runRequestHandler?.();
});
Vim.defineEx("wq", "wq", () => {
  runRequestHandler?.();
});

/** 実行のキー（Ctrl-Enter。Mac では Cmd-Enter も）。 */
export function runKeymap(run: () => void) {
  const handler = () => {
    run();
    return true;
  };
  return [
    { key: "Ctrl-Enter", run: handler, preventDefault: true },
    { key: "Mod-Enter", run: handler, preventDefault: true },
  ];
}

export const TOKEN_CLASS: Record<TokenKind, string> = {
  comment: "tok-comment",
  "doc-comment": "tok-doc-comment",
  string: "tok-string",
  escape: "tok-escape",
  number: "tok-number",
  type: "tok-type",
  sugar: "tok-sugar",
  keyword: "tok-keyword",
  interpolation: "tok-interp",
  wildcard: "tok-wildcard",
  private: "tok-private",
  identifier: "",
  symbol: "tok-symbol",
};

const setTokens = StateEffect.define<Token[]>();
const setDiagnostics = StateEffect.define<Diagnostic[]>();

/**
 * トークンと診断から装飾を作る。
 * トークンの範囲は重なってよい（例: 埋め込みのある文字列は
 * string / interpolation / 中身のトークンが並ぶ）。
 * CodeMirror の mark 装飾は重なりを許すので、そのまま全部入れる。
 */
export function buildDecorations(tokens: Token[], diagnostics: Diagnostic[]): DecorationSet {
  const ranges = [];
  for (const t of tokens) {
    const cls = TOKEN_CLASS[t.kind];
    if (cls && t.to > t.from) ranges.push(Decoration.mark({ class: cls }).range(t.from, t.to));
  }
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
  tokens: DecorationSet;
  diagnostics: DecorationSet;
}

const highlightField = StateField.define<HighlightState>({
  create() {
    return { tokens: Decoration.none, diagnostics: Decoration.none };
  },
  update(value, tr) {
    let { tokens, diagnostics } = value;
    // 入力があったら、既存の装飾は捨てずに変更に合わせてずらす。
    // 以前は入力のたびに全部捨てて、次の tokenize 結果で全部付け直していたため、
    // 1文字ごとに文書全体の DOM が2回描き直され、IME の変換が切れたり
    // カーソル・フォーカスが不安定になったりしていた。
    if (tr.docChanged) {
      tokens = tokens.map(tr.changes);
      diagnostics = diagnostics.map(tr.changes);
    }
    for (const e of tr.effects) {
      if (e.is(setTokens)) tokens = buildDecorations(e.value, []);
      if (e.is(setDiagnostics)) diagnostics = buildDecorations([], e.value);
    }
    if (tokens === value.tokens && diagnostics === value.diagnostics) return value;
    return { tokens, diagnostics };
  },
  provide: (f) => [
    EditorView.decorations.from(f, (v) => v.tokens),
    EditorView.decorations.from(f, (v) => v.diagnostics),
  ],
});

export interface EditorHandle {
  view: EditorView;
  getCode(): string;
  setCode(code: string): void;
  setVimEnabled(enabled: boolean): void;
  /** forCode が今の文書と違えば（結果が古ければ）何もせず false を返す。 */
  applyTokens(tokens: Token[], forCode: string): boolean;
  applyDiagnostics(diagnostics: Diagnostic[], forCode: string): boolean;
  /** IME で変換中か（変換中に装飾を変えると変換が切れることがある）。 */
  isComposing(): boolean;
  focus(): void;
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
      // Ctrl-Enter / Cmd-Enter で即時実行。basicSetup の Mod-Enter
      // （空行の挿入）より先に受けて、実行だけにする。
      Prec.highest(keymap.of(runKeymap(() => runRequestHandler?.()))),
      basicSetup,
      // Tab はインデントにする。既定の CodeMirror は Tab を受けないため、
      // 押すとフォーカスが次の入力欄（標準入力）へ抜けていた。
      // （キーボードだけでエディタの外へ出るときは Esc の直後に Tab）
      keymap.of([indentWithTab]),
      highlightField,
      // Esc でフォーカスがエディタの外に落ちてしまったら戻す
      // （vim 自身の Esc 処理は妨げない）。
      EditorView.domEventHandlers({
        keydown(e, v) {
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
    applyTokens(tokens: Token[], forCode: string) {
      if (view.state.doc.toString() !== forCode) return false;
      view.dispatch({ effects: setTokens.of(tokens) });
      return true;
    },
    applyDiagnostics(diagnostics: Diagnostic[], forCode: string) {
      if (view.state.doc.toString() !== forCode) return false;
      view.dispatch({ effects: setDiagnostics.of(diagnostics) });
      return true;
    },
    isComposing: () => view.composing || view.compositionStarted,
    focus: () => view.focus(),
    gotoPosition(pos: number) {
      const clamped = Math.max(0, Math.min(pos, view.state.doc.length));
      view.dispatch({ selection: { anchor: clamped } });
      view.focus();
    },
  };
}

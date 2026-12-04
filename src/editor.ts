import { Compartment, StateEffect, StateField } from "@codemirror/state";
import type { DecorationSet } from "@codemirror/view";
import { Decoration, EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { vim } from "@replit/codemirror-vim";
import type { Diagnostic, Token, TokenKind } from "./rana/types";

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

/**
 * tokenize を呼ぶソースの大きさの上限（UTF-16 コード単位）。
 * 本物の Rana の tokenize は、数万文字を超えると JS のスタック溢れで
 * 例外になることが確かめられている（Rana 0.18.0、約47,000文字で再現）。
 * それより大きい入力では色付けを諦める（実行や型検査には影響しない）。
 */
export const TOKENIZE_MAX_CHARS = 40_000;

export function shouldTokenize(code: string): boolean {
  return code.length <= TOKENIZE_MAX_CHARS;
}

const setTokens = StateEffect.define<Token[]>();
const setDiagnostics = StateEffect.define<Diagnostic[]>();

function buildDecorations(tokens: Token[], diagnostics: Diagnostic[]): DecorationSet {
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
): EditorHandle {
  const vimCompartment = new Compartment();
  const view = new EditorView({
    doc: initialCode,
    parent,
    extensions: [
      basicSetup,
      highlightField,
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

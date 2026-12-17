// 入力の保存: 再読み込みしても書きかけのコードと設定が消えないよう、
// localStorage に保存する。保存できない環境（プライベートモードなど）では
// 何もしない。

export interface SavedState {
  code?: string;
  stdin?: string;
  args?: string;
  vim?: boolean;
  autowrap?: boolean;
  /** 処理時間の内訳も測るか。 */
  profile?: boolean;
}

export const STORAGE_KEY = "rana-playground:v1";

/** localStorage のうち使う部分（テストで差し替えられるように）。 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** ブラウザの localStorage。使えなければ undefined。 */
export function defaultStorage(): StorageLike | undefined {
  try {
    return globalThis.localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

export function loadState(storage: StorageLike | undefined): SavedState {
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return {};
    const d = data as Record<string, unknown>;
    const state: SavedState = {};
    if (typeof d.code === "string") state.code = d.code;
    if (typeof d.stdin === "string") state.stdin = d.stdin;
    if (typeof d.args === "string") state.args = d.args;
    if (typeof d.vim === "boolean") state.vim = d.vim;
    if (typeof d.autowrap === "boolean") state.autowrap = d.autowrap;
    if (typeof d.profile === "boolean") state.profile = d.profile;
    return state;
  } catch {
    return {};
  }
}

/** 今の保存内容に patch を重ねて保存する。 */
export function saveState(storage: StorageLike | undefined, patch: SavedState): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...loadState(storage), ...patch }));
  } catch {
    // 容量超過などで保存できなくても、編集は続けられる
  }
}

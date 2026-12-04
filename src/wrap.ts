// 自動で包む処理: 入力が `#ns(`（または `#project(`）で始まらない場合、
// `#ns(main main : 入力 )` の形に包んでから Rana に渡す。
//
// 診断の位置がずれないように、包んだときの接頭辞の長さを返し、
// Rana から返った位置（接頭辞分だけ後ろにずれている）を
// 元の入力の位置に戻せるようにする。

export const WRAP_PREFIX = "#ns(main main : ";
export const WRAP_SUFFIX = " )";

export interface WrappedSource {
  code: string;
  wrapped: boolean;
  /** code の中で、元の入力が始まる位置。包んでいなければ 0。 */
  prefixLength: number;
}

export function needsWrap(source: string): boolean {
  const trimmed = source.trimStart();
  return !(trimmed.startsWith("#ns(") || trimmed.startsWith("#project("));
}

export function wrapSource(source: string, enabled: boolean): WrappedSource {
  if (!enabled || !needsWrap(source)) {
    return { code: source, wrapped: false, prefixLength: 0 };
  }
  return {
    code: WRAP_PREFIX + source + WRAP_SUFFIX,
    wrapped: true,
    prefixLength: WRAP_PREFIX.length,
  };
}

/** 包んだコードに対する位置を、元の入力に対する位置に戻す。 */
export function unwrapPosition(wrapped: WrappedSource, pos: number): number {
  if (!wrapped.wrapped) return pos;
  return Math.max(0, pos - wrapped.prefixLength);
}

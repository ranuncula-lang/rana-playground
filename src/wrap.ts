// 自動で足す処理: run には `project { entry: ... }` が要る。
// - `project {` を含む入力はそのまま渡す。
// - `main:` の束縛を含む入力には、project のヘッダだけを前に足す。
// - それ以外（式だけの入力）は、ヘッダと `main: ` を前に、
//   終わりの `,` を後ろに足して束縛にする（0.8 ではブロックの
//   最後のものも `,` で終える）。
//
// 診断の位置がずれないように、足した接頭辞の長さを返し、
// Rana から返った位置（接頭辞分だけ後ろにずれている）を
// 元の入力の位置に戻せるようにする。後ろに足した `,` は
// 元の入力の中の位置には影響しない。

export const PROJECT_HEADER = "project { entry: Main.main, },\n\n";
export const MAIN_PREFIX = "main: ";
export const MAIN_SUFFIX = "\n,";

export interface WrappedSource {
  code: string;
  wrapped: boolean;
  /** code の中で、元の入力が始まる位置。足していなければ 0。 */
  prefixLength: number;
}

const PROJECT_RE = /(^|\n)\s*project\s*\{/;
const MAIN_BINDING_RE = /(^|\n)\s*main\s*:/;

export function needsWrap(source: string): boolean {
  return !PROJECT_RE.test(source);
}

export function wrapSource(source: string, enabled: boolean): WrappedSource {
  if (!enabled || !needsWrap(source)) {
    return { code: source, wrapped: false, prefixLength: 0 };
  }
  if (MAIN_BINDING_RE.test(source)) {
    return {
      code: PROJECT_HEADER + source,
      wrapped: true,
      prefixLength: PROJECT_HEADER.length,
    };
  }
  return {
    code: PROJECT_HEADER + MAIN_PREFIX + source + MAIN_SUFFIX,
    wrapped: true,
    prefixLength: PROJECT_HEADER.length + MAIN_PREFIX.length,
  };
}

/** 足したコードに対する位置を、元の入力に対する位置に戻す。 */
export function unwrapPosition(wrapped: WrappedSource, pos: number): number {
  if (!wrapped.wrapped) return pos;
  return Math.max(0, pos - wrapped.prefixLength);
}

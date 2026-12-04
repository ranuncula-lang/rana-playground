// コードの共有: コードを gzip 圧縮して base64url にし、URL の `#` 以降に埋める。
// 開いたときに復元できれば、往復が成立する。

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function pipeThrough(
  data: Uint8Array,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeShareCode(code: string): Promise<string> {
  const bytes = new TextEncoder().encode(code);
  const compressed = await pipeThrough(bytes, new CompressionStream("gzip"));
  return toBase64Url(compressed);
}

export async function decodeShareCode(hash: string): Promise<string> {
  const bytes = fromBase64Url(hash.replace(/^#/, ""));
  const decompressed = await pipeThrough(bytes, new DecompressionStream("gzip"));
  return new TextDecoder().decode(decompressed);
}

/** location.hash から共有コードを読む。無ければ null。 */
export async function readSharedCode(hash: string): Promise<string | null> {
  if (!hash || hash === "#") return null;
  try {
    return await decodeShareCode(hash);
  } catch {
    return null;
  }
}

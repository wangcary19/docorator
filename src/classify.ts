import type { DocKind } from './types.js';

const WINDOWS_DRIVE = /^[a-zA-Z]:[\\/]/;
const UNC_PATH = /^\\\\/;
const PROTOCOL_RELATIVE = /^\/\//;
const HAS_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/**
 * Decide whether a reference is a web URL or a file path.
 *
 * Rules, in order:
 *  1. Windows drive (`C:\…`, `C:/…`) or UNC (`\\server\…`) paths → `file`
 *  2. Protocol-relative refs (`//cdn.example.com/…`) → `url`
 *  3. Refs with a scheme (`https:`, `notion:`, `s3:`, `mailto:`…) → `url`,
 *     except `file:` URLs, which locate a local file → `file`
 *  4. Everything else (`./x.md`, `../adr/1.md`, `/abs/doc.md`, `README.md`) → `file`
 *
 * Pass `{ kind: … }` in `DocMeta` to override the detection.
 */
export function classifyRef(ref: string): DocKind {
  const s = ref.trim();
  if (WINDOWS_DRIVE.test(s) || UNC_PATH.test(s)) return 'file';
  if (PROTOCOL_RELATIVE.test(s)) return 'url';
  if (HAS_SCHEME.test(s)) {
    return s.slice(0, 5).toLowerCase() === 'file:' ? 'file' : 'url';
  }
  return 'file';
}

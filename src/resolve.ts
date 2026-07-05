import type { DocTag } from './types.js';

const SCHEME_WITH_AUTHORITY = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)/;
const WINDOWS_DRIVE = /^[a-zA-Z]:/;

export interface ResolveOptions {
  /** Base directory for relative file refs; takes precedence over `tag.site`. */
  baseDir?: string;
}

/**
 * Resolve a tag's reference to something openable:
 *  - `url` tags are returned as-is,
 *  - absolute file refs (`/…`, `C:\…`, `\\…`, `file:…`) are returned as-is,
 *  - relative file refs are resolved against `options.baseDir` when given,
 *    otherwise against the directory of the module that declared the tag
 *    (`tag.site`, captured automatically by `Doc`/`tagDoc`),
 *  - with neither available, the ref is returned unchanged.
 *
 * Resolved paths use forward slashes (including for Windows drive paths).
 * No filesystem access is performed — this is pure string resolution.
 */
export function resolveRef(
  tag: Pick<DocTag, 'ref' | 'kind' | 'site'>,
  options: ResolveOptions = {},
): string {
  if (tag.kind === 'url') return tag.ref;
  const ref = tag.ref;
  if (isAbsolute(ref)) return ref;
  const base = options.baseDir ?? (tag.site !== undefined ? dirOf(tag.site.file) : undefined);
  if (base === undefined || base === '') return ref;
  return joinPath(base, ref);
}

function isAbsolute(ref: string): boolean {
  return (
    ref.startsWith('/') ||
    ref.startsWith('\\\\') ||
    /^[a-zA-Z]:[\\/]/.test(ref) ||
    /^file:/i.test(ref)
  );
}

function dirOf(file: string): string {
  const i = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
  if (i < 0) return '';
  if (i === 0) return '/';
  return file.slice(0, i);
}

function joinPath(base: string, rel: string): string {
  let prefix = '';
  let basePath = base;

  const scheme = SCHEME_WITH_AUTHORITY.exec(base);
  if (scheme !== null && scheme[1] !== undefined) {
    // Keep "scheme://authority" intact and normalize only the path part.
    const authorityEnd = base.indexOf('/', scheme[1].length);
    if (authorityEnd < 0) {
      prefix = base;
      basePath = '';
    } else {
      prefix = base.slice(0, authorityEnd);
      basePath = base.slice(authorityEnd);
    }
  } else if (WINDOWS_DRIVE.test(base)) {
    prefix = base.slice(0, 2);
    basePath = base.slice(2);
  }

  const absolute = prefix !== '' || basePath.startsWith('/') || basePath.startsWith('\\');
  const segments: string[] = [];
  for (const part of basePath.split(/[\\/]+/)) applySegment(segments, part, absolute);
  for (const part of rel.split(/[\\/]+/)) applySegment(segments, part, absolute);
  return prefix + (absolute ? '/' : '') + segments.join('/');
}

function applySegment(segments: string[], segment: string, absolute: boolean): void {
  if (segment === '' || segment === '.') return;
  if (segment === '..') {
    if (segments.length > 0 && segments[segments.length - 1] !== '..') segments.pop();
    else if (!absolute) segments.push('..');
    return;
  }
  segments.push(segment);
}

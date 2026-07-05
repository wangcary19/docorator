import type { DocSite } from './types.js';

// Matches the "file:line:col" tail of a stack-frame line across V8
// ("at fn (file:///a/b.ts:1:2)", "at /a/b.ts:1:2", "at C:\a\b.ts:3:4"),
// JavaScriptCore, and SpiderMonkey ("fn@file:///a/b.ts:1:2") formats.
const FRAME_TAIL =
  /((?:file|https?):\/\/\S+?|[A-Za-z]:[\\/].+?|\/[^):\n]+?):(\d+):(\d+)\)?$/;

/**
 * Best-effort capture of the source location that called into docorator,
 * so relative file refs can later be resolved against the declaring module
 * (see `resolveRef`). Returns undefined when the stack format is unknown.
 */
export function captureSite(): DocSite | undefined {
  const stack = new Error().stack;
  if (typeof stack !== 'string') return undefined;

  // The first parseable frame is this function itself. Skip every frame from
  // the same directory — that covers docorator's own modules whether the
  // package is running bundled (one dist file) or from source (src/*.ts).
  let ownDir: string | undefined;
  for (const line of stack.split('\n')) {
    const match = FRAME_TAIL.exec(line);
    if (match === null) continue;
    const file = match[1];
    const lineNo = match[2];
    const colNo = match[3];
    if (file === undefined || lineNo === undefined || colNo === undefined) continue;
    const dir = dirOf(file);
    if (ownDir === undefined) {
      ownDir = dir;
      continue;
    }
    if (dir === ownDir) continue;
    return { file, line: Number(lineNo), column: Number(colNo) };
  }
  return undefined;
}

function dirOf(file: string): string {
  const i = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
  return i < 0 ? '' : file.slice(0, i);
}

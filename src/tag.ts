import { classifyRef } from './classify.js';
import { captureSite } from './site.js';
import { addMemberDocs, addTargetDocs, reserveSeq, setTagSeq } from './registry.js';
import type { DocKind, DocMeta, DocSite, DocTag } from './types.js';

export function validateRef(ref: unknown): asserts ref is string {
  if (typeof ref !== 'string' || ref.trim() === '') {
    throw new TypeError(
      "docorator: expected a non-empty reference string (URL or file path). Did you write @Doc instead of @Doc('...')?",
    );
  }
}

export interface MakeTagOptions {
  site?: DocSite | undefined;
  seq?: number | undefined;
  isStatic?: boolean | undefined;
}

export function makeTag(ref: string, meta: DocMeta = {}, options: MakeTagOptions = {}): DocTag {
  validateRef(ref);
  const tag: {
    ref: string;
    kind: DocKind;
    title?: string;
    description?: string;
    tags?: readonly string[];
    data?: Readonly<Record<string, unknown>>;
    site?: DocSite;
    static?: boolean;
  } = { ref, kind: meta.kind ?? classifyRef(ref) };
  if (meta.title !== undefined) tag.title = meta.title;
  if (meta.description !== undefined) tag.description = meta.description;
  if (meta.tags !== undefined) tag.tags = Object.freeze([...meta.tags]);
  if (meta.data !== undefined) tag.data = Object.freeze({ ...meta.data });
  if (options.site !== undefined) tag.site = Object.freeze({ ...options.site });
  if (options.isStatic !== undefined) tag.static = options.isStatic;
  const frozen = Object.freeze(tag) as DocTag;
  setTagSeq(frozen, options.seq ?? reserveSeq());
  return frozen;
}

function assertTaggable(target: unknown): asserts target is object {
  if ((typeof target !== 'object' || target === null) && typeof target !== 'function') {
    throw new TypeError('docorator: can only tag objects, classes, or functions');
  }
}

/**
 * Attach a doc to any object, class, or function — the non-decorator escape
 * hatch for values decorators can't reach (object literals, standalone
 * functions, module-level constants). Returns the target for chaining:
 *
 *     const config = tagDoc({ retries: 3 }, './docs/config.md');
 */
export function tagDoc<T extends object>(target: T, ref: string, meta?: DocMeta): T {
  assertTaggable(target);
  addTargetDocs(target, makeTag(ref, meta, { site: captureSite() }));
  return target;
}

/**
 * Attach a doc to a member of a class or plain object without decorator
 * syntax. Pass the class (not an instance) for class members.
 */
export function tagMemberDoc<T extends object>(
  target: T,
  member: PropertyKey,
  ref: string,
  meta?: DocMeta & { static?: boolean },
): T {
  assertTaggable(target);
  addMemberDocs(target, member, makeTag(ref, meta, { site: captureSite(), isStatic: meta?.static }));
  return target;
}

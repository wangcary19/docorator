/** How a doc reference should be opened: a web URL or a local file path. */
export type DocKind = 'url' | 'file';

/** Optional metadata attached alongside a doc reference. */
export interface DocMeta {
  /** Human-readable title for the document. */
  title?: string;
  /** Longer description of what the document covers. */
  description?: string;
  /** Free-form labels for filtering (e.g. "runbook", "adr", "spec"). */
  tags?: readonly string[];
  /** Override the auto-detected kind (see `classifyRef`). */
  kind?: DocKind;
  /** Arbitrary extra payload carried on the tag. */
  data?: Record<string, unknown>;
}

/** Source location of the `Doc()` / `tagDoc()` call that created a tag. */
export interface DocSite {
  /** File path or file:// URL of the module, as reported by the runtime's stack traces. */
  file: string;
  line: number;
  column: number;
}

/** A single document reference attached to a target. Instances are frozen. */
export interface DocTag {
  /** The raw reference as passed in: a URL or a file path. */
  readonly ref: string;
  /** Whether `ref` is a web URL or a file path. */
  readonly kind: DocKind;
  readonly title?: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  readonly data?: Readonly<Record<string, unknown>>;
  /** Where the tag was declared, when the runtime's stack format allows capture. */
  readonly site?: DocSite;
  /**
   * For member tags: true when declared on a static member, false on an
   * instance member. Absent on class-level and object-level tags.
   */
  readonly static?: boolean;
}

/** One tagged target with all of its docs, as returned by `getAllDocs()`. */
export interface DocEntry {
  target: object;
  /** Docs attached to the target itself. */
  docs: DocTag[];
  /** Docs attached to the target's members, keyed by member name. */
  members: Map<PropertyKey, DocTag[]>;
}

export interface QueryOptions {
  /**
   * Also collect docs declared on superclasses / further up the prototype
   * chain. Default false: only docs declared on the target itself.
   */
  inherited?: boolean;
}
